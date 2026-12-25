import { normalizePhoneDigits, normalizeText, stripDoctorTitle } from '../utils/format';
import { resolvePharmacyTokenLabel } from './sheetMeta';

export type ImportTargetEntity = 'doctors' | 'pharmacies' | 'hospitals' | 'products' | 'camps';

export interface TargetFieldDef {
  key: string;
  label: string;
  required?: boolean;
  isMultiRelation?: boolean;
  aliases: string[];
}

export const TARGET_FIELDS: Record<ImportTargetEntity, TargetFieldDef[]> = {
  doctors: [
    { key: 'external_id', label: 'Doctor ID', aliases: ['doctor id', 'doc id', 'external id'] },
    { key: 'name', label: 'Doctor Name', required: true, aliases: ['doctor', 'doctor name', 'dr name', 'name', 'physician'] },
    { key: 'specialty', label: 'Specialty', aliases: ['specialty', 'specialties', 'speciality', 'specialities', 'specialization', 'department', 'dept'] },
    { key: 'prescriber_status', label: 'Prescriber Status (Rx / NRx)', aliases: ['prescriber status', 'prescriber', 'rx status'] },
    { key: 'call_schedule', label: 'Call Schedule', aliases: ['call schedule', 'schedule', 'visit schedule', 'frequency'] },
    { key: 'potential', label: 'Potential', aliases: ['potential', 'doctor potential', 'tier', 'class'] },
    { key: 'stockist', label: 'Stockist', aliases: ['stockist', 'distributor', 'supplier'] },
    { key: 'op_timing', label: 'OP Timing', aliases: ['op timing', 'opd timing', 'timing', 'timings', 'visiting hours'] },
    { key: 'qualification', label: 'Qualification', aliases: ['qualification', 'degree', 'degrees', 'qual'] },
    { key: 'registration_number', label: 'Registration Number', aliases: ['reg', 'reg no', 'registration', 'registration number', 'kmc', 'mci', 'license'] },
    { key: 'phone', label: 'Phone Number', aliases: ['phone', 'mobile', 'contact', 'phone number', 'mobile no', 'tel'] },
    { key: 'alternate_phone', label: 'Alternate Phone', aliases: ['alt phone', 'alternate phone', 'phone 2', 'secondary phone'] },
    { key: 'email', label: 'Email', aliases: ['email', 'e-mail', 'mail'] },
    { key: 'clinic_name', label: 'Clinic Name', aliases: ['clinic', 'clinic name', 'practice'] },
    { key: 'hospital_name', label: 'Hospital (link)', aliases: ['hospital', 'hospital name', 'institution', 'medical center'] },
    { key: 'address', label: 'Address', aliases: ['address', 'street', 'full address'] },
    { key: 'area', label: 'Area / Locality', aliases: ['area', 'locality', 'zone', 'sector', 'patch'] },
    { key: 'city', label: 'City / Town', aliases: ['city', 'town', 'hq', 'headquarters'] },
    { key: 'district', label: 'District', aliases: ['district', 'dist'] },
    { key: 'state', label: 'State', aliases: ['state', 'province'] },
    { key: 'pin_code', label: 'PIN Code', aliases: ['pin', 'pincode', 'pin code', 'zip', 'postal code'] },
    { key: 'pharmacies', label: 'Linked Pharmacies / Pharmacy ID (multi)', isMultiRelation: true, aliases: ['pharmacy id', 'pharmacy ids', 'pharmacy', 'pharmacies', 'chemist', 'chemists', 'medical store', 'linked pharmacy'] },
    { key: 'products', label: 'Associated Products (multi)', isMultiRelation: true, aliases: ['create product links', 'product links', 'product', 'products', 'brand', 'brands', 'medicine', 'prescribed products', 'sku'] },
    { key: 'camps', label: 'Associated Camps (multi)', isMultiRelation: true, aliases: ['camp', 'camps', 'event', 'campaign'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks', 'comments', 'comment'] },
    { key: 'status', label: 'Status (Active/Inactive)', aliases: ['status', 'active', 'is active'] },
  ],
  pharmacies: [
    { key: 'external_id', label: 'Pharmacy ID', aliases: ['pharmacy id', 'pharm id', 'external id'] },
    { key: 'name', label: 'Pharmacy Name', required: true, aliases: ['pharmacy', 'pharmacy name', 'chemist', 'store', 'name'] },
    { key: 'contact_person', label: 'Contact Person', aliases: ['contact', 'contact person', 'owner', 'pharmacist', 'manager'] },
    { key: 'phone', label: 'Phone Number', aliases: ['phone', 'mobile', 'phone number', 'tel'] },
    { key: 'email', label: 'Email', aliases: ['email', 'e-mail'] },
    { key: 'address', label: 'Address', aliases: ['address', 'street'] },
    { key: 'area', label: 'Area', aliases: ['area', 'locality', 'patch'] },
    { key: 'city', label: 'City', aliases: ['city', 'town', 'hq'] },
    { key: 'district', label: 'District', aliases: ['district'] },
    { key: 'state', label: 'State', aliases: ['state'] },
    { key: 'pin_code', label: 'PIN Code', aliases: ['pin', 'pincode', 'pin code', 'zip'] },
    { key: 'camp', label: 'Camp', aliases: ['camp', 'camps'] },
    { key: 'stockist', label: 'Stockist', aliases: ['stockist', 'distributor', 'supplier'] },
    { key: 'identity_status', label: 'Identity Status', aliases: ['identity status', 'verification status'] },
    { key: 'doctors', label: 'Linked Doctors (multi)', isMultiRelation: true, aliases: ['doctor', 'doctors', 'linked doctors', 'attached doctors'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] },
    { key: 'status', label: 'Status (Active/Inactive)', aliases: ['status', 'active', 'is active'] },
  ],
  hospitals: [
    { key: 'name', label: 'Hospital Name', required: true, aliases: ['hospital', 'hospital name', 'name', 'institution'] },
    { key: 'phone', label: 'Phone Number', aliases: ['phone', 'contact', 'tel'] },
    { key: 'email', label: 'Email', aliases: ['email'] },
    { key: 'address', label: 'Address', aliases: ['address', 'street'] },
    { key: 'area', label: 'Area', aliases: ['area', 'locality'] },
    { key: 'city', label: 'City', aliases: ['city', 'town', 'hq'] },
    { key: 'district', label: 'District', aliases: ['district'] },
    { key: 'state', label: 'State', aliases: ['state'] },
    { key: 'pin_code', label: 'PIN Code', aliases: ['pin', 'pincode', 'pin code', 'zip'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] },
  ],
  products: [
    { key: 'name', label: 'Product Name', required: true, aliases: ['product', 'product name', 'name', 'sku', 'medicine'] },
    { key: 'brand_name', label: 'Brand / Composition', aliases: ['brand', 'brand name', 'composition', 'molecule', 'generic'] },
    { key: 'category', label: 'Category / Division', aliases: ['category', 'division', 'specialty', 'segment', 'therapeutic area'] },
    { key: 'description', label: 'Description', aliases: ['description', 'details', 'notes'] },
    { key: 'status', label: 'Status (Active/Inactive)', aliases: ['status', 'active'] },
  ],
  camps: [
    { key: 'name', label: 'Camp Name', required: true, aliases: ['camp', 'camp name', 'event', 'name'] },
    { key: 'camp_date', label: 'Camp Date', aliases: ['date', 'camp date', 'event date'] },
    { key: 'venue', label: 'Venue', aliases: ['venue', 'location', 'place'] },
    { key: 'area', label: 'Area', aliases: ['area', 'locality'] },
    { key: 'city', label: 'City', aliases: ['city', 'town'] },
    { key: 'description', label: 'Description', aliases: ['description', 'details', 'notes'] },
    { key: 'status', label: 'Status', aliases: ['status'] },
    { key: 'doctors', label: 'Associated Doctors (multi)', isMultiRelation: true, aliases: ['doctor', 'doctors', 'participants'] },
  ],
};

export function splitMultiValue(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[;|,\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    )
  );
}

export function isSpecialtyLikelyDoctorName(
  specialty: string | null | undefined,
  doctorName?: string | null,
  knownDoctorNameKeys?: Set<string>
): boolean {
  const raw = (specialty ?? '').trim();
  if (!raw) return false;
  if (/^dr\.?\s+\S/i.test(raw)) return true;

  const specKey = normalizeText(stripDoctorTitle(raw));
  if (specKey.length < 3) return false;

  if (doctorName) {
    const docKey = normalizeText(stripDoctorTitle(doctorName));
    if (docKey.length >= 3 && specKey === docKey) return true;
  }
  if (knownDoctorNameKeys && knownDoctorNameKeys.has(specKey)) return true;

  return false;
}

export function autoSuggestMapping(
  headers: string[],
  target: ImportTargetEntity
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const fields = TARGET_FIELDS[target];
  const usedHeaders = new Set<string>();

  // First pass: exact normalized match
  for (const field of fields) {
    const exact = headers.find((h) => {
      if (usedHeaders.has(h)) return false;
      const nh = normalizeText(h);
      if (!nh) return false;
      return nh === normalizeText(field.key) || field.aliases.some((a) => normalizeText(a) === nh);
    });
    if (exact) {
      mapping[field.key] = exact;
      usedHeaders.add(exact);
    }
  }

  // Second pass: substring match for unmapped fields (require >= 4 chars on both sides for reverse match)
  for (const field of fields) {
    if (mapping[field.key]) continue;
    const partial = headers.find((h) => {
      if (usedHeaders.has(h)) return false;
      const nh = normalizeText(h);
      if (nh.length < 3) return false;
      // Never auto-map a doctor/name column onto specialty
      if (field.key === 'specialty' && !/\b(special|dept|department)\w*/.test(nh)) {
        return false;
      }
      return field.aliases.some((a) => {
        const na = normalizeText(a);
        if (na.length < 4) return false;
        if (nh.includes(na)) return true;
        return nh.length >= 4 && na.includes(nh);
      });
    });
    if (partial) {
      mapping[field.key] = partial;
      usedHeaders.add(partial);
    }
  }

  return mapping;
}

export interface ExistingRecordRef {
  id: string;
  name: string;
  external_id?: string | null;
  city?: string | null;
  phone?: string | null;
  registration_number?: string | null;
  brand_name?: string | null;
}

export type PlannedRowAction = 'create' | 'update' | 'skip' | 'flagged' | 'invalid';

export interface PlannedImportRow {
  rowIndex: number;
  raw: Record<string, string>;
  mapped: Record<string, string>;
  action: PlannedRowAction;
  matchedId?: string;
  matchedName?: string;
  reason?: string;
  unresolvedRelations?: string[];
  warnings?: string[];
}

export interface ImportPlanSummary {
  total: number;
  createCount: number;
  updateCount: number;
  skipCount: number;
  flaggedCount: number;
  invalidCount: number;
  rows: PlannedImportRow[];
}

export function buildImportPlan(
  rows: Record<string, string>[],
  mapping: Record<string, string>,
  target: ImportTargetEntity,
  existingRecords: ExistingRecordRef[],
  duplicateStrategy: 'update' | 'skip',
  knownRelations?: {
    hospitals?: string[];
    pharmacies?: string[];
    pharmacyIdToName?: Record<string, string>;
    products?: string[];
    camps?: string[];
    doctors?: string[];
  }
): ImportPlanSummary {
  const byExternalId = new Map<string, ExistingRecordRef>();
  const byReg = new Map<string, ExistingRecordRef>();
  const byNameCity = new Map<string, ExistingRecordRef>();
  const byName = new Map<string, ExistingRecordRef[]>();
  const byPhone = new Map<string, ExistingRecordRef[]>();

  for (const rec of existingRecords) {
    if (rec.external_id?.trim()) {
      byExternalId.set(normalizeText(rec.external_id), rec);
    }
    if (rec.registration_number?.trim()) {
      byReg.set(normalizeText(rec.registration_number), rec);
    }
    const baseName = target === 'doctors' ? stripDoctorTitle(rec.name) : rec.name;
    const nName = normalizeText(baseName);
    const nCity = normalizeText(rec.city ?? rec.brand_name ?? '');
    byNameCity.set(`${nName}::${nCity}`, rec);
    byName.set(nName, [...(byName.get(nName) ?? []), rec]);
    const phoneDigits = normalizePhoneDigits(rec.phone);
    if (phoneDigits.length >= 7) {
      byPhone.set(phoneDigits, [...(byPhone.get(phoneDigits) ?? []), rec]);
    }
  }

  const seenInFile = new Map<string, number>();
  const planned: PlannedImportRow[] = [];

  rows.forEach((raw, idx) => {
    const mapped: Record<string, string> = {};
    for (const [fieldKey, header] of Object.entries(mapping)) {
      if (!header) continue;
      mapped[fieldKey] = (raw[header] ?? '').toString().trim();
    }

    const nameVal = (mapped.name ?? '').trim();
    if (!nameVal || nameVal.length < 2) {
      planned.push({
        rowIndex: idx + 2,
        raw,
        mapped,
        action: 'invalid',
        reason: 'Missing or too-short required name',
      });
      return;
    }

    if (mapped.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mapped.email)) {
      planned.push({
        rowIndex: idx + 2,
        raw,
        mapped,
        action: 'invalid',
        reason: `Invalid email format: "${mapped.email}"`,
      });
      return;
    }

    // Track in-file duplicates (prefer external_id when provided so same-name records stay distinct)
    const baseName = target === 'doctors' ? stripDoctorTitle(nameVal) : nameVal;
    const nName = normalizeText(baseName);
    const nCity = normalizeText(mapped.city ?? mapped.brand_name ?? '');
    const nExtId = mapped.external_id ? normalizeText(mapped.external_id) : '';
    const fileKey = nExtId ? `id::${nExtId}` : `${nName}::${nCity}`;
    const prevRow = seenInFile.get(fileKey);
    if (prevRow !== undefined) {
      planned.push({
        rowIndex: idx + 2,
        raw,
        mapped,
        action: 'skip',
        reason: `Duplicate of spreadsheet row ${prevRow}`,
      });
      return;
    }
    seenInFile.set(fileKey, idx + 2);

    // Check against existing DB records
    let matched: ExistingRecordRef | undefined;
    let ambiguousReason: string | undefined;

    if (nExtId) {
      matched = byExternalId.get(nExtId);
    }
    if (!matched && target === 'doctors' && mapped.registration_number) {
      matched = byReg.get(normalizeText(mapped.registration_number));
    }
    if (!matched && !nExtId) {
      matched = byNameCity.get(fileKey);
    } else if (!matched && nExtId) {
      matched = byNameCity.get(`${nName}::${nCity}`);
    }
    if (!matched && mapped.phone) {
      const digits = normalizePhoneDigits(mapped.phone);
      const phoneMatches = digits.length >= 7 ? byPhone.get(digits) ?? [] : [];
      if (phoneMatches.length === 1) {
        const candidate = phoneMatches[0];
        const candName = normalizeText(target === 'doctors' ? stripDoctorTitle(candidate.name) : candidate.name);
        if (candName === nName) {
          matched = candidate;
        } else {
          ambiguousReason = `Same phone number as existing record "${candidate.name}" — please verify`;
        }
      } else if (phoneMatches.length > 1) {
        ambiguousReason = `Phone matches ${phoneMatches.length} existing records`;
      }
    }
    if (!matched && !ambiguousReason) {
      const sameNameMatches = byName.get(nName) ?? [];
      if (sameNameMatches.length >= 1 && !nCity) {
        ambiguousReason = `Name matches existing "${sameNameMatches[0].name}"${sameNameMatches[0].city ? ` (${sameNameMatches[0].city})` : ''} without city to confirm`;
      }
    }

    // Check unresolved relation mentions (informational — will auto-create or flag)
    const unresolvedRelations: string[] = [];
    if (target === 'doctors' && knownRelations) {
      if (mapped.hospital_name && knownRelations.hospitals) {
        const nh = normalizeText(mapped.hospital_name);
        if (!knownRelations.hospitals.some((h) => normalizeText(h) === nh)) {
          unresolvedRelations.push(`New hospital: ${mapped.hospital_name}`);
        }
      }
      if (mapped.pharmacies && knownRelations.pharmacies) {
        for (const p of splitMultiValue(mapped.pharmacies)) {
          const resolved = resolvePharmacyTokenLabel(p, knownRelations.pharmacyIdToName);
          const exists = knownRelations.pharmacies.some(
            (kp) => normalizeText(kp) === normalizeText(resolved.label)
          );
          if (!exists) {
            unresolvedRelations.push(
              resolved.fromIdLookup
                ? `Link pharmacy: ${resolved.label}`
                : `New pharmacy: ${resolved.label}`
            );
          } else if (resolved.fromIdLookup) {
            unresolvedRelations.push(`Matched pharmacy: ${resolved.label}`);
          }
        }
      }
      if (mapped.products && knownRelations.products) {
        for (const p of splitMultiValue(mapped.products)) {
          if (!knownRelations.products.some((kp) => normalizeText(kp) === normalizeText(p))) {
            unresolvedRelations.push(`New product: ${p}`);
          }
        }
      }
      if (mapped.camps && knownRelations.camps) {
        for (const c of splitMultiValue(mapped.camps)) {
          if (!knownRelations.camps.some((kc) => normalizeText(kc) === normalizeText(c))) {
            unresolvedRelations.push(`New camp: ${c}`);
          }
        }
      }
    }

    // Check if specialty appears to contain a doctor's name
    const warnings: string[] = [];
    if (target === 'doctors' && isSpecialtyLikelyDoctorName(mapped.specialty, mapped.name)) {
      warnings.push(`Specialty "${mapped.specialty}" looks like a doctor name (will be cleared)`);
    }

    if (ambiguousReason) {
      planned.push({
        rowIndex: idx + 2,
        raw,
        mapped,
        action: 'flagged',
        reason: ambiguousReason,
        unresolvedRelations,
        warnings: warnings.length > 0 ? warnings : undefined,
      });
      return;
    }

    if (matched) {
      planned.push({
        rowIndex: idx + 2,
        raw,
        mapped,
        action: duplicateStrategy === 'update' ? 'update' : 'skip',
        matchedId: matched.id,
        matchedName: matched.name,
        reason: duplicateStrategy === 'update' ? `Matches "${matched.name}" (will update)` : `Matches "${matched.name}" (will skip)`,
        unresolvedRelations,
        warnings: warnings.length > 0 ? warnings : undefined,
      });
      return;
    }

    planned.push({
      rowIndex: idx + 2,
      raw,
      mapped,
      action: 'create',
      unresolvedRelations,
      warnings: warnings.length > 0 ? warnings : undefined,
    });
  });

  return {
    total: planned.length,
    createCount: planned.filter((r) => r.action === 'create').length,
    updateCount: planned.filter((r) => r.action === 'update').length,
    skipCount: planned.filter((r) => r.action === 'skip').length,
    flaggedCount: planned.filter((r) => r.action === 'flagged').length,
    invalidCount: planned.filter((r) => r.action === 'invalid').length,
    rows: planned,
  };
}

export function parseStatusBoolean(raw: string | undefined): boolean {
  if (!raw) return true;
  const val = raw.trim().toLowerCase();
  if (['inactive', 'false', '0', 'no', 'archived', 'disabled'].includes(val)) return false;
  return true;
}
