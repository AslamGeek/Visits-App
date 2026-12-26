import { formatSpecialties, parseSpecialties } from '../doctors/doctorMeta';

export const DOSAGE_FORMS = [
  'Tablet',
  'Capsule',
  'Syrup',
  'Suspension',
  'Injection',
  'Drops',
  'Eye Drops',
  'Ear Drops',
  'Nasal Spray',
  'Ointment',
  'Cream',
  'Gel',
  'Lotion',
  'Sachet',
  'Powder',
  'Inhaler',
  'Respules',
  'Spray',
  'Solution',
  'Mouthwash',
  'IV Fluid',
  'Suppository',
] as const;

export const PACK_UNIT_GROUPS = [
  { label: 'Solids', units: ['Tabs', 'Caps', 'Strips', 'Sachets', 'Suppositories'] },
  { label: 'Volume / Liquids', units: ['ML', 'L', 'Vial', 'Amp', 'PFS', 'Respules', 'Bottle'] },
  { label: 'Weight / Topicals', units: ['g', 'mg', 'kg', 'Tube', 'Jar'] },
  { label: 'Inhalers / Sprays', units: ['Doses', 'Puffs'] },
  { label: 'Other', units: ['Unit', 'Box', 'Pack'] },
] as const;

export const ALL_PACK_UNITS: readonly string[] = PACK_UNIT_GROUPS.flatMap((g) => g.units);

const DEFAULT_UNIT_BY_FORM: Record<string, string> = {
  Tablet: 'Tabs',
  Capsule: 'Caps',
  Syrup: 'ML',
  Suspension: 'ML',
  Injection: 'ML',
  Drops: 'ML',
  'Eye Drops': 'ML',
  'Ear Drops': 'ML',
  'Nasal Spray': 'ML',
  Ointment: 'g',
  Cream: 'g',
  Gel: 'g',
  Lotion: 'ML',
  Sachet: 'Sachets',
  Powder: 'g',
  Inhaler: 'Doses',
  Respules: 'Respules',
  Spray: 'ML',
  Solution: 'ML',
  Mouthwash: 'ML',
  'IV Fluid': 'ML',
  Suppository: 'Suppositories',
};

export function getDefaultUnitForForm(dosageForm: string | null | undefined): string {
  const raw = (dosageForm ?? '').trim().toLowerCase();
  if (!raw) return '';
  const entry = Object.entries(DEFAULT_UNIT_BY_FORM).find(
    ([form]) => form.toLowerCase() === raw
  );
  return entry ? entry[1] : '';
}

export const PACK_SIZE_PRESETS_BY_FORM: Record<string, readonly string[]> = {
  Tablet: ['10x10 Tabs', '10x15 Tabs', '1x10 Tabs', '1x15 Tabs'],
  Capsule: ['10x10 Caps', '10x15 Caps', '1x10 Caps'],
  Syrup: ['60 ML', '100 ML', '150 ML', '200 ML'],
  Suspension: ['30 ML', '60 ML', '100 ML'],
  Injection: ['1 ML', '2 ML', '5 ML', '10 ML', '1 Vial', '5 Amp'],
  Drops: ['5 ML', '10 ML', '15 ML', '30 ML'],
  'Eye Drops': ['5 ML', '10 ML', '15 ML'],
  'Ear Drops': ['5 ML', '10 ML', '15 ML'],
  'Nasal Spray': ['10 ML', '15 ML', '20 ML'],
  Ointment: ['10 g', '15 g', '20 g', '30 g', '50 g'],
  Cream: ['10 g', '15 g', '20 g', '30 g', '50 g'],
  Gel: ['15 g', '20 g', '30 g', '50 g'],
  Lotion: ['50 ML', '100 ML', '200 ML'],
  Sachet: ['1 g', '5 g', '10 g', '10 Sachets'],
  Powder: ['30 g', '50 g', '100 g', '200 g', '400 g'],
  Inhaler: ['100 Doses', '120 Doses', '200 Doses'],
  Respules: ['2 ML', '5 Respules', '10 Respules', '20 Respules'],
  Spray: ['10 ML', '15 ML', '30 ML', '100 Doses'],
  Solution: ['10 ML', '30 ML', '60 ML', '100 ML', '500 ML'],
  Mouthwash: ['100 ML', '150 ML', '200 ML', '500 ML'],
  'IV Fluid': ['100 ML', '500 ML', '1000 ML'],
  Suppository: ['5 Suppositories', '10 Suppositories'],
};

