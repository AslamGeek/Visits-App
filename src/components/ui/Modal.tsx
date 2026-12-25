import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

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

  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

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

  if (!rendered || typeof document === 'undefined') return null;

  return createPortal(
    <div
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
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 [touch-action:pan-y] md:px-6 md:py-5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-5 py-3 pb-safe md:px-6 md:py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
