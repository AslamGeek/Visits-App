import React from 'react';
import { ArrowsClockwise, WifiSlash } from '@phosphor-icons/react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useAuth } from '../../context/AuthContext';
import { useToast } from './Toast';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { pendingSyncCount, mode, runManualSync } = useAuth();
  const { showToast } = useToast();
  const [syncing, setSyncing] = React.useState(false);

  if (isOnline && pendingSyncCount === 0) return null;

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await runManualSync();
      showToast(`Synced ${res.synced} change${res.synced === 1 ? '' : 's'}`, {
        description: res.remaining > 0 ? `${res.remaining} pending item(s) could not sync yet.` : undefined,
        variant: res.failed > 0 ? 'info' : 'success',
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      role="status"
      className="cf-banner-in flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 md:px-6"
    >
      <div className="flex items-center gap-2 font-medium">
        <WifiSlash weight="duotone" className="h-4 w-4 shrink-0 text-amber-700" />
        {!isOnline ? (
          <span>
            Offline mode — showing cached records
            {pendingSyncCount > 0 ? ` · ${pendingSyncCount} queued` : ''}.
          </span>
        ) : (
          <span>{pendingSyncCount} offline change{pendingSyncCount === 1 ? '' : 's'} waiting to sync.</span>
        )}
      </div>
      {isOnline && mode === 'supabase' && pendingSyncCount > 0 && (
        <button
          type="button"
          onClick={() => void handleSync()}
          disabled={syncing}
          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap"
        >
          <ArrowsClockwise weight="bold" className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Sync now'}
        </button>
      )}
    </div>
  );
};
