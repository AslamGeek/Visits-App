import React, { useEffect, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';

/**
 * Razor-thin, non-blocking progress line along the top edge whenever cached
 * screens refresh data in the background. Delayed slightly so instant cache
 * reads never flicker.
 */
export const TopRefreshBar: React.FC = () => {
  const fetchingCount = useIsFetching();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (fetchingCount > 0) {
      const showTimer = window.setTimeout(() => setVisible(true), 150);
      return () => window.clearTimeout(showTimer);
    }

    const hideTimer = window.setTimeout(() => setVisible(false), 180);
    return () => window.clearTimeout(hideTimer);
  }, [fetchingCount]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[2.5px] overflow-hidden bg-blue-600/15 print:hidden"
    >
      <div className="cf-refresh-bar h-full w-2/5 rounded-full bg-blue-600 dark:bg-blue-400" />
    </div>
  );
};
