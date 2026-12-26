import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { Organization, UserProfile } from '../../types/crm';

export const BOOT_AUTH_KEY = 'curafield_boot_auth_v1';
export const BOOT_SNAPSHOT_KEY = 'curafield_boot_snapshot_v1';
export const BOOT_SNAPSHOT_VERSION = 1;
export const BOOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const BOOT_SNAPSHOT_ROOTS = new Set<string>([
  'doctors-directory',
  'hospitals',
  'pharmacies',
  'products',
  'camps',
]);

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface BootAuthSnapshot {
  version: number;
  mode: 'supabase' | 'preview';
  savedAt: number;
  user: UserProfile;
  organizations: Organization[];
  activeOrgId: string | null;
}

export interface BootQueryEntry {
  queryKey: QueryKey;
  data: unknown;
  dataUpdatedAt: number;
}

export interface BootDirectorySnapshot {
  version: number;
  mode: 'supabase' | 'preview';
  orgId: string;
  savedAt: number;
  entries: BootQueryEntry[];
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function shouldIncludeInBootSnapshot(queryKey: QueryKey): boolean {
  const root = queryKey[0];
  return typeof root === 'string' && BOOT_SNAPSHOT_ROOTS.has(root);
}

export function saveBootAuthSnapshot(
  input: {
    mode: 'supabase' | 'preview';
    user: UserProfile;
    organizations: Organization[];
    activeOrgId: string | null;
    now?: number;
  },
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage || !input.user?.id) return false;
  try {
    const resolvedOrgId =
      input.activeOrgId && input.organizations.some((o) => o.id === input.activeOrgId)
        ? input.activeOrgId
        : input.organizations[0]?.id ?? null;
    const payload: BootAuthSnapshot = {
      version: BOOT_SNAPSHOT_VERSION,
      mode: input.mode,
      savedAt: input.now ?? Date.now(),
      user: input.user,
      organizations: input.organizations,
      activeOrgId: resolvedOrgId,
    };
    storage.setItem(BOOT_AUTH_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadBootAuthSnapshot(
  expectedMode: 'supabase' | 'preview',
  storage: StorageLike | null = getDefaultStorage(),
  now: number = Date.now()
): BootAuthSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(BOOT_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BootAuthSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== BOOT_SNAPSHOT_VERSION) return null;
    if (parsed.mode !== expectedMode) return null;
    if (typeof parsed.savedAt !== 'number' || now - parsed.savedAt > BOOT_MAX_AGE_MS) {
      return null;
    }
    if (!parsed.user || typeof parsed.user !== 'object' || typeof parsed.user.id !== 'string' || !parsed.user.id) {
      return null;
    }
    if (!Array.isArray(parsed.organizations)) return null;
    const validOrgs = parsed.organizations.filter(
      (org): org is Organization =>
        Boolean(org && typeof org === 'object' && typeof org.id === 'string' && typeof org.name === 'string')
    );
    const activeOrgId =
      typeof parsed.activeOrgId === 'string' && validOrgs.some((o) => o.id === parsed.activeOrgId)
        ? parsed.activeOrgId
        : validOrgs[0]?.id ?? null;

    return {
      version: BOOT_SNAPSHOT_VERSION,
      mode: expectedMode,
      savedAt: parsed.savedAt,
      user: parsed.user,
      organizations: validOrgs,
      activeOrgId,
    };
  } catch {
    return null;
  }
}

export function clearBootAuthSnapshot(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(BOOT_AUTH_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function saveBootDirectorySnapshot(
  input: {
    mode: 'supabase' | 'preview';
    orgId: string;
    entries: BootQueryEntry[];
    now?: number;
  },
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage || !input.orgId) return false;
  try {
    const timestamp = input.now ?? Date.now();
    const cutoff = timestamp - BOOT_MAX_AGE_MS;
    const filtered = input.entries.filter(
      (entry) =>
        Boolean(entry && Array.isArray(entry.queryKey)) &&
        shouldIncludeInBootSnapshot(entry.queryKey) &&
        entry.queryKey[1] === input.orgId &&
        entry.data !== undefined &&
        typeof entry.dataUpdatedAt === 'number' &&
        entry.dataUpdatedAt >= cutoff
    );

    const payload: BootDirectorySnapshot = {
      version: BOOT_SNAPSHOT_VERSION,
      mode: input.mode,
      orgId: input.orgId,
      savedAt: timestamp,
      entries: filtered,
    };
    storage.setItem(BOOT_SNAPSHOT_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadBootDirectorySnapshot(
  expectedMode: 'supabase' | 'preview',
  storage: StorageLike | null = getDefaultStorage(),
  now: number = Date.now()
): BootDirectorySnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(BOOT_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BootDirectorySnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== BOOT_SNAPSHOT_VERSION) return null;
    if (parsed.mode !== expectedMode) return null;
    if (typeof parsed.orgId !== 'string' || !parsed.orgId) return null;
    if (typeof parsed.savedAt !== 'number' || now - parsed.savedAt > BOOT_MAX_AGE_MS) {
      return null;
    }
    if (!Array.isArray(parsed.entries)) return null;
    const cutoff = now - BOOT_MAX_AGE_MS;
    const entries = parsed.entries.filter(
      (entry): entry is BootQueryEntry =>
        Boolean(
          entry &&
            Array.isArray(entry.queryKey) &&
            shouldIncludeInBootSnapshot(entry.queryKey) &&
            entry.queryKey[1] === parsed.orgId &&
            entry.data !== undefined &&
            typeof entry.dataUpdatedAt === 'number' &&
            entry.dataUpdatedAt >= cutoff
        )
    );

    return {
      version: BOOT_SNAPSHOT_VERSION,
      mode: expectedMode,
      orgId: parsed.orgId,
      savedAt: parsed.savedAt,
      entries,
    };
  } catch {
    return null;
  }
}

export function clearBootDirectorySnapshot(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(BOOT_SNAPSHOT_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function hydrateQueryClientFromBootSnapshot(
  queryClient: QueryClient,
  expectedMode: 'supabase' | 'preview',
  storage: StorageLike | null = getDefaultStorage(),
  now: number = Date.now()
): boolean {
  const snapshot = loadBootDirectorySnapshot(expectedMode, storage, now);
  if (!snapshot || snapshot.entries.length === 0) return false;

  let hydratedCount = 0;
  for (const entry of snapshot.entries) {
    const existing = queryClient.getQueryState(entry.queryKey);
    if (existing && existing.dataUpdatedAt >= entry.dataUpdatedAt) continue;
    queryClient.setQueryData(entry.queryKey, entry.data, {
      updatedAt: entry.dataUpdatedAt,
    });
    hydratedCount += 1;
  }
  return hydratedCount > 0;
}

export function collectBootDirectoryEntries(
  queryClient: QueryClient,
  orgId: string,
  now: number = Date.now()
): BootQueryEntry[] {
  if (!orgId) return [];
  const cutoff = now - BOOT_MAX_AGE_MS;
  const entries: BootQueryEntry[] = [];

  for (const query of queryClient.getQueryCache().getAll()) {
    if (!shouldIncludeInBootSnapshot(query.queryKey)) continue;
    if (query.queryKey[1] !== orgId) continue;
    if (query.state.status !== 'success') continue;
    if (query.state.data === undefined) continue;
    if (query.state.dataUpdatedAt < cutoff) continue;

    entries.push({
      queryKey: query.queryKey,
      data: query.state.data,
      dataUpdatedAt: query.state.dataUpdatedAt,
    });
  }
  return entries;
}

/**
 * Persists a compact localStorage snapshot whenever any core directory query
 * updates, so the very next reload can paint real records synchronously before
 * React's first render.
 */
export function startBootSnapshotPersistence(
  queryClient: QueryClient,
  getContext: () => { mode: 'supabase' | 'preview'; orgId: string | null }
): () => void {
  let timer: number | null = null;
  let stopped = false;

  const flush = () => {
    timer = null;
    if (stopped) return;
    const { mode, orgId } = getContext();
    if (!orgId) return;
    const now = Date.now();
    const entries = collectBootDirectoryEntries(queryClient, orgId, now);
    if (entries.length === 0) return;
    saveBootDirectorySnapshot({ mode, orgId, entries, now });
  };

  const scheduleFlush = () => {
    if (stopped || timer !== null) return;
    timer = window.setTimeout(flush, 250);
  };

  // Persist any already-hydrated or freshly fetched entries right away
  scheduleFlush();

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (!event?.query) return;
    if (!shouldIncludeInBootSnapshot(event.query.queryKey)) return;
    if (
      (event.type === 'updated' && event.action.type === 'success') ||
      event.type === 'removed'
    ) {
      scheduleFlush();
    }
  });

  const handlePageHide = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
      flush();
    }
  };
  window.addEventListener('pagehide', handlePageHide);

  return () => {
    stopped = true;
    unsubscribe();
    window.removeEventListener('pagehide', handlePageHide);
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };
}
