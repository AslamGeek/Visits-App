import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Moon,
  Plus,
  Printer,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { FloatingInput } from '../ui/FloatingField';
import { PRESET_CAMP_NAMES } from '../../lib/data/previewRepository';
import { formatShortDate } from '../../lib/utils/format';
import {
  buildDailyReport,
  computeDailyScriptTotals,
  DEFAULT_WORK_PLACE,
  EMPTY_MONTHLY_BASELINE,
  EMPTY_SCRIPT_ENTRY,
  formatDailyReportCsv,
  formatDailyReportText,
  formatEveningScript,
  formatMorningScript,
  formatReportDisplayDate,
  getMonthKey,
  shiftDateKey,
  toLocalDateKey,
  type DailyScriptEntry,
  type MonthlyBaseline,
} from '../../lib/reports/dailyReport';
import { VisitFormModal } from '../visits/VisitFormModal';

interface DailyReportsScreenProps {
  onOpenDoctor: (doctorId: string) => void;
}

type ReportTab = 'morning' | 'evening' | 'log';

function entriesStorageKey(orgId: string): string {
  return `curafield_report_entries_${orgId || 'default'}`;
}

function baselinesStorageKey(orgId: string): string {
  return `curafield_report_baselines_${orgId || 'default'}`;
}

