import test from 'node:test';
import assert from 'node:assert/strict';
import type { DoctorFilters, DoctorListItem } from '../../types/crm';
import {
  buildInstantDoctorDetail,
  computeFacetedFilterOptions,
  filterAndSortDoctors,
} from './doctorFilter';

const baseFilters: DoctorFilters = {
  search: '',
  specialties: [],
  areas: [],
  hospitalIds: [],
  pharmacyIds: [],
  productIds: [],
  campIds: [],
  status: 'all',
  sort: 'name_asc',
  page: 1,
  pageSize: 12,
};

function makeDoc(overrides: Partial<DoctorListItem>): DoctorListItem {
  return {
    id: 'd1',
    organization_id: 'org1',
    name: 'Dr. Alpha',
    specialty: 'Cardiology',
    qualification: null,
    registration_number: null,
    phone: null,
    alternate_phone: null,
    email: null,
    clinic_name: null,
    primary_hospital_id: 'h1',
    primary_hospital_name: 'Apollo Hospital',
    address: null,
    area: null,
    city: null,
    district: null,
    state: null,
    pin_code: null,
    notes: null,
    is_active: true,
    archived_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    linked_pharmacy_count: 1,
    linked_pharmacy_names: ['MedPlus Main'],
    linked_product_count: 1,
    linked_product_names: ['Telmivas 40'],
    linked_camp_count: 1,
    linked_hospital_count: 1,
    linked_hospital_ids: ['h1'],
    linked_pharmacy_ids: ['ph1'],
    linked_product_ids: ['pr1'],
    linked_camp_ids: ['c1'],
    last_visit_at: null,
    ...overrides,
  };
}

test('filterAndSortDoctors matches name, hospital, pharmacy, and product instantly', () => {
  const docs = [
    makeDoc({ id: '1', name: 'Dr. Alpha', primary_hospital_name: 'City Heart', linked_pharmacy_names: ['Care Chemists'], linked_product_names: ['Pantacare D'] }),
    makeDoc({ id: '2', name: 'Dr. Beta', primary_hospital_name: 'Apollo', linked_pharmacy_names: ['Wellness Plus'], linked_product_names: ['Telmivas 40'] }),
  ];

  assert.deepEqual(filterAndSortDoctors(docs, { ...baseFilters, search: 'telmivas' }).items.map((d) => d.id), ['2']);
  assert.deepEqual(filterAndSortDoctors(docs, { ...baseFilters, search: 'care chemists' }).items.map((d) => d.id), ['1']);
  assert.deepEqual(filterAndSortDoctors(docs, { ...baseFilters, search: 'apollo' }).items.map((d) => d.id), ['2']);
});

test('filterAndSortDoctors sorts Rx prescribers first then alphabetically', () => {
  const docs = [
    makeDoc({ id: '1', name: 'Dr. Ananya', notes: 'Prescriber: NRx' }),
    makeDoc({ id: '2', name: 'Dr. Zara', notes: 'Prescriber: Rx' }),
    makeDoc({ id: '3', name: 'Dr. Bharath', notes: 'Prescriber: Rx' }),
  ];

  const sorted = filterAndSortDoctors(docs, { ...baseFilters, sort: 'rx_first' });
  assert.deepEqual(sorted.items.map((d) => d.id), ['3', '2', '1']);
});

test('filterAndSortDoctors applies camp, specialty, and product filters together', () => {
  const docs = [
    makeDoc({ id: '1', specialty: 'Cardiology', linked_camp_ids: ['c1'], linked_product_ids: ['p1'] }),
    makeDoc({ id: '2', specialty: 'Cardiology', linked_camp_ids: ['c2'], linked_product_ids: ['p1'] }),
    makeDoc({ id: '3', specialty: 'Pediatrics', linked_camp_ids: ['c1'], linked_product_ids: ['p1'] }),
  ];

  const res = filterAndSortDoctors(docs, {
    ...baseFilters,
    campIds: ['c1'],
    specialties: ['Cardiology'],
    productIds: ['p1'],
  });
  assert.deepEqual(res.items.map((d) => d.id), ['1']);
});

test('buildInstantDoctorDetail hydrates linked entities from directory item without waiting on network', () => {
  const doc = makeDoc({ id: '1', name: 'Dr. Fast' });
  const detail = buildInstantDoctorDetail(
    doc,
    [{ id: 'h1', organization_id: 'org1', name: 'Apollo Hospital', address: null, area: null, city: null, district: null, state: null, pin_code: null, phone: null, alternate_phone: null, email: null, notes: null, is_active: true, archived_at: null, created_at: '', updated_at: '' }],
    [{ id: 'ph1', organization_id: 'org1', name: 'MedPlus Main', contact_person: null, address: null, area: null, city: null, district: null, state: null, pin_code: null, phone: null, alternate_phone: null, email: null, notes: null, is_active: true, archived_at: null, created_at: '', updated_at: '' }],
    [{ id: 'pr1', organization_id: 'org1', name: 'Telmivas 40', brand_name: null, category: null, description: null, is_active: true, archived_at: null, created_at: '', updated_at: '' }],
    [{ id: 'c1', organization_id: 'org1', name: 'Proddatur', camp_date: null, venue: null, area: null, city: null, description: null, status: 'planned', archived_at: null, created_at: '', updated_at: '' }]
  );

  assert.equal(detail.primary_hospital?.name, 'Apollo Hospital');
  assert.equal(detail.pharmacies[0]?.name, 'MedPlus Main');
  assert.equal(detail.products[0]?.name, 'Telmivas 40');
  assert.equal(detail.camps[0]?.name, 'Proddatur');
  assert.deepEqual(detail.visits, []);
});

