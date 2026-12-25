import { composeDoctorMeta } from '../doctors/doctorMeta';
import { normalizeText } from '../utils/format';

export type ExternalIdKind = 'doctor' | 'pharmacy';

const DOCTOR_ID_LINE = /^Doctor ID:\s*(.+)$/i;
const PHARMACY_ID_LINE = /^Pharmacy ID:\s*(.+)$/i;

/**
 * Extracts a saved external spreadsheet ID (`Doctor ID: ...` or `Pharmacy ID: ...`)
 * stored inside a record's `notes` so re-imports and cross-sheet links work
 * against the existing Supabase schema without extra migrations.
 */
export function extractExternalId(
  rawNotes: string | null | undefined,
  kind: ExternalIdKind
): string | null {
  if (!rawNotes) return null;
  const pattern = kind === 'doctor' ? DOCTOR_ID_LINE : PHARMACY_ID_LINE;
  for (const line of rawNotes.split(/\r?\n/)) {
    const match = line.trim().match(pattern);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  return null;
}

export interface ImportedDoctorNoteParts {
  external_id?: string | null;
  prescriber_status?: string | null;
  call_schedule?: string | null;
  potential?: string | null;
  stockist?: string | null;
  op_timing?: string | null;
  notes?: string | null;
}

/**
 * Composes `doctors.notes` keeping `Prescriber:` and `Schedule:` headers at the
 * very top so `parseDoctorMeta()` parses them cleanly across the entire app.
 */
export function composeImportedDoctorNotes(parts: ImportedDoctorNoteParts): string | null {
  const extraLines: string[] = [];
  const docId = parts.external_id?.trim();
  const potential = parts.potential?.trim();
  const stockist = parts.stockist?.trim();
  const opTiming = parts.op_timing?.trim();
  const body = parts.notes?.trim();

  if (docId) extraLines.push(`Doctor ID: ${docId}`);
  if (potential) extraLines.push(`Potential: ${potential}`);
  if (stockist) extraLines.push(`Stockist: ${stockist}`);
  if (opTiming) extraLines.push(`OP Timing: ${opTiming}`);
  if (body) extraLines.push(body);

  return composeDoctorMeta({
    prescriberStatus: parts.prescriber_status,
    callSchedule: parts.call_schedule,
    notes: extraLines.length > 0 ? extraLines.join('\n') : null,
  });
}

export interface ImportedPharmacyNoteParts {
  external_id?: string | null;
  camp?: string | null;
  stockist?: string | null;
  identity_status?: string | null;
  notes?: string | null;
}

export function composeImportedPharmacyNotes(parts: ImportedPharmacyNoteParts): string | null {
  const lines: string[] = [];
  const pharmId = parts.external_id?.trim();
  const camp = parts.camp?.trim();
  const stockist = parts.stockist?.trim();
  const identityStatus = parts.identity_status?.trim();
  const body = parts.notes?.trim();

  if (pharmId) lines.push(`Pharmacy ID: ${pharmId}`);
  if (camp) lines.push(`Camp: ${camp}`);
  if (stockist) lines.push(`Stockist: ${stockist}`);
  if (identityStatus) lines.push(`Identity Status: ${identityStatus}`);
  if (body) lines.push(body);

  return lines.length > 0 ? lines.join('\n') : null;
}

export interface PharmacyLookupEntry {
  externalId: string;
  name: string;
  area?: string | null;
  camp?: string | null;
  stockist?: string | null;
  identity_status?: string | null;
  notes?: string | null;
  active?: string | null;
}

export interface PharmacySheetLookup {
  sheetName: string;
  entriesById: Record<string, PharmacyLookupEntry>;
  count: number;
}

/**
 * Parses a sheet matrix (array of rows where row 0 is headers) and extracts
 * a `Pharmacy_ID -> PharmacyLookupEntry` map if the sheet contains both ID and
 * Pharmacy Name columns.
 */
export function buildPharmacyLookupFromMatrix(
  sheetName: string,
  matrix: unknown[][]
): PharmacySheetLookup | null {
  if (matrix.length < 2) return null;
  const headers = (matrix[0] ?? []).map((h) => normalizeText(String(h ?? '')));

  const idIdx = headers.findIndex((h) => h === 'pharmacy id' || h === 'pharm id');
  const nameIdx = headers.findIndex((h) => h === 'pharmacy name' || h === 'chemist name');
  if (idIdx === -1 || nameIdx === -1) return null;

  const areaIdx = headers.findIndex((h) => h === 'area' || h === 'locality');
  const campIdx = headers.findIndex((h) => h === 'camp' || h === 'camps');
  const stockistIdx = headers.findIndex((h) => h === 'stockist' || h === 'distributor');
  const identityIdx = headers.findIndex((h) => h === 'identity status');
  const notesIdx = headers.findIndex((h) => h === 'notes' || h === 'remarks');
  const activeIdx = headers.findIndex((h) => h === 'active' || h === 'status' || h === 'is active');

  const entriesById: Record<string, PharmacyLookupEntry> = {};
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row) continue;
    const extId = String(row[idIdx] ?? '').trim();
    const name = String(row[nameIdx] ?? '').trim();
    if (!extId || !name) continue;
    entriesById[normalizeText(extId)] = {
      externalId: extId,
      name,
      area: areaIdx >= 0 ? String(row[areaIdx] ?? '').trim() || null : null,
      camp: campIdx >= 0 ? String(row[campIdx] ?? '').trim() || null : null,
      stockist: stockistIdx >= 0 ? String(row[stockistIdx] ?? '').trim() || null : null,
      identity_status: identityIdx >= 0 ? String(row[identityIdx] ?? '').trim() || null : null,
      notes: notesIdx >= 0 ? String(row[notesIdx] ?? '').trim() || null : null,
      active: activeIdx >= 0 ? String(row[activeIdx] ?? '').trim() || null : null,
    };
  }

  const count = Object.keys(entriesById).length;
  return count > 0 ? { sheetName, entriesById, count } : null;
}

/**
 * Resolves a token from the Doctors sheet `Pharmacy_ID` column into either an
 * existing pharmacy name (via workbook lookup) or the trimmed raw token.
 */
export function resolvePharmacyTokenLabel(
  token: string,
  lookupById?: Record<string, string>
): { label: string; fromIdLookup: boolean } {
  const key = normalizeText(token);
  const mappedName = lookupById?.[key];
  if (mappedName) {
    return { label: mappedName, fromIdLookup: true };
  }
  return { label: token.trim(), fromIdLookup: false };
}
