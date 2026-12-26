import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GST,
  composeProductMeta,
  computeEffectivePriceExGst,
  computeLandingRateInclGst,
  computeProductMargins,
  formatInr,
  formatPackSizeParts,
  formatSchemeParts,
  getDefaultUnitForForm,
  getEffectiveGst,
  getPackSizePresetsForForm,
  parsePackSizeParts,
  parseProductMeta,
  parseSchemeParts,
} from './productMeta';

test('getEffectiveGst defaults to 5%', () => {
  assert.equal(DEFAULT_GST, '5%');
  assert.equal(getEffectiveGst(''), '5%');
  assert.equal(getEffectiveGst(null), '5%');
  assert.equal(getEffectiveGst('12'), '12%');
  assert.equal(getEffectiveGst('18%'), '18%');
});

test('composeProductMeta and parseProductMeta round-trip cleanly', () => {
  const encoded = composeProductMeta({
    mrp: '₹145.50',
    ptr: '103.93',
    pts: '93.54',
    scheme: '10+1',
    packSize: '10x10 Tabs',
    dosageForm: 'Tablet',
    gst: '12',
    hsnCode: '30049099',
    specialties: ['Cardiology', 'Diabetology'],
    description: 'Once-daily ARB.\nStore below 25°C.',
  });

  assert.equal(
    encoded,
    [
      'MRP: 145.5',
      'PTR: 103.93',
      'PTS: 93.54',
      'Scheme: 10+1',
      'Pack: 10x10 Tabs',
      'Form: Tablet',
      'GST: 12%',
      'HSN: 30049099',
      'Specialties: Cardiology, Diabetology',
      'Once-daily ARB.',
      'Store below 25°C.',
    ].join('\n')
  );

  assert.deepEqual(parseProductMeta(encoded), {
    mrp: '145.5',
    ptr: '103.93',
    pts: '93.54',
    scheme: '10+1',
    schemePaid: '10',
    schemeOffer: '1',
    packSize: '10x10 Tabs',
    dosageForm: 'Tablet',
    gst: '12%',
    hsnCode: '30049099',
    specialties: ['Cardiology', 'Diabetology'],
    cleanDescription: 'Once-daily ARB.\nStore below 25°C.',
  });
});

test('parseProductMeta preserves plain descriptions without headers', () => {
  assert.deepEqual(parseProductMeta('Sustained-release tablet.'), {
    mrp: '',
    ptr: '',
    pts: '',
    scheme: '',
    schemePaid: '',
    schemeOffer: '',
    packSize: '',
    dosageForm: '',
    gst: '',
    hsnCode: '',
    specialties: [],
    cleanDescription: 'Sustained-release tablet.',
  });
  assert.equal(parseProductMeta(null).cleanDescription, '');
});

test('parseSchemeParts and formatSchemeParts handle paid and offer quantities', () => {
  assert.deepEqual(parseSchemeParts('10+2'), { paid: '10', offer: '2' });
  assert.deepEqual(parseSchemeParts(' 5 + 1 '), { paid: '5', offer: '1' });
  assert.deepEqual(parseSchemeParts('None'), { paid: '', offer: '' });
  assert.deepEqual(parseSchemeParts('Free Sample'), { paid: '', offer: '' });
  assert.equal(formatSchemeParts('10', '2'), '10+2');
  assert.equal(formatSchemeParts('10', ''), '');
  assert.equal(formatSchemeParts('', '1'), '');
});

test('computeProductMargins calculates retailer and stockist margins', () => {
  const margins = computeProductMargins('140', '100', '90');
  assert.equal(margins.retailerMarginAmt, 40);
  assert.ok(margins.retailerMarginPct !== null && Math.abs(margins.retailerMarginPct - 28.571) < 0.01);
  assert.equal(margins.stockistMarginAmt, 10);
  assert.equal(margins.stockistMarginPct, 10);
  assert.equal(formatInr('145.5'), '₹145.50');
  assert.equal(formatInr(''), null);
});