test('computeFacetedFilterOptions narrows options mutually across camp, specialty, and products', () => {
  const docs = [
    makeDoc({ id: '1', specialty: 'Cardiology, Diabetology', linked_camp_ids: ['c1'], linked_product_ids: ['p1'] }),
    makeDoc({ id: '2', specialty: 'Orthopedics', linked_camp_ids: ['c1'], linked_product_ids: ['p2'] }),
    makeDoc({ id: '3', specialty: 'Pediatrics', linked_camp_ids: ['c2'], linked_product_ids: ['p3'] }),
  ];
  const camps = [
    { id: 'c1', organization_id: 'o', name: 'Proddatur', camp_date: null, venue: null, area: null, city: null, description: null, status: 'planned' as const, archived_at: null, created_at: '', updated_at: '' },
    { id: 'c2', organization_id: 'o', name: 'Jammalamadugu', camp_date: null, venue: null, area: null, city: null, description: null, status: 'planned' as const, archived_at: null, created_at: '', updated_at: '' },
    { id: 'c3', organization_id: 'o', name: 'Empty Camp', camp_date: null, venue: null, area: null, city: null, description: null, status: 'planned' as const, archived_at: null, created_at: '', updated_at: '' },
  ];
  const products = [
    { id: 'p1', organization_id: 'o', name: 'Prod A', brand_name: null, category: null, description: null, is_active: true, archived_at: null, created_at: '', updated_at: '' },
    { id: 'p2', organization_id: 'o', name: 'Prod B', brand_name: null, category: null, description: null, is_active: true, archived_at: null, created_at: '', updated_at: '' },
    { id: 'p3', organization_id: 'o', name: 'Prod C', brand_name: null, category: null, description: null, is_active: true, archived_at: null, created_at: '', updated_at: '' },
    { id: 'p4', organization_id: 'o', name: 'Unused Prod', brand_name: null, category: null, description: null, is_active: true, archived_at: null, created_at: '', updated_at: '' },
  ];

  // Selecting Camp c1 should only allow products p1 & p2 and specialties Cardiology, Diabetology, Orthopedics
  const byCamp = computeFacetedFilterOptions(docs, camps, products, {
    campIds: ['c1'],
    specialties: [],
    productIds: [],
  });
  assert.deepEqual(byCamp.products.map((p) => p.id), ['p1', 'p2']);
  assert.deepEqual(byCamp.specialties.map((s) => s.label).sort(), ['Cardiology', 'Diabetology', 'Orthopedics']);
  assert.equal(byCamp.matchingCount, 2);

  // Selecting Camp c1 + Specialty Cardiology should only allow Product p1
  const byCampAndSpec = computeFacetedFilterOptions(docs, camps, products, {
    campIds: ['c1'],
    specialties: ['Cardiology'],
    productIds: [],
  });
  assert.deepEqual(byCampAndSpec.products.map((p) => p.id), ['p1']);
  assert.deepEqual(byCampAndSpec.camps.map((c) => c.id), ['c1']);
  assert.equal(byCampAndSpec.matchingCount, 1);

  // Selecting Product p3 should only allow Camp c2 and Specialty Pediatrics
  const byProd = computeFacetedFilterOptions(docs, camps, products, {
    campIds: [],
    specialties: [],
    productIds: ['p3'],
  });
  assert.deepEqual(byProd.camps.map((c) => c.id), ['c2']);
  assert.deepEqual(byProd.specialties.map((s) => s.label), ['Pediatrics']);
  assert.equal(byProd.matchingCount, 1);
});

test('filterAndSortDoctors and computeFacetedFilterOptions support Call Schedule filtering', () => {
  const docs = [
    makeDoc({ id: '1', specialty: 'Cardiology', notes: 'Prescriber: Rx\nSchedule: Everyday' }),
    makeDoc({ id: '2', specialty: 'Orthopedics', notes: 'Schedule: Tue & Fri' }),
    makeDoc({ id: '3', specialty: 'Pediatrics', notes: 'Schedule: Mon & Thu' }),
    makeDoc({ id: '4', specialty: 'ENT', notes: null }),
  ];

  assert.deepEqual(
    filterAndSortDoctors(docs, { ...baseFilters, callSchedules: ['Tue & Fri'] }).items.map((d) => d.id),
    ['2']
  );
  assert.deepEqual(
    filterAndSortDoctors(docs, { ...baseFilters, callSchedules: ['mon & thu'] }).items.map((d) => d.id),
    ['3']
  );

  const faceted = computeFacetedFilterOptions(docs, [], [], {
    campIds: [],
    specialties: [],
    productIds: [],
    callSchedules: ['Everyday'],
  });
  assert.equal(faceted.matchingCount, 1);
  assert.deepEqual(
    faceted.specialties.map((s) => s.label),
    ['Cardiology']
  );
  assert.deepEqual(
    faceted.callSchedules.map((s) => ({ id: s.id, count: s.count })),
    [
      { id: 'Everyday', count: 1 },
      { id: 'Tue & Fri', count: 1 },
      { id: 'Mon & Thu', count: 1 },
    ]
  );
});

