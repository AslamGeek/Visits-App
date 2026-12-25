import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoSuggestMapping,
  buildImportPlan,
  isSpecialtyLikelyDoctorName,
  parseStatusBoolean,
  splitMultiValue,
} from './mapper';
import { formatMapHref, formatPhoneHref, getInitials, normalizePhoneDigits } from '../utils/format';
import {
  buildPharmacyLookupFromMatrix,
  composeImportedDoctorNotes,
  composeImportedPharmacyNotes,
  extractExternalId,
} from './sheetMeta';
import { parseDoctorMeta } from '../doctors/doctorMeta';

test('autoSuggestMapping matches varied spreadsheet headers', () => {
  const headers = ['Dr Name', 'Speciality', 'Mobile No', 'Clinic', 'Chemist', 'Prescribed Products', 'HQ'];
  const mapping = autoSuggestMapping(headers, 'doctors');
  assert.equal(mapping.name, 'Dr Name');
  assert.equal(mapping.specialty, 'Speciality');
  assert.equal(mapping.phone, 'Mobile No');
  assert.equal(mapping.clinic_name, 'Clinic');
  assert.equal(mapping.pharmacies, 'Chemist');
  assert.equal(mapping.products, 'Prescribed Products');
  assert.equal(mapping.city, 'HQ');
});

test('autoSuggestMapping maps exact Google Sheet Doctors and Pharmacies headers cleanly', () => {
  const docHeaders = [
    'Doctor_ID',
    'Doctor_Name',
    'Specialties',
    'Hospital',
    'Pharmacy_ID',
    'Area',
    'Camp',
    'Potential',
    'Prescriber_Status',
    'Stockist',
    'OP_Timing',
    'Call_Schedule',
    'Notes',
    'Active',
    'Create_Request_ID',
    'Create_Product_Links',
  ];
  const docMap = autoSuggestMapping(docHeaders, 'doctors');
  assert.equal(docMap.external_id, 'Doctor_ID');
  assert.equal(docMap.name, 'Doctor_Name');
  assert.equal(docMap.specialty, 'Specialties');
  assert.equal(docMap.hospital_name, 'Hospital');
  assert.equal(docMap.pharmacies, 'Pharmacy_ID');
  assert.equal(docMap.area, 'Area');
  assert.equal(docMap.camps, 'Camp');
  assert.equal(docMap.potential, 'Potential');
  assert.equal(docMap.prescriber_status, 'Prescriber_Status');
  assert.equal(docMap.stockist, 'Stockist');
  assert.equal(docMap.op_timing, 'OP_Timing');
  assert.equal(docMap.call_schedule, 'Call_Schedule');
  assert.equal(docMap.notes, 'Notes');
  assert.equal(docMap.status, 'Active');
  assert.equal(docMap.products, 'Create_Product_Links');

  const pharmHeaders = [
    'Pharmacy_ID',
    'Pharmacy_Name',
    'Area',
    'Camp',
    'Stockist',
    'Identity_Status',
    'Notes',
    'Active',
  ];
  const pharmMap = autoSuggestMapping(pharmHeaders, 'pharmacies');
  assert.equal(pharmMap.external_id, 'Pharmacy_ID');
  assert.equal(pharmMap.name, 'Pharmacy_Name');
  assert.equal(pharmMap.area, 'Area');
  assert.equal(pharmMap.camp, 'Camp');
  assert.equal(pharmMap.stockist, 'Stockist');
  assert.equal(pharmMap.identity_status, 'Identity_Status');
  assert.equal(pharmMap.notes, 'Notes');
  assert.equal(pharmMap.status, 'Active');
});

test('sheetMeta composes and extracts IDs and doctor metadata without losing notes', () => {
  const docNotes = composeImportedDoctorNotes({
    external_id: 'DOC-042',
    prescriber_status: 'Rx',
    call_schedule: 'Tue & Fri',
    potential: 'High',
    stockist: 'Sri Sai Pharma',
    op_timing: '10 AM - 2 PM',
    notes: 'Prefers morning calls',
  });
  assert.equal(extractExternalId(docNotes, 'doctor'), 'DOC-042');
  const parsed = parseDoctorMeta(docNotes);
  assert.equal(parsed.prescriberStatus, 'Rx');
  assert.equal(parsed.callSchedule, 'Tue & Fri');
  assert.ok(parsed.cleanNotes.includes('Potential: High'));
  assert.ok(parsed.cleanNotes.includes('OP Timing: 10 AM - 2 PM'));
  assert.ok(parsed.cleanNotes.includes('Prefers morning calls'));

  const pharmNotes = composeImportedPharmacyNotes({
    external_id: 'PHM-009',
    camp: 'Proddatur',
    stockist: 'Sri Sai Pharma',
    identity_status: 'Verified',
    notes: 'Near RTC bus stand',
  });
  assert.equal(extractExternalId(pharmNotes, 'pharmacy'), 'PHM-009');
  assert.ok(pharmNotes?.includes('Camp: Proddatur'));
  assert.ok(pharmNotes?.includes('Identity Status: Verified'));
});

