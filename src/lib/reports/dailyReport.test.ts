import assert from 'node:assert/strict';
import test from 'node:test';
import type { VisitItem } from '../../types/crm';
import {
  buildCampCycleStatus,
  buildDailyReport,
  buildDoctorVisitRecencyMap,
  calculateOrderAmount,
  computeDailyScriptTotals,
  diffDateKeys,
  findLatestSavedDcrDateKey,
  formatDailyReportCsv,
  formatDailyReportText,
  formatEveningScript,
  formatLastVisitLabel,
  formatMorningScript,
  formatReportDisplayDate,
  getDefaultCallScheduleForCampDate,
  isSundayDateKey,
  listMonthRecords,
  normalizePobOrders,
  pruneEntriesBeforeMonth,
  resolveCampIdsByName,
  resolveDcrContinuationDateKey,
  resolveEntryTodayPob,
  shiftDateKey,
  shiftMonthKey,
  sortDoctorsByOldestVisit,
  sumPobOrders,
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

test('Morning and Evening scripts match exact required format and cumulative totals', () => {
  assert.equal(formatReportDisplayDate('2026-12-25'), '25/12/2026');

  const morning = formatMorningScript('2026-12-25', 'Proddatur');
  assert.equal(
    morning,
    [
      'Good Morning Sir!',
      "Today's Daily Work Report",
      'Date : 25/12/2026',
      'Name : Aslam K. S.',
      'HQ : Proddatur',
      'Work Place : Proddatur',
    ].join('\n')
  );

  const entries = {
    '2026-12-22': {
      workPlace: 'Jammalamadugu',
      doctorsVisited: 10,
      chemistsVisited: 5,
      weekNewConversions: 2,
      todayPob: 1000,
    },
    '2026-12-25': {
      workPlace: 'Proddatur',
      doctorsVisited: 8,
      chemistsVisited: 4,
      weekNewConversions: 1,
      todayPob: 500,
    },
  };
  const totals = computeDailyScriptTotals('2026-12-25', entries, {
    doctors: 50,
    chemists: 20,
    conversions: 3,
    pob: 2000,
  });
  assert.equal(totals.weekLabel, '4th');
  assert.equal(totals.cumDoctors, 68);
  assert.equal(totals.cumChemists, 29);
  assert.equal(totals.weekCumNewConversions, 3);
  assert.equal(totals.totalNewConversions, 6);
  assert.equal(totals.cumPob, 3500);

  const evening = formatEveningScript('2026-12-25', 'Proddatur', totals);
  assert.equal(
    evening,
    [
      'Good Evening Sir!',
      "Today's Daily Work Report",
      '',
      'Date : 25/12/2026',
      'Name : Aslam K. S.',
      'HQ : Proddatur',
      'Work Place : Proddatur',
      'No. of Drs Visited : 8',
      'Cum Drs. : 68',
      'No. of Chs. : 4',
      'Cum Chs. : 29',
      '4th Week New Conversions : 1',
      '4th Week Cum New Conversions : 3',
      'Total New Conversions : 6',
      "Today's POB : ₹ 500",
      'Cum POB : ₹ 3,500',
      '',
      'THANK YOU',
      'GOOD NIGHT SIR',
    ].join('\n')
  );

  const largeEvening = formatEveningScript('2026-12-25', 'Proddatur', {
    ...totals,
    todayPob: 12300,
    cumPob: 124500,
  });
  assert.match(largeEvening, /Today's POB : ₹ 12,300/);
  assert.match(largeEvening, /Cum POB : ₹ 1,24,500/);
});

test('14-day camp cycle tracker computes cross-month elapsed days and statuses', () => {
  assert.equal(diffDateKeys('2026-12-10', '2026-11-28'), 12);
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');

  const entries = {
    '2026-11-25': { workPlace: 'Porumamilla/Kalasapadu', doctorsVisited: 6, chemistsVisited: 3, weekNewConversions: 0, todayPob: 0 },
    '2026-11-28': { workPlace: 'Jammalamadugu', doctorsVisited: 8, chemistsVisited: 4, weekNewConversions: 1, todayPob: 300 },
    '2026-12-07': { workPlace: 'Mydukuru/GV Satram', doctorsVisited: 7, chemistsVisited: 2, weekNewConversions: 0, todayPob: 100 },
    '2026-12-10': { workPlace: 'Proddatur', doctorsVisited: 10, chemistsVisited: 5, weekNewConversions: 2, todayPob: 500 },
  };

  const camps = [
    'Proddatur',
    'Jammalamadugu',
    'Mydukuru/GV Satram',
    'Yerraguntla/Kamalapuram',
    'Porumamilla/Kalasapadu',
  ] as const;

  const statuses = buildCampCycleStatus(camps, '2026-12-10', entries);
  assert.equal(statuses[0].state, 'today');
  assert.equal(statuses[0].daysSince, 0);
  assert.equal(statuses[1].state, 'due_soon');
  assert.equal(statuses[1].daysSince, 12);
  assert.equal(statuses[1].daysRemaining, 2);
  assert.equal(statuses[2].state, 'ok');
  assert.equal(statuses[2].daysSince, 3);
  assert.equal(statuses[3].state, 'never');
  assert.equal(statuses[3].lastDateKey, null);
  assert.equal(statuses[4].state, 'overdue');
  assert.equal(statuses[4].daysSince, 15);
  assert.equal(statuses[4].daysRemaining, -1);

  const decRecords = listMonthRecords('2026-12', entries);
  assert.equal(decRecords.length, 2);
  assert.equal(decRecords[0].dateKey, '2026-12-10');
  assert.equal(decRecords[1].dateKey, '2026-12-07');

  const todayCheck = buildCampCycleStatus(
    ['Proddatur'],
    '2026-12-25',
    {
      '2026-12-17': { workPlace: 'Proddatur', doctorsVisited: 5, chemistsVisited: 2, weekNewConversions: 0, todayPob: 0 },
      '2026-12-28': { workPlace: 'Proddatur', doctorsVisited: 1, chemistsVisited: 1, weekNewConversions: 0, todayPob: 0 },
    }
  );
  assert.equal(todayCheck[0].lastDateKey, '2026-12-17');
  assert.equal(todayCheck[0].daysSince, 8);
  assert.equal(todayCheck[0].daysRemaining, 6);
  assert.equal(todayCheck[0].state, 'ok');
});

test('unrecorded day defaults to 10 doctors and 10 chemists and stays consistent with cumulative totals', () => {
  const entries = {
    '2026-12-24': {
      workPlace: 'Proddatur',
      doctorsVisited: 12,
      chemistsVisited: 9,
      weekNewConversions: 1,
      todayPob: 400,
    },
  };
  const totals = computeDailyScriptTotals('2026-12-25', entries);
  assert.equal(totals.doctorsVisited, 10);
  assert.equal(totals.cumDoctors, 22);
  assert.equal(totals.chemistsVisited, 10);
  assert.equal(totals.cumChemists, 19);
  assert.equal(totals.weekNewConversions, 0);
  assert.equal(totals.weekCumNewConversions, 1);
  assert.equal(totals.todayPob, 0);
  assert.equal(totals.cumPob, 400);
});

test('Sundays are detected and excluded from totals, camp cycle tracking, and history', () => {
  assert.equal(isSundayDateKey('2026-12-27'), true);
  assert.equal(isSundayDateKey('2026-12-26'), false);
  assert.equal(isSundayDateKey('2026-12-28'), false);

  const entries = {
    '2026-12-26': {
      workPlace: 'Proddatur',
      doctorsVisited: 10,
      chemistsVisited: 10,
      weekNewConversions: 1,
      todayPob: 200,
    },
    '2026-12-27': {
      workPlace: 'Jammalamadugu',
      doctorsVisited: 5,
      chemistsVisited: 5,
      weekNewConversions: 3,
      todayPob: 999,
    },
  };

  const sundayTotals = computeDailyScriptTotals('2026-12-27', entries);
  assert.equal(sundayTotals.doctorsVisited, 0);
  assert.equal(sundayTotals.chemistsVisited, 0);
  assert.equal(sundayTotals.cumDoctors, 10);
  assert.equal(sundayTotals.cumChemists, 10);
  assert.equal(sundayTotals.cumPob, 200);

  const unrecordedSundayTotals = computeDailyScriptTotals('2026-12-20', {});
  assert.equal(unrecordedSundayTotals.doctorsVisited, 0);
  assert.equal(unrecordedSundayTotals.cumDoctors, 0);

  const cycle = buildCampCycleStatus(['Jammalamadugu'], '2026-12-28', entries);
  assert.equal(cycle[0].lastDateKey, null);
  assert.equal(cycle[0].state, 'never');

  const records = listMonthRecords('2026-12', entries);
  assert.equal(records.length, 1);
  assert.equal(records[0].dateKey, '2026-12-26');
});

test('DCR doctors sort by oldest tracked visit first and format days-ago labels', () => {
  const doctors = [
    { id: 'd-alpha', name: 'Dr. Alpha', last_visit_at: null },
    { id: 'd-today', name: 'Dr. Beta', last_visit_at: makeIso(2026, 12, 25, 9, 0) },
    { id: 'd-oldest', name: 'Dr. Zebra', last_visit_at: makeIso(2026, 12, 10, 10, 0) },
    { id: 'd-mid', name: 'Dr. Kiran', last_visit_at: makeIso(2026, 12, 24, 15, 0) },
    { id: 'd-never2', name: 'Dr. Aanya', last_visit_at: null },
  ];

  // Visits array includes a newer visit for Dr. Zebra overriding older last_visit_at?
  // Let's test merging: Dr. Zebra gets updated to 12 days ago (2026-12-13), still oldest!
  const visits = [
    { doctor_id: 'd-oldest', visited_at: makeIso(2026, 12, 13, 11, 0) },
    { doctor_id: 'd-mid', visited_at: makeIso(2026, 12, 20, 9, 0) }, // older than doc.last_visit_at (2026-12-24), ignored
  ];

  const recency = buildDoctorVisitRecencyMap(doctors, visits, '2026-12-25');
  const sorted = sortDoctorsByOldestVisit(doctors, recency);

  assert.deepEqual(
    sorted.map((d) => d.id),
    ['d-oldest', 'd-mid', 'd-today', 'd-never2', 'd-alpha']
  );

  assert.equal(formatLastVisitLabel(recency.get('d-oldest')), '12 days ago · 13/12/2026');
  assert.equal(formatLastVisitLabel(recency.get('d-mid')), '1 day ago · 24/12/2026');
  assert.equal(formatLastVisitLabel(recency.get('d-today')), 'Visited today · 25/12/2026');
  assert.equal(formatLastVisitLabel(recency.get('d-alpha')), 'Not visited yet');
});

test('getDefaultCallScheduleForCampDate picks Tue & Fri or Everyday for Proddatur and Any schedule for other camps', () => {
  // 2026-12-22 is Tuesday, 2026-12-25 is Friday, 2026-12-24 is Thursday, 2026-12-26 is Saturday
  assert.equal(getDefaultCallScheduleForCampDate('Proddatur', '2026-12-22'), 'Tue & Fri');
  assert.equal(getDefaultCallScheduleForCampDate('proddatur', '2026-12-25'), 'Tue & Fri');
  assert.equal(getDefaultCallScheduleForCampDate('Proddatur', '2026-12-24'), 'Everyday');
  assert.equal(getDefaultCallScheduleForCampDate('Proddatur', '2026-12-26'), 'Everyday');
  assert.equal(getDefaultCallScheduleForCampDate('Jammalamadugu', '2026-12-22'), '');
  assert.equal(getDefaultCallScheduleForCampDate('Jammalamadugu', '2026-12-25'), '');
  assert.equal(getDefaultCallScheduleForCampDate('Mydukuru/GV Satram', '2026-12-24'), '');
});

test('1st of month resets cumulative totals and prunes prior-month drafts across Dec -> Jan', () => {
  const entries = {
    '2026-12-30': {
      workPlace: 'Jammalamadugu',
      doctorsVisited: 14,
      chemistsVisited: 12,
      weekNewConversions: 4,
      todayPob: 5000,
    },
    '2026-12-31': {
      workPlace: 'Proddatur',
      doctorsVisited: 11,
      chemistsVisited: 9,
      weekNewConversions: 2,
      todayPob: 2500,
    },
  };

  // On Jan 1, prior December numbers do NOT carry over into cumulative totals
  const jan1Unrecorded = computeDailyScriptTotals('2027-01-01', entries);
  assert.equal(jan1Unrecorded.cumDoctors, jan1Unrecorded.doctorsVisited);
  assert.equal(jan1Unrecorded.cumChemists, jan1Unrecorded.chemistsVisited);
  assert.equal(jan1Unrecorded.weekCumNewConversions, 0);
  assert.equal(jan1Unrecorded.totalNewConversions, 0);
  assert.equal(jan1Unrecorded.cumPob, 0);
  assert.equal(listMonthRecords('2027-01', entries).length, 0);

  // On Jan 1 with explicit zero entry, everything is strictly 0
  const jan1Zero = computeDailyScriptTotals('2027-01-01', {
    ...entries,
    '2027-01-01': {
      workPlace: 'Proddatur',
      doctorsVisited: 0,
      chemistsVisited: 0,
      weekNewConversions: 0,
      todayPob: 0,
    },
  });
  assert.equal(jan1Zero.cumDoctors, 0);
  assert.equal(jan1Zero.cumChemists, 0);
  assert.equal(jan1Zero.weekCumNewConversions, 0);
  assert.equal(jan1Zero.totalNewConversions, 0);
  assert.equal(jan1Zero.cumPob, 0);

  // Draft pruning drops prior-month entries while preserving current-month entries
  const drafts = {
    '2026-11-30': 'Mydukuru/GV Satram',
    '2026-12-31': 'Jammalamadugu',
    '2027-01-01': 'Proddatur',
    '2027-01-02': 'Jammalamadugu',
  };
  assert.deepEqual(pruneEntriesBeforeMonth(drafts, '2027-01'), {
    '2027-01-01': 'Proddatur',
    '2027-01-02': 'Jammalamadugu',
  });
});

test('resolveCampIdsByName matches active camps case-insensitively and ignores archived camps', () => {
  const camps = [
    { id: 'c1', name: 'Proddatur', archived_at: null },
    { id: 'c2', name: 'Jammalamadugu', archived_at: null },
    { id: 'c3', name: 'jammalamadugu', archived_at: '2026-11-01T00:00:00Z' },
    { id: 'c4', name: ' Mydukuru/GV Satram ', archived_at: null },
  ];
  assert.deepEqual(resolveCampIdsByName('jammalamadugu', camps), ['c2']);
  assert.deepEqual(resolveCampIdsByName('  MYDUKURU/GV SATRAM ', camps), ['c4']);
  assert.deepEqual(resolveCampIdsByName('Unknown Camp', camps), []);
  assert.deepEqual(resolveCampIdsByName('', camps), []);
});

test('itemized product POB orders calculate qty x rate, normalize safely, and drive totals', () => {
  assert.equal(calculateOrderAmount(10, 120.55), 1205.5);
  assert.equal(calculateOrderAmount(3, 100.1), 300.3);
  assert.equal(calculateOrderAmount(-2, 100), 0);

  const dirty = [
    {
      id: 'o1',
      productId: 'p1',
      productName: ' CardioMax ',
      partyName: ' Sri Sai Medical ',
      qty: 10,
      rate: 120.5,
      amount: 0, // recalculated from qty * rate
      createdAt: '2026-12-26T09:00:00Z',
    },
    {
      id: 'o2',
      label: 'GlucoNorm',
      amount: 200.2,
      createdAt: '2026-12-26T10:00:00Z',
    },
    { id: 'bad1', label: 'Negative', amount: -50, createdAt: '' },
    { id: '', label: 'No id', amount: 500, createdAt: '' },
    null,
  ];
  const normalized = normalizePobOrders(dirty);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].productName, 'CardioMax');
  assert.equal(normalized[0].partyName, 'Sri Sai Medical');
  assert.equal(normalized[0].label, 'CardioMax · Sri Sai Medical');
  assert.equal(normalized[0].amount, 1205);
  assert.equal(normalized[1].qty, 1);
  assert.equal(normalized[1].rate, 200.2);
  assert.equal(sumPobOrders(normalized), 1405);

  const entries = {
    '2026-12-25': {
      workPlace: 'Proddatur',
      doctorsVisited: 10,
      chemistsVisited: 10,
      weekNewConversions: 0,
      todayPob: 1000,
    },
    '2026-12-26': {
      workPlace: 'Proddatur',
      doctorsVisited: 10,
      chemistsVisited: 10,
      weekNewConversions: 0,
      todayPob: 999,
      pobOrders: normalized,
    },
  };

  assert.equal(resolveEntryTodayPob(entries['2026-12-25']), 1000);
  assert.equal(resolveEntryTodayPob(entries['2026-12-26']), 1405);

  const totals = computeDailyScriptTotals('2026-12-26', entries);
  assert.equal(totals.todayPob, 1405);
  assert.equal(totals.cumPob, 2405);

  const records = listMonthRecords('2026-12', entries);
  assert.equal(records[0].todayPob, 1405);
});

