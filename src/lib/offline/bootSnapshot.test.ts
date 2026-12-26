import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOT_AUTH_KEY,
  BOOT_MAX_AGE_MS,
  BOOT_SNAPSHOT_KEY,
  clearBootAuthSnapshot,
  clearBootDirectorySnapshot,
  loadBootAuthSnapshot,
  loadBootDirectorySnapshot,
  saveBootAuthSnapshot,
  saveBootDirectorySnapshot,
  shouldIncludeInBootSnapshot,
  type StorageLike,
} from './bootSnapshot';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function createThrowingStorage(): StorageLike {
  return {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('quota exceeded');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
}

const SAMPLE_USER = {
  id: 'u-1',
  email: 'rep@example.com',
  full_name: 'Asha Rao',
  phone: null,
  default_organization_id: 'org-1',
};

const SAMPLE_ORGS = [
  { id: 'org-1', name: 'South Territory', territory: 'Bengaluru South', created_at: '2026-01-01T00:00:00Z' },
  { id: 'org-2', name: 'North Territory', territory: 'Bengaluru North', created_at: '2026-01-01T00:00:00Z' },
];

test('shouldIncludeInBootSnapshot includes only compact directory roots', () => {
  assert.equal(shouldIncludeInBootSnapshot(['doctors-directory', 'org-1']), true);
  assert.equal(shouldIncludeInBootSnapshot(['hospitals', 'org-1']), true);
  assert.equal(shouldIncludeInBootSnapshot(['pharmacies', 'org-1']), true);
  assert.equal(shouldIncludeInBootSnapshot(['products', 'org-1']), true);
  assert.equal(shouldIncludeInBootSnapshot(['products', 'org-1', 'active-catalog']), true);
  assert.equal(shouldIncludeInBootSnapshot(['camps', 'org-1']), true);

  assert.equal(shouldIncludeInBootSnapshot(['doctor-detail', 'org-1', 'd-1']), false);
  assert.equal(shouldIncludeInBootSnapshot(['visits', 'org-1']), false);
  assert.equal(shouldIncludeInBootSnapshot(['doctors-slim', 'org-1']), false);
  assert.equal(shouldIncludeInBootSnapshot(['unknown', 'org-1']), false);
});

test('boot auth snapshot round-trips, isolates mode, and repairs invalid activeOrgId', () => {
  const storage = createMemoryStorage();
  const now = 1_700_000_000_000;

  assert.equal(
    saveBootAuthSnapshot(
      { mode: 'supabase', user: SAMPLE_USER, organizations: SAMPLE_ORGS, activeOrgId: 'org-2', now },
      storage
    ),
    true
  );

  const loaded = loadBootAuthSnapshot('supabase', storage, now + 1000);
  assert.ok(loaded);
  assert.equal(loaded.user.email, 'rep@example.com');
  assert.equal(loaded.activeOrgId, 'org-2');
  assert.equal(loaded.organizations.length, 2);

  // Wrong mode is rejected
  assert.equal(loadBootAuthSnapshot('preview', storage, now + 1000), null);

  // Expired snapshot is rejected
  assert.equal(loadBootAuthSnapshot('supabase', storage, now + BOOT_MAX_AGE_MS + 1), null);

  // Invalid activeOrgId falls back to first org
  saveBootAuthSnapshot(
    { mode: 'supabase', user: SAMPLE_USER, organizations: SAMPLE_ORGS, activeOrgId: 'missing', now },
    storage
  );
  assert.equal(loadBootAuthSnapshot('supabase', storage, now + 1000)?.activeOrgId, 'org-1');

  clearBootAuthSnapshot(storage);
  assert.equal(storage.getItem(BOOT_AUTH_KEY), null);
});

test('boot directory snapshot keeps only matching org directory roots and drops stale/extra entries', () => {
  const storage = createMemoryStorage();
  const now = 1_700_000_000_000;

  const saved = saveBootDirectorySnapshot(
    {
      mode: 'supabase',
      orgId: 'org-1',
      now,
      entries: [
        { queryKey: ['doctors-directory', 'org-1'], data: { items: [{ id: 'd1' }], total: 1 }, dataUpdatedAt: now - 500 },
        { queryKey: ['hospitals', 'org-1'], data: [{ id: 'h1' }], dataUpdatedAt: now - 500 },
        { queryKey: ['pharmacies', 'org-1'], data: [{ id: 'p1' }], dataUpdatedAt: now - 500 },
        { queryKey: ['products', 'org-1'], data: [{ id: 'pr1' }], dataUpdatedAt: now - 500 },
        { queryKey: ['camps', 'org-1'], data: [{ id: 'c1' }], dataUpdatedAt: now - 500 },
        // Should be excluded:
        { queryKey: ['doctor-detail', 'org-1', 'd1'], data: { id: 'd1' }, dataUpdatedAt: now - 100 },
        { queryKey: ['visits', 'org-1'], data: [{ id: 'v1' }], dataUpdatedAt: now - 100 },
        { queryKey: ['hospitals', 'org-2'], data: [{ id: 'h-other' }], dataUpdatedAt: now - 100 },
        { queryKey: ['camps', 'org-1'], data: [{ id: 'c-old' }], dataUpdatedAt: now - BOOT_MAX_AGE_MS - 10 },
      ],
    },
    storage
  );
  assert.equal(saved, true);

  const loaded = loadBootDirectorySnapshot('supabase', storage, now + 1000);
  assert.ok(loaded);
  assert.equal(loaded.orgId, 'org-1');
  assert.equal(loaded.entries.length, 5);
  assert.deepEqual(
    loaded.entries.map((e) => e.queryKey[0]).sort(),
    ['camps', 'doctors-directory', 'hospitals', 'pharmacies', 'products']
  );

  // Wrong mode rejected
  assert.equal(loadBootDirectorySnapshot('preview', storage, now + 1000), null);

  clearBootDirectorySnapshot(storage);
  assert.equal(storage.getItem(BOOT_SNAPSHOT_KEY), null);
});

test('boot snapshot helpers fail safely on corrupt JSON or blocked storage', () => {
  const storage = createMemoryStorage();
  storage.setItem(BOOT_AUTH_KEY, '{not json');
  storage.setItem(BOOT_SNAPSHOT_KEY, '[]');
  assert.equal(loadBootAuthSnapshot('supabase', storage), null);
  assert.equal(loadBootDirectorySnapshot('supabase', storage), null);

  const throwing = createThrowingStorage();
  assert.equal(
    saveBootAuthSnapshot(
      { mode: 'supabase', user: SAMPLE_USER, organizations: SAMPLE_ORGS, activeOrgId: 'org-1' },
      throwing
    ),
    false
  );
  assert.equal(loadBootAuthSnapshot('supabase', throwing), null);
  assert.equal(
    saveBootDirectorySnapshot({ mode: 'supabase', orgId: 'org-1', entries: [] }, throwing),
    false
  );
  assert.equal(loadBootDirectorySnapshot('supabase', throwing), null);
  assert.doesNotThrow(() => clearBootAuthSnapshot(throwing));
  assert.doesNotThrow(() => clearBootDirectorySnapshot(throwing));
});
