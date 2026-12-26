import React, { useEffect, useRef, useState } from 'react';
import {
  CaretDown,
  ChartBar,
  ClipboardText,
  Package,
  SignOut,
  Stethoscope,
  type IconProps,
} from '@phosphor-icons/react';
import type { AppSection } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { OfflineBanner } from '../ui/OfflineBanner';
import { ThemeToggle } from '../ui/ThemeToggle';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface AppShellProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  onPreloadSection?: (section: AppSection) => void;
  hideMobileBottomNav?: boolean;
  children: React.ReactNode;
}

const PRIMARY_NAV: { id: AppSection; label: string; icon: React.ComponentType<IconProps> }[] = [
  { id: 'doctors', label: 'Doctors', icon: Stethoscope },
  { id: 'reports', label: 'Daily Reports', icon: ChartBar },
  { id: 'visits', label: 'DCR', icon: ClipboardText },
  { id: 'products', label: 'Products', icon: Package },
];

const MOBILE_BOTTOM_TABS: { id: AppSection; label: string; icon: React.ComponentType<IconProps> }[] = [
  { id: 'doctors', label: 'Doctors', icon: Stethoscope },
  { id: 'reports', label: 'Reports', icon: ChartBar },
  { id: 'visits', label: 'DCR', icon: ClipboardText },
  { id: 'products', label: 'Products', icon: Package },
];

