import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import { useBackButtonHandler } from '../../lib/utils/backStack';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const SIZE_CLASSES = {
  sm: 'md:max-w-md',
  md: 'md:max-w-xl',
  lg: 'md:max-w-2xl',
  xl: 'md:max-w-4xl',
};

const EXIT_DURATION_MS = 160;

let activeModalLocks = 0;

function syncDocumentScrollLock() {
  if (typeof document === 'undefined') return;
  if (activeModalLocks > 0) {
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  }
}

let resumeListenerAttached = false;
function ensureResumeUnlockListener() {
  if (resumeListenerAttached || typeof window === 'undefined') return;
  resumeListenerAttached = true;

  const healIfUnlocked = () => {
    if (document.visibilityState === 'visible' && activeModalLocks <= 0) {
      activeModalLocks = 0;
      syncDocumentScrollLock();
    }
  };

  window.addEventListener('pageshow', healIfUnlocked);
  window.addEventListener('focus', healIfUnlocked);
  document.addEventListener('visibilitychange', healIfUnlocked);
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  footer,
  children,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const scrollBodyRef = useRef<HTMLDivElement>(null);

  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [viewportBox, setViewportBox] = useState<{ top: number; height: number } | null>(null);

  useBackButtonHandler(open, () => onCloseRef.current(), 3);

  useEffect(() => {
    ensureResumeUnlockListener();
  }, []);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }

    if (!rendered) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, EXIT_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  // Keep scroll lock strictly tied to `open` so scrolling unlocks immediately on close
  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);

    activeModalLocks += 1;
    syncDocumentScrollLock();

    return () => {
      document.removeEventListener('keydown', onKey);
      activeModalLocks = Math.max(0, activeModalLocks - 1);
      syncDocumentScrollLock();
    };
  }, [open]);

  // Auto-scroll focused form controls above the mobile keyboard (leaving room for dropdown suggestions)
  useEffect(() => {
    if (!open || !rendered) return;
    const body = scrollBodyRef.current;
    if (!body) return;

    let timer: number | null = null;
    let orientTimer: number | null = null;
    const getViewportHeight = () => window.visualViewport?.height ?? window.innerHeight;
    let baselineHeight = getViewportHeight();

    const updateKeyboardState = () => {
      const vv = window.visualViewport;
      const current = vv?.height ?? window.innerHeight;
      if (current > baselineHeight) {
        baselineHeight = current;
      }
      const isMobile = window.innerWidth < 768;
      const isOpen = isMobile && baselineHeight - current > 120;
      setKeyboardOpen(isOpen);
      if (isOpen && vv) {
        setViewportBox({ top: Math.max(0, vv.offsetTop), height: Math.max(200, vv.height) });
      } else {
        setViewportBox(null);
      }
    };

    const handleOrientationChange = () => {
      if (orientTimer !== null) window.clearTimeout(orientTimer);
      orientTimer = window.setTimeout(() => {
        orientTimer = null;
        baselineHeight = getViewportHeight();
        updateKeyboardState();
      }, 200);
    };

    const ensureFocusedVisible = () => {
      const active = document.activeElement as HTMLElement | null;
      if (!active || !body.contains(active)) return;
      if (!/^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName)) return;

      const bodyRect = body.getBoundingClientRect();
      const elRect = active.getBoundingClientRect();
      const vv = window.visualViewport;
      const visibleBottom = Math.min(bodyRect.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight);
      const isMultiSelect = active.dataset.multiselectInput === 'true';
      const topClearance = isMultiSelect ? 12 : 16;

      // For search pickers with inline results below, align the input near the top so results stay above the keyboard
      if (isMultiSelect && window.innerWidth < 768) {
        const deltaTop = elRect.top - (bodyRect.top + topClearance);
        if (Math.abs(deltaTop) > 6) {
          body.scrollBy({ top: deltaTop, behavior: 'smooth' });
        }
        return;
      }

      const bottomClearance = isMultiSelect ? 140 : 28;
      if (elRect.bottom + bottomClearance > visibleBottom) {
        const needed = elRect.bottom + bottomClearance - visibleBottom;
        const maxSafeScroll = Math.max(0, elRect.top - bodyRect.top - topClearance);
        const delta = Math.min(needed, maxSafeScroll);
        if (delta > 4) {
          body.scrollBy({ top: delta, behavior: 'smooth' });
        }
      } else if (elRect.top - topClearance < bodyRect.top) {
        body.scrollBy({ top: elRect.top - topClearance - bodyRect.top, behavior: 'smooth' });
      }
    };

    const scheduleCheck = (delay = 140) => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(ensureFocusedVisible, delay);
    };

    const handleFocusIn = () => scheduleCheck(160);
    const handleViewportResize = () => {
      updateKeyboardState();
      scheduleCheck(60);
    };

    updateKeyboardState();
    body.addEventListener('focusin', handleFocusIn);
    window.visualViewport?.addEventListener('resize', handleViewportResize);
    window.visualViewport?.addEventListener('scroll', handleViewportResize);
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      if (orientTimer !== null) window.clearTimeout(orientTimer);
      setKeyboardOpen(false);
      setViewportBox(null);
      body.removeEventListener('focusin', handleFocusIn);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
      window.visualViewport?.removeEventListener('scroll', handleViewportResize);
      window.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, [open, rendered]);

  if (!rendered || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={
        viewportBox
          ? { top: `${viewportBox.top}px`, height: `${viewportBox.height}px`, bottom: 'auto' }
          : undefined
      }
      className={`fixed inset-0 z-[60] flex items-end justify-center overflow-hidden overscroll-contain bg-slate-900/40 backdrop-blur-[2px] md:items-center md:p-6 ${
        closing ? 'pointer-events-none cf-backdrop-out' : 'cf-backdrop-in'
      }`}
      onClick={(e) => {
        if (!closing && e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={
          viewportBox
            ? { maxHeight: `${Math.max(200, viewportBox.height - 8)}px` }
            : undefined
        }
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl md:max-h-[88dvh] md:rounded-2xl ${
          SIZE_CLASSES[size]
        } ${closing ? 'cf-sheet-out' : 'cf-sheet-in'}`}
      >
        <div className="flex justify-center pt-2.5 md:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-slate-300" />
        </div>
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-3.5 md:px-6 md:py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-slate-900 md:text-lg">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Close dialog"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-[background-color,color,transform] duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div
          ref={scrollBodyRef}
          className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 [touch-action:pan-y] md:px-6 md:py-5"
        >
          {children}
        </div>
        {footer && (
          <div
            className={`items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-5 py-3 pb-safe md:flex md:px-6 md:py-3.5 ${
              keyboardOpen ? 'hidden' : 'flex'
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
