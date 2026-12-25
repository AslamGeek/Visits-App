export interface ParsedHospitalMeta {
  linkedPharmacyId: string;
  linkedPharmacyName: string;
  cleanNotes: string;
}

const PHARMACY_ID_LINE = /^Linked Pharmacy ID:\s*(.+)$/i;
const PHARMACY_NAME_LINE = /^Linked Pharmacy:\s*(.+)$/i;

/**
 * Extracts the single linked pharmacy reference stored safely inside
 * `hospitals.notes` so the 1-pharmacy-per-hospital rule works with the
 * existing Supabase schema without requiring a SQL migration.
 */
export function parseHospitalMeta(rawNotes: string | null | undefined): ParsedHospitalMeta {
  if (!rawNotes) {
    return { linkedPharmacyId: '', linkedPharmacyName: '', cleanNotes: '' };
  }

  let linkedPharmacyId = '';
  let linkedPharmacyName = '';
  const bodyLines: string[] = [];

  for (const line of rawNotes.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!linkedPharmacyId && bodyLines.length === 0) {
      const mId = trimmed.match(PHARMACY_ID_LINE);
      if (mId) {
        linkedPharmacyId = mId[1].trim();
        continue;
      }
    }
    if (!linkedPharmacyName && bodyLines.length === 0) {
      const mName = trimmed.match(PHARMACY_NAME_LINE);
      if (mName) {
        linkedPharmacyName = mName[1].trim();
        continue;
      }
    }
    if (bodyLines.length === 0 && !trimmed) {
      continue;
    }
    bodyLines.push(line);
  }

  return {
    linkedPharmacyId,
    linkedPharmacyName,
    cleanNotes: bodyLines.join('\n').trim(),
  };
}

export function composeHospitalMeta(parts: {
  linkedPharmacyId?: string | null;
  linkedPharmacyName?: string | null;
  notes?: string | null;
}): string | null {
  const lines: string[] = [];
  const id = parts.linkedPharmacyId?.trim();
  const name = parts.linkedPharmacyName?.trim();
  const body = parts.notes?.trim();

  if (id) lines.push(`Linked Pharmacy ID: ${id}`);
  if (name) lines.push(`Linked Pharmacy: ${name}`);
  if (body) lines.push(body);

  return lines.length > 0 ? lines.join('\n') : null;
}
