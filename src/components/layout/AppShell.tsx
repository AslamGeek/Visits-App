import React, { useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ClipboardList,
  LogOut,
  MoreHorizontal,
  Package,
  Stethoscope,
} from 'lucide-react';
import type { AppSection } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { OfflineBanner } from '../ui/OfflineBanner';
import { TopRefreshBar } from '../ui/TopRefreshBar';
import { ThemeToggle } from '../ui/ThemeToggle';
import { Modal } from '../ui/Modal';

interface AppShellProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  hideMobileBottomNav?: boolean;
  children: React.ReactNode;
}

const PRIMARY_NAV: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'doctors', label: 'Doctors', icon: Stethoscope },
  { id: 'visits', label: 'Visits', icon: ClipboardList },
  { id: 'reports', label: 'Daily Reports', icon: BarChart3 },
  { id: 'products', label: 'Products', icon: Package },
];

const MOBILE_BOTTOM_TABS: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'doctors', label: 'Doctors', icon: Stethoscope },
  { id: 'visits', label: 'Visits', icon: ClipboardList },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'products', label: 'Products', icon: Package },
];

const DOCTOR_SUBSECTIONS: AppSection[] = ['doctors', 'pharmacies', 'hospitals', 'camps'];

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onNavigate,
  hideMobileBottomNav = false,
  children,
}) => {
  const { user, activeOrg, organizations, switchOrganization, signOut, mode } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);

  const isNavActive = (id: AppSection) =>
    id === 'doctors' ? DOCTOR_SUBSECTIONS.includes(activeSection) : activeSection === id;

  return (
    <div className="flex min-h-screen bg-[#F7F9FC]">
      <TopRefreshBar />
      {/* Desktop compact sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex print:hidden">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-100 px-5">
          <img src="/icon.svg" alt="" className="h-7 w-7 rounded-lg" />
          <span className="font-display text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            CuraField
          </span>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
          <div className="space-y-0.5">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98] whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 transition-transform duration-150 ${active ? 'scale-105 text-blue-700' : 'text-slate-500'}`} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="space-y-2 border-t border-slate-100 p-3">
          <ThemeToggle variant="row" />

          {organizations.length > 1 ? (
            <div className="relative">
              <select
                aria-label="Switch workspace"
                value={activeOrg?.id ?? ''}
                onChange={(e) => switchOrganization(e.target.value)}
                className="h-9 w-full appearance-none rounded-lg border border-slate-200 bg-slate-50 pl-3 pr-7 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>{org.name}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-2.5 h-4 w-4 text-slate-400" />
            </div>
          ) : activeOrg ? (
            <div className="px-2 py-1">
              <p className="truncate text-xs font-medium text-slate-800">{activeOrg.name}</p>
              <p className="truncate text-[11px] text-slate-500">
                {mode === 'supabase' ? 'Supabase connected' : 'Local preview data'}
              </p>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-800">{user?.full_name || user?.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main viewport column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Bar (52px) — scrolls away when browsing */}
        <header className="relative z-30 flex h-[52px] items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md md:hidden print:hidden">
          <button
            type="button"
            onClick={() => onNavigate('doctors')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <img src="/icon.svg" alt="" className="h-7 w-7 rounded-lg" />
            <span className="font-display text-base font-semibold tracking-tight text-slate-900">
              CuraField
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              {mode === 'supabase' ? 'Synced' : 'Preview'}
            </span>
            <ThemeToggle variant="icon" />
          </div>
        </header>

        <OfflineBanner />

        <main
          className={`mx-auto w-full max-w-6xl flex-1 px-3 pt-2.5 md:px-8 md:py-5 md:pb-8 ${
            hideMobileBottomNav ? 'pb-6' : 'pb-[76px]'
          }`}
        >
          {children}
        </main>

        {/* Compact Mobile Bottom Navigation (hidden inside doctor profiles for more reading space) */}
        {!hideMobileBottomNav && (
          <nav
            aria-label="Mobile navigation"
            className="fixed inset-x-0 bottom-0 z-40 grid h-[60px] grid-cols-5 items-center border-t border-slate-200 bg-white/95 pb-safe backdrop-blur-md md:hidden print:hidden"
          >
            {MOBILE_BOTTOM_TABS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-[color,transform] duration-150 active:scale-92 ${
                    active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="cf-pill-in absolute top-0 h-[2.5px] w-7 rounded-b-full bg-blue-700"
                    />
                  )}
                  <Icon className={`h-5 w-5 transition-transform duration-150 ${active ? '-translate-y-px scale-105' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-500 transition-[color,transform] duration-150 hover:text-slate-900 active:scale-92"
            >
              <MoreHorizontal className="h-5 w-5" />
              <span>More</span>
            </button>
          </nav>
        )}

        {/* Mobile More Menu Bottom Sheet */}
        <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More" size="sm">
          <div className="space-y-2">
            <ThemeToggle variant="row" />
            <div className="flex items-center justify-between border-t border-slate-100 px-3 pt-3 text-xs text-slate-500">
              <span className="truncate">{activeOrg?.name} · {mode === 'supabase' ? 'Supabase' : 'Preview'}</span>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void signOut();
                }}
                className="inline-flex items-center gap-1 font-medium text-rose-700 hover:text-rose-800 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </Modal>
      </div>
    </div>
  );
};
