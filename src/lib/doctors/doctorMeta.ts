export const DEFAULT_SPECIALTIES = [
  'General Medicine',
  'Pediatrics',
  'Gynecology',
  'Orthopedics',
  'ENT',
  'Dermatology',
  'Ophthalmology',
  'Dentistry',
  'Cardiology',
  'Diabetology',
  'Neurology',
  'Gastroenterology',
  'Psychiatry',
  'Urology',
  'General Surgery',
] as const;

export const PRESCRIBER_STATUSES = ['Rx', 'NRx'] as const;

export const CALL_SCHEDULE_PRESETS = ['Everyday', 'Tue & Fri'] as const;

export function parseSpecialties(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const part of raw.split(',')) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(cleaned);
  }
  return list;
}

export function formatSpecialties(values: string[]): string | null {
  const unique = parseSpecialties(values.join(', '));
  return unique.length > 0 ? unique.join(', ') : null;
}

export interface ParsedDoctorMeta {
  prescriberStatus: string;
  callSchedule: string;
  cleanNotes: string;
}

const PRESCRIBER_LINE = /^Prescriber:\s*(.+)$/i;
const SCHEDULE_LINE = /^Schedule:\s*(.+)$/i;

/**
 * Extracts structured Prescriber Status and Call Schedule lines stored safely
 * inside `notes` so the app works with the existing Supabase schema without
 * requiring an extra migration.
 */
export function parseDoctorMeta(rawNotes: string | null | undefined): ParsedDoctorMeta {
  if (!rawNotes) {
    return { prescriberStatus: '', callSchedule: '', cleanNotes: '' };
  }

  let prescriberStatus = '';
  let callSchedule = '';
  const bodyLines: string[] = [];

  for (const line of rawNotes.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!prescriberStatus && bodyLines.length === 0) {
      const m = trimmed.match(PRESCRIBER_LINE);
      if (m) {
        prescriberStatus = m[1].trim();
        continue;
      }
    }
    if (!callSchedule && bodyLines.length === 0) {
      const m = trimmed.match(SCHEDULE_LINE);
      if (m) {
        callSchedule = m[1].trim();
        continue;
      }
    }
    if (bodyLines.length === 0 && !trimmed) {
      continue;
    }
    bodyLines.push(line);
  }

  return {
    prescriberStatus,
    callSchedule,
    cleanNotes: bodyLines.join('\n').trim(),
  };
}

export function composeDoctorMeta(parts: {
  prescriberStatus?: string | null;
  callSchedule?: string | null;
  notes?: string | null;
}): string | null {
  const lines: string[] = [];
  const status = parts.prescriberStatus?.trim();
  const schedule = parts.callSchedule?.trim();
  const body = parts.notes?.trim();

  if (status) lines.push(`Prescriber: ${status}`);
  if (schedule) lines.push(`Schedule: ${schedule}`);
  if (body) lines.push(body);

  return lines.length > 0 ? lines.join('\n') : null;
}

/**
 * Hard rule: a doctor can only carry 'Rx' status when linked to at least one
 * active (non-archived) prescribing product.
 */
export function getEffectivePrescriberStatus(
  rawStatus: string | null | undefined,
  activeProductCount: number
): string {
  const status = rawStatus?.trim() ?? '';
  if (status.toLowerCase() === 'rx' && activeProductCount <= 0) {
    return '';
  }
  return status;
}

export function sanitizeDoctorNotesForProducts(
  rawNotes: string | null | undefined,
  activeProductCount: number
): string | null {
  const meta = parseDoctorMeta(rawNotes);
  const nextStatus = getEffectivePrescriberStatus(meta.prescriberStatus, activeProductCount);
  if (nextStatus === meta.prescriberStatus) {
    return rawNotes ?? null;
  }
  return composeDoctorMeta({
    prescriberStatus: nextStatus,
    callSchedule: meta.callSchedule,
    notes: meta.cleanNotes,
  });
}
