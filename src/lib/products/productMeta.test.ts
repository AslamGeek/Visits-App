import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GST,
  composeProductMeta,
  computeProductMargins,
  formatInr,
  getEffectiveGst,
  parseProductMeta,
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
      'Once-daily ARB.',
      'Store below 25°C.',
    ].join('\n')
  );

  assert.deepEqual(parseProductMeta(encoded), {
    mrp: '145.5',
    ptr: '103.93',
    pts: '93.54',
    scheme: '10+1',
    packSize: '10x10 Tabs',
    dosageForm: 'Tablet',
    gst: '12%',
    hsnCode: '30049099',
    cleanDescription: 'Once-daily ARB.\nStore below 25°C.',
  });
});

test('parseProductMeta preserves plain descriptions without headers', () => {
  assert.deepEqual(parseProductMeta('Sustained-release tablet.'), {
    mrp: '',
    ptr: '',
    pts: '',
    scheme: '',
    packSize: '',
    dosageForm: '',
    gst: '',
    hsnCode: '',
    cleanDescription: 'Sustained-release tablet.',
  });
  assert.equal(parseProductMeta(null).cleanDescription, '');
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
