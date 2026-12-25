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
