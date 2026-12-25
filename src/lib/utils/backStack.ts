import { useEffect, useRef } from 'react';

interface StackEntry {
  id: string;
  onBack: () => void;
}

const stack: StackEntry[] = [];
let listenerAttached = false;
let silentPopCount = 0;
let pendingProgrammaticPop = 0;
let popScheduled = false;
let nextId = 1;

function handlePopState() {
  if (silentPopCount > 0) {
    silentPopCount -= 1;
    return;
  }

  const top = stack.pop();
  if (!top) return;

  top.onBack();
}

function scheduleProgrammaticPop() {
  if (popScheduled) return;
  popScheduled = true;
  queueMicrotask(() => {
    popScheduled = false;
    const count = pendingProgrammaticPop;
    pendingProgrammaticPop = 0;
    if (count > 0) {
      silentPopCount += 1;
      window.history.go(-count);
    }
  });
}

function ensurePopStateListener() {
  if (listenerAttached || typeof window === 'undefined') return;
  listenerAttached = true;
  window.addEventListener('popstate', handlePopState);
}

/**
 * Registers an active modal, sheet, or sub-view with the browser history stack
 * so the mobile Back button / swipe-back gesture closes the topmost layer first
 * instead of exiting the web app.
 */
export function useBackButtonHandler(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;

    ensurePopStateListener();

    const id = `cf-overlay-${nextId++}`;
    const entry: StackEntry = {
      id,
      onBack: () => onBackRef.current(),
    };

    stack.push(entry);
    const nextState = {
      ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
      __cfOverlay: id,
    };
    if (pendingProgrammaticPop > 0) {
      pendingProgrammaticPop -= 1;
      window.history.replaceState(nextState, '');
    } else {
      window.history.pushState(nextState, '');
    }

    return () => {
      const idx = stack.findIndex((item) => item.id === id);
      if (idx === -1) {
        // Already popped by a real browser Back gesture
        return;
      }

      const isTop = idx === stack.length - 1;
      stack.splice(idx, 1);

      if (isTop) {
        pendingProgrammaticPop += 1;
        scheduleProgrammaticPop();
      }
    };
  }, [active]);
}
