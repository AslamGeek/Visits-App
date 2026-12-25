import assert from 'node:assert/strict';
import test from 'node:test';
import type { VisitItem } from '../../types/crm';
import {
  buildDailyReport,
  formatDailyReportCsv,
  formatDailyReportText,
  shiftDateKey,
  toLocalDateKey,
} from './dailyReport';

function makeIso(y: number, m: number, d: number, hh: number, mm: number): string {
  return new Date(y, m - 1, d, hh, mm, 0).toISOString();
}

const sampleDoctors = [
  {
    id: 'doc-1',
    name: 'Dr. Asha Rao',
    specialty: 'Cardiology',
    area: 'Jayanagar',
    city: 'Bengaluru',
    clinic_name: 'Pulse Clinic',
    phone: '9845011111',
  },
  {
    id: 'doc-2',
    name: 'Dr. Vikram Patel',
    specialty: 'Diabetology',
    area: 'Indiranagar',
    city: 'Bengaluru',
    clinic_name: 'Care Center',
    phone: '9845022222',
  },
];

const sampleVisits: VisitItem[] = [
  {
    id: 'v-1',
    organization_id: 'org-1',
    doctor_id: 'doc-1',
    doctor_name: 'Dr. Asha Rao',
    doctor_specialty: 'Cardiology',
    visited_at: makeIso(2026, 12, 25, 10, 30),
    notes: 'Shared clinical update',
    follow_up_date: '2026-12-30',
    follow_up_status: 'pending',
    product_ids: ['p-1', 'p-2'],
    product_names: ['CardioMax', 'LipidGuard'],
    created_at: makeIso(2026, 12, 25, 10, 30),
    updated_at: makeIso(2026, 12, 25, 10, 30),
  },
  {
    id: 'v-2',
    organization_id: 'org-1',
    doctor_id: 'doc-1',
    doctor_name: 'Dr. Asha Rao',
    doctor_specialty: 'Cardiology',
    visited_at: makeIso(2026, 12, 25, 16, 15),
    notes: 'Evening sample drop',
    follow_up_date: null,
    follow_up_status: 'none',
    product_ids: ['p-1'],
    product_names: ['CardioMax'],
    created_at: makeIso(2026, 12, 25, 16, 15),
    updated_at: makeIso(2026, 12, 25, 16, 15),
  },
  {
    id: 'v-3',
    organization_id: 'org-1',
    doctor_id: 'doc-2',
    doctor_name: 'Dr. Vikram Patel',
    doctor_specialty: 'Diabetology',
    visited_at: makeIso(2026, 12, 24, 11, 0),
    notes: 'Previous day call',
    follow_up_date: null,
    follow_up_status: 'none',
    product_ids: ['p-3'],
    product_names: ['GlucoNorm'],
    created_at: makeIso(2026, 12, 24, 11, 0),
    updated_at: makeIso(2026, 12, 24, 11, 0),
  },
];

test('shiftDateKey moves forward and backward cleanly across day boundaries', () => {
  assert.equal(shiftDateKey('2026-12-25', -1), '2026-12-24');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(toLocalDateKey(makeIso(2026, 12, 25, 0, 5)), '2026-12-25');
});

test('buildDailyReport filters by date, deduplicates doctors, and ranks products', () => {
  const report = buildDailyReport(sampleVisits, sampleDoctors, '2026-12-25');
  assert.equal(report.totalVisits, 2);
  assert.equal(report.uniqueDoctors, 1);
  assert.equal(report.uniqueProducts, 2);
  assert.equal(report.followUpsSet, 1);
  assert.deepEqual(report.productsBreakdown, [
    { name: 'CardioMax', count: 2 },
    { name: 'LipidGuard', count: 1 },
  ]);
  assert.equal(report.rows[0].location, 'Jayanagar, Bengaluru');
  assert.equal(report.rows[0].clinicName, 'Pulse Clinic');
});

test('formatDailyReportText includes key summary metrics and doctor call details', () => {
  const report = buildDailyReport(sampleVisits, sampleDoctors, '2026-12-25');
  const text = formatDailyReportText(report, 'Bengaluru South');
  assert.match(text, /Daily Call Report — 2026-12-25 \(Bengaluru South\)/);
  assert.match(text, /Calls: 2 \| Doctors: 1 \| Products: 2 \| Follow-ups: 1/);
  assert.match(text, /Dr\. Asha Rao/);
  assert.match(text, /CardioMax, LipidGuard/);
});

test('formatDailyReportCsv escapes commas, quotes, and formula prefixes', () => {
  const report = buildDailyReport(
    [
      {
        ...sampleVisits[0],
        notes: '=SUM(A1:A2), "quoted"',
      },
    ],
    sampleDoctors,
    '2026-12-25'
  );
  const csv = formatDailyReportCsv(report);
  assert.match(csv, /"'=SUM\(A1:A2\), ""quoted"""/);
});