const DOCTOR_SUBSECTIONS: AppSection[] = ['doctors', 'pharmacies', 'hospitals', 'camps'];

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onNavigate,
  onPreloadSection,
  hideMobileBottomNav = false,
  children,
}) => {
  const { user, activeOrg, organizations, switchOrganization, signOut, mode } = useAuth();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [topBarVisible, setTopBarVisible] = useState(false);
  const topBarVisibleRef = useRef(false);
  const lastScrollYRef = useRef(0);
  const suppressRevealUntilRef = useRef(0);

  const setTopBarVisibleGuarded = (next: boolean) => {
    if (topBarVisibleRef.current === next) return;
    topBarVisibleRef.current = next;
    setTopBarVisible(next);
    suppressRevealUntilRef.current = performance.now() + 260;
    if (typeof window !== 'undefined') {
      lastScrollYRef.current = Math.max(0, window.scrollY);
    }
  };

  // Always start with the mobile top bar hidden whenever switching tabs or opening/closing profiles
  useEffect(() => {
    topBarVisibleRef.current = false;
    setTopBarVisible(false);
    suppressRevealUntilRef.current = performance.now() + 260;
    lastScrollYRef.current = typeof window !== 'undefined' ? Math.max(0, window.scrollY) : 0;
  }, [activeSection, hideMobileBottomNav]);

  // Reveal the mobile top bar only when actually at the very top (never mid-page on scroll up)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    let touchStartX = 0;
    let touchStartY = 0;
    let trackingTouch = false;

    lastScrollYRef.current = Math.max(0, window.scrollY);

    const handleScroll = () => {
      if (!mq.matches) return;
      const y = Math.max(0, window.scrollY);
      const delta = y - lastScrollYRef.current;
      if (performance.now() < suppressRevealUntilRef.current) {
        lastScrollYRef.current = y;
        return;
      }
      if (delta < 0 && y <= 4) {
        setTopBarVisibleGuarded(true);
      } else if (delta > 8) {
        setTopBarVisibleGuarded(false);
      }
      if (Math.abs(delta) >= 8 || y <= 4) {
        lastScrollYRef.current = y;
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (!mq.matches || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], input, textarea, select')) {
        trackingTouch = false;
        return;
      }
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      trackingTouch = true;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!mq.matches || !trackingTouch || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      if (Math.abs(dy) < 16 || Math.abs(dy) < Math.abs(dx) * 1.4) return;
      if (dy > 32 && window.scrollY <= 4) {
        setTopBarVisibleGuarded(true);
        trackingTouch = false;
      } else if (dy < -24) {
        setTopBarVisibleGuarded(false);
        trackingTouch = false;
      }
    };

    const handleTouchEnd = () => {
      trackingTouch = false;
    };

    const handleWheel = (e: WheelEvent) => {
      if (!mq.matches) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"]')) return;
      if (e.deltaY < -12 && window.scrollY <= 4) {
        setTopBarVisibleGuarded(true);
      } else if (e.deltaY > 12) {
        setTopBarVisibleGuarded(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('wheel', handleWheel);
    };
  }, []);

  const handleConfirmLogout = async () => {
    setLogoutBusy(true);
    try {
      await signOut();
      setLogoutOpen(false);
    } finally {
      setLogoutBusy(false);
    }
  };

  const isNavActive = (id: AppSection) =>
    id === 'doctors' ? DOCTOR_SUBSECTIONS.includes(activeSection) : activeSection === id;

  return (
    <div className="flex min-h-screen bg-[#F7F9FC]">
      {/* Desktop compact sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex print:hidden">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-100 px-5">
          <img src="/icon.svg" alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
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
                  onPointerEnter={() => onPreloadSection?.(item.id)}
                  onFocus={() => onPreloadSection?.(item.id)}
                  onTouchStart={() => onPreloadSection?.(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98] whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    weight={active ? 'duotone' : 'regular'}
                    className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 ${active ? 'scale-105 text-blue-700' : 'text-slate-500'}`}
                  />
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="space-y-2 border-t border-slate-100 p-3">
          {activeSection === 'products' && <ThemeToggle variant="row" />}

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
              <CaretDown weight="bold" className="pointer-events-none absolute right-2 top-2.5 h-4 w-4 text-slate-400" />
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
            {activeSection === 'products' && (
              <button
                type="button"
                onClick={() => setLogoutOpen(true)}
                aria-label="Log out"
                title="Log out"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-rose-700"
              >
                <SignOut weight="regular" className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main viewport column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Bar (52px) — collapses to 0px by default, expands in-flow on scroll up so it never covers the first row */}
        <div
          className={`sticky top-0 z-30 grid [overflow-anchor:none] transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none md:hidden print:hidden ${
            topBarVisible ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <header
              aria-hidden={!topBarVisible}
              inert={!topBarVisible}
              className={`flex h-[52px] items-center justify-between gap-4 border-b bg-white/95 px-4 backdrop-blur-md transition-[opacity,border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none ${
                topBarVisible
                  ? 'border-slate-200 opacity-100 shadow-xs pointer-events-auto'
                  : 'border-transparent opacity-0 shadow-none pointer-events-none'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setTopBarVisibleGuarded(false);
                  onNavigate('doctors');
                }}
                tabIndex={topBarVisible ? 0 : -1}
                className="flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <img src="/icon.svg" alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
                <span className="font-display text-base font-semibold tracking-tight text-slate-900">
                  CuraField
                </span>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                {activeSection === 'products' && (
                  <>
                    <ThemeToggle variant="icon" tabIndex={topBarVisible ? 0 : -1} />
                    <button
                      type="button"
                      onClick={() => {
                        setTopBarVisibleGuarded(false);
                        setLogoutOpen(true);
                      }}
                      tabIndex={topBarVisible ? 0 : -1}
                      aria-label="Log out"
                      title="Log out"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-rose-700"
                    >
                      <SignOut weight="regular" className="h-[18px] w-[18px]" />
                    </button>
                  </>
                )}
              </div>
            </header>
          </div>
        </div>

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
            className="fixed inset-x-0 bottom-0 z-40 grid h-[60px] grid-cols-4 items-center border-t border-slate-200 bg-white/95 pb-safe backdrop-blur-md md:hidden print:hidden"
          >
            {MOBILE_BOTTOM_TABS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  onPointerEnter={() => onPreloadSection?.(item.id)}
                  onFocus={() => onPreloadSection?.(item.id)}
                  onTouchStart={() => onPreloadSection?.(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-[color,transform] duration-150 active:scale-92 ${
                    active ? 'text-blue-700' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="cf-pill-in absolute top-0 h-[2.5px] w-7 rounded-b-full bg-blue-700"
                    />
                  )}
                  <Icon
                    weight={active ? 'duotone' : 'regular'}
                    className={`h-[21px] w-[21px] transition-transform duration-150 ${active ? '-translate-y-px scale-105' : ''}`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      <ConfirmDialog
        open={logoutOpen}
        onClose={() => {
          if (!logoutBusy) setLogoutOpen(false);
        }}
        onConfirm={() => void handleConfirmLogout()}
        title="Log out of CuraField?"
        description="Are you sure you want to log out? You will need to sign in again to access your territory."
        confirmLabel="Log out"
        isBusy={logoutBusy}
      />
    </div>
  );
};