export const DEFAULT_PACK_SIZE_PRESETS = [
  '10x10 Tabs',
  '10x10 Caps',
  '5 ML',
  '100 ML',
  '15 g',
  '30 g',
  '1 Vial',
  '100 Doses',
] as const;

export function getPackSizePresetsForForm(
  dosageForm: string | null | undefined
): readonly string[] {
  const raw = (dosageForm ?? '').trim().toLowerCase();
  if (!raw) return DEFAULT_PACK_SIZE_PRESETS;
  const entry = Object.entries(PACK_SIZE_PRESETS_BY_FORM).find(
    ([form]) => form.toLowerCase() === raw
  );
  return entry ? entry[1] : DEFAULT_PACK_SIZE_PRESETS;
}

const CANONICAL_PACK_UNIT_MAP = new Map<string, string>(
  ALL_PACK_UNITS.map((unit) => [unit.toLowerCase(), unit])
);

const PACK_UNIT_ALIASES: Record<string, string> = {
  tab: 'Tabs',
  tabs: 'Tabs',
  tablet: 'Tabs',
  tablets: 'Tabs',
  cap: 'Caps',
  caps: 'Caps',
  capsule: 'Caps',
  capsules: 'Caps',
  strip: 'Strips',
  strips: 'Strips',
  sachet: 'Sachets',
  sachets: 'Sachets',
  ml: 'ML',
  l: 'L',
  ltr: 'L',
  vial: 'Vial',
  vials: 'Vial',
  amp: 'Amp',
  amps: 'Amp',
  ampoule: 'Amp',
  ampoules: 'Amp',
  pfs: 'PFS',
  respule: 'Respules',
  respules: 'Respules',
  bottle: 'Bottle',
  btl: 'Bottle',
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  mg: 'mg',
  kg: 'kg',
  tube: 'Tube',
  jar: 'Jar',
  dose: 'Doses',
  doses: 'Doses',
  puff: 'Puffs',
  puffs: 'Puffs',
  unit: 'Unit',
  units: 'Unit',
  box: 'Box',
  pack: 'Pack',
  suppository: 'Suppositories',
  suppositories: 'Suppositories',
};

function canonicalizePackUnit(rawUnit: string): string {
  const key = rawUnit.trim().toLowerCase();
  return CANONICAL_PACK_UNIT_MAP.get(key) ?? PACK_UNIT_ALIASES[key] ?? '';
}

export interface PackSizeParts {
  qty: string;
  unit: string;
}

export function parsePackSizeParts(raw: string | null | undefined): PackSizeParts {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { qty: '', unit: '' };

  const match = trimmed.match(/^(.+?)\s*([a-zA-Z]+)$/);
  if (match) {
    const qty = match[1].trim();
    const unit = canonicalizePackUnit(match[2]);
    if (qty && unit) {
      return { qty, unit };
    }
  }

  return { qty: trimmed, unit: '' };
}

export function formatPackSizeParts(
  qtyRaw: string | null | undefined,
  unitRaw: string | null | undefined
): string {
  const qty = (qtyRaw ?? '').trim();
  const unit = (unitRaw ?? '').trim();
  if (!qty) return '';
  return unit ? `${qty} ${unit}` : qty;
}

export const GST_OPTIONS = ['5%', '12%', '18%', '28%', '0%'] as const;
export const DEFAULT_GST = '5%';

export function getEffectiveGst(raw: string | null | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_GST;
  return trimmed.endsWith('%') ? trimmed : `${trimmed}%`;
}

export const SCHEME_PRESETS = ['10+2', '10+5'] as const;

export interface SchemeParts {
  paid: string;
  offer: string;
}

const PAID_OFFER_PATTERN = /^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)$/;

export function parseSchemeParts(raw: string | null | undefined): SchemeParts {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'none') {
    return { paid: '', offer: '' };
  }
  const match = trimmed.match(PAID_OFFER_PATTERN);
  if (!match) {
    return { paid: '', offer: '' };
  }
  return { paid: match[1], offer: match[2] };
}

export function formatSchemeParts(
  paidRaw: string | null | undefined,
  offerRaw: string | null | undefined
): string {
  const paid = (paidRaw ?? '').trim();
  const offer = (offerRaw ?? '').trim();
  if (!paid || !offer) return '';
  return `${paid}+${offer}`;
}

export interface ParsedProductMeta {
  mrp: string;
  ptr: string;
  pts: string;
  scheme: string;
  schemePaid: string;
  schemeOffer: string;
  packSize: string;
  dosageForm: string;
  gst: string;
  hsnCode: string;
  specialties: string[];
  cleanDescription: string;
}

