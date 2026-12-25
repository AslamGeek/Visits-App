import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoSuggestMapping,
  buildImportPlan,
  parseStatusBoolean,
  splitMultiValue,
} from './mapper';
import { formatMapHref, formatPhoneHref, getInitials, normalizePhoneDigits } from '../utils/format';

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