test('scheme-based PTR orders multiply box quantity by paid scheme units and preserve metadata', () => {
  // 1 box of 10+2 at PTR ₹70 = 10 billed (+2 free) × ₹70 = ₹700
  assert.equal(calculateOrderAmount(1, 70, 10, 2), 700);
  // Bulk: 2 boxes of 10+2 = 20 billed (+4 free) × ₹70 = ₹1400
  assert.equal(calculateOrderAmount(2, 70, 10, 2), 1400);
  // Bulk: 5 boxes of 10+5 = 50 billed (+25 free) × ₹120 = ₹6000
  assert.equal(calculateOrderAmount(5, 120, 10, 5), 6000);
  // No scheme / missing offer falls back to qty × PTR
  assert.equal(calculateOrderAmount(3, 100, 10, 0), 300);
  assert.equal(calculateOrderAmount(3, 100), 300);

  const normalized = normalizePobOrders([
    {
      id: 's1',
      productId: 'pr-1002',
      productName: 'Metformax SR',
      qty: 2,
      rate: 70,
      scheme: '10+2',
      schemePaid: 10,
      schemeOffer: 2,
      amount: 0,
      createdAt: '2026-12-26T10:00:00Z',
    },
    {
      id: 's2',
      productId: 'pr-1004',
      productName: 'Montair Plus',
      qty: 1,
      rate: 115.71,
      schemePaid: 5,
      schemeOffer: 1,
      amount: 0,
      createdAt: '2026-12-26T10:05:00Z',
    },
    {
      id: 's3',
      productName: 'Custom Item',
      qty: 4,
      rate: 50,
      amount: 0,
      createdAt: '2026-12-26T10:10:00Z',
    },
  ]);

  assert.equal(normalized[0].scheme, '10+2');
  assert.equal(normalized[0].schemePaid, 10);
  assert.equal(normalized[0].schemeOffer, 2);
  assert.equal(normalized[0].amount, 1400);

  assert.equal(normalized[1].scheme, '5+1');
  assert.equal(normalized[1].amount, 578.55);

  assert.equal(normalized[2].scheme, undefined);
  assert.equal(normalized[2].amount, 200);

  assert.equal(sumPobOrders(normalized), 2179);
});

