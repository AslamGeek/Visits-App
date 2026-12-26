import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { hydrateQueryCache, startQueryCachePersistence } from './lib/offline/queryCache';
import type { AppSection } from './types/crm';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/ui/Toast';
import { AuthScreen } from './components/auth/AuthScreen';
import { AppShell } from './components/layout/AppShell';
import { DoctorsScreen } from './components/doctors/DoctorsScreen';
import { PharmaciesScreen } from './components/entities/PharmaciesScreen';
import { HospitalsScreen } from './components/entities/HospitalsScreen';
import { ProductsScreen } from './components/entities/ProductsScreen';
import { CampsScreen } from './components/entities/CampsScreen';
import { VisitsScreen } from './components/visits/VisitsScreen';
import { ArrowLeft, IconContext } from '@phosphor-icons/react';
import { DailyReportsScreen } from './components/reports/DailyReportsScreen';
import { useBackButtonHandler, useExitGuard } from './lib/utils/backStack';
import { SwipeBackIndicator } from './components/ui/SwipeBackIndicator';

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

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC]">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <img src="/icon.svg" alt="" className="h-7 w-7 rounded-lg" />
          Loading CuraField...
        </div>
      </div>
    );
  }

  if (!user || needsWorkspaceSetup) {
    return <AuthScreen />;
  }

  const handleOpenDoctor = (doctorId: string) => {
    setSelectedProductId(null);
    setSelectedDoctorId(doctorId);
    setSection('doctors');
  };

  const handleOpenProduct = (productId: string) => {
    setSelectedDoctorId(null);
    setSelectedProductId(productId);
    setSection('products');
  };

  const handleNavigate = (next: AppSection) => {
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
      hideMobileBottomNav={hideMobileBottomNav}
    >
      <div key={section} className="cf-page-in">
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
      </div>
      <SwipeBackIndicator />
    </AppShell>
  );
};

export default function App() {
  const [cacheReady, setCacheReady] = useState(false);

  useEffect(() => {
    let active = true;
    let stopPersistence: (() => void) | null = null;

    void hydrateQueryCache(queryClient).finally(() => {
      if (!active) return;
      setCacheReady(true);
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
              {cacheReady ? (
                <WorkspaceApp />
              ) : (
                <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC]">
                  <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
                    <img src="/icon.svg" alt="" className="h-7 w-7 rounded-lg" />
                    Loading CuraField...
                  </div>
                </div>
              )}
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </IconContext.Provider>
  );
}
