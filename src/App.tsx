import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { hydrateQueryCache, startQueryCachePersistence } from './lib/offline/queryCache';
import {
  hydrateQueryClientFromBootSnapshot,
  startBootSnapshotPersistence,
} from './lib/offline/bootSnapshot';
import { isSupabaseConfigured } from './lib/supabase/client';
import type { AppSection } from './types/crm';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/ui/Toast';
import { AppShell } from './components/layout/AppShell';
import { ArrowLeft, IconContext } from '@phosphor-icons/react';
import { useBackButtonHandler, useExitGuard } from './lib/utils/backStack';
import { SwipeBackIndicator } from './components/ui/SwipeBackIndicator';

import { DoctorsScreen } from './components/doctors/DoctorsScreen';

const AuthScreen = lazy(() =>
  import('./components/auth/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);

function createPreloadableScreen<P extends object>(
  loader: () => Promise<React.ComponentType<P>>
) {
  let Loaded: React.ComponentType<P> | null = null;
  let pending: Promise<{ default: React.ComponentType<P> }> | null = null;

  const preload = () => {
    if (!pending) {
      pending = loader()
        .then((component) => {
          Loaded = component;
          return { default: component };
        })
        .catch((err) => {
          pending = null;
          throw err;
        });
    }
    return pending;
  };

  const Lazy = lazy(preload);

  const Component: React.FC<P> = (props) => {
    if (Loaded) {
      return <Loaded {...props} />;
    }
    return <Lazy {...props} />;
  };

  return { Component, preload };
}

const pharmaciesScreen = createPreloadableScreen(() =>
  import('./components/entities/PharmaciesScreen').then((m) => m.PharmaciesScreen)
);
const hospitalsScreen = createPreloadableScreen(() =>
  import('./components/entities/HospitalsScreen').then((m) => m.HospitalsScreen)
);
const productsScreen = createPreloadableScreen(() =>
  import('./components/entities/ProductsScreen').then((m) => m.ProductsScreen)
);
const campsScreen = createPreloadableScreen(() =>
  import('./components/entities/CampsScreen').then((m) => m.CampsScreen)
);
const visitsScreen = createPreloadableScreen(() =>
  import('./components/visits/VisitsScreen').then((m) => m.VisitsScreen)
);
const dailyReportsScreen = createPreloadableScreen(() =>
  import('./components/reports/DailyReportsScreen').then((m) => m.DailyReportsScreen)
);

const PharmaciesScreen = pharmaciesScreen.Component;
const HospitalsScreen = hospitalsScreen.Component;
const ProductsScreen = productsScreen.Component;
const CampsScreen = campsScreen.Component;
const VisitsScreen = visitsScreen.Component;
const DailyReportsScreen = dailyReportsScreen.Component;

const SCREEN_PRELOADERS: Partial<Record<AppSection, () => Promise<unknown>>> = {
  reports: dailyReportsScreen.preload,
  visits: visitsScreen.preload,
  products: productsScreen.preload,
  hospitals: hospitalsScreen.preload,
  pharmacies: pharmaciesScreen.preload,
  camps: campsScreen.preload,
};

function preloadSection(target: AppSection): void {
  const loader = SCREEN_PRELOADERS[target];
  if (!loader) return;
  void loader().catch(() => {});
}

const ScreenFallback: React.FC = () => (
  <div role="status" aria-live="polite" className="space-y-3 py-1">
    <span className="sr-only">Loading view...</span>
    <div className="h-11 w-full animate-pulse rounded-lg border border-slate-200 bg-white" />
    <div className="h-28 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />
    <div className="h-28 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      gcTime: 24 * 60 * 60_000,
      networkMode: 'offlineFirst',
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Synchronously hydrate cached doctors/hospitals/pharmacies/products/camps before React's first render.
hydrateQueryClientFromBootSnapshot(queryClient, isSupabaseConfigured ? 'supabase' : 'preview');

const BootSnapshotSync: React.FC = () => {
  const { mode, activeOrg } = useAuth();
  const contextRef = useRef<{ mode: 'supabase' | 'preview'; orgId: string | null }>({
    mode,
    orgId: activeOrg?.id ?? null,
  });
  contextRef.current = { mode, orgId: activeOrg?.id ?? null };

  useEffect(() => {
    return startBootSnapshotPersistence(queryClient, () => contextRef.current);
  }, []);

  return null;
};

const WorkspaceApp: React.FC = () => {
  const { user, isLoading, needsWorkspaceSetup } = useAuth();
  const [section, setSection] = useState<AppSection>('doctors');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  // Require a double swipe back on the root Doctors tab to exit (without logging out).
  useExitGuard(Boolean(user && !needsWorkspaceSetup));

  // Any secondary tab (Products, Reports, DCR, Pharmacies, Hospitals, Camps)
  // swipes / presses back cleanly to the Doctors tab.
  useBackButtonHandler(
    Boolean(user && !needsWorkspaceSetup && section !== 'doctors'),
    () => {
      setSelectedDoctorId(null);
      setSelectedProductId(null);
      setSection('doctors');
    },
    1
  );

  // Warm the remaining tab chunks during idle time right after the signed-in workspace mounts
  // so first-time tab switches after a refresh feel instant without slowing initial paint.
  useEffect(() => {
    if (!user || needsWorkspaceSetup || typeof window === 'undefined') return;
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      (['reports', 'visits', 'products'] as AppSection[]).forEach(preloadSection);
      const secondaryTimer = window.setTimeout(() => {
        if (cancelled) return;
        (['hospitals', 'pharmacies', 'camps'] as AppSection[]).forEach(preloadSection);
      }, 400);
      return () => window.clearTimeout(secondaryTimer);
    };

    let cleanupSecondary: (() => void) | undefined;
    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(
        () => {
          cleanupSecondary = warm();
        },
        { timeout: 1200 }
      );
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
        cleanupSecondary?.();
      };
    }

    const timer = globalThis.setTimeout(() => {
      cleanupSecondary = warm();
    }, 150);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
      cleanupSecondary?.();
    };
  }, [user, needsWorkspaceSetup]);

  if (isLoading) {
    return null;
  }

  if (!user || needsWorkspaceSetup) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F7F9FC]" />}>
        <AuthScreen />
      </Suspense>
    );
  }

  const enableAnimations = () => {
    if (typeof document !== 'undefined' && document.documentElement.dataset.cfAnimated !== '1') {
      document.documentElement.dataset.cfAnimated = '1';
    }
  };

  const handleOpenDoctor = (doctorId: string) => {
    enableAnimations();
    setSelectedProductId(null);
    setSelectedDoctorId(doctorId);
    setSection('doctors');
  };

  const handleOpenProduct = (productId: string) => {
    enableAnimations();
    setSelectedDoctorId(null);
    setSelectedProductId(productId);
    setSection('products');
  };

  const handleNavigate = (next: AppSection) => {
    enableAnimations();
    if (next === section) {
      if (next === 'doctors' && selectedDoctorId) {
        setSelectedDoctorId(null);
      } else if (next === 'products' && selectedProductId) {
        setSelectedProductId(null);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    setSection(next);
    if (next !== 'doctors') {
      setSelectedDoctorId(null);
    }
    if (next !== 'products') {
      setSelectedProductId(null);
    }
  };

  const hideMobileBottomNav =
    (section === 'doctors' && Boolean(selectedDoctorId)) ||
    (section === 'products' && Boolean(selectedProductId));

  const backToDoctors = (
    <div className="mb-3 flex justify-end">
      <button
        type="button"
        onClick={() => handleNavigate('doctors')}
        className="cf-back-btn"
      >
        <ArrowLeft weight="bold" className="cf-back-arrow h-4 w-4" />
        Back to Doctors
      </button>
    </div>
  );

  return (
    <AppShell
      activeSection={section}
      onNavigate={handleNavigate}
      onPreloadSection={preloadSection}
      hideMobileBottomNav={hideMobileBottomNav}
    >
      <div key={section} className="cf-page-in">
        <Suspense fallback={<ScreenFallback />}>
          {section === 'doctors' && (
            <DoctorsScreen
              selectedDoctorId={selectedDoctorId}
              onSelectDoctorId={setSelectedDoctorId}
              onOpenProduct={handleOpenProduct}
              onNavigateToSection={(s) => handleNavigate(s)}
            />
          )}
          {section === 'pharmacies' && (
            <>
              {backToDoctors}
              <PharmaciesScreen onOpenDoctor={handleOpenDoctor} />
            </>
          )}
          {section === 'hospitals' && (
            <>
              {backToDoctors}
              <HospitalsScreen onOpenDoctor={handleOpenDoctor} />
            </>
          )}
          {section === 'camps' && (
            <>
              {backToDoctors}
              <CampsScreen onOpenDoctor={handleOpenDoctor} />
            </>
          )}
          {section === 'products' && (
            <ProductsScreen
              selectedProductId={selectedProductId}
              onSelectProductId={setSelectedProductId}
              onOpenDoctor={handleOpenDoctor}
            />
          )}
          {section === 'visits' && <VisitsScreen onOpenDoctor={handleOpenDoctor} />}
          {section === 'reports' && <DailyReportsScreen onOpenDoctor={handleOpenDoctor} />}
        </Suspense>
      </div>
      <SwipeBackIndicator />
    </AppShell>
  );
};

export default function App() {
  useEffect(() => {
    let active = true;
    let stopPersistence: (() => void) | null = null;

    void hydrateQueryCache(queryClient).finally(() => {
      if (!active) return;
      stopPersistence = startQueryCachePersistence(queryClient);
    });

    return () => {
      active = false;
      stopPersistence?.();
    };
  }, []);

  return (
    <IconContext.Provider value={{ weight: 'regular' }}>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AuthProvider>
              <BootSnapshotSync />
              <WorkspaceApp />
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </IconContext.Provider>
  );
}
