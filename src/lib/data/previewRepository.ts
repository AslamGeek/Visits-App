import type {
  Camp,
  CampInput,
  Doctor,
  DoctorDetail,
  DoctorFilters,
  DoctorInput,
  DoctorListItem,
  Hospital,
  HospitalInput,
  ImportBatchSummary,
  Pharmacy,
  PharmacyInput,
  PaginatedResult,
  Product,
  ProductInput,
  VisitInput,
  VisitItem,
} from '../../types/crm';
import { createUuid, getMeta, getOfflineDb, setMeta } from '../offline/db';
import {
  getEffectivePrescriberStatus,
  parseDoctorMeta,
  sanitizeDoctorNotesForProducts,
} from '../doctors/doctorMeta';
import type { CrmRepository } from './repository';

export const PREVIEW_ORG_ID = '00000000-0000-4000-8000-000000000001';
export const PRESET_CAMP_NAMES = [
  'Proddatur',
  'Jammalamadugu',
  'Mydukuru/GV Satram',
  'Yerraguntla/Kamalapuram',
  'Porumamilla/Kalasapadu',
] as const;
const SEED_FLAG_KEY = 'preview_seeded_v1';
const PRESET_CAMPS_FLAG_KEY = 'preset_camps_v1';
const PRODUCT_META_SEED_FLAG_KEY = 'product_meta_seeded_v1';

const SEED_PRODUCT_DESCRIPTIONS: Record<string, string> = {
  'pr-1001': [
    'MRP: 145',
    'PTR: 103.57',
    'PTS: 93.21',
    'Scheme: 10+1',
    'Pack: 10x10 Tabs',
    'Form: Tablet',
    'GST: 5%',
    'HSN: 30049099',
    'Once-daily ARB for hypertension management.',
  ].join('\n'),
  'pr-1002': [
    'MRP: 98',
    'PTR: 70',
    'PTS: 63',
    'Scheme: 10+2',
    'Pack: 10x15 Tabs',
    'Form: Tablet',
    'GST: 5%',
    'HSN: 30049099',
    'Sustained-release glycemic control tablet.',
  ].join('\n'),
  'pr-1003': [
    'MRP: 185',
    'PTR: 132.14',
    'PTS: 118.93',
    'Scheme: 10+1',
    'Pack: 10x10 Caps',
    'Form: Capsule',
    'GST: 5%',
    'HSN: 30049099',
    'Dual-action GERD and dyspepsia capsule.',
  ].join('\n'),
  'pr-1004': [
    'MRP: 162',
    'PTR: 115.71',
    'PTS: 104.14',
    'Scheme: 5+1',
    'Pack: 10x10 Tabs',
    'Form: Tablet',
    'GST: 5%',
    'HSN: 30049099',
    'Allergic rhinitis and mild asthma prophylaxis.',
  ].join('\n'),
  'pr-1005': [
    'MRP: 240',
    'PTR: 171.43',
    'PTS: 154.29',
    'Scheme: 10+1',
    'Pack: 10x10 Tabs',
    'Form: Tablet',
    'GST: 5%',
    'HSN: 30045090',
    'Diabetic neuropathy support formulation.',
  ].join('\n'),
  'pr-1006': [
    'MRP: 130',
    'PTR: 92.86',
    'PTS: 83.57',
    'Scheme: None',
    'Pack: 10x10 Tabs',
    'Form: Tablet',
    'GST: 5%',
    'HSN: 30042019',
    'Legacy SKU kept archived for historical records.',
  ].join('\n'),
};

async function ensureProductMetaSeeded(): Promise<void> {
  const already = await getMeta(PRODUCT_META_SEED_FLAG_KEY);
  if (already === 'true') return;

  const db = await getOfflineDb();
  const tx = db.transaction('products', 'readwrite');
  for (const [id, enrichedDescription] of Object.entries(SEED_PRODUCT_DESCRIPTIONS)) {
    const existing = await tx.store.get(id);
    if (!existing) continue;
    if (/^MRP:\s*/im.test(existing.description ?? '')) continue;
    await tx.store.put({ ...existing, description: enrichedDescription });
  }
  await tx.done;
  await setMeta(PRODUCT_META_SEED_FLAG_KEY, 'true');
}