test('computeEffectivePriceExGst applies paid+offer scheme to PTR', () => {
  const tenPlusTwo = computeEffectivePriceExGst('120', '10', '2');
  assert.ok(tenPlusTwo !== null);
  assert.equal(tenPlusTwo.effectivePtr, 100);
  assert.equal(tenPlusTwo.hasSchemeDiscount, true);
  assert.ok(tenPlusTwo.discountPct !== null && Math.abs(tenPlusTwo.discountPct - 16.666) < 0.01);

  const tenPlusFive = computeEffectivePriceExGst('150', '10', '5');
  assert.ok(tenPlusFive !== null);
  assert.equal(tenPlusFive.effectivePtr, 100);
  assert.ok(tenPlusFive.discountPct !== null && Math.abs(tenPlusFive.discountPct - 33.333) < 0.01);

  const noScheme = computeEffectivePriceExGst('120', '', '');
  assert.deepEqual(noScheme, {
    effectivePtr: 120,
    hasSchemeDiscount: false,
    discountPct: null,
  });

  assert.equal(computeEffectivePriceExGst('', '10', '2'), null);
});

test('computeLandingRateInclGst adds effective GST defaulting to 5%', () => {
  assert.deepEqual(computeLandingRateInclGst(100, ''), {
    landingRate: 105,
    gstRatePct: 5,
    gstLabel: '5%',
  });
  assert.deepEqual(computeLandingRateInclGst(100, '12%'), {
    landingRate: 112,
    gstRatePct: 12,
    gstLabel: '12%',
  });
  assert.deepEqual(computeLandingRateInclGst(100, '0%'), {
    landingRate: 100,
    gstRatePct: 0,
    gstLabel: '0%',
  });
});

test('getPackSizePresetsForForm includes volume options like 5 ML for Injection', () => {
  assert.ok(getPackSizePresetsForForm('Injection').includes('5 ML'));
  assert.ok(getPackSizePresetsForForm('injection').includes('1 ML'));
  assert.ok(getPackSizePresetsForForm('Syrup').includes('100 ML'));
  assert.ok(getPackSizePresetsForForm('Ointment').includes('15 g'));
  assert.ok(getPackSizePresetsForForm('Tablet').includes('10x10 Tabs'));
  assert.ok(getPackSizePresetsForForm('Inhaler').includes('120 Doses'));
  assert.ok(getPackSizePresetsForForm('').includes('5 ML'));
  assert.ok(getPackSizePresetsForForm('').includes('15 g'));
});

test('parsePackSizeParts, formatPackSizeParts, and getDefaultUnitForForm cover all forms', () => {
  assert.deepEqual(parsePackSizeParts('10x10 Tabs'), { qty: '10x10', unit: 'Tabs' });
  assert.deepEqual(parsePackSizeParts('5ml'), { qty: '5', unit: 'ML' });
  assert.deepEqual(parsePackSizeParts('15 gm'), { qty: '15', unit: 'g' });
  assert.deepEqual(parsePackSizeParts('1 Vial'), { qty: '1', unit: 'Vial' });
  assert.deepEqual(parsePackSizeParts('Strip of 10'), { qty: 'Strip of 10', unit: '' });
  assert.equal(formatPackSizeParts('5', 'ML'), '5 ML');
  assert.equal(formatPackSizeParts('15', 'g'), '15 g');
  assert.equal(formatPackSizeParts('', 'ML'), '');
  assert.equal(getDefaultUnitForForm('Tablet'), 'Tabs');
  assert.equal(getDefaultUnitForForm('Syrup'), 'ML');
  assert.equal(getDefaultUnitForForm('Ointment'), 'g');
  assert.equal(getDefaultUnitForForm('Injection'), 'ML');
  assert.equal(getDefaultUnitForForm('Inhaler'), 'Doses');
});
