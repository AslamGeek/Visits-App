import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { isSupabaseConfigured } from '../supabase/client';
import { getOfflineDb } from './db';

const CACHE_KEY = 'rq_cache_v1';
const CACHE_VERSION = 2;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const HYDRATE_TIMEOUT_MS = 400;
const MAX_DOCTOR_DETAIL_ENTRIES = 25;

const PERSISTABLE_ROOTS = new Set([
  'doctors-directory',
  'doctors-slim',
  'doctor-detail',
  'hospitals',
  'pharmacies',
  'products',
  'camps',
  'visits',
]);

interface CachedQueryEntry {
  queryKey: QueryKey;
  data: unknown;
  dataUpdatedAt: number;
}

interface PersistedCachePayload {
  version: number;
  mode: 'supabase' | 'preview';
  savedAt: number;
  entries: CachedQueryEntry[];
}

function getCurrentCacheMode(): 'supabase' | 'preview' {
  return isSupabaseConfigured ? 'supabase' : 'preview';
}

function shouldPersist(queryKey: QueryKey): boolean {
  const root = queryKey[0];
  return typeof root === 'string' && PERSISTABLE_ROOTS.has(root);
}

/**
 * Hydrates React Query's in-memory cache from IndexedDB so repeat visits
 * render immediately. Strictly read-only relative to Supabase: it NEVER writes
 * back to the server or touches the sync queue, and times out after 400ms so
 * a slow or blocked IndexedDB can never stall app startup.
 */
export async function hydrateQueryCache(queryClient: QueryClient): Promise<void> {
  const work = (async () => {
    try {
      const db = await getOfflineDb();
      const row = await db.get('meta', CACHE_KEY);
      if (!row?.value) return;

      const payload = JSON.parse(row.value) as PersistedCachePayload;
      if (
        !payload ||
        payload.version !== CACHE_VERSION ||
        payload.mode !== getCurrentCacheMode() ||
        !Array.isArray(payload.entries)
      ) {
        return;
      }

      const cutoff = Date.now() - MAX_AGE_MS;
      if (typeof payload.savedAt !== 'number' || payload.savedAt < cutoff) {
        await clearPersistedQueryCache();
        return;
      }

      for (const entry of payload.entries) {
        if (!entry || !Array.isArray(entry.queryKey) || entry.data === undefined) continue;
        if (typeof entry.dataUpdatedAt !== 'number' || entry.dataUpdatedAt < cutoff) continue;
        if (!shouldPersist(entry.queryKey)) continue;

        const existingState = queryClient.getQueryState(entry.queryKey);
        if (existingState && existingState.dataUpdatedAt >= entry.dataUpdatedAt) continue;

        queryClient.setQueryData(entry.queryKey, entry.data, {
          updatedAt: entry.dataUpdatedAt,
        });
      }
    } catch {
      // Ignore cache read / parse errors so app startup is never blocked
    }
  })();

  let timeoutId: number | undefined;
  const timeout = new Promise<void>((resolve) => {
    timeoutId = window.setTimeout(resolve, HYDRATE_TIMEOUT_MS);
  });

  try {
    await Promise.race([work, timeout]);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
}

export async function clearPersistedQueryCache(): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.delete('meta', CACHE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

/**
 * Subscribes to React Query cache updates and debounces writing successful
 * CRM queries into IndexedDB. One-way snapshot only: never calls the network
 * and never triggers React Query refetches.
 */
export function startQueryCachePersistence(queryClient: QueryClient): () => void {
  let timer: number | null = null;
  let stopped = false;

  const flush = async () => {
    timer = null;
    if (stopped) return;

    try {
      const cutoff = Date.now() - MAX_AGE_MS;
      const listEntries: CachedQueryEntry[] = [];
      const detailEntries: CachedQueryEntry[] = [];

      for (const query of queryClient.getQueryCache().getAll()) {
        if (!shouldPersist(query.queryKey)) continue;
        if (query.state.status !== 'success') continue;
        if (query.state.data === undefined) continue;
        if (query.state.dataUpdatedAt < cutoff) continue;

        const entry: CachedQueryEntry = {
          queryKey: query.queryKey,
          data: query.state.data,
          dataUpdatedAt: query.state.dataUpdatedAt,
        };

        if (query.queryKey[0] === 'doctor-detail') {
          detailEntries.push(entry);
        } else {
          listEntries.push(entry);
        }
      }

      detailEntries.sort((a, b) => b.dataUpdatedAt - a.dataUpdatedAt);
      const entries = [
        ...listEntries,
        ...detailEntries.slice(0, MAX_DOCTOR_DETAIL_ENTRIES),
      ];

      const payload: PersistedCachePayload = {
        version: CACHE_VERSION,
        mode: getCurrentCacheMode(),
        savedAt: Date.now(),
        entries,
      };

      const db = await getOfflineDb();
      await db.put('meta', {
        key: CACHE_KEY,
        value: JSON.stringify(payload),
      });
    } catch {
      // Ignore quota / serialization errors
    }
  };

  const scheduleFlush = () => {
    if (stopped || timer !== null) return;
    timer = window.setTimeout(() => {
      void flush();
    }, 600);
  };

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (!event?.query) return;
    if (!shouldPersist(event.query.queryKey)) return;
    if (event.type === 'updated' && event.action.type === 'success') {
      scheduleFlush();
    } else if (event.type === 'removed') {
      scheduleFlush();
    }
  });

  const handlePageHide = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
      void flush();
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
