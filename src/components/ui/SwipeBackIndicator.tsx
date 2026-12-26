import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from '@phosphor-icons/react';
import {
  canHandleBackOrExit,
  subscribeExitEvents,
  triggerBackStep,
} from '../../lib/utils/backStack';

const EDGE_ZONE_PX = 36;
const AXIS_LOCK_DEADZONE_PX = 10;
const MIN_COMMIT_PX = 68;
const MAX_COMMIT_PX = 110;
const FLICK_VELOCITY_PX_MS = 0.45;
const FLICK_MIN_PX = 44;

function isInteractiveTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-no-swipe-back]')) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return false;
}

function isInsideHorizontalScroller(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  let el: Element | null = target;
  while (el && el !== document.body) {
    if (el.scrollWidth > el.clientWidth + 4) {
      const style = window.getComputedStyle(el);
      const ox = style.overflowX;
      if (ox === 'auto' || ox === 'scroll') {
        // Allow rightward swipe-back only if the scroller is already at its leftmost edge
        if (el.scrollLeft > 2) return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Global native-feeling predictive swipe-back gesture recognizer for touch devices.
 * Rightward swipes from anywhere on screen unwind modals -> profiles -> tabs all the
 * way back to the Doctors tab. At the Doctors tab, a double swipe exits the web app
 * (without logging out).
 */
export const SwipeBackIndicator: React.FC = () => {
  const pillRef = useRef<HTMLDivElement>(null);
  const [exitHint, setExitHint] = useState<string | null>(null);

  useEffect(() => {
    let hintTimer: number | null = null;
    const clearHintTimer = () => {
      if (hintTimer !== null) {
        window.clearTimeout(hintTimer);
        hintTimer = null;
      }
    };

    const unsubscribe = subscribeExitEvents((event) => {
      clearHintTimer();
      if (event.kind === 'prompt') {
        setExitHint('Swipe back again to exit');
      } else if (event.kind === 'blocked-exit') {
        setExitHint('Close this tab to exit');
        hintTimer = window.setTimeout(() => {
          hintTimer = null;
          setExitHint(null);
        }, 2200);
      } else {
        setExitHint(null);
      }
    });

    return () => {
      clearHintTimer();
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let tracking = false;
    let lockedAxis: 'x' | 'y' | null = null;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let lastX = 0;
    let readyToCommit = false;

    const getCommitDistance = () =>
      Math.min(MAX_COMMIT_PX, Math.max(MIN_COMMIT_PX, window.innerWidth * 0.22));

    const applyPill = (dx: number, committed: boolean, animate: boolean) => {
      const el = pillRef.current;
      if (!el) return;
      const commitDist = getCommitDistance();
      const progress = Math.max(0, Math.min(1, dx / commitDist));
      const translateX = -48 + progress * 68; // -48px hidden -> +20px ready
      const scale = committed ? 1.08 : 0.78 + progress * 0.22;
      const opacity = progress <= 0.02 ? 0 : Math.min(1, progress * 1.35);

      el.style.transition = animate
        ? 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease, background-color 140ms ease, border-color 140ms ease, color 140ms ease'
        : 'background-color 140ms ease, border-color 140ms ease, color 140ms ease';
      el.style.transform = `translate3d(${translateX}px, -50%, 0) scale(${scale})`;
      el.style.opacity = `${opacity}`;

      if (committed) {
        el.dataset.ready = 'true';
      } else {
        delete el.dataset.ready;
      }
    };

    const resetPill = () => {
      applyPill(0, false, true);
    };

    const onTouchStart = (e: TouchEvent) => {
      tracking = false;
      lockedAxis = null;
      readyToCommit = false;

      if (e.touches.length !== 1) return;
      if (!canHandleBackOrExit()) return;
      if (isInteractiveTextTarget(e.target)) return;

      const touch = e.touches[0];
      const isEdgeStart = touch.clientX <= EDGE_ZONE_PX;
      if (!isEdgeStart && isInsideHorizontalScroller(e.target)) return;

      tracking = true;
      startX = touch.clientX;
      startY = touch.clientY;
      lastX = touch.clientX;
      startTime = performance.now();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      lastX = touch.clientX;

      if (lockedAxis === null) {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < AXIS_LOCK_DEADZONE_PX && absY < AXIS_LOCK_DEADZONE_PX) return;

        if (dx > 0 && absX > absY * 1.35) {
          lockedAxis = 'x';
        } else {
          lockedAxis = 'y';
          tracking = false;
          return;
        }
      }

      if (lockedAxis !== 'x') return;

      const commitDist = getCommitDistance();
      const clampedDx = Math.max(0, dx);
      readyToCommit = clampedDx >= commitDist;
      applyPill(clampedDx, readyToCommit, false);
    };

    const onTouchEnd = () => {
      if (!tracking) return;
      const wasHorizontal = lockedAxis === 'x';
      const dx = lastX - startX;
      const elapsed = Math.max(1, performance.now() - startTime);
      const velocity = dx / elapsed;
      const shouldCommit =
        wasHorizontal &&
        (readyToCommit || (dx >= FLICK_MIN_PX && velocity >= FLICK_VELOCITY_PX_MS));

      tracking = false;
      lockedAxis = null;
      readyToCommit = false;

      resetPill();

      if (shouldCommit) {
        const outcome = triggerBackStep();
        try {
          if (outcome === 'exit') {
            navigator.vibrate?.([12, 35, 18]);
          } else if (outcome !== 'none') {
            navigator.vibrate?.(10);
          }
        } catch {
          // Vibration API is optional
        }
      }
    };

    const onTouchCancel = () => {
      if (!tracking) return;
      tracking = false;
      lockedAxis = null;
      readyToCommit = false;
      resetPill();
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  return (
    <>
      <div
        ref={pillRef}
        aria-hidden="true"
        style={{
          transform: 'translate3d(-48px, -50%, 0) scale(0.78)',
          opacity: 0,
        }}
        className="pointer-events-none fixed left-0 top-1/2 z-[100] flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-lg data-[ready=true]:border-blue-700 data-[ready=true]:bg-blue-700 data-[ready=true]:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <ArrowLeft className="h-5 w-5" />
      </div>
      {exitHint && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-[84px] left-1/2 z-[100] -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/92 px-4 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-sm dark:bg-slate-100 dark:text-slate-900 md:bottom-6"
        >
          {exitHint}
        </div>
      )}
    </>
  );
};
