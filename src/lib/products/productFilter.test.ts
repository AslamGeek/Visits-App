import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../../types/crm';
import {
  DEFAULT_PRODUCT_FILTERS,
  computeProductFilterOptions,
  filterAndSortProducts,
  sanitizeProductFilters,
} from './productFilter';

const SAMPLE: Product[] = [
  {
    id: '1',
    organization_id: 'org',
    name: 'Beta 20',
    brand_name: 'Comp B',
    category: 'Cardiology',
    description: 'MRP: 200\nPTR: 140\nScheme: 10+1\nForm: Tablet\nGST: 5%\nSpecialties: Cardiology, Diabetology',
    is_active: true,
    archived_at: null,
    created_at: '',
    updated_at: '',
    doctor_count: 5,
  },
  {
    id: '2',
    organization_id: 'org',
    name: 'Alpha 10',
    brand_name: 'Comp A',
    category: 'Diabetology',
    description: 'MRP: 100\nPTR: 70\nScheme: None\nForm: Capsule\nGST: 12%',
    is_active: true,
    archived_at: null,
    created_at: '',
    updated_at: '',
    doctor_count: 0,
  },
  {
    id: '3',
    organization_id: 'org',
    name: 'Gamma 5',
    brand_name: 'Comp G',
    category: 'Cardiology',
    description: 'MRP: 150\nPTR: 105\nForm: Syrup',
    is_active: false,
    archived_at: null,
    created_at: '',
    updated_at: '',
    doctor_count: 2,
  },
];

test('filterAndSortProducts sorts by name, MRP, doctors, and scheme first', () => {
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, sort: 'name_asc' }).map((p) => p.name),
    ['Alpha 10', 'Beta 20', 'Gamma 5']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, sort: 'mrp_desc' }).map((p) => p.name),
    ['Beta 20', 'Gamma 5', 'Alpha 10']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, sort: 'mrp_asc' }).map((p) => p.name),
    ['Alpha 10', 'Gamma 5', 'Beta 20']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, sort: 'doctors_desc' }).map((p) => p.name),
    ['Beta 20', 'Gamma 5', 'Alpha 10']
  );
  assert.equal(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, sort: 'scheme_first' })[0].name,
    'Beta 20'
  );
});

test('filterAndSortProducts filters by scheme, category, GST default, doctors, and status', () => {
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, schemeFilter: 'with_scheme' }).map((p) => p.id),
    ['1']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, categories: ['Cardiology'] }).map((p) => p.id),
    ['1', '3']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, gstRates: ['5%'] }).map((p) => p.id),
    ['1', '3']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, doctorFilter: 'unlinked' }).map((p) => p.id),
    ['2']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, status: 'inactive' }).map((p) => p.id),
    ['3']
  );
  assert.deepEqual(
    filterAndSortProducts(SAMPLE, { ...DEFAULT_PRODUCT_FILTERS, specialties: ['Diabetology'] }).map((p) => p.id),
    ['1']
  );
});

test('computeProductFilterOptions aggregates counts and defaults GST to 5%', () => {
  const opts = computeProductFilterOptions(SAMPLE);
  assert.deepEqual(opts.categories, [
    { id: 'Cardiology', label: 'Cardiology', count: 2 },
    { id: 'Diabetology', label: 'Diabetology', count: 1 },
  ]);
  assert.deepEqual(opts.gstRates, [
    { id: '5%', label: '5%', count: 2 },
    { id: '12%', label: '12%', count: 1 },
  ]);
  assert.deepEqual(opts.specialties, [
    { id: 'Cardiology', label: 'Cardiology', count: 1 },
    { id: 'Diabetology', label: 'Diabetology', count: 1 },
  ]);
});

test('sanitizeProductFilters restores valid saved state and falls back safely', () => {
  assert.deepEqual(
    sanitizeProductFilters({
      search: 'telma',
      specialties: ['Cardiology', 42],
      categories: ['Cardiology'],
      dosageForms: ['Tablet'],
      gstRates: ['5%'],
      schemeFilter: 'with_scheme',
      doctorFilter: 'linked',
      status: 'active',
      sort: 'mrp_desc',
    }),
    {
      search: 'telma',
      specialties: ['Cardiology'],
      categories: ['Cardiology'],
      dosageForms: ['Tablet'],
      gstRates: ['5%'],
      schemeFilter: 'with_scheme',
      doctorFilter: 'linked',
      status: 'active',
      sort: 'mrp_desc',
    }
  );

  assert.deepEqual(
    sanitizeProductFilters({ sort: 'bogus', schemeFilter: 'invalid', status: 'nope' }),
    DEFAULT_PRODUCT_FILTERS
  );
  assert.deepEqual(sanitizeProductFilters(null), DEFAULT_PRODUCT_FILTERS);
});