test('buildPharmacyLookupFromMatrix resolves Pharmacy_ID to real pharmacy names during import plan', () => {
  const lookup = buildPharmacyLookupFromMatrix('Pharmacies', [
    ['Pharmacy_ID', 'Pharmacy_Name', 'Area', 'Camp', 'Stockist', 'Identity_Status', 'Notes', 'Active'],
    ['PHM-001', 'Sri Sai Medicals', 'Proddatur', 'Proddatur', 'ABC Stockist', 'Verified', '', 'TRUE'],
  ]);
  assert.ok(lookup);
  assert.equal(lookup.count, 1);

  const plan = buildImportPlan(
    [{ Doctor_ID: 'DOC-001', Doctor_Name: 'Dr. Ravi Kumar', Pharmacy_ID: 'PHM-001' }],
    { external_id: 'Doctor_ID', name: 'Doctor_Name', pharmacies: 'Pharmacy_ID' },
    'doctors',
    [{ id: 'd1', name: 'Dr. Ravi Kumar', external_id: 'DOC-001' }],
    'update',
    {
      pharmacies: ['Sri Sai Medicals'],
      pharmacyIdToName: { 'phm 001': 'Sri Sai Medicals' },
    }
  );
  assert.equal(plan.updateCount, 1);
  assert.deepEqual(plan.rows[0].unresolvedRelations, ['Matched pharmacy: Sri Sai Medicals']);
});

test('splitMultiValue splits delimited relation strings and deduplicates', () => {
  assert.deepEqual(
    splitMultiValue('Telmivas 40; GlycoSure XR 500, Telmivas 40 | Pantacare D'),
    ['Telmivas 40', 'GlycoSure XR 500', 'Pantacare D']
  );
  assert.deepEqual(splitMultiValue(''), []);
});

test('buildImportPlan detects creates, updates, in-file duplicates, invalid emails, and ambiguous matches', () => {
  const existing = [
    { id: '1', name: 'Dr. Arvind Subramanian', city: 'Bengaluru', phone: '+91 98450 11223', registration_number: 'KMC-48219' },
    { id: '2', name: 'Dr. Meera Deshmukh', city: 'Mysuru', phone: '+91 98802 33415' },
  ];
  const rows: Record<string, string>[] = [
    // Exact update match by registration number
    { Name: 'Dr. Arvind Subramanian', City: 'Bengaluru', Reg: 'KMC-48219', Phone: '9845011223', Email: 'arvind@clinic.com' },
    // Clean new doctor with new hospital relation
    { Name: 'Dr. Kavita Shetty', City: 'Bengaluru', Phone: '9911223344', Hospital: 'Fortis Bannerghatta' },
    // In-file duplicate of row 3
    { Name: 'Dr. Kavita Shetty', City: 'Bengaluru', Phone: '9911223344' },
    // Ambiguous: matches Meera by name without city
    { Name: 'Dr. Meera Deshmukh', City: '', Phone: '' },
    // Ambiguous: phone belongs to a different doctor name
    { Name: 'Dr. Unknown Name', City: 'Pune', Phone: '9845011223' },
    // Invalid email
    { Name: 'Dr. Bad Email', City: 'Bengaluru', Email: 'not-an-email' },
    // Invalid missing name
    { Name: '', City: 'Bengaluru' },
  ];
  const mapping = {
    name: 'Name',
    city: 'City',
    registration_number: 'Reg',
    phone: 'Phone',
    email: 'Email',
    hospital_name: 'Hospital',
  };

  const plan = buildImportPlan(rows, mapping, 'doctors', existing, 'update', {
    hospitals: ['Apollo Hospital'],
  });

  assert.equal(plan.total, 7);
  assert.equal(plan.updateCount, 1);
  assert.equal(plan.createCount, 1);
  assert.equal(plan.skipCount, 1);
  assert.equal(plan.flaggedCount, 2);
  assert.equal(plan.invalidCount, 2);
  assert.deepEqual(plan.rows[1].unresolvedRelations, ['New hospital: Fortis Bannerghatta']);
});

test('parseStatusBoolean handles common inactive values', () => {
  assert.equal(parseStatusBoolean('Inactive'), false);
  assert.equal(parseStatusBoolean('no'), false);
  assert.equal(parseStatusBoolean('Active'), true);
  assert.equal(parseStatusBoolean(undefined), true);
});

test('format helpers produce safe URLs and clean initials', () => {
  assert.equal(getInitials('Dr. Arvind Subramanian'), 'AS');
  assert.equal(formatPhoneHref('+91 98450 11223'), 'tel:+919845011223');
  assert.equal(formatPhoneHref('12'), null);
  assert.equal(normalizePhoneDigits('+91 98450-11223'), '9845011223');
  const mapUrl = formatMapHref({ clinic_name: 'HeartBeat Clinic', city: 'Bengaluru' });
  assert.ok(mapUrl?.startsWith('https://www.google.com/maps/search/'));
});

test('autoSuggestMapping does not map short or doctor-name headers to specialty', () => {
  const headers = ['Doctor Name', 'Sp', 'S', 'D', 'Dr', 'Doctor Alias'];
  const mapping = autoSuggestMapping(headers, 'doctors');
  assert.equal(mapping.name, 'Doctor Name');
  assert.equal(mapping.specialty, undefined);
});

test('isSpecialtyLikelyDoctorName detects own name, known names, and Dr. prefix', () => {
  const known = new Set(['arvind subramanian', 'ravi kumar']);
  assert.equal(isSpecialtyLikelyDoctorName('Dr. Arvind Subramanian', 'Dr. Arvind Subramanian', known), true);
  assert.equal(isSpecialtyLikelyDoctorName('Ravi Kumar', 'Dr. Someone Else', known), true);
  assert.equal(isSpecialtyLikelyDoctorName('Dr. New Person', 'Dr. Other', known), true);
  assert.equal(isSpecialtyLikelyDoctorName('Cardiology', 'Dr. Arvind Subramanian', known), false);
  assert.equal(isSpecialtyLikelyDoctorName('Dermatology', 'Dr. Arvind Subramanian', known), false);
  assert.equal(isSpecialtyLikelyDoctorName(null, 'Dr. Arvind Subramanian', known), false);
});