test('DCR continuation date advances 1 day past latest saved bundle or off-day and falls back when empty', () => {
  // No saved bundles or off-days -> fallback
  assert.equal(findLatestSavedDcrDateKey([], {}), null);
  assert.equal(resolveDcrContinuationDateKey([], {}, '2026-12-27'), '2026-12-27');

  // Non-Camp visits are ignored
  const nonCamp = [{ visited_at: makeIso(2026, 12, 29, 10, 0), notes: 'Regular follow-up' }];
  assert.equal(findLatestSavedDcrDateKey(nonCamp, {}), null);
  assert.equal(resolveDcrContinuationDateKey(nonCamp, {}, '2026-12-27'), '2026-12-27');

  // Picks latest Camp visit
  const campVisits = [
    { visited_at: makeIso(2026, 12, 20, 10, 0), notes: 'Camp: Proddatur' },
    { visited_at: makeIso(2026, 12, 23, 10, 0), notes: 'Camp: Jammalamadugu — quick note' },
    { visited_at: makeIso(2026, 12, 28, 10, 0), notes: 'Clinic call' },
  ];
  assert.equal(findLatestSavedDcrDateKey(campVisits, {}), '2026-12-23');
  assert.equal(resolveDcrContinuationDateKey(campVisits, {}, '2026-12-27'), '2026-12-24');

  // Off-days newer than last Camp visit win
  assert.equal(
    resolveDcrContinuationDateKey(campVisits, { '2026-12-25': 'holiday' }, '2026-12-27'),
    '2026-12-26'
  );

  // Crosses month/year boundary cleanly
  assert.equal(
    resolveDcrContinuationDateKey(
      [{ visited_at: makeIso(2026, 12, 31, 10, 0), notes: 'Camp: Proddatur' }],
      {},
      '2026-12-27'
    ),
    '2027-01-01'
  );
});
