import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  History,
  Moon,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { FloatingInput } from '../ui/FloatingField';
import { PRESET_CAMP_NAMES } from '../../lib/data/previewRepository';
import {
  buildCampCycleStatus,
  CAMP_CYCLE_DAYS,
  computeDailyScriptTotals,
  DEFAULT_WORK_PLACE,
  EMPTY_MONTHLY_BASELINE,
  EMPTY_SCRIPT_ENTRY,
  formatEveningScript,
  formatMorningScript,
  formatReportDisplayDate,
  getMonthKey,
  listMonthRecords,
  shiftDateKey,
  shiftMonthKey,
  toLocalDateKey,
  type CampCycleItem,
  type DailyScriptEntry,
  type MonthlyBaseline,
} from '../../lib/reports/dailyReport';

interface DailyReportsScreenProps {
  onOpenDoctor?: (doctorId: string) => void;
}

type ReportTab = 'morning' | 'evening' | 'history';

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

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatShortWeekday(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });
}

function renderCycleBadge(item: CampCycleItem): {
  statusText: string;
  elapsedText: string;
  badgeClass: string;
  barClass: string;
} {
  if (item.state === 'never' || item.daysSince === null || item.daysRemaining === null) {
    return {
      statusText: 'Not visited',
      elapsedText: 'No record yet',
      badgeClass: 'bg-slate-100 text-slate-600',
      barClass: 'bg-slate-300',
    };
  }
  if (item.state === 'today') {
    return {
      statusText: 'Today',
      elapsedText: `${CAMP_CYCLE_DAYS}d until next`,
      badgeClass: 'bg-blue-50 text-blue-700',
      barClass: 'bg-blue-600',
    };
  }
  if (item.state === 'overdue') {
    const over = Math.abs(item.daysRemaining);
    return {
      statusText: `${over}d overdue`,
      elapsedText: `${item.daysSince}d ago`,
      badgeClass: 'bg-rose-50 text-rose-700',
      barClass: 'bg-rose-600',
    };
  }
  if (item.state === 'due_soon') {
    return {
      statusText: item.daysRemaining === 0 ? 'Due today' : `${item.daysRemaining}d left`,
      elapsedText: `${item.daysSince}d ago`,
      badgeClass: 'bg-amber-50 text-amber-800',
      barClass: 'bg-amber-500',
    };
  }
  return {
    statusText: `${item.daysRemaining}d left`,
    elapsedText: `${item.daysSince}d ago`,
    badgeClass: 'bg-emerald-50 text-emerald-700',
    barClass: 'bg-emerald-500',
  };
}

