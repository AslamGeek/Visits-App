import React, { useState } from 'react';
import { Check, Copy, Database, Download, RefreshCw } from 'lucide-react';
import schemaSql from '../../../supabase/migrations/0001_initial_schema.sql?raw';
import rlsSql from '../../../supabase/migrations/0002_rls_policies.sql?raw';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { PWAInstallButton } from '../ui/PWAInstallButton';

export const SetupSyncScreen: React.FC = () => {
  const { mode, isConfigured, activeOrg, pendingSyncCount, runManualSync } = useAuth();
  const isOnline = useOnlineStatus();
  const { showToast } = useToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('Copied to clipboard');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('Could not copy automatically', { variant: 'error' });
    }
  };

  const downloadSql = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/sql;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await runManualSync();
      showToast(`Synced ${res.synced} queued change${res.synced === 1 ? '' : 's'}`, {
        description: res.remaining > 0 ? `${res.remaining} remaining` : 'All changes up to date.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const envSnippet = `VITE_SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Setup &amp; Sync</h1>
        <p className="mt-0.5 text-xs text-slate-500">
          Supabase connection details, SQL migration scripts, offline queue, and app installation.
        </p>
      </div>

      {/* Status overview */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Database className="h-4 w-4 text-blue-700" />
              {mode === 'supabase' ? 'Connected to Supabase PostgreSQL' : 'Running in Local Preview Mode (IndexedDB)'}
            </div>
            <p className="text-xs text-slate-600">
              Workspace: <strong className="text-slate-800">{activeOrg?.name ?? 'None'}</strong> · Network:{' '}
              <strong className={isOnline ? 'text-emerald-700' : 'text-amber-700'}>
                {isOnline ? 'Online' : 'Offline'}
              </strong>{' '}
              · Queued changes: <strong className="tabular-nums text-slate-800">{pendingSyncCount}</strong>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton />
            {mode === 'supabase' && (
              <button
                type="button"
                disabled={syncing || !isOnline}
                onClick={() => void handleSync()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync queue
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Env vars instructions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">1. Connect your Supabase project</h2>
        <p className="text-xs leading-relaxed text-slate-600">
          {isConfigured
            ? 'Public Supabase environment variables are detected. Restart the server if you rotate keys.'
            : 'Add your Supabase Project URL and public Anon Key to your .env file (never commit or expose the service-role key).'}
        </p>
        <div className="relative rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <pre className="overflow-x-auto font-mono text-xs text-slate-800">{envSnippet}</pre>
          <button
            type="button"
            onClick={() => void copyText('env', envSnippet)}
            aria-label="Copy environment variables template"
            className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            {copiedId === 'env' ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
            Copy
          </button>
        </div>
      </section>

      {/* SQL Migrations */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">2. Run SQL migrations in Supabase SQL Editor</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Execute these two scripts in order to create the normalized schema, trigram search indexes, Row Level Security policies, and workspace bootstrap function.
          </p>
        </div>

        {[
          { id: 'schema', file: '0001_initial_schema.sql', label: 'Schema, constraints, triggers & indexes', sql: schemaSql },
          { id: 'rls', file: '0002_rls_policies.sql', label: 'RLS policies, auth trigger & workspace RPC', sql: rlsSql },
        ].map((mig) => (
          <div key={mig.id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-xs font-medium text-slate-900">{mig.file}</p>
                <p className="text-xs text-slate-500">{mig.label}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(mig.id, mig.sql)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedId === mig.id ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy SQL
                </button>
                <button
                  type="button"
                  onClick={() => downloadSql(mig.file, mig.sql)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
};