const MRP_LINE = /^MRP:\s*(.+)$/i;
const PTR_LINE = /^PTR:\s*(.+)$/i;
const PTS_LINE = /^PTS:\s*(.+)$/i;
const SCHEME_LINE = /^Scheme:\s*(.+)$/i;
const PACK_LINE = /^Pack:\s*(.+)$/i;
const FORM_LINE = /^Form:\s*(.+)$/i;
const GST_LINE = /^GST:\s*(.+)$/i;
const HSN_LINE = /^HSN:\s*(.+)$/i;
const SPECIALTIES_LINE = /^Specialties:\s*(.+)$/i;

/**
 * Extracts structured pharma pricing & trade metadata lines stored safely
 * inside `products.description` so all fields work immediately with both
 * IndexedDB preview storage and existing Supabase schemas without requiring
 * an extra SQL migration.
 */
export function parseProductMeta(rawDescription: string | null | undefined): ParsedProductMeta {
  const empty: ParsedProductMeta = {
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
    cleanDescription: '',
  };
  if (!rawDescription) return empty;

  const result: ParsedProductMeta = { ...empty };
  const bodyLines: string[] = [];

  for (const line of rawDescription.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (bodyLines.length === 0) {
      if (!result.mrp) {
        const m = trimmed.match(MRP_LINE);
        if (m) { result.mrp = m[1].trim(); continue; }
      }
      if (!result.ptr) {
        const m = trimmed.match(PTR_LINE);
        if (m) { result.ptr = m[1].trim(); continue; }
      }
      if (!result.pts) {
        const m = trimmed.match(PTS_LINE);
        if (m) { result.pts = m[1].trim(); continue; }
      }
      if (!result.scheme) {
        const m = trimmed.match(SCHEME_LINE);
        if (m) { result.scheme = m[1].trim(); continue; }
      }
      if (!result.packSize) {
        const m = trimmed.match(PACK_LINE);
        if (m) { result.packSize = m[1].trim(); continue; }
      }
      if (!result.dosageForm) {
        const m = trimmed.match(FORM_LINE);
        if (m) { result.dosageForm = m[1].trim(); continue; }
      }
      if (!result.gst) {
        const m = trimmed.match(GST_LINE);
        if (m) { result.gst = m[1].trim(); continue; }
      }
      if (!result.hsnCode) {
        const m = trimmed.match(HSN_LINE);
        if (m) { result.hsnCode = m[1].trim(); continue; }
      }
      if (result.specialties.length === 0) {
        const m = trimmed.match(SPECIALTIES_LINE);
        if (m) { result.specialties = parseSpecialties(m[1]); continue; }
      }
      if (!trimmed) {
        continue;
      }
    }

    bodyLines.push(line);
  }

  const schemeParts = parseSchemeParts(result.scheme);
  result.schemePaid = schemeParts.paid;
  result.schemeOffer = schemeParts.offer;
  result.cleanDescription = bodyLines.join('\n').trim();
  return result;
}

