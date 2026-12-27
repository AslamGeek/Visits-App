import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarBlank,
  CalendarDot,
  CalendarX,
  CaretLeft,
  CaretRight,
  Check,
  ClockCounterClockwise,
  Copy,
  Minus,
  Moon,
  Plus,
  Sun,
} from '@phosphor-icons/react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { FloatingInput } from '../ui/FloatingField';
import { PRESET_CAMP_NAMES } from '../../lib/data/constants';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { PobOrdersModal } from './PobOrdersModal';
import {
  buildCampCycleStatus,
  CAMP_CYCLE_DAYS,
  computeDailyScriptTotals,
  DEFAULT_WORK_PLACE,
  EMPTY_SCRIPT_ENTRY,
  ensureMonthlyRollover,
  formatEveningScript,
  formatMorningScript,
  formatReportDisplayDate,
  getMonthKey,
  isSundayDateKey,
  listMonthRecords,
  loadOffDaysMap,
  normalizePobOrders,
  offDaysStorageKey,
  reportEntriesStorageKey,
  shiftDateKey,
  shiftMonthKey,
  sumPobOrders,
  type CampCycleItem,
  type DailyScriptEntry,
  type OffDayKind,
  type PobOrderItem,
} from '../../lib/reports/dailyReport';

interface DailyReportsScreenProps {
  onOpenDoctor?: (doctorId: string) => void;
}

type ReportTab = 'morning' | 'evening' | 'history';

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.26 8.26 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.22 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.12.17 1.75 2.67 4.23 3.74.59.25 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.17-.47-.29z" />
  </svg>
);