async function ensurePresetCampsSeeded(): Promise<void> {
  const already = await getMeta(PRESET_CAMPS_FLAG_KEY);
  if (already === 'true') return;

  const db = await getOfflineDb();
  const existing = await db.getAllFromIndex('camps', 'by-org', PREVIEW_ORG_ID);
  const existingKeys = new Set(existing.map((c) => c.name.trim().toLowerCase()));
  const nowIso = new Date().toISOString();

  const tx = db.transaction('camps', 'readwrite');
  for (let i = 0; i < PRESET_CAMP_NAMES.length; i++) {
    const name = PRESET_CAMP_NAMES[i];
    if (existingKeys.has(name.toLowerCase())) continue;
    await tx.objectStore('camps').put({
      id: `cm-preset-${i + 1}`,
      organization_id: PREVIEW_ORG_ID,
      name,
      camp_date: null,
      venue: null,
      area: null,
      city: null,
      description: null,
      status: 'planned',
      archived_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }
  await tx.done;
  await setMeta(PRESET_CAMPS_FLAG_KEY, 'true');
}

let seedPromise: Promise<void> | null = null;

function ensurePreviewSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runPreviewSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runPreviewSeed(): Promise<void> {
  const already = await getMeta(SEED_FLAG_KEY);
  if (already === 'true') {
    await ensurePresetCampsSeeded();
    await ensureProductMetaSeeded();
    return;
  }

  const db = await getOfflineDb();
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
  const dateOffset = (d: number) => new Date(now.getTime() + d * 86400000).toISOString().slice(0, 10);

  const h1 = 'h-1001', h2 = 'h-1002', h3 = 'h-1003', h4 = 'h-1004';
  const hospitals: Hospital[] = [
    {
      id: h1, organization_id: PREVIEW_ORG_ID, name: 'Apollo Multispeciality Hospital',
      phone: '+91 80 2630 4050', alternate_phone: null, email: 'desk@apolloblr.example',
      address: '154/11 Bannerghatta Road', area: 'Bannerghatta', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560076',
      notes: 'OPD visiting hours: 10:30 AM – 1:00 PM Tue/Thu', is_active: true, archived_at: null,
      created_at: daysAgo(45), updated_at: daysAgo(4),
    },
    {
      id: h2, organization_id: PREVIEW_ORG_ID, name: 'St. Martha Heart & Care Centre',
      phone: '+91 80 2227 5081', alternate_phone: null, email: null,
      address: 'Nrupathunga Road, Near RBI', area: 'Sampangi Rama Nagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560001',
      notes: 'Cardiology wing on 3rd floor', is_active: true, archived_at: null,
      created_at: daysAgo(40), updated_at: daysAgo(6),
    },
    {
      id: h3, organization_id: PREVIEW_ORG_ID, name: 'Manipal Northside Hospital',
      phone: '+91 80 2346 0460', alternate_phone: null, email: null,
      address: '71, 11th Main Road, Malleswaram', area: 'Malleswaram', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560003',
      notes: 'Prior reception token required', is_active: true, archived_at: null,
      created_at: daysAgo(35), updated_at: daysAgo(12),
    },
    {
      id: h4, organization_id: PREVIEW_ORG_ID, name: 'Cloudnine Maternity & Kids',
      phone: '+91 80 6799 9999', alternate_phone: null, email: null,
      address: '47, 17th Cross, Jayanagar 3rd Block', area: 'Jayanagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560011',
      notes: 'Pediatric desk accepts reps after 2 PM', is_active: true, archived_at: null,
      created_at: daysAgo(30), updated_at: daysAgo(3),
    },
  ];

  const ph1 = 'ph-1001', ph2 = 'ph-1002', ph3 = 'ph-1003', ph4 = 'ph-1004', ph5 = 'ph-1005';
  const pharmacies: Pharmacy[] = [
    {
      id: ph1, organization_id: PREVIEW_ORG_ID, name: 'MedPlus Jayanagar Main',
      contact_person: 'Suresh Nair', phone: '+91 98450 22110', alternate_phone: null, email: null,
      address: '11th Main, 4th Block, Jayanagar', area: 'Jayanagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560011',
      notes: 'Key stockist for cardiovascular portfolio', is_active: true, archived_at: null,
      created_at: daysAgo(40), updated_at: daysAgo(2),
    },
    {
      id: ph2, organization_id: PREVIEW_ORG_ID, name: 'Wellness Forever Malleswaram',
      contact_person: 'Kavita Rao', phone: '+91 98801 44320', alternate_phone: null, email: null,
      address: '8th Cross, Sampige Road', area: 'Malleswaram', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560003',
      notes: 'Monthly stock review every 1st Monday', is_active: true, archived_at: null,
      created_at: daysAgo(38), updated_at: daysAgo(5),
    },
    {
      id: ph3, organization_id: PREVIEW_ORG_ID, name: 'Sri Venkateshwara Medicals',
      contact_person: 'Ramesh Shetty', phone: '+91 99002 67812', alternate_phone: null, email: null,
      address: 'Opp. Apollo Gate 2, Bannerghatta Rd', area: 'Bannerghatta', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560076',
      notes: 'Fast-moving diabetes and antibiotic SKUs', is_active: true, archived_at: null,
      created_at: daysAgo(36), updated_at: daysAgo(1),
    },
    {
      id: ph4, organization_id: PREVIEW_ORG_ID, name: 'HealthGlow Pharmacy Indiranagar',
      contact_person: 'Deepak Menon', phone: '+91 97400 55419', alternate_phone: null, email: null,
      address: '100 Feet Road, Near CMH Metro', area: 'Indiranagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560038',
      notes: 'Check cold-chain availability before promo', is_active: true, archived_at: null,
      created_at: daysAgo(28), updated_at: daysAgo(7),
    },
    {
      id: ph5, organization_id: PREVIEW_ORG_ID, name: 'City Care Chemists',
      contact_person: 'Anil Kulkarni', phone: '+91 98451 99041', alternate_phone: null, email: null,
      address: '27th Main, HSR Layout Sector 1', area: 'HSR Layout', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560102',
      notes: 'Covers evening clinic prescriptions', is_active: true, archived_at: null,
      created_at: daysAgo(25), updated_at: daysAgo(8),
    },
  ];

  const p1 = 'pr-1001', p2 = 'pr-1002', p3 = 'pr-1003', p4 = 'pr-1004', p5 = 'pr-1005', p6 = 'pr-1006';
  const products: Product[] = [
    {
      id: p1, organization_id: PREVIEW_ORG_ID, name: 'Telmivas 40', brand_name: 'Telmisartan 40mg',
      category: 'Cardiology', description: SEED_PRODUCT_DESCRIPTIONS[p1],
      is_active: true, archived_at: null, created_at: daysAgo(60), updated_at: daysAgo(10),
    },
    {
      id: p2, organization_id: PREVIEW_ORG_ID, name: 'GlycoSure XR 500', brand_name: 'Metformin ER 500mg',
      category: 'Diabetology', description: SEED_PRODUCT_DESCRIPTIONS[p2],
      is_active: true, archived_at: null, created_at: daysAgo(60), updated_at: daysAgo(8),
    },
    {
      id: p3, organization_id: PREVIEW_ORG_ID, name: 'Pantacare D', brand_name: 'Pantoprazole + Domperidone',
      category: 'Gastroenterology', description: SEED_PRODUCT_DESCRIPTIONS[p3],
      is_active: true, archived_at: null, created_at: daysAgo(55), updated_at: daysAgo(14),
    },
    {
      id: p4, organization_id: PREVIEW_ORG_ID, name: 'Respiflow L', brand_name: 'Levocetirizine + Montelukast',
      category: 'Respiratory', description: SEED_PRODUCT_DESCRIPTIONS[p4],
      is_active: true, archived_at: null, created_at: daysAgo(50), updated_at: daysAgo(9),
    },
    {
      id: p5, organization_id: PREVIEW_ORG_ID, name: 'NeuroVerve Plus', brand_name: 'Methylcobalamin + ALA',
      category: 'Neurology', description: SEED_PRODUCT_DESCRIPTIONS[p5],
      is_active: true, archived_at: null, created_at: daysAgo(45), updated_at: daysAgo(6),
    },
    {
      id: p6, organization_id: PREVIEW_ORG_ID, name: 'CefoGuard 200', brand_name: 'Cefixime 200mg',
      category: 'Anti-Infective', description: SEED_PRODUCT_DESCRIPTIONS[p6],
      is_active: false, archived_at: daysAgo(12), created_at: daysAgo(90), updated_at: daysAgo(12),
    },
  ];

  const c1 = 'cm-1001', c2 = 'cm-1002', c3 = 'cm-1003';
  const camps: Camp[] = [
    {
      id: c1, organization_id: PREVIEW_ORG_ID, name: 'Cardiac Screening Camp – Jayanagar',
      camp_date: dateOffset(6), venue: 'Shalini Grounds Community Hall', area: 'Jayanagar', city: 'Bengaluru',
      description: 'Free ECG and blood pressure checkup organized with Apollo Cardiology team.',
      status: 'planned', archived_at: null, created_at: daysAgo(14), updated_at: daysAgo(2),
    },
    {
      id: c2, organization_id: PREVIEW_ORG_ID, name: 'Diabetes Awareness Drive',
      camp_date: dateOffset(-9), venue: 'Malleswaram Association Hall', area: 'Malleswaram', city: 'Bengaluru',
      description: 'HbA1c screening and diet counseling for 140 walk-in patients.',
      status: 'completed', archived_at: null, created_at: daysAgo(30), updated_at: daysAgo(8),
    },
    {
      id: c3, organization_id: PREVIEW_ORG_ID, name: 'Respiratory Wellness Clinic',
      camp_date: dateOffset(18), venue: 'Indiranagar Club Annex', area: 'Indiranagar', city: 'Bengaluru',
      description: 'Spirometry testing campaign with ENT and Pulmonology consultants.',
      status: 'planned', archived_at: null, created_at: daysAgo(7), updated_at: daysAgo(1),
    },
  ];

  const d1 = 'dr-1001', d2 = 'dr-1002', d3 = 'dr-1003', d4 = 'dr-1004',
        d5 = 'dr-1005', d6 = 'dr-1006', d7 = 'dr-1007', d8 = 'dr-1008';
  const doctors: Doctor[] = [
    {
      id: d1, organization_id: PREVIEW_ORG_ID, name: 'Dr. Arvind Subramanian',
      specialty: 'Cardiology', qualification: 'MD, DM (Cardiology)', registration_number: 'KMC-48219',
      phone: '+91 98450 11223', alternate_phone: '+91 80 2663 1144', email: 'arvind.sub@example.com',
      clinic_name: 'HeartBeat Specialty Clinic', primary_hospital_id: h1,
      address: '42, 9th Main, 4th Block', area: 'Jayanagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560011',
      notes: 'Prefers concise clinical trial reprints. Best window: 11:15 AM at Apollo OPD.',
      is_active: true, archived_at: null, created_at: daysAgo(40), updated_at: daysAgo(1),
    },
    {
      id: d2, organization_id: PREVIEW_ORG_ID, name: 'Dr. Meera Deshmukh',
      specialty: 'Diabetology', qualification: 'MD (Internal Medicine)', registration_number: 'KMC-51904',
      phone: '+91 98802 33415', alternate_phone: null, email: 'meera.d@example.com',
      clinic_name: 'SugarCare Metabolic Clinic', primary_hospital_id: h3,
      address: '14, 15th Cross, Sampige Road', area: 'Malleswaram', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560003',
      notes: 'High-volume prescriber for sustained-release Metformin.',
      is_active: true, archived_at: null, created_at: daysAgo(38), updated_at: daysAgo(2),
    },
    {
      id: d3, organization_id: PREVIEW_ORG_ID, name: 'Dr. Raghavendra Kulkarni',
      specialty: 'General Medicine', qualification: 'MBBS, MD', registration_number: 'KMC-39112',
      phone: '+91 99001 77621', alternate_phone: null, email: null,
      clinic_name: 'Kulkarni Family Polyclinic', primary_hospital_id: h2,
      address: '89, 27th Main, Sector 1', area: 'HSR Layout', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560102',
      notes: 'Evening clinic starts 6:00 PM sharp.',
      is_active: true, archived_at: null, created_at: daysAgo(35), updated_at: daysAgo(3),
    },
    {
      id: d4, organization_id: PREVIEW_ORG_ID, name: 'Dr. Ananya Chatterjee',
      specialty: 'Pediatrics', qualification: 'MBBS, DCH, DNB', registration_number: 'KMC-62410',
      phone: '+91 97412 88504', alternate_phone: null, email: 'ananya.c@example.com',
      clinic_name: 'LittleSteps Child Clinic', primary_hospital_id: h4,
      address: '302, 17th Cross, Jayanagar', area: 'Jayanagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560011',
      notes: 'Interested in pediatric allergy syrup samples.',
      is_active: true, archived_at: null, created_at: daysAgo(33), updated_at: daysAgo(5),
    },
    {
      id: d5, organization_id: PREVIEW_ORG_ID, name: 'Dr. Vikramaditya Rao',
      specialty: 'Pulmonology', qualification: 'MD (Chest Medicine)', registration_number: 'KMC-44820',
      phone: '+91 98440 61209', alternate_phone: null, email: 'vikram.rao@example.com',
      clinic_name: 'ClearLung Chest Clinic', primary_hospital_id: h1,
      address: '72, 12th Main, HAL 2nd Stage', area: 'Indiranagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560038',
      notes: 'Key advisor for the Indiranagar respiratory wellness camp.',
      is_active: true, archived_at: null, created_at: daysAgo(29), updated_at: daysAgo(4),
    },
    {
      id: d6, organization_id: PREVIEW_ORG_ID, name: 'Dr. Priya Narayanan',
      specialty: 'Neurology', qualification: 'MD, DM (Neurology)', registration_number: 'KMC-57302',
      phone: '+91 98863 29140', alternate_phone: null, email: 'priya.n@example.com',
      clinic_name: 'Synapse Neuro Care', primary_hospital_id: h2,
      address: '19, Richmond Road', area: 'Sampangi Rama Nagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560025',
      notes: 'Focuses on peripheral neuropathy and migraine protocols.',
      is_active: true, archived_at: null, created_at: daysAgo(26), updated_at: daysAgo(7),
    },
    {
      id: d7, organization_id: PREVIEW_ORG_ID, name: 'Dr. Sanjay Hegde',
      specialty: 'Gastroenterology', qualification: 'MD, DM (Gastro)', registration_number: 'KMC-41008',
      phone: '+91 99455 10832', alternate_phone: null, email: null,
      clinic_name: 'Digestive Health Centre', primary_hospital_id: h3,
      address: '5th Main, Malleswaram West', area: 'Malleswaram', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560055',
      notes: 'Requested comparison sheet on Pantacare D.',
      is_active: true, archived_at: null, created_at: daysAgo(22), updated_at: daysAgo(6),
    },
    {
      id: d8, organization_id: PREVIEW_ORG_ID, name: 'Dr. Harish Venkatesh',
      specialty: 'Cardiology', qualification: 'MD, DNB (Cardiology)', registration_number: 'KMC-36701',
      phone: '+91 98458 44120', alternate_phone: null, email: null,
      clinic_name: 'Metro Heart Consultation', primary_hospital_id: null,
      address: '18, 100 Feet Road', area: 'Indiranagar', city: 'Bengaluru',
      district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560038',
      notes: 'Currently on sabbatical until next quarter.',
      is_active: false, archived_at: null, created_at: daysAgo(60), updated_at: daysAgo(20),
    },
  ];

  const tx = db.transaction(
    [
      'organizations', 'hospitals', 'pharmacies', 'products', 'camps', 'doctors',
      'doctor_pharmacies', 'doctor_hospitals', 'doctor_products', 'doctor_camps', 'visits',
    ],
    'readwrite'
  );

  await tx.objectStore('organizations').put({
    id: PREVIEW_ORG_ID,
    name: 'Bengaluru South Territory',
    territory: 'South & Central Bengaluru',
    created_at: daysAgo(60),
  });
  for (const h of hospitals) await tx.objectStore('hospitals').put(h);
  for (const p of pharmacies) await tx.objectStore('pharmacies').put(p);
  for (const p of products) await tx.objectStore('products').put(p);
  for (const c of camps) await tx.objectStore('camps').put(c);
  for (const d of doctors) await tx.objectStore('doctors').put(d);

  const dpPairs: [string, string][] = [
    [d1, ph1], [d1, ph3], [d2, ph2], [d3, ph5], [d4, ph1], [d5, ph4], [d5, ph3], [d6, ph1], [d7, ph2],
  ];
  for (const [doc, ph] of dpPairs) {
    await tx.objectStore('doctor_pharmacies').put({
      key: `${doc}::${ph}`, organization_id: PREVIEW_ORG_ID, doctor_id: doc, entity_id: ph,
    });
  }

  const dhPairs: [string, string][] = [
    [d1, h1], [d1, h2], [d2, h3], [d3, h2], [d4, h4], [d5, h1], [d6, h2], [d7, h3],
  ];
  for (const [doc, h] of dhPairs) {
    await tx.objectStore('doctor_hospitals').put({
      key: `${doc}::${h}`, organization_id: PREVIEW_ORG_ID, doctor_id: doc, entity_id: h,
    });
  }

  const dprodPairs: [string, string][] = [
    [d1, p1], [d1, p3], [d2, p2], [d2, p5], [d3, p1], [d3, p2], [d3, p3],
    [d4, p4], [d5, p4], [d6, p5], [d7, p3], [d8, p1],
  ];
  for (const [doc, pr] of dprodPairs) {
    await tx.objectStore('doctor_products').put({
      key: `${doc}::${pr}`, organization_id: PREVIEW_ORG_ID, doctor_id: doc, entity_id: pr,
    });
  }

  const dcPairs: [string, string][] = [
    [d1, c1], [d3, c1], [d2, c2], [d3, c2], [d5, c3], [d4, c3],
  ];
  for (const [doc, c] of dcPairs) {
    await tx.objectStore('doctor_camps').put({
      key: `${doc}::${c}`, organization_id: PREVIEW_ORG_ID, doctor_id: doc, entity_id: c,
    });
  }

  const visits: VisitItem[] = [
    {
      id: 'v-1001', organization_id: PREVIEW_ORG_ID, doctor_id: d1,
      visited_at: daysAgo(1),
      notes: 'Shared Telmivas 40 tolerability leaflet. Confirmed participation in Jayanagar cardiac screening camp.',
      follow_up_date: dateOffset(3), follow_up_status: 'pending',
      product_ids: [p1], created_at: daysAgo(1), updated_at: daysAgo(1),
    },
    {
      id: 'v-1002', organization_id: PREVIEW_ORG_ID, doctor_id: d2,
      visited_at: daysAgo(2),
      notes: 'Reviewed post-camp HbA1c patient turnout. Doctor requested 2 sample boxes of GlycoSure XR 500.',
      follow_up_date: dateOffset(5), follow_up_status: 'pending',
      product_ids: [p2, p5], created_at: daysAgo(2), updated_at: daysAgo(2),
    },
    {
      id: 'v-1003', organization_id: PREVIEW_ORG_ID, doctor_id: d5,
      visited_at: daysAgo(4),
      notes: 'Discussed spirometry slot timing for Indiranagar camp. Respiflow L stock confirmed at HealthGlow.',
      follow_up_date: dateOffset(10), follow_up_status: 'pending',
      product_ids: [p4], created_at: daysAgo(4), updated_at: daysAgo(4),
    },
    {
      id: 'v-1004', organization_id: PREVIEW_ORG_ID, doctor_id: d7,
      visited_at: daysAgo(6),
      notes: 'Dropped off Pantacare D dosage comparison card with clinic assistant.',
      follow_up_date: dateOffset(-1), follow_up_status: 'completed',
      product_ids: [p3], created_at: daysAgo(6), updated_at: daysAgo(1),
    },
    {
      id: 'v-1005', organization_id: PREVIEW_ORG_ID, doctor_id: d3,
      visited_at: daysAgo(8),
      notes: 'Evening detailing on hypertension and GI combo adherence.',
      follow_up_date: null, follow_up_status: 'none',
      product_ids: [p1, p3], created_at: daysAgo(8), updated_at: daysAgo(8),
    },
  ];
  for (const v of visits) await tx.objectStore('visits').put(v);

  await tx.done;
  await setMeta(SEED_FLAG_KEY, 'true');
  await setMeta(PRODUCT_META_SEED_FLAG_KEY, 'true');
  await ensurePresetCampsSeeded();
}

export class PreviewIndexedDbRepository implements CrmRepository {
  readonly mode = 'preview' as const;

  private async ready() {
    await ensurePreviewSeeded();
    return getOfflineDb();
  }

  async listDoctors(orgId: string, filters: DoctorFilters): Promise<PaginatedResult<DoctorListItem>> {
    const db = await this.ready();
    const [rawDocs, hosps, pharms, prods, dp, dh, dpr, dc, visits] = await Promise.all([
      db.getAllFromIndex('doctors', 'by-org', orgId),
      db.getAllFromIndex('hospitals', 'by-org', orgId),
      db.getAllFromIndex('pharmacies', 'by-org', orgId),
      db.getAllFromIndex('products', 'by-org', orgId),
      db.getAllFromIndex('doctor_pharmacies', 'by-org', orgId),
      db.getAllFromIndex('doctor_hospitals', 'by-org', orgId),
      db.getAllFromIndex('doctor_products', 'by-org', orgId),
      db.getAllFromIndex('doctor_camps', 'by-org', orgId),
      db.getAllFromIndex('visits', 'by-org', orgId),
    ]);

    const hospMap = new Map(hosps.filter((h) => !h.archived_at).map((h) => [h.id, h.name]));
    const pharmMap = new Map(pharms.filter((p) => !p.archived_at).map((p) => [p.id, p.name]));
    const prodMap = new Map(prods.filter((p) => !p.archived_at).map((p) => [p.id, p.name]));

    const docPharms = new Map<string, string[]>();
    for (const j of dp) {
      if (!pharmMap.has(j.entity_id)) continue;
      docPharms.set(j.doctor_id, [...(docPharms.get(j.doctor_id) ?? []), j.entity_id]);
    }
    const docHosps = new Map<string, string[]>();
    for (const j of dh) {
      if (!hospMap.has(j.entity_id)) continue;
      docHosps.set(j.doctor_id, [...(docHosps.get(j.doctor_id) ?? []), j.entity_id]);
    }
    const docProds = new Map<string, string[]>();
    for (const j of dpr) {
      if (!prodMap.has(j.entity_id)) continue;
      docProds.set(j.doctor_id, [...(docProds.get(j.doctor_id) ?? []), j.entity_id]);
    }
    const docCamps = new Map<string, string[]>();
    for (const j of dc) {
      docCamps.set(j.doctor_id, [...(docCamps.get(j.doctor_id) ?? []), j.entity_id]);
    }
    const lastVisit = new Map<string, string>();
    for (const v of [...visits].sort((a, b) => b.visited_at.localeCompare(a.visited_at))) {
      if (!lastVisit.has(v.doctor_id)) lastVisit.set(v.doctor_id, v.visited_at);
    }

    const term = filters.search.trim().toLowerCase();
    const filtered = rawDocs
      .filter((d) => !d.archived_at)
      .filter((d) => {
        if (filters.status === 'active' && !d.is_active) return false;
        if (filters.status === 'inactive' && d.is_active) return false;
        if (filters.specialties.length > 0 && (!d.specialty || !filters.specialties.includes(d.specialty))) {
          return false;
        }
        if (filters.areas.length > 0) {
          const hay = `${d.area ?? ''} ${d.city ?? ''}`.toLowerCase();
          if (!filters.areas.some((a) => hay.includes(a.toLowerCase()))) return false;
        }
        if (filters.hospitalIds.length > 0) {
          const linked = new Set([...(docHosps.get(d.id) ?? []), ...(d.primary_hospital_id ? [d.primary_hospital_id] : [])]);
          if (!filters.hospitalIds.some((id) => linked.has(id))) return false;
        }
        if (filters.pharmacyIds.length > 0) {
          const linked = new Set(docPharms.get(d.id) ?? []);
          if (!filters.pharmacyIds.some((id) => linked.has(id))) return false;
        }
        if (filters.productIds.length > 0) {
          const linked = new Set(docProds.get(d.id) ?? []);
          if (!filters.productIds.some((id) => linked.has(id))) return false;
        }
        if (filters.campIds.length > 0) {
          const linked = new Set(docCamps.get(d.id) ?? []);
          if (!filters.campIds.some((id) => linked.has(id))) return false;
        }
        if (term) {
          const hospNames = (docHosps.get(d.id) ?? []).map((id) => hospMap.get(id) ?? '').join(' ');
          const hay = [
            d.name,
            d.specialty,
            d.phone,
            d.alternate_phone,
            d.clinic_name,
            d.area,
            d.city,
            d.district,
            d.primary_hospital_id ? hospMap.get(d.primary_hospital_id) : '',
            hospNames,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      });

    filtered.sort((a, b) => {
      switch (filters.sort) {
        case 'rx_first': {
          const aRx =
            getEffectivePrescriberStatus(
              parseDoctorMeta(a.notes).prescriberStatus,
              (docProds.get(a.id) ?? []).length
            ).toLowerCase() === 'rx'
              ? 0
              : 1;
          const bRx =
            getEffectivePrescriberStatus(
              parseDoctorMeta(b.notes).prescriberStatus,
              (docProds.get(b.id) ?? []).length
            ).toLowerCase() === 'rx'
              ? 0
              : 1;
          if (aRx !== bRx) return aRx - bRx;
          return a.name.localeCompare(b.name);
        }
        case 'name_asc': return a.name.localeCompare(b.name);
        case 'name_desc': return b.name.localeCompare(a.name);
        case 'created_desc': return b.created_at.localeCompare(a.created_at);
        default: return b.updated_at.localeCompare(a.updated_at);
      }
    });

    const total = filtered.length;
    const start = (filters.page - 1) * filters.pageSize;
    const slice = filtered.slice(start, start + filters.pageSize);

    const items: DoctorListItem[] = slice.map((d) => {
      const pIds = Array.from(new Set(docPharms.get(d.id) ?? []));
      const hIds = Array.from(new Set([
        ...(docHosps.get(d.id) ?? []),
        ...(d.primary_hospital_id ? [d.primary_hospital_id] : []),
      ]));
      const prodIds = Array.from(new Set(docProds.get(d.id) ?? []));
      const campIds = Array.from(new Set(docCamps.get(d.id) ?? []));
      const pharmacyNames = pIds.map((id) => pharmMap.get(id) ?? '').filter(Boolean);
      const productNames = prodIds.map((id) => prodMap.get(id) ?? '').filter(Boolean);
      const fallbackHosp = hIds.length > 0 ? hospMap.get(hIds[0]) ?? null : null;
      return {
        ...d,
        primary_hospital_name:
          (d.primary_hospital_id ? hospMap.get(d.primary_hospital_id) ?? null : null) ?? fallbackHosp,
        linked_pharmacy_count: pIds.length,
        linked_pharmacy_names: pharmacyNames,
        linked_product_count: prodIds.length,
        linked_product_names: productNames,
        linked_camp_count: campIds.length,
        linked_hospital_count: hIds.length,
        linked_hospital_ids: hIds,
        linked_pharmacy_ids: pIds,
        linked_product_ids: prodIds,
        linked_camp_ids: campIds,
        last_visit_at: lastVisit.get(d.id) ?? null,
      };
    });

    return { items, total, page: filters.page, pageSize: filters.pageSize, hasMore: start + items.length < total };
  }

  async listAllDoctorsSlim(orgId: string) {
    const db = await this.ready();
    const docs = await db.getAllFromIndex('doctors', 'by-org', orgId);
    return docs
      .filter((d) => !d.archived_at)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ id, name, specialty, city, area, phone, registration_number, clinic_name, is_active, notes }) => ({
        id, name, specialty, city, area, phone, registration_number, clinic_name, is_active, notes,
      }));
  }

  async getDoctorDetail(orgId: string, doctorId: string): Promise<DoctorDetail | null> {
    const db = await this.ready();
    const doc = await db.get('doctors', doctorId);
    if (!doc || doc.organization_id !== orgId || doc.archived_at) return null;

    const [hosps, pharms, prods, camps, dp, dh, dpr, dc, visits] = await Promise.all([
      db.getAllFromIndex('hospitals', 'by-org', orgId),
      db.getAllFromIndex('pharmacies', 'by-org', orgId),
      db.getAllFromIndex('products', 'by-org', orgId),
      db.getAllFromIndex('camps', 'by-org', orgId),
      db.getAllFromIndex('doctor_pharmacies', 'by-doctor', doctorId),
      db.getAllFromIndex('doctor_hospitals', 'by-doctor', doctorId),
      db.getAllFromIndex('doctor_products', 'by-doctor', doctorId),
      db.getAllFromIndex('doctor_camps', 'by-doctor', doctorId),
      db.getAllFromIndex('visits', 'by-doctor', doctorId),
    ]);

    const hospSet = new Set(dh.map((j) => j.entity_id));
    if (doc.primary_hospital_id) hospSet.add(doc.primary_hospital_id);
    const pharmSet = new Set(dp.map((j) => j.entity_id));
    const prodSet = new Set(dpr.map((j) => j.entity_id));
    const campSet = new Set(dc.map((j) => j.entity_id));
    const prodNameMap = new Map(prods.map((p) => [p.id, p.name]));

    return {
      ...doc,
      primary_hospital: hosps.find((h) => h.id === doc.primary_hospital_id && !h.archived_at) ?? null,
      hospitals: hosps.filter((h) => hospSet.has(h.id) && !h.archived_at),
      pharmacies: pharms.filter((p) => pharmSet.has(p.id) && !p.archived_at),
      products: prods.filter((p) => prodSet.has(p.id) && !p.archived_at),
      camps: camps.filter((c) => campSet.has(c.id) && !c.archived_at),
      visits: visits
        .sort((a, b) => b.visited_at.localeCompare(a.visited_at))
        .map((v) => ({
          ...v,
          product_names: v.product_ids.map((id) => prodNameMap.get(id) ?? '').filter(Boolean),
        })),
    };
  }

  private async replaceJoin(
    storeName: 'doctor_pharmacies' | 'doctor_hospitals' | 'doctor_products' | 'doctor_camps',
    orgId: string,
    doctorId: string,
    entityIds: string[]
  ) {
    const db = await this.ready();
    const tx = db.transaction(storeName, 'readwrite');
    const existing = await tx.store.index('by-doctor').getAll(doctorId);
    for (const row of existing) await tx.store.delete(row.key);
    for (const entityId of new Set(entityIds)) {
      await tx.store.put({
        key: `${doctorId}::${entityId}`,
        organization_id: orgId,
        doctor_id: doctorId,
        entity_id: entityId,
      });
    }
    await tx.done;
  }

  async createDoctor(orgId: string, input: DoctorInput): Promise<Doctor> {
    const db = await this.ready();
    const now = new Date().toISOString();
    const doc: Doctor = {
      id: createUuid(),
      organization_id: orgId,
      name: input.name,
      specialty: input.specialty ?? null,
      qualification: input.qualification ?? null,
      registration_number: input.registration_number ?? null,
      phone: input.phone ?? null,
      alternate_phone: input.alternate_phone ?? null,
      email: input.email ?? null,
      clinic_name: input.clinic_name ?? null,
      primary_hospital_id: input.primary_hospital_id ?? null,
      address: input.address ?? null,
      area: input.area ?? null,
      city: input.city ?? null,
      district: input.district ?? null,
      state: input.state ?? null,
      pin_code: input.pin_code ?? null,
      notes: sanitizeDoctorNotesForProducts(
        input.notes ?? null,
        (input.product_ids ?? []).length
      ),
      is_active: input.is_active,
      archived_at: null,
      created_at: now,
      updated_at: now,
    };
    await db.put('doctors', doc);
    if (input.pharmacy_ids) await this.replaceJoin('doctor_pharmacies', orgId, doc.id, input.pharmacy_ids);
    const hospIds = [...(input.hospital_ids ?? []), ...(input.primary_hospital_id ? [input.primary_hospital_id] : [])];
    if (hospIds.length > 0 || input.hospital_ids !== undefined) {
      await this.replaceJoin('doctor_hospitals', orgId, doc.id, hospIds);
    }
    if (input.product_ids) await this.replaceJoin('doctor_products', orgId, doc.id, input.product_ids);
    if (input.camp_ids) await this.replaceJoin('doctor_camps', orgId, doc.id, input.camp_ids);
    return doc;
  }

  async updateDoctor(orgId: string, doctorId: string, input: DoctorInput): Promise<Doctor> {
    const db = await this.ready();
    const existing = await db.get('doctors', doctorId);
    if (!existing) throw new Error('Doctor not found');
    const nextProductCount =
      input.product_ids !== undefined
        ? new Set(input.product_ids).size
        : (
            await db.getAllFromIndex('doctor_products', 'by-doctor', doctorId)
          ).length;
    const updated: Doctor = {
      ...existing,
      name: input.name,
      specialty: input.specialty ?? null,
      qualification: input.qualification ?? null,
      registration_number: input.registration_number ?? null,
      phone: input.phone ?? null,
      alternate_phone: input.alternate_phone ?? null,
      email: input.email ?? null,
      clinic_name: input.clinic_name ?? null,
      primary_hospital_id: input.primary_hospital_id ?? null,
      address: input.address ?? null,
      area: input.area ?? null,
      city: input.city ?? null,
      district: input.district ?? null,
      state: input.state ?? null,
      pin_code: input.pin_code ?? null,
      notes: sanitizeDoctorNotesForProducts(input.notes ?? null, nextProductCount),
      is_active: input.is_active,
      updated_at: new Date().toISOString(),
    };
    await db.put('doctors', updated);
    if (input.pharmacy_ids !== undefined) await this.replaceJoin('doctor_pharmacies', orgId, doctorId, input.pharmacy_ids);
    if (input.hospital_ids !== undefined || input.primary_hospital_id !== undefined) {
      const hospIds = [...(input.hospital_ids ?? []), ...(input.primary_hospital_id ? [input.primary_hospital_id] : [])];
      await this.replaceJoin('doctor_hospitals', orgId, doctorId, hospIds);
    }
    if (input.product_ids !== undefined) await this.replaceJoin('doctor_products', orgId, doctorId, input.product_ids);
    if (input.camp_ids !== undefined) await this.replaceJoin('doctor_camps', orgId, doctorId, input.camp_ids);
    return updated;
  }

  async deleteDoctor(_orgId: string, doctorId: string): Promise<void> {
    const db = await this.ready();
    const stores = [
      'doctors',
      'visits',
      'doctor_pharmacies',
      'doctor_hospitals',
      'doctor_products',
      'doctor_camps',
    ] as const;
    const tx = db.transaction(stores, 'readwrite');
    await tx.objectStore('doctors').delete(doctorId);

    const visitStore = tx.objectStore('visits');
    const visitKeys = await visitStore.index('by-doctor').getAllKeys(doctorId);
    for (const key of visitKeys) await visitStore.delete(key);

    for (const joinStoreName of [
      'doctor_pharmacies',
      'doctor_hospitals',
      'doctor_products',
      'doctor_camps',
    ] as const) {
      const store = tx.objectStore(joinStoreName);
      const keys = await store.index('by-doctor').getAllKeys(doctorId);
      for (const key of keys) await store.delete(key);
    }

    await tx.done;
  }

  private async replaceReverseJoin(
    storeName: 'doctor_pharmacies' | 'doctor_hospitals' | 'doctor_products' | 'doctor_camps',
    orgId: string,
    entityId: string,
    doctorIds: string[]
  ) {
    const db = await this.ready();
    const tx = db.transaction(storeName, 'readwrite');
    const all = await tx.store.index('by-org').getAll(orgId);
    for (const row of all) {
      if (row.entity_id === entityId) await tx.store.delete(row.key);
    }
    for (const doctorId of new Set(doctorIds)) {
      await tx.store.put({
        key: `${doctorId}::${entityId}`,
        organization_id: orgId,
        doctor_id: doctorId,
        entity_id: entityId,
      });
    }
    await tx.done;
  }

  // ---- Pharmacies ----
  async listPharmacies(orgId: string, search?: string): Promise<Pharmacy[]> {
    const db = await this.ready();
    const [rows, joins, docs] = await Promise.all([
      db.getAllFromIndex('pharmacies', 'by-org', orgId),
      db.getAllFromIndex('doctor_pharmacies', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const activeDocs = new Set(docs.filter((d) => !d.archived_at).map((d) => d.id));
    const counts = new Map<string, number>();
    for (const j of joins) {
      if (activeDocs.has(j.doctor_id)) counts.set(j.entity_id, (counts.get(j.entity_id) ?? 0) + 1);
    }
    const term = search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => !r.archived_at)
      .filter((r) => !term || `${r.name} ${r.area ?? ''} ${r.city ?? ''} ${r.phone ?? ''}`.toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ ...r, doctor_count: counts.get(r.id) ?? 0 }));
  }

  async getPharmacyDoctors(orgId: string, pharmacyId: string): Promise<Doctor[]> {
    const db = await this.ready();
    const [joins, docs] = await Promise.all([
      db.getAllFromIndex('doctor_pharmacies', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const docIds = new Set(joins.filter((j) => j.entity_id === pharmacyId).map((j) => j.doctor_id));
    return docs.filter((d) => docIds.has(d.id) && !d.archived_at);
  }

  async createPharmacy(orgId: string, input: PharmacyInput): Promise<Pharmacy> {
    const db = await this.ready();
    const now = new Date().toISOString();
    const record: Pharmacy = {
      id: createUuid(), organization_id: orgId, name: input.name,
      contact_person: input.contact_person ?? null, phone: input.phone ?? null,
      alternate_phone: input.alternate_phone ?? null, email: input.email ?? null,
      address: input.address ?? null, area: input.area ?? null, city: input.city ?? null,
      district: input.district ?? null, state: input.state ?? null, pin_code: input.pin_code ?? null,
      notes: input.notes ?? null, is_active: input.is_active, archived_at: null,
      created_at: now, updated_at: now, doctor_count: input.doctor_ids?.length ?? 0,
    };
    await db.put('pharmacies', record);
    if (input.doctor_ids?.length) await this.replaceReverseJoin('doctor_pharmacies', orgId, record.id, input.doctor_ids);
    return record;
  }

  async updatePharmacy(orgId: string, pharmacyId: string, input: PharmacyInput): Promise<Pharmacy> {
    const db = await this.ready();
    const existing = await db.get('pharmacies', pharmacyId);
    if (!existing) throw new Error('Pharmacy not found');
    const updated: Pharmacy = {
      ...existing, name: input.name, contact_person: input.contact_person ?? null,
      phone: input.phone ?? null, alternate_phone: input.alternate_phone ?? null,
      email: input.email ?? null, address: input.address ?? null, area: input.area ?? null,
      city: input.city ?? null, district: input.district ?? null, state: input.state ?? null,
      pin_code: input.pin_code ?? null, notes: input.notes ?? null, is_active: input.is_active,
      updated_at: new Date().toISOString(),
    };
    await db.put('pharmacies', updated);
    if (input.doctor_ids !== undefined) await this.replaceReverseJoin('doctor_pharmacies', orgId, pharmacyId, input.doctor_ids);
    return updated;
  }

  async deletePharmacy(_orgId: string, pharmacyId: string): Promise<void> {
    const db = await this.ready();
    const existing = await db.get('pharmacies', pharmacyId);
    if (existing) await db.put('pharmacies', { ...existing, archived_at: new Date().toISOString(), is_active: false });
  }

  // ---- Hospitals ----
  async listHospitals(orgId: string, search?: string): Promise<Hospital[]> {
    const db = await this.ready();
    const [rows, joins, docs] = await Promise.all([
      db.getAllFromIndex('hospitals', 'by-org', orgId),
      db.getAllFromIndex('doctor_hospitals', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const activeDocs = new Set(docs.filter((d) => !d.archived_at).map((d) => d.id));
    const counts = new Map<string, number>();
    for (const j of joins) {
      if (activeDocs.has(j.doctor_id)) counts.set(j.entity_id, (counts.get(j.entity_id) ?? 0) + 1);
    }
    const term = search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => !r.archived_at)
      .filter((r) => !term || `${r.name} ${r.area ?? ''} ${r.city ?? ''} ${r.phone ?? ''}`.toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ ...r, doctor_count: counts.get(r.id) ?? 0 }));
  }

  async getHospitalDoctors(orgId: string, hospitalId: string): Promise<Doctor[]> {
    const db = await this.ready();
    const [joins, docs] = await Promise.all([
      db.getAllFromIndex('doctor_hospitals', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const docIds = new Set(joins.filter((j) => j.entity_id === hospitalId).map((j) => j.doctor_id));
    return docs.filter((d) => (docIds.has(d.id) || d.primary_hospital_id === hospitalId) && !d.archived_at);
  }

  async createHospital(orgId: string, input: HospitalInput): Promise<Hospital> {
    const db = await this.ready();
    const now = new Date().toISOString();
    const record: Hospital = {
      id: createUuid(), organization_id: orgId, name: input.name,
      phone: input.phone ?? null, alternate_phone: input.alternate_phone ?? null, email: input.email ?? null,
      address: input.address ?? null, area: input.area ?? null, city: input.city ?? null,
      district: input.district ?? null, state: input.state ?? null, pin_code: input.pin_code ?? null,
      notes: input.notes ?? null, is_active: input.is_active, archived_at: null,
      created_at: now, updated_at: now, doctor_count: input.doctor_ids?.length ?? 0,
    };
    await db.put('hospitals', record);
    if (input.doctor_ids?.length) await this.replaceReverseJoin('doctor_hospitals', orgId, record.id, input.doctor_ids);
    return record;
  }

  async updateHospital(orgId: string, hospitalId: string, input: HospitalInput): Promise<Hospital> {
    const db = await this.ready();
    const existing = await db.get('hospitals', hospitalId);
    if (!existing) throw new Error('Hospital not found');
    const updated: Hospital = {
      ...existing, name: input.name, phone: input.phone ?? null,
      alternate_phone: input.alternate_phone ?? null, email: input.email ?? null,
      address: input.address ?? null, area: input.area ?? null, city: input.city ?? null,
      district: input.district ?? null, state: input.state ?? null, pin_code: input.pin_code ?? null,
      notes: input.notes ?? null, is_active: input.is_active, updated_at: new Date().toISOString(),
    };
    await db.put('hospitals', updated);
    if (input.doctor_ids !== undefined) await this.replaceReverseJoin('doctor_hospitals', orgId, hospitalId, input.doctor_ids);
    return updated;
  }

  async deleteHospital(_orgId: string, hospitalId: string): Promise<void> {
    const db = await this.ready();
    const existing = await db.get('hospitals', hospitalId);
    if (existing) await db.put('hospitals', { ...existing, archived_at: new Date().toISOString(), is_active: false });
  }

  // ---- Products ----
  async listProducts(orgId: string, search?: string, includeArchived = true): Promise<Product[]> {
    const db = await this.ready();
    const [rows, joins, docs] = await Promise.all([
      db.getAllFromIndex('products', 'by-org', orgId),
      db.getAllFromIndex('doctor_products', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const activeDocs = new Set(docs.filter((d) => !d.archived_at).map((d) => d.id));
    const counts = new Map<string, number>();
    for (const j of joins) {
      if (activeDocs.has(j.doctor_id)) counts.set(j.entity_id, (counts.get(j.entity_id) ?? 0) + 1);
    }
    const term = search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => includeArchived || !r.archived_at)
      .filter((r) => !term || `${r.name} ${r.brand_name ?? ''} ${r.category ?? ''} ${r.description ?? ''}`.toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ ...r, doctor_count: counts.get(r.id) ?? 0 }));
  }

  async getProductDoctors(orgId: string, productId: string): Promise<Doctor[]> {
    const db = await this.ready();
    const [joins, docs] = await Promise.all([
      db.getAllFromIndex('doctor_products', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const docIds = new Set(joins.filter((j) => j.entity_id === productId).map((j) => j.doctor_id));
    return docs.filter((d) => docIds.has(d.id) && !d.archived_at);
  }

  async createProduct(orgId: string, input: ProductInput): Promise<Product> {
    const db = await this.ready();
    const now = new Date().toISOString();
    const record: Product = {
      id: createUuid(), organization_id: orgId, name: input.name,
      brand_name: input.brand_name ?? null, category: input.category ?? null,
      description: input.description ?? null, is_active: input.is_active, archived_at: null,
      created_at: now, updated_at: now, doctor_count: input.doctor_ids?.length ?? 0,
    };
    await db.put('products', record);
    if (input.doctor_ids?.length) await this.replaceReverseJoin('doctor_products', orgId, record.id, input.doctor_ids);
    return record;
  }

  private async stripRxIfNoActiveProducts(orgId: string, doctorIds: string[]): Promise<void> {
    const uniqueDocIds = Array.from(new Set(doctorIds.filter(Boolean)));
    if (uniqueDocIds.length === 0) return;

    const db = await this.ready();
    const [products, joins] = await Promise.all([
      db.getAllFromIndex('products', 'by-org', orgId),
      db.getAllFromIndex('doctor_products', 'by-org', orgId),
    ]);
    const activeProductIds = new Set(products.filter((p) => !p.archived_at).map((p) => p.id));
    const countByDoctor = new Map<string, number>();
    for (const j of joins) {
      if (!activeProductIds.has(j.entity_id)) continue;
      countByDoctor.set(j.doctor_id, (countByDoctor.get(j.doctor_id) ?? 0) + 1);
    }

    const tx = db.transaction('doctors', 'readwrite');
    for (const docId of uniqueDocIds) {
      const count = countByDoctor.get(docId) ?? 0;
      if (count > 0) continue;
      const doc = await tx.store.get(docId);
      if (!doc || doc.organization_id !== orgId) continue;
      const sanitized = sanitizeDoctorNotesForProducts(doc.notes, 0);
      if (sanitized !== doc.notes) {
        await tx.store.put({ ...doc, notes: sanitized, updated_at: new Date().toISOString() });
      }
    }
    await tx.done;
  }

  async updateProduct(orgId: string, productId: string, input: ProductInput): Promise<Product> {
    const db = await this.ready();
    const existing = await db.get('products', productId);
    if (!existing) throw new Error('Product not found');
    const prevJoins = await db.getAllFromIndex('doctor_products', 'by-org', orgId);
    const affectedDoctorIds = prevJoins
      .filter((j) => j.entity_id === productId)
      .map((j) => j.doctor_id);
    const updated: Product = {
      ...existing, name: input.name, brand_name: input.brand_name ?? null,
      category: input.category ?? null, description: input.description ?? null,
      is_active: input.is_active, updated_at: new Date().toISOString(),
    };
    await db.put('products', updated);
    if (input.doctor_ids !== undefined) {
      await this.replaceReverseJoin('doctor_products', orgId, productId, input.doctor_ids);
      await this.stripRxIfNoActiveProducts(orgId, affectedDoctorIds);
    }
    return updated;
  }

  async archiveProduct(orgId: string, productId: string, archived: boolean): Promise<Product> {
    const db = await this.ready();
    const existing = await db.get('products', productId);
    if (!existing) throw new Error('Product not found');
    const updated: Product = {
      ...existing, archived_at: archived ? new Date().toISOString() : null,
      is_active: !archived, updated_at: new Date().toISOString(),
    };
    await db.put('products', updated);
    if (archived) {
      const joins = await db.getAllFromIndex('doctor_products', 'by-org', orgId);
      const affectedDoctorIds = joins.filter((j) => j.entity_id === productId).map((j) => j.doctor_id);
      await this.stripRxIfNoActiveProducts(orgId, affectedDoctorIds);
    }
    return updated;
  }

  async deleteProducts(orgId: string, productIds: string[]): Promise<void> {
    const idSet = new Set(productIds);
    if (idSet.size === 0) return;

    const db = await this.ready();
    const tx = db.transaction(['products', 'doctor_products', 'visits'], 'readwrite');
    const affectedDoctorIds: string[] = [];

    const prodStore = tx.objectStore('products');
    for (const id of idSet) {
      const existing = await prodStore.get(id);
      if (existing && existing.organization_id === orgId) {
        await prodStore.delete(id);
      }
    }

    const joinStore = tx.objectStore('doctor_products');
    const orgJoins = await joinStore.index('by-org').getAll(orgId);
    for (const join of orgJoins) {
      if (idSet.has(join.entity_id)) {
        affectedDoctorIds.push(join.doctor_id);
        await joinStore.delete(join.key);
      }
    }

    const visitStore = tx.objectStore('visits');
    const orgVisits = await visitStore.index('by-org').getAll(orgId);
    for (const visit of orgVisits) {
      if (visit.product_ids.some((pid) => idSet.has(pid))) {
        await visitStore.put({
          ...visit,
          product_ids: visit.product_ids.filter((pid) => !idSet.has(pid)),
          updated_at: new Date().toISOString(),
        });
      }
    }

    await tx.done;
    await this.stripRxIfNoActiveProducts(orgId, affectedDoctorIds);
  }

  // ---- Camps ----
  async listCamps(orgId: string, search?: string, status?: string): Promise<Camp[]> {
    const db = await this.ready();
    const [rows, joins, docs] = await Promise.all([
      db.getAllFromIndex('camps', 'by-org', orgId),
      db.getAllFromIndex('doctor_camps', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const activeDocs = new Set(docs.filter((d) => !d.archived_at).map((d) => d.id));
    const counts = new Map<string, number>();
    for (const j of joins) {
      if (activeDocs.has(j.doctor_id)) counts.set(j.entity_id, (counts.get(j.entity_id) ?? 0) + 1);
    }
    const term = search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => !r.archived_at)
      .filter((r) => !status || status === 'all' || r.status === status)
      .filter((r) => !term || `${r.name} ${r.venue ?? ''} ${r.city ?? ''} ${r.area ?? ''}`.toLowerCase().includes(term))
      .sort((a, b) => (b.camp_date ?? '').localeCompare(a.camp_date ?? ''))
      .map((r) => ({ ...r, doctor_count: counts.get(r.id) ?? 0 }));
  }

  async getCampDoctors(orgId: string, campId: string): Promise<Doctor[]> {
    const db = await this.ready();
    const [joins, docs] = await Promise.all([
      db.getAllFromIndex('doctor_camps', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
    ]);
    const docIds = new Set(joins.filter((j) => j.entity_id === campId).map((j) => j.doctor_id));
    return docs.filter((d) => docIds.has(d.id) && !d.archived_at);
  }

  async createCamp(orgId: string, input: CampInput): Promise<Camp> {
    const db = await this.ready();
    const now = new Date().toISOString();
    const record: Camp = {
      id: createUuid(), organization_id: orgId, name: input.name,
      camp_date: input.camp_date ?? null, venue: input.venue ?? null,
      area: input.area ?? null, city: input.city ?? null,
      description: input.description ?? null, status: input.status,
      archived_at: null, created_at: now, updated_at: now, doctor_count: input.doctor_ids?.length ?? 0,
    };
    await db.put('camps', record);
    if (input.doctor_ids?.length) await this.replaceReverseJoin('doctor_camps', orgId, record.id, input.doctor_ids);
    return record;
  }

  async updateCamp(orgId: string, campId: string, input: CampInput): Promise<Camp> {
    const db = await this.ready();
    const existing = await db.get('camps', campId);
    if (!existing) throw new Error('Camp not found');
    const updated: Camp = {
      ...existing, name: input.name, camp_date: input.camp_date ?? null,
      venue: input.venue ?? null, area: input.area ?? null, city: input.city ?? null,
      description: input.description ?? null, status: input.status, updated_at: new Date().toISOString(),
    };
    await db.put('camps', updated);
    if (input.doctor_ids !== undefined) await this.replaceReverseJoin('doctor_camps', orgId, campId, input.doctor_ids);
    return updated;
  }

  async deleteCamp(_orgId: string, campId: string): Promise<void> {
    const db = await this.ready();
    const existing = await db.get('camps', campId);
    if (existing) await db.put('camps', { ...existing, archived_at: new Date().toISOString() });
  }

  // ---- Visits ----
  async listVisits(
    orgId: string,
    opts?: { search?: string; followUpStatus?: string; doctorId?: string }
  ): Promise<VisitItem[]> {
    const db = await this.ready();
    const [visits, docs, prods] = await Promise.all([
      db.getAllFromIndex('visits', 'by-org', orgId),
      db.getAllFromIndex('doctors', 'by-org', orgId),
      db.getAllFromIndex('products', 'by-org', orgId),
    ]);
    const docMap = new Map(docs.map((d) => [d.id, d]));
    const prodMap = new Map(prods.map((p) => [p.id, p.name]));
    const term = opts?.search?.trim().toLowerCase() ?? '';

    return visits
      .filter((v) => !opts?.doctorId || v.doctor_id === opts.doctorId)
      .filter((v) => !opts?.followUpStatus || opts.followUpStatus === 'all' || v.follow_up_status === opts.followUpStatus)
      .sort((a, b) => b.visited_at.localeCompare(a.visited_at))
      .map((v) => {
        const doc = docMap.get(v.doctor_id);
        return {
          ...v,
          doctor_name: doc?.name ?? 'Unknown Doctor',
          doctor_specialty: doc?.specialty ?? null,
          product_names: v.product_ids.map((id) => prodMap.get(id) ?? '').filter(Boolean),
        };
      })
      .filter((v) => {
        if (!term) return true;
        return (
          v.doctor_name.toLowerCase().includes(term) ||
          v.notes.toLowerCase().includes(term) ||
          (v.product_names ?? []).some((n) => n.toLowerCase().includes(term))
        );
      });
  }

  async createVisit(orgId: string, input: VisitInput): Promise<VisitItem> {
    const db = await this.ready();
    const now = new Date().toISOString();
    const record: VisitItem = {
      id: createUuid(),
      organization_id: orgId,
      doctor_id: input.doctor_id,
      visited_at: input.visited_at,
      notes: input.notes,
      follow_up_date: input.follow_up_date ?? null,
      follow_up_status: input.follow_up_status,
      product_ids: input.product_ids ?? [],
      created_at: now,
      updated_at: now,
    };
    await db.put('visits', record);
    return record;
  }

  async updateVisitFollowUp(_orgId: string, visitId: string, status: VisitItem['follow_up_status']): Promise<void> {
    const db = await this.ready();
    const existing = await db.get('visits', visitId);
    if (existing) await db.put('visits', { ...existing, follow_up_status: status, updated_at: new Date().toISOString() });
  }

  async deleteVisit(_orgId: string, visitId: string): Promise<void> {
    const db = await this.ready();
    await db.delete('visits', visitId);
  }

  async recordImportBatch(
    _orgId: string,
    batch: Omit<ImportBatchSummary, 'id' | 'created_at'>
  ): Promise<ImportBatchSummary> {
    const db = await this.ready();
    const record: ImportBatchSummary = {
      id: createUuid(),
      created_at: new Date().toISOString(),
      ...batch,
    };
    await db.put('import_batches', record);
    return record;
  }

  async listImportBatches(_orgId: string): Promise<ImportBatchSummary[]> {
    const db = await this.ready();
    const rows = await db.getAll('import_batches');
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
}