export const DailyReportsScreen: React.FC<DailyReportsScreenProps> = () => {
  const { activeOrg } = useAuth();
  const { showToast } = useToast();
  const orgId = activeOrg?.id ?? '';

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [historyMonth, setHistoryMonth] = useState(() => getMonthKey(todayKey));
  const [activeTab, setActiveTab] = useState<ReportTab>('morning');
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
    setHistoryMonth(getMonthKey(selectedDate));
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

  const isDefaultCamp = (camp: string) =>
    camp.trim().toLowerCase() === DEFAULT_WORK_PLACE.trim().toLowerCase();

  const campCycleItems = useMemo(() => {
    const items = buildCampCycleStatus(PRESET_CAMP_NAMES, todayKey, entriesByDate);
    const rank: Record<CampCycleItem['state'], number> = {
      overdue: 0,
      due_soon: 1,
      never: 2,
      ok: 3,
      today: 4,
    };
    return [...items].sort((a, b) => {
      const aDefault = isDefaultCamp(a.camp);
      const bDefault = isDefaultCamp(b.camp);
      if (aDefault !== bDefault) return aDefault ? 1 : -1;
      if (rank[a.state] !== rank[b.state]) return rank[a.state] - rank[b.state];
      return (b.daysSince ?? -1) - (a.daysSince ?? -1);
    });
  }, [todayKey, entriesByDate]);

  const campOptions = useMemo(() => {
    const defaultCamp = campCycleItems.find((item) => isDefaultCamp(item.camp))?.camp ?? DEFAULT_WORK_PLACE;
    const cycleCamps = campCycleItems.filter((item) => !isDefaultCamp(item.camp)).map((item) => item.camp);
    return [defaultCamp, ...cycleCamps];
  }, [campCycleItems]);

  const cycleByCamp = useMemo(() => {
    const map = new Map<string, CampCycleItem>();
    for (const item of campCycleItems) {
      map.set(item.camp.trim().toLowerCase(), item);
    }
    return map;
  }, [campCycleItems]);

  const urgentCamps = useMemo(
    () =>
      campCycleItems.filter(
        (item) => !isDefaultCamp(item.camp) && (item.state === 'overdue' || item.state === 'due_soon')
      ),
    [campCycleItems]
  );

  const monthRecords = useMemo(
    () => listMonthRecords(historyMonth, entriesByDate),
    [historyMonth, entriesByDate]
  );

  const historyMonthSummary = useMemo(() => {
    const base = baselinesByMonth[historyMonth] ?? EMPTY_MONTHLY_BASELINE;
    return monthRecords.reduce(
      (acc, r) => ({
        doctors: acc.doctors + r.doctorsVisited,
        chemists: acc.chemists + r.chemistsVisited,
        conversions: acc.conversions + r.weekNewConversions,
        pob: acc.pob + r.todayPob,
      }),
      {
        doctors: base.doctors,
        chemists: base.chemists,
        conversions: base.conversions,
        pob: base.pob,
      }
    );
  }, [monthRecords, baselinesByMonth, historyMonth]);

  const triggerCopiedFeedback = (tab: ReportTab) => {
    setCopiedTab(tab);
    window.setTimeout(() => {
      setCopiedTab((prev) => (prev === tab ? null : prev));
    }, 2000);
  };

  const handleCopy = async (tab: 'morning' | 'evening') => {
    const text = tab === 'morning' ? morningScript : eveningScript;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      triggerCopiedFeedback(tab);
      showToast(tab === 'morning' ? 'Morning report copied' : 'Evening report copied', {
        description: 'Ready to paste into WhatsApp.',
      });
    } else {
      showToast('Could not copy report', {
        description: 'Clipboard access was blocked by the browser.',
        variant: 'error',
      });
    }
  };

  const todayDisplayDate = useMemo(() => formatReportDisplayDate(todayKey), [todayKey]);
  const displayDate = useMemo(() => formatReportDisplayDate(selectedDate), [selectedDate]);
  const weekdayLabel = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    if (!y || !m || !d) return '';
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long' });
  }, [selectedDate]);

  const monthLabel = useMemo(() => formatMonthLabel(monthKey), [monthKey]);
  const historyMonthLabel = useMemo(() => formatMonthLabel(historyMonth), [historyMonth]);

  const hasBaseline =
    currentBaseline.doctors > 0 ||
    currentBaseline.chemists > 0 ||
    currentBaseline.conversions > 0 ||
    currentBaseline.pob > 0;

  const workPlacePicker = (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="block text-xs font-medium text-slate-700">Work Place</span>
        <span className="text-[11px] text-slate-400">{CAMP_CYCLE_DAYS}-day cycle</span>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Work Place">
        {campOptions.map((camp) => {
          const active = selectedWorkPlace === camp;
          const isDefault = isDefaultCamp(camp);
          const cycle = cycleByCamp.get(camp.trim().toLowerCase());
          const dotClass = isDefault
            ? null
            : cycle?.state === 'overdue'
              ? 'bg-rose-500'
              : cycle?.state === 'due_soon'
                ? 'bg-amber-500'
                : null;
          const cycleLabel = isDefault
            ? 'Default'
            : !cycle || cycle.state === 'never' || cycle.daysRemaining === null
              ? 'Not visited'
              : cycle.state === 'today'
                ? `Today · ${cycle.daysRemaining}d`
                : cycle.state === 'overdue'
                  ? `${Math.abs(cycle.daysRemaining)}d over`
                  : cycle.daysRemaining === 0
                    ? 'Due today'
                    : `${cycle.daysRemaining}d left`;
          const cycleTextClass = isDefault
            ? active
              ? 'text-blue-700/80'
              : 'text-slate-400'
            : !cycle || cycle.state === 'never'
              ? 'text-slate-400'
              : cycle.state === 'overdue'
                ? 'text-rose-600'
                : cycle.state === 'due_soon'
                  ? 'text-amber-700'
                  : cycle.state === 'today'
                    ? 'text-blue-700'
                    : 'text-emerald-700';
          return (
            <button
              key={camp}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => updateEntry({ workPlace: camp })}
              className={`inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm font-medium transition-colors ${
                active
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {dotClass && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />}
              <span className="truncate">{camp}</span>
              <span className={`shrink-0 font-mono text-[11px] font-medium tabular-nums whitespace-nowrap ${cycleTextClass}`}>
                {cycleLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Daily Reports</h1>
        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
          {displayDate}{weekdayLabel ? ` · ${weekdayLabel}` : ''}
        </p>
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
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            History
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
            {urgentCamps.length > 0 && (
              <div className="space-y-2 border-b border-slate-100 pb-3.5">
                <p className="text-xs font-medium text-slate-600">Due soon / overdue ({CAMP_CYCLE_DAYS}-day cycle)</p>
                <div className="space-y-1.5">
                  {urgentCamps.map((item) => {
                    const isOverdue = item.state === 'overdue';
                    const statusLabel = isOverdue
                      ? `${Math.abs(item.daysRemaining ?? 0)}d overdue`
                      : item.daysRemaining === 0
                        ? 'Due today'
                        : `${item.daysRemaining}d left`;
                    return (
                      <button
                        key={item.camp}
                        type="button"
                        onClick={() => updateEntry({ workPlace: item.camp })}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          isOverdue
                            ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100/70'
                            : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100/70'
                        }`}
                      >
                        <span className="truncate font-semibold">{item.camp}</span>
                        <span className="shrink-0 font-mono tabular-nums whitespace-nowrap">
                          {item.daysSince}d ago · {statusLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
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

      {/* History Tab: 14-day Camp Visit Tracker + Monthly Daily Records */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          {/* 14-day Camp Visit Tracker */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold text-slate-900">Camp Visit Tracker</h2>
              <span className="text-xs text-slate-500">{CAMP_CYCLE_DAYS}-day cycle · as of {todayDisplayDate}</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {campCycleItems.map((item) => {
                const isDefault = isDefaultCamp(item.camp);
                if (isDefault) {
                  return (
                    <li key={item.camp} className="px-4 py-3 sm:px-5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{item.camp}</p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            {item.lastDateKey
                              ? `Last: ${formatReportDisplayDate(item.lastDateKey)} · Daily default`
                              : 'Daily default'}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 whitespace-nowrap">
                          HQ · Default
                        </span>
                      </div>
                    </li>
                  );
                }
                const badge = renderCycleBadge(item);
                return (
                  <li key={item.camp} className="space-y-2 px-4 py-3 sm:px-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{item.camp}</p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {item.lastDateKey
                            ? `Last: ${formatReportDisplayDate(item.lastDateKey)} · ${badge.elapsedText}`
                            : badge.elapsedText}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium tabular-nums whitespace-nowrap ${badge.badgeClass}`}
                      >
                        {badge.statusText}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${badge.barClass}`}
                        style={{ width: `${item.state === 'today' ? 100 : item.progressPercent}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Monthly Daily Records */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Daily Records</h2>
                <p className="text-xs text-slate-500 tabular-nums">
                  {monthRecords.length} {monthRecords.length === 1 ? 'day' : 'days'} recorded
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHistoryMonth((m) => shiftMonthKey(m, -1))}
                  aria-label="Previous month"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[116px] text-center text-xs font-medium text-slate-800 sm:text-sm whitespace-nowrap">
                  {historyMonthLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setHistoryMonth((m) => shiftMonthKey(m, 1))}
                  aria-label="Next month"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Monthly Totals Strip */}
            <div className="grid grid-cols-4 gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 sm:px-5">
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">Drs</p>
                <p className="font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.doctors}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">Chs</p>
                <p className="font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.chemists}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">Conv</p>
                <p className="font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.conversions}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">POB</p>
                <p className="font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.pob}
                </p>
              </div>
            </div>

            {monthRecords.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-semibold text-slate-900">No daily records in {historyMonthLabel}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Select a work place in Morning or enter counts in Evening to track days here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {monthRecords.map((rec) => (
                  <li key={rec.dateKey}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(rec.dateKey);
                        setActiveTab('evening');
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50/80 sm:px-5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 tabular-nums">
                          {rec.displayDate}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            {formatShortWeekday(rec.dateKey)}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-600">{rec.workPlace}</p>
                      </div>
                      <div className="grid shrink-0 grid-cols-4 gap-3 text-right font-mono text-xs tabular-nums sm:gap-5">
                        <div>
                          <span className="block text-[10px] font-sans text-slate-400">Drs</span>
                          <span className="font-medium text-slate-900">{rec.doctorsVisited}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-slate-400">Chs</span>
                          <span className="font-medium text-slate-900">{rec.chemistsVisited}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-slate-400">Conv</span>
                          <span className="font-medium text-slate-900">{rec.weekNewConversions}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-slate-400">POB</span>
                          <span className="font-medium text-slate-900">{rec.todayPob}</span>
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
