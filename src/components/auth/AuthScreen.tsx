import React, { useState } from 'react';
import { ArrowRight, CheckCircle, Database, Hospital, ShieldCheck, Stethoscope, Users } from '@phosphor-icons/react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { ThemeToggle } from '../ui/ThemeToggle';

export const AuthScreen: React.FC = () => {
  const { isConfigured, signIn, signUp, enterPreviewMode, needsWorkspaceSetup, createWorkspace, signOut } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [territory, setTerritory] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmNotice, setConfirmNotice] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConfirmNotice(false);
    setSubmitting(true);
    try {
      if (tab === 'signin') {
        await signIn(email.trim(), password);
      } else {
        const res = await signUp(email.trim(), password, fullName.trim());
        if (res.needsEmailConfirmation) {
          setConfirmNotice(true);
        }
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Unable to authenticate. Please verify your details.';
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceName.trim()) {
      setErrorMsg('Enter a territory or workspace name.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await createWorkspace(workspaceName.trim(), territory.trim() || undefined);
      showToast('Workspace ready', { description: 'You can now start adding doctors and imports.' });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Could not create workspace.';
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (needsWorkspaceSetup) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 text-blue-700">
              <img src="/icon.svg" alt="" width={32} height={32} className="h-8 w-8 rounded-lg" />
              <span className="font-display text-lg font-semibold tracking-tight text-slate-900">CuraField</span>
            </div>
            <ThemeToggle variant="icon" />
          </div>
          <h1 className="mt-6 text-xl font-semibold text-slate-900">Set up your territory workspace</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Every doctor, pharmacy, hospital, and visit you add will stay scoped to this workspace.
          </p>

          <form onSubmit={(e) => void handleCreateWorkspace(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="workspace-name" className="block text-xs font-medium text-slate-700">
                Workspace Name *
              </label>
              <input
                id="workspace-name"
                type="text"
                required
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="e.g. Bengaluru South Territory"
                className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
            <div>
              <label htmlFor="territory-region" className="block text-xs font-medium text-slate-700">
                Region / Division (optional)
              </label>
              <input
                id="territory-region"
                type="text"
                value={territory}
                onChange={(e) => setTerritory(e.target.value)}
                placeholder="e.g. Cardiology & Metabolic Division"
                className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            {errorMsg && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{errorMsg}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Creating workspace...' : 'Create workspace'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-4 w-full py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Sign out
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F7F9FC]">
      <div className="mx-auto grid min-h-screen max-w-6xl grid-cols-1 lg:grid-cols-12">
        {/* Brand / overview panel */}
        <section className="hidden flex-col justify-between px-12 py-12 lg:col-span-6 lg:flex">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="CuraField logo" width={36} height={36} className="h-9 w-9 rounded-xl" />
            <span className="font-display text-xl font-semibold tracking-tight text-slate-900">CuraField</span>
          </div>

          <div className="max-w-md space-y-8">
            <div>
              <p className="font-display text-3xl font-semibold leading-tight tracking-tight text-slate-900 [text-wrap:balance]">
                Field-ready CRM built for daily doctor calls
              </p>
              <p className="mt-3 text-base leading-relaxed text-slate-600">
                Keep every doctor profile, linked pharmacy, hospital, prescribed product, camp, and visit history one tap away while travelling.
              </p>
            </div>

            <div className="space-y-4 border-t border-slate-200 pt-6">
              <div className="flex items-start gap-3">
                <Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Doctor-first workspace</p>
                  <p className="text-xs text-slate-600">Instant search across specialty, hospital, phone, and area with multi-facet filtering.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Hospital weight="duotone" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-blue-700" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Connected relationships</p>
                  <p className="text-xs text-slate-600">Normalized many-to-many links for pharmacies, hospitals, products, and camps.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck weight="duotone" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-blue-700" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Supabase PostgreSQL &amp; offline queue</p>
                  <p className="text-xs text-slate-600">Row-level security for your territory, plus resilient field caching on Android.</p>
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600">CuraField · Medical Representative CRM</p>
        </section>

        {/* Auth card panel */}
        <section className="flex flex-col items-center justify-center p-4 sm:p-8 lg:col-span-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 md:p-8">
            <div className="mb-6 flex items-center justify-between lg:mb-4 lg:justify-end">
              <div className="flex items-center gap-2.5 lg:hidden">
                <img src="/icon.svg" alt="CuraField logo" width={32} height={32} className="h-8 w-8 rounded-lg" />
                <span className="font-display text-lg font-semibold tracking-tight text-slate-900">CuraField</span>
              </div>
              <div className="flex items-center gap-2">
                <ThemeToggle variant="icon" />
              </div>
            </div>

            {isConfigured ? (
              <>
                <h1 className="text-xl font-semibold text-slate-900">
                  {tab === 'signin' ? 'Sign in to your territory' : 'Create your account'}
                </h1>
                <p className="mt-1 text-sm text-slate-600">Connected to Supabase Auth and PostgreSQL.</p>

                <div role="tablist" aria-label="Authentication mode" className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signin'}
                    onClick={() => {
                      setTab('signin');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[38px] rounded-md py-2 text-xs font-medium transition-colors ${
                      tab === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signup'}
                    onClick={() => {
                      setTab('signup');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[38px] rounded-md py-2 text-xs font-medium transition-colors ${
                      tab === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Create account
                  </button>
                </div>

                <form onSubmit={(e) => void handleAuthSubmit(e)} className="mt-5 space-y-4">
                  {tab === 'signup' && (
                    <div>
                      <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-700">
                        Full Name
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                      Email
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="rep@company.com"
                      className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>

                  {errorMsg && (
                    <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{errorMsg}</p>
                  )}

                  {confirmNotice && (
                    <p role="status" aria-live="polite" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                      <CheckCircle weight="duotone" className="mt-0.5 h-[18px] w-[18px] shrink-0" />
                      Account created. Check your email inbox to confirm, then sign in.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    {submitting ? 'Please wait...' : tab === 'signin' ? 'Sign in' : 'Create account'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </>
            ) : (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-slate-900">Sign in to CuraField</h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    Connect your Supabase project via <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-800">VITE_SUPABASE_URL</code> and <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-800">VITE_SUPABASE_ANON_KEY</code> in <code className="font-mono text-xs">.env</code> for cloud sync and authentication.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
                  <div className="flex items-center gap-2 font-medium text-slate-900">
                    <Database weight="duotone" className="h-4 w-4 text-blue-700" />
                    Preview Workspace Ready
                  </div>
                  <p className="mt-1.5">
                    Explore the full CRM immediately with clearly labelled sample territory records stored in your browser's IndexedDB. No login required while previewing; switch to Supabase anytime without losing features.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={enterPreviewMode}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800"
                >
                  <Users className="h-4 w-4" />
                  Open Preview Workspace
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
};
