import test from 'node:test';
import assert from 'node:assert/strict';
import { composeHospitalMeta, parseHospitalMeta } from './hospitalMeta';

test('composeHospitalMeta and parseHospitalMeta round-trip cleanly', () => {
  const raw = composeHospitalMeta({
    linkedPharmacyId: 'pharm-123',
    linkedPharmacyName: 'Sri Sai Medicals',
    notes: 'Main counter near entrance',
  });
  const parsed = parseHospitalMeta(raw);
  assert.deepEqual(parsed, {
    linkedPharmacyId: 'pharm-123',
    linkedPharmacyName: 'Sri Sai Medicals',
    cleanNotes: 'Main counter near entrance',
  });
});

test('parseHospitalMeta preserves plain notes when no pharmacy is linked', () => {
  assert.deepEqual(parseHospitalMeta('Open 24 hours'), {
    linkedPharmacyId: '',
    linkedPharmacyName: '',
    cleanNotes: 'Open 24 hours',
  });
  assert.equal(composeHospitalMeta({ notes: '  ' }), null);
});
