import assert from 'node:assert/strict';
import test from 'node:test';
import {
  composeDoctorMeta,
  formatSpecialties,
  parseDoctorMeta,
  parseSpecialties,
} from './doctorMeta';

test('parseSpecialties splits, trims, and deduplicates case-insensitively', () => {
  assert.deepEqual(parseSpecialties('Cardiology, Diabetology, cardiology , '), [
    'Cardiology',
    'Diabetology',
  ]);
  assert.equal(formatSpecialties(['ENT', 'Pediatrics', 'ent']), 'ENT, Pediatrics');
  assert.equal(formatSpecialties([]), null);
});

test('composeDoctorMeta and parseDoctorMeta round-trip cleanly', () => {
  const encoded = composeDoctorMeta({
    prescriberStatus: 'Rx',
    callSchedule: 'Tue & Fri',
    notes: 'Prefers evening calls after 5 PM.\nAsk for sample stock.',
  });
  assert.equal(
    encoded,
    'Prescriber: Rx\nSchedule: Tue & Fri\nPrefers evening calls after 5 PM.\nAsk for sample stock.'
  );
  assert.deepEqual(parseDoctorMeta(encoded), {
    prescriberStatus: 'Rx',
    callSchedule: 'Tue & Fri',
    cleanNotes: 'Prefers evening calls after 5 PM.\nAsk for sample stock.',
  });
});

test('parseDoctorMeta preserves plain notes without headers', () => {
  assert.deepEqual(parseDoctorMeta('Meet before OPD starts.'), {
    prescriberStatus: '',
    callSchedule: '',
    cleanNotes: 'Meet before OPD starts.',
  });
  assert.deepEqual(parseDoctorMeta(null), {
    prescriberStatus: '',
    callSchedule: '',
    cleanNotes: '',
  });
});
