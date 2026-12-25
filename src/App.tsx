import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AppSection } from './types/crm';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import { AuthScreen } from './components/auth/AuthScreen';
import { AppShell } from './components/layout/AppShell';
import { DoctorsScreen } from './components/doctors/DoctorsScreen';
import { PharmaciesScreen } from './components/entities/PharmaciesScreen';
import { HospitalsScreen } from './components/entities/HospitalsScreen';
import { ProductsScreen } from './components/entities/ProductsScreen';
import { CampsScreen } from './components/entities/CampsScreen';
import { VisitsScreen } from './components/visits/VisitsScreen';
import { ImportScreen } from './components/import/ImportScreen';
import { SetupSyncScreen } from './components/setup/SetupSyncScreen';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const WorkspaceApp: React.FC = () => {
  const { user, isLoading, needsWorkspaceSetup } = useAuth();
  const [section, setSection] = useState<AppSection>('doctors');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);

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
    setSelectedDoctorId(doctorId);
    setSection('doctors');
  };

  const handleNavigate = (next: AppSection) => {
    setSection(next);
    if (next !== 'doctors') {
      setSelectedDoctorId(null);
    }
  };

  return (
    <AppShell activeSection={section} onNavigate={handleNavigate}>
      {section === 'doctors' && (
        <DoctorsScreen
          selectedDoctorId={selectedDoctorId}
          onSelectDoctorId={setSelectedDoctorId}
          onNavigateToSection={(s) => handleNavigate(s)}
        />
      )}
      {section === 'pharmacies' && <PharmaciesScreen onOpenDoctor={handleOpenDoctor} />}
      {section === 'hospitals' && <HospitalsScreen onOpenDoctor={handleOpenDoctor} />}
      {section === 'products' && <ProductsScreen onOpenDoctor={handleOpenDoctor} />}
      {section === 'camps' && <CampsScreen onOpenDoctor={handleOpenDoctor} />}
      {section === 'visits' && <VisitsScreen onOpenDoctor={handleOpenDoctor} />}
      {section === 'import' && <ImportScreen />}
      {section === 'setup' && <SetupSyncScreen />}
    </AppShell>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <WorkspaceApp />
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