function loadJsonMap<T>(key: string): Record<string, T> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function saveJsonMap<T>(key: string, data: Record<string, T>): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function parseNonNegativeNumber(value: string): number {
  const cleaned = value.trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

interface NumberDrafts {
  doctorsVisited: string;
  chemistsVisited: string;
  weekNewConversions: string;
  todayPob: string;
}

function draftsFromEntry(entry: DailyScriptEntry): NumberDrafts {
  return {
    doctorsVisited: String(entry.doctorsVisited ?? 0),
    chemistsVisited: String(entry.chemistsVisited ?? 0),
    weekNewConversions: String(entry.weekNewConversions ?? 0),
    todayPob: String(entry.todayPob ?? 0),
  };
}

export const DailyReportsScreen: React.FC<DailyReportsScreenProps> = ({ onOpenDoctor }) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const orgId = activeOrg?.id ?? '';

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [activeTab, setActiveTab] = useState<ReportTab>('morning');
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [copiedTab, setCopiedTab] = useState<ReportTab | null>(null);
  const [baselineOpen, setBaselineOpen] = useState(false);
  const subTabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const el = subTabsRef.current;
      if (!el) return;
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 8);
      if (top > 0) {
        window.scrollTo({ top, behavior: 'auto' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const [entriesByDate, setEntriesByDate] = useState<Record<string, DailyScriptEntry>>(() =>
    loadJsonMap<DailyScriptEntry>(entriesStorageKey(orgId))
  );
  const [baselinesByMonth, setBaselinesByMonth] = useState<Record<string, MonthlyBaseline>>(() =>
    loadJsonMap<MonthlyBaseline>(baselinesStorageKey(orgId))
  );

  // Reload stored entries whenever the active workspace changes
  useEffect(() => {
    setEntriesByDate(loadJsonMap<DailyScriptEntry>(entriesStorageKey(orgId)));
    setBaselinesByMonth(loadJsonMap<MonthlyBaseline>(baselinesStorageKey(orgId)));
  }, [orgId]);

  const monthKey = useMemo(() => getMonthKey(selectedDate), [selectedDate]);
  const currentEntry: DailyScriptEntry = entriesByDate[selectedDate] ?? EMPTY_SCRIPT_ENTRY;
  const currentBaseline: MonthlyBaseline = baselinesByMonth[monthKey] ?? EMPTY_MONTHLY_BASELINE;

  const [drafts, setDrafts] = useState<NumberDrafts>(() => draftsFromEntry(currentEntry));

  useEffect(() => {
    const entry = entriesByDate[selectedDate] ?? EMPTY_SCRIPT_ENTRY;
    setDrafts(draftsFromEntry(entry));
    // Intentionally sync drafts only when switching date or workspace
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, orgId]);

  const updateEntry = (patch: Partial<DailyScriptEntry>) => {
    setEntriesByDate((prev) => {
      const existing = prev[selectedDate] ?? EMPTY_SCRIPT_ENTRY;
      const next: Record<string, DailyScriptEntry> = {
        ...prev,
        [selectedDate]: { ...existing, ...patch },
      };
      saveJsonMap(entriesStorageKey(orgId), next);
      return next;
    });
  };

  const updateBaseline = (patch: Partial<MonthlyBaseline>) => {
    setBaselinesByMonth((prev) => {
      const existing = prev[monthKey] ?? EMPTY_MONTHLY_BASELINE;
      const next: Record<string, MonthlyBaseline> = {
        ...prev,
        [monthKey]: { ...existing, ...patch },
      };
      saveJsonMap(baselinesStorageKey(orgId), next);
      return next;
    });
  };

  const handleNumberChange = (field: keyof NumberDrafts, raw: string) => {
    setDrafts((prev) => ({ ...prev, [field]: raw }));
    updateEntry({ [field]: parseNonNegativeNumber(raw) });
  };

  const handleNumberBlur = (field: keyof NumberDrafts) => {
    const parsed = parseNonNegativeNumber(drafts[field]);
    setDrafts((prev) => ({ ...prev, [field]: String(parsed) }));
    updateEntry({ [field]: parsed });
  };

  const handleNumberFocus = (field: keyof NumberDrafts, e: React.FocusEvent<HTMLInputElement>) => {
    if (drafts[field] === '0') {
      e.target.select();
    }
  };

  const campOptions = useMemo(() => [...PRESET_CAMP_NAMES], []);
  const selectedWorkPlace = currentEntry.workPlace || DEFAULT_WORK_PLACE;

  const totals = useMemo(
    () => computeDailyScriptTotals(selectedDate, entriesByDate, currentBaseline),
    [selectedDate, entriesByDate, currentBaseline]
  );

  const morningScript = useMemo(
    () => formatMorningScript(selectedDate, selectedWorkPlace),
    [selectedDate, selectedWorkPlace]
  );

  const eveningScript = useMemo(
    () => formatEveningScript(selectedDate, selectedWorkPlace, totals),
    [selectedDate, selectedWorkPlace, totals]
  );

  const visitsQuery = useQuery({
    queryKey: ['visits', orgId, '', 'all'],
    queryFn: () => repository.listVisits(orgId, { search: '', followUpStatus: 'all' }),
    enabled: Boolean(orgId) && activeTab === 'log',
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId) && activeTab === 'log',
  });

  const productsQuery = useQuery({
    queryKey: ['products', orgId],
    queryFn: () => repository.listProducts(orgId, undefined, false),
    enabled: Boolean(orgId) && activeTab === 'log',
  });

  const report = useMemo(
    () => buildDailyReport(visitsQuery.data ?? [], doctorsQuery.data ?? [], selectedDate),
    [visitsQuery.data, doctorsQuery.data, selectedDate]
  );

  const upcomingFollowUps = useMemo(() => {
    return (visitsQuery.data ?? [])
      .filter((v) => v.follow_up_status === 'pending' && v.follow_up_date && v.follow_up_date >= selectedDate)
      .sort((a, b) => (a.follow_up_date ?? '').localeCompare(b.follow_up_date ?? ''))
      .slice(0, 8);
  }, [visitsQuery.data, selectedDate]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
  };

  const triggerCopiedFeedback = (tab: ReportTab) => {
    setCopiedTab(tab);
    window.setTimeout(() => {
      setCopiedTab((prev) => (prev === tab ? null : prev));
    }, 2000);
  };

  const handleCopy = async (tab: ReportTab) => {
    const text =
      tab === 'morning'
        ? morningScript
        : tab === 'evening'
          ? eveningScript
          : formatDailyReportText(report, activeOrg?.name);

    const ok = await copyTextToClipboard(text);
    if (ok) {
      triggerCopiedFeedback(tab);
      showToast(
        tab === 'morning'
          ? 'Morning report copied'
          : tab === 'evening'
            ? 'Evening report copied'
            : 'Report copied',
        { description: 'Ready to paste into WhatsApp.' }
      );
    } else {
      showToast('Could not copy report', {
        description: 'Clipboard access was blocked by the browser.',
        variant: 'error',
      });
    }
  };

  const handleExportCsv = () => {
    const csv = formatDailyReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `daily-report-${report.dateKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('CSV exported', { description: `daily-report-${report.dateKey}.csv` });
  };

  const displayDate = useMemo(() => formatReportDisplayDate(selectedDate), [selectedDate]);
  const weekdayLabel = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    if (!y || !m || !d) return '';
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long' });
  }, [selectedDate]);

  const monthLabel = useMemo(() => {
    const [y, m] = monthKey.split('-').map(Number);
    if (!y || !m) return monthKey;
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [monthKey]);

  const hasBaseline =
    currentBaseline.doctors > 0 ||
    currentBaseline.chemists > 0 ||
    currentBaseline.conversions > 0 ||
    currentBaseline.pob > 0;

  const isLoading = visitsQuery.isLoading || doctorsQuery.isLoading;

  const workPlacePicker = (
    <div className="space-y-2">
      <span className="block text-xs font-medium text-slate-700">Work Place</span>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Work Place">
        {campOptions.map((camp) => {
          const active = selectedWorkPlace === camp;
          return (
            <button
              key={camp}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => updateEntry({ workPlace: camp })}
              className={`min-h-[40px] rounded-lg border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {camp}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Daily Reports</h1>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {displayDate}{weekdayLabel ? ` · ${weekdayLabel}` : ''}
          </p>
        </div>

        {activeTab === 'log' && (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => void handleCopy('log')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              {copiedTab === 'log' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedTab === 'log' ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={report.rows.length === 0}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => setVisitModalOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Visit
            </button>
          </div>
        )}
      </div>

      {/* Tabs + Date Navigator */}
      <div
        ref={subTabsRef}
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden"
      >
        <div
          role="tablist"
          aria-label="Report type"
          className="inline-grid grid-cols-3 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'morning'}
            onClick={() => setActiveTab('morning')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap ${
              activeTab === 'morning'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            Morning
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'evening'}
            onClick={() => setActiveTab('evening')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap ${
              activeTab === 'evening'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            Evening
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'log'}
            onClick={() => setActiveTab('log')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap ${
              activeTab === 'log'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Call Log
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateKey(d, -1))}
            aria-label="Previous day"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <input
            type="date"
            aria-label="Select report date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 sm:w-[168px] sm:flex-none"
          />

          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateKey(d, 1))}
            aria-label="Next day"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {selectedDate !== todayKey && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayKey)}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* Morning Tab */}
      {activeTab === 'morning' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5">
            <h2 className="text-sm font-semibold text-slate-900">Morning Details</h2>
            {workPlacePicker}
          </section>

          <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold text-slate-900">Morning Message</h2>
              <button
                type="button"
                onClick={() => void handleCopy('morning')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap"
              >
                {copiedTab === 'morning' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedTab === 'morning' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="flex-1 whitespace-pre-wrap break-words bg-slate-50/70 p-4 font-mono text-sm leading-relaxed text-slate-900 sm:p-5">
              {morningScript}
            </pre>
          </section>
        </div>
      )}

      {/* Evening Tab */}
      {activeTab === 'evening' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-6">
            <h2 className="text-sm font-semibold text-slate-900">Evening Entry</h2>

            <div className="grid grid-cols-2 gap-3.5 pt-0.5">
              <FloatingInput
                id="evening-drs"
                type="number"
                inputMode="numeric"
                min={0}
                alwaysFloat
                label="No. of Drs Visited"
                value={drafts.doctorsVisited}
                onFocus={(e) => handleNumberFocus('doctorsVisited', e)}
                onChange={(e) => handleNumberChange('doctorsVisited', e.target.value)}
                onBlur={() => handleNumberBlur('doctorsVisited')}
              />
              <FloatingInput
                id="evening-chs"
                type="number"
                inputMode="numeric"
                min={0}
                alwaysFloat
                label="No. of Chs."
                value={drafts.chemistsVisited}
                onFocus={(e) => handleNumberFocus('chemistsVisited', e)}
                onChange={(e) => handleNumberChange('chemistsVisited', e.target.value)}
                onBlur={() => handleNumberBlur('chemistsVisited')}
              />
              <FloatingInput
                id="evening-conversions"
                type="number"
                inputMode="numeric"
                min={0}
                alwaysFloat
                label={`${totals.weekLabel} Week New Conv.`}
                value={drafts.weekNewConversions}
                onFocus={(e) => handleNumberFocus('weekNewConversions', e)}
                onChange={(e) => handleNumberChange('weekNewConversions', e.target.value)}
                onBlur={() => handleNumberBlur('weekNewConversions')}
              />
              <FloatingInput
                id="evening-pob"
                type="number"
                inputMode="decimal"
                min={0}
                alwaysFloat
                label="Today's POB"
                value={drafts.todayPob}
                onFocus={(e) => handleNumberFocus('todayPob', e)}
                onChange={(e) => handleNumberChange('todayPob', e.target.value)}
                onBlur={() => handleNumberBlur('todayPob')}
              />
            </div>

            {/* Cumulative Totals Summary */}
            <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-3">
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Cum Drs.</p>
                <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums">
                  {totals.cumDoctors}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Cum Chs.</p>
                <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums">
                  {totals.cumChemists}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Cum POB</p>
                <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums">
                  {totals.cumPob}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">{totals.weekLabel} Wk Cum Conv.</p>
                <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums">
                  {totals.weekCumNewConversions}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2.5 sm:col-span-2">
                <p className="text-[11px] font-medium text-slate-500">Total New Conversions</p>
                <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums">
                  {totals.totalNewConversions}
                </p>
              </div>
            </div>

            {/* Optional Starting Monthly Balance */}
            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setBaselineOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 py-1 text-left text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <span>
                  Starting balance for {monthLabel}
                  {hasBaseline ? ' (set)' : ' (optional)'}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-slate-400 transition-transform duration-150 ${
                    baselineOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {baselineOpen && (
                <div className="mt-3 grid grid-cols-2 gap-3 pt-1">
                  <FloatingInput
                    id="base-drs"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    alwaysFloat
                    label="Prior Cum Drs."
                    value={String(currentBaseline.doctors)}
                    onChange={(e) => updateBaseline({ doctors: parseNonNegativeNumber(e.target.value) })}
                  />
                  <FloatingInput
                    id="base-chs"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    alwaysFloat
                    label="Prior Cum Chs."
                    value={String(currentBaseline.chemists)}
                    onChange={(e) => updateBaseline({ chemists: parseNonNegativeNumber(e.target.value) })}
                  />
                  <FloatingInput
                    id="base-conv"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    alwaysFloat
                    label="Prior Conversions"
                    value={String(currentBaseline.conversions)}
                    onChange={(e) => updateBaseline({ conversions: parseNonNegativeNumber(e.target.value) })}
                  />
                  <FloatingInput
                    id="base-pob"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    alwaysFloat
                    label="Prior Cum POB"
                    value={String(currentBaseline.pob)}
                    onChange={(e) => updateBaseline({ pob: parseNonNegativeNumber(e.target.value) })}
                  />
                </div>
              )}
            </div>
          </section>

          <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold text-slate-900">Evening Message</h2>
              <button
                type="button"
                onClick={() => void handleCopy('evening')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap"
              >
                {copiedTab === 'evening' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedTab === 'evening' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="flex-1 whitespace-pre-wrap break-words bg-slate-50/70 p-4 font-mono text-sm leading-relaxed text-slate-900 sm:p-5">
              {eveningScript}
            </pre>
          </section>
        </div>
      )}

      {/* Existing Visit Call Log Tab */}
      {activeTab === 'log' && (
        <>
          <section aria-label="Daily report metrics" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:gap-4">
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <p className="text-[11px] font-medium text-slate-500 md:text-xs">Calls Logged</p>
              <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
                {isLoading ? '—' : report.totalVisits}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <p className="text-[11px] font-medium text-slate-500 md:text-xs">Doctors Met</p>
              <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
                {isLoading ? '—' : report.uniqueDoctors}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <p className="text-[11px] font-medium text-slate-500 md:text-xs">Products Detailed</p>
              <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
                {isLoading ? '—' : report.uniqueProducts}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <p className="text-[11px] font-medium text-slate-500 md:text-xs">Follow-ups Set</p>
              <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
                {isLoading ? '—' : report.followUpsSet}
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-3 md:px-5">
              <h2 className="text-sm font-semibold text-slate-900">Doctor Call Log</h2>
            </div>
            {isLoading ? (
              <div className="space-y-3 p-5">
                {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}
              </div>
            ) : report.rows.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-semibold text-slate-900">No visits logged on {displayDate}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Record calls under Visits or directly from a doctor profile to build your daily report automatically.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {report.rows.map((row) => {
                  const time = new Date(row.visitedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const meta = [row.specialty, row.clinicName, row.location].filter(Boolean).join(' · ');

                  return (
                    <li key={row.visitId} className="px-4 py-3.5 md:px-5">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <button
                              type="button"
                              onClick={() => onOpenDoctor(row.doctorId)}
                              className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                            >
                              {row.doctorName}
                            </button>
                            {meta && <span className="text-xs text-slate-500">{meta}</span>}
                          </div>
                          {row.notes && (
                            <p className="text-sm leading-relaxed text-slate-700">{row.notes}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            {row.products.length > 0 && (
                              <span>Products: {row.products.join(', ')}</span>
                            )}
                            {row.products.length > 0 && row.followUpDate && (
                              <span aria-hidden="true">·</span>
                            )}
                            {row.followUpDate && (
                              <span className="font-medium text-amber-700">
                                Follow-up {formatShortDate(row.followUpDate)} ({row.followUpStatus})
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                          {time}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-4 py-3 md:px-5">
                <h2 className="text-sm font-semibold text-slate-900">Products Discussed</h2>
              </div>
              {report.productsBreakdown.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-slate-500">
                  No products logged on this date.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {report.productsBreakdown.map((item) => (
                    <li key={item.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm md:px-5">
                      <span className="truncate text-slate-800">{item.name}</span>
                      <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                        {item.count} {item.count === 1 ? 'call' : 'calls'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-4 py-3 md:px-5">
                <h2 className="text-sm font-semibold text-slate-900">Upcoming Follow-ups</h2>
              </div>
              {upcomingFollowUps.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-slate-500">
                  No pending follow-ups scheduled from {displayDate}.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {upcomingFollowUps.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm md:px-5">
                      <button
                        type="button"
                        onClick={() => onOpenDoctor(v.doctor_id)}
                        className="truncate text-left font-medium text-slate-800 hover:text-blue-700"
                      >
                        {v.doctor_name}
                      </button>
                      <span className="shrink-0 font-mono text-xs text-amber-700 tabular-nums">
                        {formatShortDate(v.follow_up_date)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      <VisitFormModal
        open={visitModalOpen}
        onClose={() => setVisitModalOpen(false)}
        doctors={doctorsQuery.data ?? []}
        products={productsQuery.data ?? []}
        onSaved={refresh}
      />
    </div>
  );
};
