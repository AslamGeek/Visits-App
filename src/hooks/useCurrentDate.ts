import { useEffect, useState } from 'react';
import { getMonthKey, toLocalDateKey } from '../lib/reports/dailyReport';

function msUntilNextLocalMidnight(now: Date): number {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1_000, nextMidnight.getTime() - now.getTime());
}

/**
 * Tracks the current local date key (YYYY-MM-DD) and month key (YYYY-MM),
 * automatically rolling over at local midnight and whenever the app regains focus
 * or resumes from background (critical for 1st-of-month resets on PWAs).
 */
export function useCurrentDate(): { todayKey: string; currentMonthKey: string } {
  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey(new Date()));

  useEffect(() => {
    let midnightTimer: number | null = null;

    const refresh = () => {
      const next = toLocalDateKey(new Date());
      setTodayKey((prev) => (prev === next ? prev : next));
    };

    const scheduleMidnightTick = () => {
      if (midnightTimer !== null) {
        window.clearTimeout(midnightTimer);
      }
      midnightTimer = window.setTimeout(() => {
        refresh();
        scheduleMidnightTick();
      }, msUntilNextLocalMidnight(new Date()));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refresh();
        scheduleMidnightTick();
      }
    };

    scheduleMidnightTick();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (midnightTimer !== null) {
        window.clearTimeout(midnightTimer);
      }
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return {
    todayKey,
    currentMonthKey: getMonthKey(todayKey),
  };
}
