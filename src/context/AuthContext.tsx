import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Organization, UserProfile } from '../types/crm';
import { isSupabaseConfigured, supabase } from '../lib/supabase/client';
import type { CrmRepository } from '../lib/data/repository';
import { SupabaseRepository } from '../lib/data/supabaseRepository';
import { PREVIEW_ORG_ID, PreviewIndexedDbRepository } from '../lib/data/previewRepository';
import { listSyncQueue } from '../lib/offline/db';
import { clearPersistedQueryCache } from '../lib/offline/queryCache';
import { replaySyncQueue } from '../lib/data/syncEngine';

interface AuthContextValue {
  mode: 'supabase' | 'preview';
  isConfigured: boolean;
  isLoading: boolean;
  user: UserProfile | null;
  organizations: Organization[];
  activeOrg: Organization | null;
  repository: CrmRepository;
  needsWorkspaceSetup: boolean;
  pendingSyncCount: number;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  enterPreviewMode: () => void;
  createWorkspace: (name: string, territory?: string) => Promise<void>;
  switchOrganization: (orgId: string) => void;
  refreshPendingSync: () => Promise<void>;
  runManualSync: () => Promise<{ synced: number; failed: number; remaining: number }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PREVIEW_USER: UserProfile = {
  id: 'preview-rep-1',
  email: 'rep@curafield.preview',
  full_name: 'Field Representative',
  phone: null,
  default_organization_id: PREVIEW_ORG_ID,
};

const PREVIEW_ORG: Organization = {
  id: PREVIEW_ORG_ID,
  name: 'Bengaluru South Territory',
  territory: 'South & Central Bengaluru',
  created_at: new Date().toISOString(),
};

function hasPersistedSupabaseSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const raw = window.localStorage.getItem(key);
        if (raw && raw !== 'null' && raw !== 'undefined') return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function shouldStartPreviewImmediately(): boolean {
  if (typeof window === 'undefined' || isSupabaseConfigured) return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('autostart') === '1' ||
      window.sessionStorage.getItem('curafield_preview_session') === '1'
    );
  } catch {
    return false;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const supabaseRepo = useMemo(() => new SupabaseRepository(), []);
  const previewRepo = useMemo(() => new PreviewIndexedDbRepository(), []);

  const initialPreview = useMemo(() => shouldStartPreviewImmediately(), []);
  const initialHasSession = useMemo(
    () => isSupabaseConfigured && hasPersistedSupabaseSession(),
    []
  );

  const [isLoading, setIsLoading] = useState(initialHasSession);
  const [user, setUser] = useState<UserProfile | null>(initialPreview ? PREVIEW_USER : null);
  const [organizations, setOrganizations] = useState<Organization[]>(
    initialPreview ? [PREVIEW_ORG] : []
  );
  const [activeOrgId, setActiveOrgId] = useState<string | null>(
    initialPreview ? PREVIEW_ORG.id : null
  );
  const [previewActive, setPreviewActive] = useState(initialPreview);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const mode: 'supabase' | 'preview' = isSupabaseConfigured && !previewActive ? 'supabase' : 'preview';
  const repository: CrmRepository = mode === 'supabase' ? supabaseRepo : previewRepo;

  const refreshPendingSync = useCallback(async () => {
    try {
      const items = await listSyncQueue();
      setPendingSyncCount(items.length);
    } catch {
      setPendingSyncCount(0);
    }
  }, []);

  const loadSupabaseOrgs = useCallback(async () => {
    if (!supabase) return;
    const orgs = await supabaseRepo.listOrganizations();
    setOrganizations(orgs);
    setActiveOrgId((prev) => {
      if (prev && orgs.some((o) => o.id === prev)) return prev;
      return orgs[0]?.id ?? null;
    });
  }, [supabaseRepo]);

  useEffect(() => {
    let mounted = true;

    async function init() {
      // Never block initial auth/UI render on IndexedDB queue inspection.
      void refreshPendingSync();

      if (!isSupabaseConfigured || !supabase) {
        if (mounted) setIsLoading(false);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUser = sessionData.session?.user;
      if (sessionUser && mounted) {
        setUser({
          id: sessionUser.id,
          email: sessionUser.email ?? '',
          full_name: (sessionUser.user_metadata?.full_name as string | undefined) ?? null,
          phone: null,
          default_organization_id: null,
        });
        try {
          await loadSupabaseOrgs();
        } catch {
          if (mounted) setOrganizations([]);
        }
      }
      if (mounted) setIsLoading(false);
    }

    void init();

    if (isSupabaseConfigured && supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
        if (!mounted) return;
        if (session?.user) {
          const nextUser: UserProfile = {
            id: session.user.id,
            email: session.user.email ?? '',
            full_name: (session.user.user_metadata?.full_name as string | undefined) ?? null,
            phone: null,
            default_organization_id: null,
          };
          setUser((prev) =>
            prev &&
            prev.id === nextUser.id &&
            prev.email === nextUser.email &&
            prev.full_name === nextUser.full_name
              ? prev
              : nextUser
          );
          if (event !== 'TOKEN_REFRESHED') {
            void loadSupabaseOrgs().catch(() => {
              if (mounted) {
                setOrganizations((prev) => (prev.length > 0 ? prev : []));
              }
            });
          }
        } else {
          setUser(null);
          setOrganizations([]);
          setActiveOrgId(null);
        }
      });
      return () => {
        mounted = false;
        listener.subscription.unsubscribe();
      };
    }

    return () => {
      mounted = false;
    };
  }, [loadSupabaseOrgs, refreshPendingSync]);

  const runManualSync = useCallback(async () => {
    const result = await replaySyncQueue(repository);
    await refreshPendingSync();
    return result;
  }, [repository, refreshPendingSync]);

  // Automatically replay queued offline mutations when browser comes back online
  useEffect(() => {
    const handleOnline = () => {
      if (mode === 'supabase' && user) {
        void runManualSync();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [mode, user, runManualSync]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase environment variables are not configured.');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await loadSupabaseOrgs();
  }, [loadSupabaseOrgs]);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    if (!supabase) throw new Error('Supabase environment variables are not configured.');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName.trim() } },
    });
    if (error) throw error;
    const needsEmailConfirmation = !data.session;
    if (data.session) await loadSupabaseOrgs();
    return { needsEmailConfirmation };
  }, [loadSupabaseOrgs]);

  const enterPreviewMode = useCallback(() => {
    window.sessionStorage.setItem('curafield_preview_session', '1');
    setPreviewActive(true);
    setUser(PREVIEW_USER);
    setOrganizations([PREVIEW_ORG]);
    setActiveOrgId(PREVIEW_ORG.id);
  }, []);

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured && supabase && !previewActive) {
      await supabase.auth.signOut();
    }
    window.sessionStorage.removeItem('curafield_preview_session');
    queryClient.clear();
    await clearPersistedQueryCache();
    setPreviewActive(false);
    setUser(null);
    setOrganizations([]);
    setActiveOrgId(null);
  }, [previewActive, queryClient]);

  const createWorkspace = useCallback(async (name: string, territory?: string) => {
    if (mode === 'supabase') {
      const org = await supabaseRepo.createOrganization(name, territory);
      setOrganizations((prev) => [...prev, org]);
      setActiveOrgId(org.id);
    }
  }, [mode, supabaseRepo]);

  const switchOrganization = useCallback((orgId: string) => {
    setActiveOrgId(orgId);
  }, []);

  const activeOrg = useMemo(
    () => organizations.find((o) => o.id === activeOrgId) ?? null,
    [organizations, activeOrgId]
  );

  const needsWorkspaceSetup = Boolean(user && mode === 'supabase' && organizations.length === 0);

  return (
    <AuthContext.Provider
      value={{
        mode,
        isConfigured: isSupabaseConfigured,
        isLoading,
        user,
        organizations,
        activeOrg,
        repository,
        needsWorkspaceSetup,
        pendingSyncCount,
        signIn,
        signUp,
        signOut,
        enterPreviewMode,
        createWorkspace,
        switchOrganization,
        refreshPendingSync,
        runManualSync,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
