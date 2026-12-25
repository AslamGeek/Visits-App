import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  Camp,
  Doctor,
  Hospital,
  ImportBatchSummary,
  Organization,
  Pharmacy,
  Product,
  SyncQueueItem,
  VisitItem,
} from '../../types/crm';

export interface JoinRecord {
  key: string; // e.g. `${doctor_id}::${entity_id}`
  organization_id: string;
  doctor_id: string;
  entity_id: string;
  extra?: string | null;
}

export interface DraftEntry {
  key: string;
  value: unknown;
  updatedAt: string;
}

interface CuraFieldDB extends DBSchema {
  organizations: { key: string; value: Organization };
  doctors: { key: string; value: Doctor; indexes: { 'by-org': string } };
  pharmacies: { key: string; value: Pharmacy; indexes: { 'by-org': string } };
  hospitals: { key: string; value: Hospital; indexes: { 'by-org': string } };
  products: { key: string; value: Product; indexes: { 'by-org': string } };
  camps: { key: string; value: Camp; indexes: { 'by-org': string } };
  visits: { key: string; value: VisitItem; indexes: { 'by-org': string; 'by-doctor': string } };
  doctor_pharmacies: { key: string; value: JoinRecord; indexes: { 'by-org': string; 'by-doctor': string } };
  doctor_hospitals: { key: string; value: JoinRecord; indexes: { 'by-org': string; 'by-doctor': string } };
  doctor_products: { key: string; value: JoinRecord; indexes: { 'by-org': string; 'by-doctor': string } };
  doctor_camps: { key: string; value: JoinRecord; indexes: { 'by-org': string; 'by-doctor': string } };
  sync_queue: { key: string; value: SyncQueueItem; indexes: { 'by-status': string } };
  drafts: { key: string; value: DraftEntry };
  import_batches: { key: string; value: ImportBatchSummary };
  meta: { key: string; value: { key: string; value: string } };
}

let dbPromise: Promise<IDBPDatabase<CuraFieldDB>> | null = null;

export function getOfflineDb(): Promise<IDBPDatabase<CuraFieldDB>> {
  if (!dbPromise) {
    dbPromise = openDB<CuraFieldDB>('curafield_crm_v1', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('organizations')) {
          db.createObjectStore('organizations', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('doctors')) {
          const store = db.createObjectStore('doctors', { keyPath: 'id' });
          store.createIndex('by-org', 'organization_id');
        }
        if (!db.objectStoreNames.contains('pharmacies')) {
          const store = db.createObjectStore('pharmacies', { keyPath: 'id' });
          store.createIndex('by-org', 'organization_id');
        }
        if (!db.objectStoreNames.contains('hospitals')) {
          const store = db.createObjectStore('hospitals', { keyPath: 'id' });
          store.createIndex('by-org', 'organization_id');
        }
        if (!db.objectStoreNames.contains('products')) {
          const store = db.createObjectStore('products', { keyPath: 'id' });
          store.createIndex('by-org', 'organization_id');
        }
        if (!db.objectStoreNames.contains('camps')) {
          const store = db.createObjectStore('camps', { keyPath: 'id' });
          store.createIndex('by-org', 'organization_id');
        }
        if (!db.objectStoreNames.contains('visits')) {
          const store = db.createObjectStore('visits', { keyPath: 'id' });
          store.createIndex('by-org', 'organization_id');
          store.createIndex('by-doctor', 'doctor_id');
        }
        for (const joinName of [
          'doctor_pharmacies',
          'doctor_hospitals',
          'doctor_products',
          'doctor_camps',
        ] as const) {
          if (!db.objectStoreNames.contains(joinName)) {
            const store = db.createObjectStore(joinName, { keyPath: 'key' });
            store.createIndex('by-org', 'organization_id');
            store.createIndex('by-doctor', 'doctor_id');
          }
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const store = db.createObjectStore('sync_queue', { keyPath: 'id' });
          store.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('import_batches')) {
          db.createObjectStore('import_batches', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveFormDraft<T>(key: string, value: T): Promise<void> {
  const db = await getOfflineDb();
  await db.put('drafts', { key, value, updatedAt: new Date().toISOString() });
}

export async function loadFormDraft<T>(key: string): Promise<T | null> {
  const db = await getOfflineDb();
  const entry = await db.get('drafts', key);
  return entry ? (entry.value as T) : null;
}

export async function clearFormDraft(key: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete('drafts', key);
}

export async function enqueueSyncMutation(
  item: Omit<SyncQueueItem, 'createdAt' | 'status' | 'retryCount'>
): Promise<SyncQueueItem> {
  const db = await getOfflineDb();
  const record: SyncQueueItem = {
    ...item,
    createdAt: new Date().toISOString(),
    status: 'pending',
    retryCount: 0,
  };
  await db.put('sync_queue', record);
  return record;
}

export async function listSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getOfflineDb();
  const items = await db.getAll('sync_queue');
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete('sync_queue', id);
}

export async function updateSyncQueueItem(item: SyncQueueItem): Promise<void> {
  const db = await getOfflineDb();
  await db.put('sync_queue', item);
}

export async function clearSyncQueue(): Promise<void> {
  const db = await getOfflineDb();
  await db.clear('sync_queue');
}

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await getOfflineDb();
  await db.put('meta', { key, value });
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await getOfflineDb();
  const row = await db.get('meta', key);
  return row ? row.value : null;
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