function entriesStorageKey(orgId: string): string {
  return reportEntriesStorageKey(orgId);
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

function normalizeEntry(entry?: Partial<DailyScriptEntry>): DailyScriptEntry {
  const nonNeg = (v: unknown, fallback: number): number => {
    const n = Number(v);
    return typeof v === 'number' && Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const pobOrders = normalizePobOrders(entry?.pobOrders);
  return {
    workPlace: typeof entry?.workPlace === 'string' && entry.workPlace.trim() ? entry.workPlace : DEFAULT_WORK_PLACE,
    doctorsVisited: nonNeg(entry?.doctorsVisited, EMPTY_SCRIPT_ENTRY.doctorsVisited),
    chemistsVisited: nonNeg(entry?.chemistsVisited, EMPTY_SCRIPT_ENTRY.chemistsVisited),
    weekNewConversions: nonNeg(entry?.weekNewConversions, 0),
    todayPob: pobOrders.length > 0 ? sumPobOrders(pobOrders) : nonNeg(entry?.todayPob, 0),
    ...(pobOrders.length > 0 ? { pobOrders } : {}),
  };
}

interface NumberDrafts {
  doctorsVisited: string;
  chemistsVisited: string;
  weekNewConversions: string;
  todayPob: string;
}

function draftsFromEntry(entry: DailyScriptEntry): NumberDrafts {
  const normalized = normalizeEntry(entry);
  return {
    doctorsVisited: String(normalized.doctorsVisited),
    chemistsVisited: String(normalized.chemistsVisited),
    weekNewConversions: String(normalized.weekNewConversions),
    todayPob: String(normalized.todayPob),
  };
}

interface StepperNumberFieldProps {
  id: string;
  label: string;
  value: string;
  onFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  onDecrement: () => void;
  onIncrement: () => void;
  decrementDisabled: boolean;
  decreaseLabel: string;
  increaseLabel: string;
}

const StepperNumberField: React.FC<StepperNumberFieldProps> = ({
  id,
  label,
  value,
  onFocus,
  onChange,
  onBlur,
  onDecrement,
  onIncrement,
  decrementDisabled,
  decreaseLabel,
  increaseLabel,
}) => (
  <div className="relative">
    <label
      htmlFor={id}
      className="pointer-events-none absolute -top-2 left-2.5 z-10 bg-white px-1 text-[11px] font-medium leading-4 text-slate-600"
    >
      {label}
    </label>
    <div className="flex h-11 overflow-hidden rounded-lg border border-slate-200 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
      <button
        type="button"
        onClick={onDecrement}
        disabled={decrementDisabled}
        aria-label={decreaseLabel}
        className="cf-press flex w-10 shrink-0 items-center justify-center border-r border-slate-200 text-slate-600 hover:bg-slate-50 active:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
      >
        <Minus weight="bold" className="h-4 w-4" />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        onFocus={onFocus}
        onChange={onChange}
        onBlur={onBlur}
        className="w-full min-w-0 bg-transparent px-1 text-center font-mono text-sm font-medium text-slate-900 tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={onIncrement}
        aria-label={increaseLabel}
        className="cf-press flex w-10 shrink-0 items-center justify-center border-l border-slate-200 text-slate-600 hover:bg-slate-50 active:bg-slate-100"
      >
        <Plus weight="bold" className="h-4 w-4" />
      </button>
    </div>
  </div>
);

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

  const { todayKey, currentMonthKey } = useCurrentDate();
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [historyMonth, setHistoryMonth] = useState(() => getMonthKey(todayKey));
  const [activeTab, setActiveTab] = useState<ReportTab>(() =>
    new Date().getHours() < 12 ? 'morning' : 'evening'
  );
  const prevTodayKeyRef = useRef(todayKey);
  const prevMonthKeyRef = useRef(currentMonthKey);
  const [copiedTab, setCopiedTab] = useState<ReportTab | null>(null);

  const [entriesByDate, setEntriesByDate] = useState<Record<string, DailyScriptEntry>>(() =>
    loadJsonMap<DailyScriptEntry>(entriesStorageKey(orgId))
  );
  const [savedOffDays, setSavedOffDays] = useState<Record<string, OffDayKind>>(() =>
    loadOffDaysMap(orgId)
  );
  const loadedOrgIdRef = useRef(orgId);

  const currentEntry: DailyScriptEntry = normalizeEntry(entriesByDate[selectedDate]);
  const pobOrders = currentEntry.pobOrders ?? [];
  const hasPobOrders = pobOrders.length > 0;
  const pobOrdersTotal = sumPobOrders(pobOrders);

  const [pobModalOpen, setPobModalOpen] = useState(false);
  const prevHasPobOrdersRef = useRef(hasPobOrders);
  const [drafts, setDrafts] = useState<NumberDrafts>(() => draftsFromEntry(currentEntry));

  useEffect(() => {
    if (hasPobOrders) {
      const nextStr = String(pobOrdersTotal);
      setDrafts((prev) => (prev.todayPob === nextStr ? prev : { ...prev, todayPob: nextStr }));
    } else if (prevHasPobOrdersRef.current) {
      setDrafts((prev) => (prev.todayPob === '0' ? prev : { ...prev, todayPob: '0' }));
    }
    prevHasPobOrdersRef.current = hasPobOrders;
  }, [hasPobOrders, pobOrdersTotal]);
  const [draftWorkPlace, setDraftWorkPlace] = useState<string>(() =>
    Object.prototype.hasOwnProperty.call(entriesByDate, selectedDate)
      ? currentEntry.workPlace
      : DEFAULT_WORK_PLACE
  );

  // Sync workspace reload and selected-date drafts atomically to avoid stale reads
  useEffect(() => {
    let sourceEntries = entriesByDate;
    if (loadedOrgIdRef.current !== orgId) {
      loadedOrgIdRef.current = orgId;
      sourceEntries = loadJsonMap<DailyScriptEntry>(entriesStorageKey(orgId));
      setEntriesByDate(sourceEntries);
      setSavedOffDays(loadOffDaysMap(orgId));
    }
    const hasSaved = Object.prototype.hasOwnProperty.call(sourceEntries, selectedDate);
    const entry = normalizeEntry(sourceEntries[selectedDate]);
    setDrafts(draftsFromEntry(entry));
    setDraftWorkPlace(hasSaved ? entry.workPlace : DEFAULT_WORK_PLACE);
    setHistoryMonth(getMonthKey(selectedDate));
    setPobModalOpen(false);
    // Intentionally sync drafts only when switching date or workspace
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, orgId]);

  useEffect(() => {
    const key = offDaysStorageKey(orgId);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === key) {
        setSavedOffDays(loadOffDaysMap(orgId));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [orgId]);

  useEffect(() => {
    const { rolledOver } = ensureMonthlyRollover(orgId, todayKey);
    const monthChanged = rolledOver || prevMonthKeyRef.current !== currentMonthKey;
    const dayChanged = prevTodayKeyRef.current !== todayKey;
    const prevToday = prevTodayKeyRef.current;
    prevTodayKeyRef.current = todayKey;
    prevMonthKeyRef.current = currentMonthKey;

    if (monthChanged) {
      setSelectedDate(todayKey);
      setHistoryMonth(currentMonthKey);
      setActiveTab(new Date().getHours() < 12 ? 'morning' : 'evening');
      const nextEntries = loadJsonMap<DailyScriptEntry>(entriesStorageKey(orgId));
      setEntriesByDate(nextEntries);
      setSavedOffDays(loadOffDaysMap(orgId));
      setDraftWorkPlace(
        Object.prototype.hasOwnProperty.call(nextEntries, todayKey)
          ? normalizeEntry(nextEntries[todayKey]).workPlace
          : DEFAULT_WORK_PLACE
      );
    } else if (dayChanged) {
      setSelectedDate((cur) => (cur === prevToday ? todayKey : cur));
    }
  }, [orgId, todayKey, currentMonthKey]);

  const isSunday = useMemo(() => isSundayDateKey(selectedDate), [selectedDate]);
  const isHoliday = useMemo(
    () => !isSunday && Boolean(savedOffDays[selectedDate]),
    [isSunday, savedOffDays, selectedDate]
  );
  const isOffDay = isSunday || isHoliday;

  const updateEntry = (patch: Partial<DailyScriptEntry>) => {
    if (isOffDay) return;
    setEntriesByDate((prev) => {
      const existing = normalizeEntry(prev[selectedDate]);
      const next: Record<string, DailyScriptEntry> = {
        ...prev,
        [selectedDate]: { ...existing, ...patch },
      };
      saveJsonMap(entriesStorageKey(orgId), next);
      return next;
    });
  };

  const handleSelectWorkPlace = (camp: string) => {
    setDraftWorkPlace(camp);
  };

  const handleNumberChange = (field: keyof NumberDrafts, raw: string) => {
    setDrafts((prev) => ({ ...prev, [field]: raw }));
    if (raw.trim() === '') return;
    updateEntry({ [field]: parseNonNegativeNumber(raw) });
  };

  const handleNumberBlur = (field: keyof NumberDrafts) => {
    const raw = drafts[field].trim();
    const fallback =
      field === 'doctorsVisited'
        ? EMPTY_SCRIPT_ENTRY.doctorsVisited
        : field === 'chemistsVisited'
          ? EMPTY_SCRIPT_ENTRY.chemistsVisited
          : 0;
    const parsed = raw === '' ? fallback : parseNonNegativeNumber(raw);
    setDrafts((prev) => ({ ...prev, [field]: String(parsed) }));
    updateEntry({ [field]: parsed });
  };

  const handleNumberFocus = (field: keyof NumberDrafts, e: React.FocusEvent<HTMLInputElement>) => {
    if (drafts[field] === '0') {
      e.target.select();
    }
  };

  const handleStep = (field: 'doctorsVisited' | 'chemistsVisited', delta: number) => {
    const current = parseNonNegativeNumber(drafts[field]);
    const next = Math.max(0, Math.round(current) + delta);
    setDrafts((prev) => ({ ...prev, [field]: String(next) }));
    updateEntry({ [field]: next });
  };

  const handleChangePobOrders = (updater: (prev: PobOrderItem[]) => PobOrderItem[]) => {
    if (isOffDay) return;
    setEntriesByDate((prev) => {
      const existing = normalizeEntry(prev[selectedDate]);
      const nextOrders = normalizePobOrders(updater(existing.pobOrders ?? []));
      const nextTotal = sumPobOrders(nextOrders);
      const updated: DailyScriptEntry = {
        ...existing,
        todayPob: nextOrders.length > 0 ? nextTotal : 0,
      };
      if (nextOrders.length > 0) {
        updated.pobOrders = nextOrders;
      } else {
        delete updated.pobOrders;
      }
      const next: Record<string, DailyScriptEntry> = {
        ...prev,
        [selectedDate]: updated,
      };
      saveJsonMap(entriesStorageKey(orgId), next);
      return next;
    });
  };

  const committedWorkPlace = currentEntry.workPlace || DEFAULT_WORK_PLACE;

  const totals = useMemo(
    () => computeDailyScriptTotals(selectedDate, entriesByDate),
    [selectedDate, entriesByDate]
  );

  const morningScript = useMemo(
    () => formatMorningScript(selectedDate, draftWorkPlace),
    [selectedDate, draftWorkPlace]
  );

  const eveningScript = useMemo(
    () => formatEveningScript(selectedDate, committedWorkPlace, totals),
    [selectedDate, committedWorkPlace, totals]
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

  const historyMonthSummary = useMemo(
    () =>
      monthRecords.reduce(
        (acc, r) => ({
          doctors: acc.doctors + r.doctorsVisited,
          chemists: acc.chemists + r.chemistsVisited,
          conversions: acc.conversions + r.weekNewConversions,
          pob: acc.pob + r.todayPob,
        }),
        { doctors: 0, chemists: 0, conversions: 0, pob: 0 }
      ),
    [monthRecords]
  );

  const triggerCopiedFeedback = (tab: ReportTab) => {
    setCopiedTab(tab);
    window.setTimeout(() => {
      setCopiedTab((prev) => (prev === tab ? null : prev));
    }, 2000);
  };

  const handleCopy = async (tab: 'morning' | 'evening') => {
    if (isOffDay) return;
    const text = tab === 'morning' ? morningScript : eveningScript;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      if (tab === 'morning') {
        updateEntry({ workPlace: draftWorkPlace });
      }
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

  const morningWhatsAppUrl = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(morningScript)}`,
    [morningScript]
  );

  const eveningWhatsAppUrl = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(eveningScript)}`,
    [eveningScript]
  );

  const isToday = selectedDate === todayKey;
  const weekdayLabel = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    if (!y || !m || !d) return '';
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long' });
  }, [selectedDate]);

  const historyMonthLabel = useMemo(() => formatMonthLabel(historyMonth), [historyMonth]);

  const offDayNotice = (
    <section className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center sm:py-12">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <CalendarX weight="duotone" className="h-5 w-5" />
      </div>
      <h2 className="mt-3 text-base font-semibold text-slate-900">
        {isSunday ? 'Sunday — Off Day' : 'Holiday — Off Day'}
      </h2>
      <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
        {isSunday
          ? 'Work messages are not generated for Sundays. Select another day to prepare your report.'
          : 'This date is marked as a holiday in DCR. Work messages are not generated for off days.'}
      </p>
      <div className="mt-5 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedDate((d) => shiftDateKey(d, -1))}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <CaretLeft weight="bold" className="h-3.5 w-3.5" />
          {isSunday ? 'Saturday' : 'Previous'}
        </button>
        <button
          type="button"
          onClick={() => setSelectedDate((d) => shiftDateKey(d, 1))}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
        >
          {isSunday ? 'Monday' : 'Next'}
          <CaretRight weight="bold" className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );

  const workPlacePicker = (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="block text-xs font-medium text-slate-700">Work Place</span>
        <span className="text-[11px] text-slate-500">{CAMP_CYCLE_DAYS}-day cycle</span>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Work Place">
        {campOptions.map((camp) => {
          const active = draftWorkPlace === camp;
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
              : 'text-slate-500'
            : !cycle || cycle.state === 'never'
              ? 'text-slate-500'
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
              onClick={() => handleSelectWorkPlace(camp)}
              className={`cf-chip-tap inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm font-medium ${
                active
                  ? 'border-blue-700 bg-blue-50 text-blue-800 shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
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
        {weekdayLabel && (
          <p className="mt-0.5 text-xs font-medium text-slate-500">
            {weekdayLabel}
          </p>
        )}
      </div>

      {/* Date Navigator + Tabs */}
      <div
        className="flex flex-col gap-3 print:hidden"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateKey(d, -1))}
            aria-label="Previous day"
            className="cf-press flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          >
            <CaretLeft weight="bold" className="h-4 w-4" />
          </button>

          <div className="relative flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 sm:w-[168px] sm:flex-none">
            <span
              aria-hidden="true"
              className="pointer-events-none truncate font-mono text-sm text-slate-900 tabular-nums"
            >
              {formatReportDisplayDate(selectedDate)}
            </span>
            <CalendarBlank
              aria-hidden="true"
              className="pointer-events-none h-4 w-4 shrink-0 text-slate-500"
            />
            <input
              type="date"
              aria-label="Select report date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
            />
          </div>

          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateKey(d, 1))}
            aria-label="Next day"
            className="cf-press flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          >
            <CaretRight weight="bold" className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setSelectedDate(todayKey)}
            disabled={isToday}
            aria-label="Jump to today"
            title={isToday ? 'Already viewing today' : 'Jump to today'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              isToday
                ? 'cursor-not-allowed border-slate-200 bg-white text-slate-400 opacity-45'
                : 'border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300 hover:bg-blue-100'
            }`}
          >
            <CalendarDot weight={isToday ? 'regular' : 'duotone'} className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Report type"
          className="relative inline-grid grid-cols-3 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-fit"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 left-1 top-1 rounded-lg bg-white shadow-xs transition-transform duration-200 ease-out motion-reduce:transition-none"
            style={{
              width: 'calc((100% - 8px) / 3)',
              transform: `translateX(${
                (activeTab === 'morning' ? 0 : activeTab === 'evening' ? 1 : 2) * 100
              }%)`,
            }}
          />
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'morning'}
            onClick={() => setActiveTab('morning')}
            className={`relative z-10 inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors duration-150 sm:px-3.5 whitespace-nowrap ${
              activeTab === 'morning'
                ? 'text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sun weight={activeTab === 'morning' ? 'duotone' : 'regular'} className={`h-4 w-4 shrink-0 ${activeTab === 'morning' ? 'cf-icon-pop text-amber-600' : ''}`} />
            <span>Morning</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'evening'}
            onClick={() => setActiveTab('evening')}
            className={`relative z-10 inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors duration-150 sm:px-3.5 whitespace-nowrap ${
              activeTab === 'evening'
                ? 'text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Moon weight={activeTab === 'evening' ? 'duotone' : 'regular'} className={`h-4 w-4 shrink-0 ${activeTab === 'evening' ? 'cf-icon-pop text-blue-700' : ''}`} />
            <span>Evening</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`relative z-10 inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors duration-150 sm:px-3.5 whitespace-nowrap ${
              activeTab === 'history'
                ? 'text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClockCounterClockwise weight={activeTab === 'history' ? 'duotone' : 'regular'} className={`h-4 w-4 shrink-0 ${activeTab === 'history' ? 'cf-icon-pop text-blue-700' : ''}`} />
            <span>History</span>
          </button>
        </div>
      </div>

      {/* Morning Tab */}
      {activeTab === 'morning' &&
        (isOffDay ? (
          offDayNotice
        ) : (
        <div key="morning" className="cf-tab-panel grid grid-cols-1 gap-4 lg:grid-cols-12">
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
                        onClick={() => handleSelectWorkPlace(item.camp)}
                        className={`cf-press-sm flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs ${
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('morning')}
                  aria-label={copiedTab === 'morning' ? 'Morning message copied' : 'Copy morning message'}
                  title={copiedTab === 'morning' ? 'Copied' : 'Copy'}
                  className={`cf-press inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border ${
                    copiedTab === 'morning'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                  }`}
                >
                  {copiedTab === 'morning' ? (
                    <Check key="check" weight="bold" className="cf-icon-pop h-[18px] w-[18px]" />
                  ) : (
                    <Copy key="copy" className="h-[18px] w-[18px]" />
                  )}
                </button>
                <a
                  href={morningWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => updateEntry({ workPlace: draftWorkPlace })}
                  aria-label="Send morning message on WhatsApp"
                  title="Send on WhatsApp"
                  className="cf-press inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                >
                  <WhatsAppIcon className="h-[18px] w-[18px]" />
                </a>
              </div>
            </div>
            <pre className="flex-1 whitespace-pre-wrap break-words bg-slate-50/70 p-4 font-mono text-sm leading-relaxed text-slate-900 sm:p-5">
              {morningScript}
            </pre>
          </section>
        </div>
        ))}

      {/* Evening Tab */}
      {activeTab === 'evening' &&
        (isOffDay ? (
          offDayNotice
        ) : (
        <div key="evening" className="cf-tab-panel grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
          <section className="rounded-2xl border border-slate-200 bg-white px-3.5 pb-3.5 pt-4 sm:p-5 lg:col-span-6 lg:self-start">
            <h2 className="sr-only sm:not-sr-only sm:mb-4 sm:text-sm sm:font-semibold sm:text-slate-900">
              Evening Entry
            </h2>

            <div className="grid grid-cols-2 gap-x-3 gap-y-4">
              <StepperNumberField
                id="evening-drs"
                label="No. of Drs Visited"
                value={drafts.doctorsVisited}
                onFocus={(e) => handleNumberFocus('doctorsVisited', e)}
                onChange={(e) => handleNumberChange('doctorsVisited', e.target.value)}
                onBlur={() => handleNumberBlur('doctorsVisited')}
                onDecrement={() => handleStep('doctorsVisited', -1)}
                onIncrement={() => handleStep('doctorsVisited', 1)}
                decrementDisabled={parseNonNegativeNumber(drafts.doctorsVisited) <= 0}
                decreaseLabel="Decrease doctors visited"
                increaseLabel="Increase doctors visited"
              />
              <StepperNumberField
                id="evening-chs"
                label="No. of Chs."
                value={drafts.chemistsVisited}
                onFocus={(e) => handleNumberFocus('chemistsVisited', e)}
                onChange={(e) => handleNumberChange('chemistsVisited', e.target.value)}
                onBlur={() => handleNumberBlur('chemistsVisited')}
                onDecrement={() => handleStep('chemistsVisited', -1)}
                onIncrement={() => handleStep('chemistsVisited', 1)}
                decrementDisabled={parseNonNegativeNumber(drafts.chemistsVisited) <= 0}
                decreaseLabel="Decrease chemists visited"
                increaseLabel="Increase chemists visited"
              />
              <FloatingInput
                id="evening-conversions"
                type="number"
                inputMode="numeric"
                min={0}
                alwaysFloat
                label="New Conversions"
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
                readOnly={hasPobOrders}
                label={hasPobOrders ? "Today's POB (auto)" : "Today's POB"}
                value={hasPobOrders ? String(pobOrdersTotal) : drafts.todayPob}
                onClick={() => {
                  if (hasPobOrders) setPobModalOpen(true);
                }}
                onFocus={(e) => {
                  if (hasPobOrders) {
                    e.target.blur();
                    setPobModalOpen(true);
                    return;
                  }
                  handleNumberFocus('todayPob', e);
                }}
                onChange={(e) => {
                  if (hasPobOrders) return;
                  handleNumberChange('todayPob', e.target.value);
                }}
                onBlur={() => {
                  if (hasPobOrders) return;
                  handleNumberBlur('todayPob');
                }}
                className={hasPobOrders ? 'cursor-pointer' : undefined}
              />
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={() => setPobModalOpen(true)}
                className="flex min-w-0 items-baseline gap-2 text-left text-xs text-slate-600 hover:text-slate-900"
              >
                <span className="font-medium text-slate-700 whitespace-nowrap">POB Form</span>
                {hasPobOrders && (
                  <span className="truncate font-mono text-[11px] font-medium text-blue-700 tabular-nums">
                    {pobOrders.length} {pobOrders.length === 1 ? 'order' : 'orders'} · ₹ {Math.round(pobOrdersTotal).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setPobModalOpen(true)}
                className="cf-press inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap"
              >
                <Plus weight="bold" className="h-3.5 w-3.5" />
                {hasPobOrders ? 'Manage' : 'Add order'}
              </button>
            </div>
          </section>

          <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 sm:px-5 sm:py-3">
              <h2 className="text-sm font-semibold text-slate-900">Evening Message</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('evening')}
                  aria-label={copiedTab === 'evening' ? 'Evening message copied' : 'Copy evening message'}
                  title={copiedTab === 'evening' ? 'Copied' : 'Copy'}
                  className={`cf-press inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border ${
                    copiedTab === 'evening'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                  }`}
                >
                  {copiedTab === 'evening' ? (
                    <Check key="check" weight="bold" className="cf-icon-pop h-[18px] w-[18px]" />
                  ) : (
                    <Copy key="copy" className="h-[18px] w-[18px]" />
                  )}
                </button>
                <a
                  href={eveningWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Send evening message on WhatsApp"
                  title="Send on WhatsApp"
                  className="cf-press inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                >
                  <WhatsAppIcon className="h-[18px] w-[18px]" />
                </a>
              </div>
            </div>
            <pre className="flex-1 whitespace-pre-wrap break-words bg-slate-50/70 px-3.5 py-2.5 font-mono text-[12.5px] leading-[1.35] text-slate-900 sm:p-5 sm:text-sm sm:leading-relaxed">
              {eveningScript}
            </pre>
          </section>
        </div>
        ))}

      {/* History Tab: 14-day Camp Visit Tracker + Monthly Daily Records */}
      {activeTab === 'history' && (
        <div key="history" className="cf-tab-panel space-y-4">
          {/* 14-day Camp Visit Tracker */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="shrink-0 whitespace-nowrap text-sm font-semibold text-slate-900">Camp Visit Tracker</h2>
              <span className="shrink-0 whitespace-nowrap text-xs text-slate-500">{CAMP_CYCLE_DAYS}-day cycle</span>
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
                  {monthRecords.length} {monthRecords.length === 1 ? 'day' : 'days'} recorded · Full month totals
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHistoryMonth((m) => shiftMonthKey(m, -1))}
                  aria-label="Previous month"
                  className="cf-press flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                >
                  <CaretLeft weight="bold" className="h-4 w-4" />
                </button>
                <span key={historyMonth} className="cf-banner-in min-w-[116px] text-center text-xs font-medium text-slate-800 sm:text-sm whitespace-nowrap">
                  {historyMonthLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setHistoryMonth((m) => shiftMonthKey(m, 1))}
                  aria-label="Next month"
                  className="cf-press flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                >
                  <CaretRight weight="bold" className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Monthly Totals Strip */}
            <div key={`totals-${historyMonth}`} className="grid grid-cols-4 gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 sm:px-5">
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">Drs</p>
                <p className="cf-num-pop font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.doctors}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">Chs</p>
                <p className="cf-num-pop font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.chemists}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">Conv</p>
                <p className="cf-num-pop font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.conversions}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] font-medium text-slate-500 sm:text-xs">POB</p>
                <p className="cf-num-pop font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
                  {historyMonthSummary.pob}
                </p>
              </div>
            </div>

            {monthRecords.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-semibold text-slate-900">No daily records in {historyMonthLabel}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Send or copy a Morning report or enter counts in Evening to track days here.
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
                      className="cf-press-sm flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/80 sm:px-5"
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
                          <span className="block text-[10px] font-sans text-slate-500">Drs</span>
                          <span className="font-medium text-slate-900">{rec.doctorsVisited}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-slate-500">Chs</span>
                          <span className="font-medium text-slate-900">{rec.chemistsVisited}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-slate-500">Conv</span>
                          <span className="font-medium text-slate-900">{rec.weekNewConversions}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-slate-500">POB</span>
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

      <PobOrdersModal
        open={pobModalOpen && !isOffDay}
        onClose={() => setPobModalOpen(false)}
        dateKey={selectedDate}
        orders={pobOrders}
        onChangeOrders={handleChangePobOrders}
      />
    </div>
  );
};
