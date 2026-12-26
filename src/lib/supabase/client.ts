import type { SupabaseClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

const isPlaceholderUrl =
  !rawUrl ||
  rawUrl.includes('YOUR_PROJECT_ID') ||
  !rawUrl.startsWith('http');

const isPlaceholderKey =
  !rawAnonKey ||
  rawAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

export const isSupabaseConfigured = !isPlaceholderUrl && !isPlaceholderKey;

let cachedClient: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

/**
 * Dynamically imports @supabase/supabase-js only when Supabase is actually used
 * so initial paint and preview/offline sessions never parse the SDK up front.
 */
export async function loadSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured) return null;
  if (cachedClient) return cachedClient;
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => {
      cachedClient = createClient(rawUrl, rawAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
      return cachedClient;
    });
  }
  return clientPromise;
}

export async function getSupabaseClientAsync(): Promise<SupabaseClient> {
  const client = await loadSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'
    );
  }
  return client;
}