export function normalizePriceInput(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return cleaned;
  return Number.isInteger(num)
    ? `${num}`
    : num.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

export function parseNumericPrice(raw: string | null | undefined): number | null {
  const cleaned = (raw ?? '').replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function formatInr(raw: string | number | null | undefined): string | null {
  const num = typeof raw === 'number' ? raw : parseNumericPrice(raw);
  if (num === null) return null;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function composeProductMeta(parts: {
  mrp?: string | null;
  ptr?: string | null;
  pts?: string | null;
  scheme?: string | null;
  packSize?: string | null;
  dosageForm?: string | null;
  gst?: string | null;
  hsnCode?: string | null;
  specialties?: string[] | null;
  description?: string | null;
}): string | null {
  const lines: string[] = [];

  const mrp = normalizePriceInput(parts.mrp);
  const ptr = normalizePriceInput(parts.ptr);
  const pts = normalizePriceInput(parts.pts);
  const scheme = parts.scheme?.trim();
  const packSize = parts.packSize?.trim();
  const dosageForm = parts.dosageForm?.trim();
  const gstRaw = parts.gst?.trim();
  const gst = gstRaw ? (gstRaw.endsWith('%') ? gstRaw : `${gstRaw}%`) : '';
  const hsnCode = parts.hsnCode?.trim();
  const specialties = parts.specialties ? formatSpecialties(parts.specialties) : null;
  const body = parts.description?.trim();

  if (mrp) lines.push(`MRP: ${mrp}`);
  if (ptr) lines.push(`PTR: ${ptr}`);
  if (pts) lines.push(`PTS: ${pts}`);
  if (scheme) lines.push(`Scheme: ${scheme}`);
  if (packSize) lines.push(`Pack: ${packSize}`);
  if (dosageForm) lines.push(`Form: ${dosageForm}`);
  if (gst) lines.push(`GST: ${gst}`);
  if (hsnCode) lines.push(`HSN: ${hsnCode}`);
  if (specialties) lines.push(`Specialties: ${specialties}`);
  if (body) lines.push(body);

  return lines.length > 0 ? lines.join('\n') : null;
}

export interface ProductMargins {
  retailerMarginPct: number | null;
  retailerMarginAmt: number | null;
  stockistMarginPct: number | null;
  stockistMarginAmt: number | null;
}

export function computeProductMargins(
  mrpRaw: string | null | undefined,
  ptrRaw: string | null | undefined,
  ptsRaw: string | null | undefined
): ProductMargins {
  const mrp = parseNumericPrice(mrpRaw);
  const ptr = parseNumericPrice(ptrRaw);
  const pts = parseNumericPrice(ptsRaw);

  let retailerMarginPct: number | null = null;
  let retailerMarginAmt: number | null = null;
  if (mrp !== null && mrp > 0 && ptr !== null) {
    retailerMarginAmt = mrp - ptr;
    retailerMarginPct = (retailerMarginAmt / mrp) * 100;
  }

  let stockistMarginPct: number | null = null;
  let stockistMarginAmt: number | null = null;
  if (ptr !== null && ptr > 0 && pts !== null) {
    stockistMarginAmt = ptr - pts;
    stockistMarginPct = (stockistMarginAmt / ptr) * 100;
  }

  return {
    retailerMarginPct,
    retailerMarginAmt,
    stockistMarginPct,
    stockistMarginAmt,
  };
}

export interface EffectivePriceResult {
  effectivePtr: number;
  hasSchemeDiscount: boolean;
  discountPct: number | null;
}

/**
 * Calculates the net effective retailer price (ex-GST) per unit after applying
 * the paid+offer trade scheme to PTR. Example: PTR ₹120 with 10+2 -> ₹100.00.
 */
export function computeEffectivePriceExGst(
  ptrRaw: string | null | undefined,
  schemePaidRaw: string | null | undefined,
  schemeOfferRaw: string | null | undefined
): EffectivePriceResult | null {
  const ptr = parseNumericPrice(ptrRaw);
  if (ptr === null) return null;

  const paid = parseNumericPrice(schemePaidRaw);
  const offer = parseNumericPrice(schemeOfferRaw);

  if (paid !== null && paid > 0 && offer !== null && offer > 0) {
    const totalQty = paid + offer;
    return {
      effectivePtr: (ptr * paid) / totalQty,
      hasSchemeDiscount: true,
      discountPct: (offer / totalQty) * 100,
    };
  }

  return {
    effectivePtr: ptr,
    hasSchemeDiscount: false,
    discountPct: null,
  };
}

export function parseGstRatePct(raw: string | null | undefined): number {
  const effective = getEffectiveGst(raw).replace('%', '').trim();
  const parsed = Number(effective);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 5;
}

/**
 * Calculates the GST-inclusive landing rate per unit from the effective ex-GST price.
 * Defaults to 5% GST when no GST rate is stored. Example: ₹100 at 5% -> ₹105.00.
 */
export function computeLandingRateInclGst(
  effectivePriceExGst: number,
  gstRaw: string | null | undefined
): { landingRate: number; gstRatePct: number; gstLabel: string } {
  const gstLabel = getEffectiveGst(gstRaw);
  const gstRatePct = parseGstRatePct(gstRaw);
  return {
    landingRate: Math.round(effectivePriceExGst * (1 + gstRatePct / 100) * 100) / 100,
    gstRatePct,
    gstLabel,
  };
}

export function hasAnyProductMeta(meta: ParsedProductMeta): boolean {
  return Boolean(
    meta.mrp ||
    meta.ptr ||
    meta.pts ||
    meta.scheme ||
    meta.packSize ||
    meta.dosageForm ||
    meta.gst ||
    meta.hsnCode ||
    meta.specialties.length > 0
  );
}

export function formatProductPriceLine(meta: ParsedProductMeta): string[] {
  const parts: string[] = [];
  const mrp = formatInr(meta.mrp);
  const ptr = formatInr(meta.ptr);
  const pts = formatInr(meta.pts);
  if (mrp) parts.push(`MRP ${mrp}`);
  if (ptr) parts.push(`PTR ${ptr}`);
  if (pts) parts.push(`PTS ${pts}`);
  return parts;
}
