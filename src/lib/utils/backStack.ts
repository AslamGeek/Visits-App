import { useEffect, useRef } from 'react';

/**
 * Priority levels prevent React effect mount-order races when jumping
 * directly between layers (e.g. Doctor profile -> Product profile on another tab):
 *  - 1: non-root tab returning to Doctors
 *  - 2: detail profile (Doctor / Product) returning to its list
 *  - 3: overlay (Modal / Sheet / ConfirmDialog)
 */
export type BackPriority = 1 | 2 | 3;

interface StackEntry {
  id: string;
  priority: BackPriority;
  onBack: () => void;
}

export type ExitEvent = { kind: 'prompt' } | { kind: 'blocked-exit' } | { kind: 'clear' };

const EXIT_ARM_WINDOW_MS = 2200;

const stack: StackEntry[] = [];
const exitListeners = new Set<(event: ExitEvent) => void>();
let listenerAttached = false;
let silentPopCount = 0;
let pendingProgrammaticPop = 0;
let popScheduled = false;
let nextId = 1;

let exitGuardEnabled = false;
let exitGuardPushed = false;
let exitGuardArmed = false;
let exitGuardTimer: number | null = null;
let exitAttemptPopPending = false;
let exitFallbackTimer: number | null = null;

function isEmbeddedFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function emitExitEvent(event: ExitEvent) {
  exitListeners.forEach((listener) => listener(event));
}

function disarmExit(notifyClear = false) {
  if (exitGuardTimer !== null) {
    window.clearTimeout(exitGuardTimer);
    exitGuardTimer = null;
  }
  const wasArmed = exitGuardArmed;
  exitGuardArmed = false;
  if (notifyClear && wasArmed) {
    emitExitEvent({ kind: 'clear' });
  }
}

function armExit() {
  disarmExit(false);
  exitGuardArmed = true;
  emitExitEvent({ kind: 'prompt' });
  exitGuardTimer = window.setTimeout(() => {
    exitGuardTimer = null;
    exitGuardArmed = false;
    emitExitEvent({ kind: 'clear' });
  }, EXIT_ARM_WINDOW_MS);
}

function clearExitFallbackTimer() {
  if (exitFallbackTimer !== null) {
    window.clearTimeout(exitFallbackTimer);
    exitFallbackTimer = null;
  }
}

function ensureGuardHistoryEntry() {
  if (!exitGuardEnabled || exitGuardPushed || stack.length > 0 || typeof window === 'undefined') {
    return;
  }
  const currentState =
    window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
  if ((currentState as { __cfExitGuard?: boolean }).__cfExitGuard) {
    if (pendingProgrammaticPop > 0) {
      pendingProgrammaticPop -= 1;
    }
    exitGuardPushed = true;
    return;
  }
  window.history.replaceState({ ...currentState, __cfExitBase: true }, '');
  window.history.pushState({ ...currentState, __cfExitGuard: true }, '');
  exitGuardPushed = true;
}

function performAppExit(fromPopState: boolean) {
  disarmExit(true);
  clearExitFallbackTimer();

  if (isEmbeddedFrame()) {
    if (fromPopState) {
      exitGuardPushed = false;
      ensureGuardHistoryEntry();
    }
    emitExitEvent({ kind: 'blocked-exit' });
    return;
  }

  const hadGuard = exitGuardPushed;
  exitGuardPushed = false;
  exitAttemptPopPending = true;
  silentPopCount += 1;

  if (fromPopState) {
    window.history.back();
  } else {
    window.history.go(hadGuard ? -2 : -1);
  }

  // Fallback for installed standalone PWAs / fresh browser tabs with no prior history
  window.setTimeout(() => {
    if (!document.hidden) {
      try {
        window.close();
      } catch {
        // Browsers may block closing tabs not opened by script
      }
    }
  }, 120);

  exitFallbackTimer = window.setTimeout(() => {
    exitFallbackTimer = null;
    if (exitAttemptPopPending) {
      exitAttemptPopPending = false;
      silentPopCount = Math.max(0, silentPopCount - 1);
    }
    if (!document.hidden && exitGuardEnabled && stack.length === 0) {
      ensureGuardHistoryEntry();
      emitExitEvent({ kind: 'blocked-exit' });
    }
  }, 450);
}

function popHighestPriorityEntry(): StackEntry | undefined {
  if (stack.length === 0) return undefined;
  let bestIdx = stack.length - 1;
  let bestPriority = stack[bestIdx].priority;
  for (let i = stack.length - 2; i >= 0; i--) {
    if (stack[i].priority > bestPriority) {
      bestPriority = stack[i].priority;
      bestIdx = i;
    }
  }
  const [entry] = stack.splice(bestIdx, 1);
  return entry;
}

