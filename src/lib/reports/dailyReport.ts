import type { VisitItem } from '../../types/crm';

export interface DoctorLookup {
  id: string;
  name: string;
  specialty: string | null;
  area: string | null;
  city: string | null;
  clinic_name: string | null;
  phone: string | null;
}

export interface DailyReportRow {
  visitId: string;
  doctorId: string;
  doctorName: string;
  specialty: string | null;
  location: string | null;
  clinicName: string | null;
  visitedAt: string;
  notes: string;
  products: string[];
  followUpDate: string | null;
  followUpStatus: VisitItem['follow_up_status'];
}

export interface DailyReportSummary {
  dateKey: string;
  totalVisits: number;
  uniqueDoctors: number;
  uniqueProducts: number;
  followUpsSet: number;
  productsBreakdown: { name: string; count: number }[];
  rows: DailyReportRow[];
}

export function toLocalDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toLocalDateKey(dt);
}

export function isSundayDateKey(dateKey: string): boolean {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return false;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

export function getDefaultCallScheduleForCampDate(camp: string, dateKey: string): string {
  if (camp.trim().toLowerCase() !== DEFAULT_WORK_PLACE.trim().toLowerCase()) {
    return '';
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 'Everyday';
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dayOfWeek === 2 || dayOfWeek === 5 ? 'Tue & Fri' : 'Everyday';
}

export function buildDailyReport(
  visits: VisitItem[],
  doctors: DoctorLookup[],
  dateKey: string
): DailyReportSummary {
  const docMap = new Map<string, DoctorLookup>();
  for (const doc of doctors) {
    docMap.set(doc.id, doc);
  }

  const matched = visits
    .filter((v) => toLocalDateKey(v.visited_at) === dateKey)
    .sort((a, b) => new Date(a.visited_at).getTime() - new Date(b.visited_at).getTime());

  const doctorSet = new Set<string>();
  const productCounts = new Map<string, number>();
  let followUpsSet = 0;

  const rows: DailyReportRow[] = matched.map((v) => {
    doctorSet.add(v.doctor_id);
    if (v.follow_up_date) followUpsSet += 1;
    const products = (v.product_names ?? []).filter(Boolean);
    for (const p of products) {
      productCounts.set(p, (productCounts.get(p) ?? 0) + 1);
    }

    const doc = docMap.get(v.doctor_id);
    const location = [doc?.area, doc?.city].filter(Boolean).join(', ') || null;

    return {
      visitId: v.id,
      doctorId: v.doctor_id,
      doctorName: v.doctor_name || doc?.name || 'Doctor',
      specialty: v.doctor_specialty || doc?.specialty || null,
      location,
      clinicName: doc?.clinic_name || null,
      visitedAt: v.visited_at,
      notes: v.notes,
      products,
      followUpDate: v.follow_up_date,
      followUpStatus: v.follow_up_status,
    };
  });

  const productsBreakdown = Array.from(productCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    dateKey,
    totalVisits: rows.length,
    uniqueDoctors: doctorSet.size,
    uniqueProducts: productsBreakdown.length,
    followUpsSet,
    productsBreakdown,
    rows,
  };
}

export function formatDailyReportText(
  report: DailyReportSummary,
  workspaceName?: string | null
): string {
  const headerLines = [
    `Daily Call Report — ${report.dateKey}${workspaceName ? ` (${workspaceName})` : ''}`,
    `Calls: ${report.totalVisits} | Doctors: ${report.uniqueDoctors} | Products: ${report.uniqueProducts} | Follow-ups: ${report.followUpsSet}`,
  ];

  if (report.rows.length === 0) {
    return `${headerLines.join('\n')}\n\nNo visits logged for this date.`;
  }

  const lines = report.rows.map((r, idx) => {
    const time = new Date(r.visitedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    const meta = [r.specialty, r.clinicName, r.location].filter(Boolean).join(' · ');
    const parts = [
      `${idx + 1}. ${r.doctorName}${meta ? ` (${meta})` : ''} — ${time}`,
    ];
    if (r.notes.trim()) parts.push(`   Notes: ${r.notes.trim()}`);
    if (r.products.length > 0) parts.push(`   Products: ${r.products.join(', ')}`);
    if (r.followUpDate) parts.push(`   Follow-up: ${r.followUpDate} (${r.followUpStatus})`);
    return parts.join('\n');
  });

  return `${headerLines.join('\n')}\n\n${lines.join('\n\n')}`;
}

function escapeCsvCell(value: string): string {
  // Guard against spreadsheet formula injection when opened in Excel
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function formatDailyReportCsv(report: DailyReportSummary): string {
  const header = [
    'Date',
    'Time',
    'Doctor',
    'Specialty',
    'Clinic',
    'Location',
    'Products Discussed',
    'Notes',
    'Follow-up Date',
    'Follow-up Status',
  ];

  const rows = report.rows.map((r) => {
    const time = new Date(r.visitedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    return [
      report.dateKey,
      time,
      r.doctorName,
      r.specialty ?? '',
      r.clinicName ?? '',
      r.location ?? '',
      r.products.join('; '),
      r.notes,
      r.followUpDate ?? '',
      r.followUpStatus,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header.join(','), ...rows].join('\n');
}

export const REPORT_REP_NAME = 'Aslam K. S.';
export const REPORT_HQ = 'Proddatur';
export const DEFAULT_WORK_PLACE = 'Proddatur';

export interface DailyScriptEntry {
  workPlace: string;
  doctorsVisited: number;
  chemistsVisited: number;
  weekNewConversions: number;
  todayPob: number;
}

export interface MonthlyBaseline {
  doctors: number;
  chemists: number;
  conversions: number;
  pob: number;
}

export interface DailyScriptTotals {
  doctorsVisited: number;
  cumDoctors: number;
  chemistsVisited: number;
  cumChemists: number;
  weekNumber: number;
  weekLabel: string;
  weekNewConversions: number;
  weekCumNewConversions: number;
  totalNewConversions: number;
  todayPob: number;
  cumPob: number;
}

export const EMPTY_SCRIPT_ENTRY: DailyScriptEntry = {
  workPlace: DEFAULT_WORK_PLACE,
  doctorsVisited: 10,
  chemistsVisited: 10,
  weekNewConversions: 0,
  todayPob: 0,
};

export const EMPTY_MONTHLY_BASELINE: MonthlyBaseline = {
  doctors: 0,
  chemists: 0,
  conversions: 0,
  pob: 0,
};

export function formatReportDisplayDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

export function getMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function getMonthWeekNumber(dateKey: string): number {
  const day = Number(dateKey.split('-')[2]);
  if (!day || Number.isNaN(day)) return 1;
  return Math.min(5, Math.ceil(day / 7));
}

export function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function computeDailyScriptTotals(
  dateKey: string,
  entriesByDate: Record<string, DailyScriptEntry>,
  baseline: MonthlyBaseline = EMPTY_MONTHLY_BASELINE
): DailyScriptTotals {
  const monthKey = getMonthKey(dateKey);
  const weekNumber = getMonthWeekNumber(dateKey);
  const dateIsSunday = isSundayDateKey(dateKey);
  const hasSavedCurrent = Object.prototype.hasOwnProperty.call(entriesByDate, dateKey);
  const current = dateIsSunday
    ? { ...EMPTY_SCRIPT_ENTRY, doctorsVisited: 0, chemistsVisited: 0 }
    : hasSavedCurrent
      ? entriesByDate[dateKey]
      : EMPTY_SCRIPT_ENTRY;

  let cumDoctors = baseline.doctors;
  let cumChemists = baseline.chemists;
  let weekCumNewConversions = 0;
  let totalNewConversions = baseline.conversions;
  let cumPob = baseline.pob;

  for (const [key, entry] of Object.entries(entriesByDate)) {
    if (!key.startsWith(`${monthKey}-`) || key > dateKey || isSundayDateKey(key)) continue;
    const docs = Number(entry.doctorsVisited) || 0;
    const chs = Number(entry.chemistsVisited) || 0;
    const conv = Number(entry.weekNewConversions) || 0;
    const pob = Number(entry.todayPob) || 0;

    cumDoctors += docs;
    cumChemists += chs;
    totalNewConversions += conv;
    cumPob += pob;
    if (getMonthWeekNumber(key) === weekNumber) {
      weekCumNewConversions += conv;
    }
  }

  if (!hasSavedCurrent && !dateIsSunday) {
    const docs = Number(current.doctorsVisited) || 0;
    const chs = Number(current.chemistsVisited) || 0;
    const conv = Number(current.weekNewConversions) || 0;
    const pob = Number(current.todayPob) || 0;

    cumDoctors += docs;
    cumChemists += chs;
    totalNewConversions += conv;
    cumPob += pob;
    weekCumNewConversions += conv;
  }

  return {
    doctorsVisited: Number(current.doctorsVisited) || 0,
    cumDoctors,
    chemistsVisited: Number(current.chemistsVisited) || 0,
    cumChemists,
    weekNumber,
    weekLabel: formatOrdinal(weekNumber),
    weekNewConversions: Number(current.weekNewConversions) || 0,
    weekCumNewConversions,
    totalNewConversions,
    todayPob: Number(current.todayPob) || 0,
    cumPob,
  };
}

export function formatMorningScript(dateKey: string, workPlace: string): string {
  const displayDate = formatReportDisplayDate(dateKey);
  const camp = workPlace.trim() || DEFAULT_WORK_PLACE;
  return [
    'Good Morning Sir!',
    "Today's Daily Work Report",
    `Date : ${displayDate}`,
    `Name : ${REPORT_REP_NAME}`,
    `HQ : ${REPORT_HQ}`,
    `Work Place : ${camp}`,
  ].join('\n');
}

export function formatEveningScript(
  dateKey: string,
  workPlace: string,
  totals: DailyScriptTotals
): string {
  const displayDate = formatReportDisplayDate(dateKey);
  const camp = workPlace.trim() || DEFAULT_WORK_PLACE;
  return [
    'Good Evening Sir!',
    "Today's Daily Work Report",
    '',
    `Date : ${displayDate}`,
    `Name : ${REPORT_REP_NAME}`,
    `HQ : ${REPORT_HQ}`,
    `Work Place : ${camp}`,
    `No. of Drs Visited : ${totals.doctorsVisited}`,
    `Cum Drs. : ${totals.cumDoctors}`,
    `No. of Chs. : ${totals.chemistsVisited}`,
    `Cum Chs. : ${totals.cumChemists}`,
    `${totals.weekLabel} Week New Conversions : ${totals.weekNewConversions}`,
    `${totals.weekLabel} Week Cum New Conversions : ${totals.weekCumNewConversions}`,
    `Total New Conversions : ${totals.totalNewConversions}`,
    `Today's POB : ${totals.todayPob}`,
    `Cum POB : ${totals.cumPob}`,
    '',
    'THANK YOU',
    'GOOD NIGHT SIR',
  ].join('\n');
}

export const CAMP_CYCLE_DAYS = 14;

export type CampCycleState = 'never' | 'today' | 'ok' | 'due_soon' | 'overdue';

export interface CampCycleItem {
  camp: string;
  lastDateKey: string | null;
  daysSince: number | null;
  daysRemaining: number | null;
  state: CampCycleState;
  progressPercent: number;
}

export interface MonthlyRecordItem {
  dateKey: string;
  displayDate: string;
  workPlace: string;
  doctorsVisited: number;
  chemistsVisited: number;
  weekNewConversions: number;
  todayPob: number;
}

export function diffDateKeys(laterKey: string, earlierKey: string): number {
  const [ly, lm, ld] = laterKey.split('-').map(Number);
  const [ey, em, ed] = earlierKey.split('-').map(Number);
  if (!ly || !lm || !ld || !ey || !em || !ed) return 0;
  const laterUtc = Date.UTC(ly, lm - 1, ld);
  const earlierUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((laterUtc - earlierUtc) / 86_400_000);
}

export function shiftMonthKey(monthKey: string, months: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const dt = new Date(Date.UTC(y, m - 1 + months, 1));
  const nextY = dt.getUTCFullYear();
  const nextM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

export function buildCampCycleStatus(
  campNames: readonly string[],
  referenceDateKey: string,
  entriesByDate: Record<string, DailyScriptEntry>
): CampCycleItem[] {
  const latestByCamp = new Map<string, string>();

  for (const [dateKey, entry] of Object.entries(entriesByDate)) {
    if (dateKey > referenceDateKey || isSundayDateKey(dateKey)) continue;
    const campKey = (entry.workPlace ?? '').trim().toLowerCase();
    if (!campKey) continue;
    const prev = latestByCamp.get(campKey);
    if (!prev || dateKey > prev) {
      latestByCamp.set(campKey, dateKey);
    }
  }

  return campNames.map((camp) => {
    const lastDateKey = latestByCamp.get(camp.trim().toLowerCase()) ?? null;
    if (!lastDateKey) {
      return {
        camp,
        lastDateKey: null,
        daysSince: null,
        daysRemaining: null,
        state: 'never' as const,
        progressPercent: 0,
      };
    }

    const daysSince = Math.max(0, diffDateKeys(referenceDateKey, lastDateKey));
    const daysRemaining = CAMP_CYCLE_DAYS - daysSince;
    const progressPercent = Math.min(100, Math.round((daysSince / CAMP_CYCLE_DAYS) * 100));

    let state: CampCycleState;
    if (daysSince === 0) state = 'today';
    else if (daysSince > CAMP_CYCLE_DAYS) state = 'overdue';
    else if (daysSince >= CAMP_CYCLE_DAYS - 3) state = 'due_soon';
    else state = 'ok';

    return {
      camp,
      lastDateKey,
      daysSince,
      daysRemaining,
      state,
      progressPercent,
    };
  });
}

export function listMonthRecords(
  monthKey: string,
  entriesByDate: Record<string, DailyScriptEntry>
): MonthlyRecordItem[] {
  return Object.entries(entriesByDate)
    .filter(([dateKey]) => dateKey.startsWith(`${monthKey}-`) && !isSundayDateKey(dateKey))
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, entry]) => ({
      dateKey,
      displayDate: formatReportDisplayDate(dateKey),
      workPlace: (entry.workPlace ?? '').trim() || DEFAULT_WORK_PLACE,
      doctorsVisited: Number(entry.doctorsVisited) || 0,
      chemistsVisited: Number(entry.chemistsVisited) || 0,
      weekNewConversions: Number(entry.weekNewConversions) || 0,
      todayPob: Number(entry.todayPob) || 0,
    }));
}

export interface DoctorVisitRecency {
  lastVisitedAt: string | null;
  lastDateKey: string | null;
  lastVisitedMs: number | null;
  daysAgo: number | null;
}

export function buildDoctorVisitRecencyMap(
  doctors: readonly { id: string; last_visit_at?: string | null }[],
  visits: readonly { doctor_id: string; visited_at: string }[],
  referenceDateKey: string
): Map<string, DoctorVisitRecency> {
  const latestByDoctor = new Map<string, { iso: string; ms: number; dateKey: string }>();

  const record = (doctorId: string, iso: string | null | undefined) => {
    if (!doctorId || !iso) return;
    const ms = new Date(iso).getTime();
    if (Number.isNaN(ms)) return;
    const dateKey = toLocalDateKey(iso);
    if (!dateKey) return;
    const prev = latestByDoctor.get(doctorId);
    if (!prev || ms > prev.ms) {
      latestByDoctor.set(doctorId, { iso, ms, dateKey });
    }
  };

  for (const doc of doctors) {
    record(doc.id, doc.last_visit_at);
  }
  for (const visit of visits) {
    record(visit.doctor_id, visit.visited_at);
  }

  const result = new Map<string, DoctorVisitRecency>();
  for (const doc of doctors) {
    const latest = latestByDoctor.get(doc.id);
    if (!latest) {
      result.set(doc.id, {
        lastVisitedAt: null,
        lastDateKey: null,
        lastVisitedMs: null,
        daysAgo: null,
      });
    } else {
      result.set(doc.id, {
        lastVisitedAt: latest.iso,
        lastDateKey: latest.dateKey,
        lastVisitedMs: latest.ms,
        daysAgo: diffDateKeys(referenceDateKey, latest.dateKey),
      });
    }
  }
  return result;
}

export function sortDoctorsByOldestVisit<T extends { id: string; name: string }>(
  doctors: readonly T[],
  recencyByDoctorId: ReadonlyMap<string, DoctorVisitRecency>
): T[] {
  return [...doctors].sort((a, b) => {
    const recA = recencyByDoctorId.get(a.id);
    const recB = recencyByDoctorId.get(b.id);
    const daysA = recA?.daysAgo ?? null;
    const daysB = recB?.daysAgo ?? null;

    // Surface doctors with a tracked visit first, ordered from oldest visit (most days ago) to newest.
    // Doctors with no recorded visit follow alphabetically.
    const hasA = daysA !== null;
    const hasB = daysB !== null;
    if (hasA !== hasB) return hasA ? -1 : 1;
    if (hasA && hasB) {
      if (daysA !== daysB) return daysB - daysA;
      const msA = recA?.lastVisitedMs ?? 0;
      const msB = recB?.lastVisitedMs ?? 0;
      if (msA !== msB) return msA - msB;
    }
    return a.name.localeCompare(b.name);
  });
}

export function formatLastVisitLabel(recency?: DoctorVisitRecency): string {
  if (!recency || recency.daysAgo === null || !recency.lastDateKey) {
    return 'Not visited yet';
  }
  const dateLabel = formatReportDisplayDate(recency.lastDateKey);
  if (recency.daysAgo < 0) {
    return `Scheduled · ${dateLabel}`;
  }
  if (recency.daysAgo === 0) {
    return `Visited today · ${dateLabel}`;
  }
  if (recency.daysAgo === 1) {
    return `1 day ago · ${dateLabel}`;
  }
  return `${recency.daysAgo} days ago · ${dateLabel}`;
}

export type OffDayKind = 'sunday' | 'holiday';

export function offDaysStorageKey(orgId: string): string {
  return `curafield_dcr_off_days_${orgId || 'default'}`;
}

export function loadOffDaysMap(orgId: string): Record<string, OffDayKind> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(offDaysStorageKey(orgId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, OffDayKind>) : {};
  } catch {
    return {};
  }
}

export function saveOffDaysMap(orgId: string, data: Record<string, OffDayKind>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(offDaysStorageKey(orgId), JSON.stringify(data));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function activeMonthStorageKey(orgId: string): string {
  return `curafield_active_month_${orgId || 'default'}`;
}

export function reportEntriesStorageKey(orgId: string): string {
  return `curafield_report_entries_${orgId || 'default'}`;
}

export function reportDraftWorkPlaceStorageKey(orgId: string): string {
  return `curafield_report_workplace_drafts_${orgId || 'default'}`;
}

/**
 * Drops date-keyed records strictly before the first day of `monthKey` (YYYY-MM).
 */
export function pruneEntriesBeforeMonth<T>(
  map: Record<string, T>,
  monthKey: string
): Record<string, T> {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return { ...map };
  const cutoff = `${monthKey}-01`;
  const next: Record<string, T> = {};
  for (const [key, value] of Object.entries(map)) {
    if (key >= cutoff) {
      next[key] = value;
    }
  }
  return next;
}

/**
 * Detects when the calendar month has changed for an org and clears stale
 * prior-month workplace drafts while preserving master data and historical records.
 */
export function ensureMonthlyRollover(
  orgId: string,
  todayKey: string
): { rolledOver: boolean; previousMonth: string | null; currentMonth: string } {
  const currentMonth = getMonthKey(todayKey);
  if (typeof window === 'undefined' || !/^\d{4}-\d{2}$/.test(currentMonth)) {
    return { rolledOver: false, previousMonth: null, currentMonth };
  }

  try {
    const markerKey = activeMonthStorageKey(orgId);
    const previousMonth = window.localStorage.getItem(markerKey);
    const rolledOver = previousMonth !== null && previousMonth !== currentMonth;

    if (previousMonth !== currentMonth) {
      const draftsKey = reportDraftWorkPlaceStorageKey(orgId);
      const rawDrafts = window.localStorage.getItem(draftsKey);
      if (rawDrafts) {
        const parsed = JSON.parse(rawDrafts);
        if (parsed && typeof parsed === 'object') {
          const pruned = pruneEntriesBeforeMonth(parsed as Record<string, unknown>, currentMonth);
          window.localStorage.setItem(draftsKey, JSON.stringify(pruned));
        }
      }
      window.localStorage.setItem(markerKey, currentMonth);
    }

    return { rolledOver, previousMonth, currentMonth };
  } catch {
    return { rolledOver: false, previousMonth: null, currentMonth };
  }
}

export function loadReportWorkPlaceForDate(orgId: string, dateKey: string): string | null {
  if (typeof window === 'undefined' || !dateKey) return null;
  try {
    const rawEntries = window.localStorage.getItem(reportEntriesStorageKey(orgId));
    if (rawEntries) {
      const parsed = JSON.parse(rawEntries) as Record<string, { workPlace?: unknown }>;
      const entryWorkPlace = parsed?.[dateKey]?.workPlace;
      if (typeof entryWorkPlace === 'string' && entryWorkPlace.trim()) {
        return entryWorkPlace.trim();
      }
    }
    const rawDrafts = window.localStorage.getItem(reportDraftWorkPlaceStorageKey(orgId));
    if (rawDrafts) {
      const drafts = JSON.parse(rawDrafts) as Record<string, unknown>;
      const draftWorkPlace = drafts?.[dateKey];
      if (typeof draftWorkPlace === 'string' && draftWorkPlace.trim()) {
        return draftWorkPlace.trim();
      }
    }
  } catch {
    // Ignore malformed storage or privacy-mode errors
  }
  return null;
}

export function getDefaultCampNameForDate(orgId: string, dateKey: string): string {
  return loadReportWorkPlaceForDate(orgId, dateKey) || DEFAULT_WORK_PLACE;
}

export function resolveCampIdsByName(
  campName: string | null | undefined,
  camps: readonly { id: string; name: string; archived_at?: string | null }[]
): string[] {
  const target = (campName ?? '').trim().toLowerCase();
  if (!target) return [];
  const ids: string[] = [];
  for (const camp of camps) {
    if (camp.archived_at) continue;
    if (camp.name.trim().toLowerCase() === target) {
      ids.push(camp.id);
    }
  }
  return ids;
}

export function saveReportDraftWorkPlace(orgId: string, dateKey: string, workPlace: string): void {
  if (typeof window === 'undefined' || !dateKey) return;
  const trimmed = workPlace.trim();
  if (!trimmed) return;
  try {
    const key = reportDraftWorkPlaceStorageKey(orgId);
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const next = parsed && typeof parsed === 'object' ? { ...parsed, [dateKey]: trimmed } : { [dateKey]: trimmed };
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}