function handlePopState() {
  if (silentPopCount > 0) {
    silentPopCount -= 1;
    if (exitAttemptPopPending) {
      exitAttemptPopPending = false;
    }
    return;
  }

  const top = popHighestPriorityEntry();
  if (top) {
    disarmExit(true);
    top.onBack();
    return;
  }

  if (!exitGuardEnabled) return;

  exitGuardPushed = false;
  if (exitGuardArmed) {
    performAppExit(true);
    return;
  }

  ensureGuardHistoryEntry();
  armExit();
}

function handlePageShow() {
  if (exitGuardEnabled && stack.length === 0) {
    exitGuardPushed = Boolean(
      window.history.state &&
        typeof window.history.state === 'object' &&
        (window.history.state as { __cfExitGuard?: boolean }).__cfExitGuard
    );
    ensureGuardHistoryEntry();
  }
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
  window.addEventListener('pageshow', handlePageShow);
}

export function canGoBackInStack(): boolean {
  return stack.length > 0;
}

export function canHandleBackOrExit(): boolean {
  return stack.length > 0 || exitGuardEnabled;
}

export function isExitArmed(): boolean {
  return exitGuardArmed;
}

export function subscribeExitEvents(listener: (event: ExitEvent) => void): () => void {
  exitListeners.add(listener);
  return () => {
    exitListeners.delete(listener);
  };
}

/**
 * Triggers the same back action as the hardware Back button / browser Back gesture,
 * popping the highest-priority registered layer and syncing browser history.
 * At the root Doctors tab, the first back arms exit; a second back within 2.2s exits
 * the web app without logging out.
 */
export function triggerBackStep(): 'back' | 'exit-prompt' | 'exit' | 'none' {
  if (typeof window === 'undefined') return 'none';
  if (stack.length > 0) {
    const entry = popHighestPriorityEntry();
    if (!entry) return 'none';

    disarmExit(true);
    pendingProgrammaticPop += 1;
    scheduleProgrammaticPop();
    entry.onBack();
    return 'back';
  }

  if (!exitGuardEnabled) return 'none';

  if (exitGuardArmed) {
    performAppExit(false);
    return 'exit';
  }

  armExit();
  return 'exit-prompt';
}

/**
 * Keeps a single sentinel history entry at the root workspace screen so double-swipe
 * back / double Back button exits the web app instead of leaving immediately on one swipe.
 * Does not log the user out.
 */
export function useExitGuard(active: boolean) {
  useEffect(() => {
    if (!active || typeof window === 'undefined') return;

    ensurePopStateListener();
    exitGuardEnabled = true;
    ensureGuardHistoryEntry();

    return () => {
      exitGuardEnabled = false;
      disarmExit(true);
      clearExitFallbackTimer();
      exitAttemptPopPending = false;
      if (exitGuardPushed) {
        exitGuardPushed = false;
        pendingProgrammaticPop += 1;
        scheduleProgrammaticPop();
      }
    };
  }, [active]);
}

/**
 * Registers an active modal, sheet, profile, or secondary tab with the browser
 * history stack so mobile Back buttons and swipe-back gestures unwind layers
 * cleanly all the way back to the Doctors tab.
 */
export function useBackButtonHandler(
  active: boolean,
  onBack: () => void,
  priority: BackPriority = 2
) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;

    ensurePopStateListener();
    disarmExit(true);

    const id = `cf-overlay-${nextId++}`;
    const entry: StackEntry = {
      id,
      priority,
      onBack: () => onBackRef.current(),
    };

    stack.push(entry);
    const nextState = {
      ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
      __cfOverlay: id,
    };
    delete (nextState as { __cfExitGuard?: boolean }).__cfExitGuard;
    delete (nextState as { __cfExitBase?: boolean }).__cfExitBase;
    if (pendingProgrammaticPop > 0) {
      pendingProgrammaticPop -= 1;
      window.history.replaceState(nextState, '');
    } else {
      window.history.pushState(nextState, '');
    }

    return () => {
      const idx = stack.findIndex((item) => item.id === id);
      if (idx === -1) {
        // Already popped by a real browser Back gesture or triggerBackStep()
        return;
      }

      stack.splice(idx, 1);
      pendingProgrammaticPop += 1;
      scheduleProgrammaticPop();
    };
  }, [active, priority]);
}
