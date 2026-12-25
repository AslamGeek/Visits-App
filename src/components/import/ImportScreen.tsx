import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import {
  autoSuggestMapping,
  buildImportPlan,
  isSpecialtyLikelyDoctorName,
  parseStatusBoolean,
  splitMultiValue,
  TARGET_FIELDS,
  type ImportTargetEntity,
  type PlannedImportRow,
} from '../../lib/import/mapper';
import { formatDateTime, normalizeText } from '../../lib/utils/format';
import {
  buildPharmacyLookupFromMatrix,
  composeImportedDoctorNotes,
  composeImportedPharmacyNotes,
  extractExternalId,
  resolvePharmacyTokenLabel,
  type PharmacySheetLookup,
} from '../../lib/import/sheetMeta';

type WizardStep = 'upload' | 'map' | 'preview' | 'summary';

interface ExecutionResult {
  fileName: string;
  target: ImportTargetEntity;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  flagged: number;
  invalid: number;
  errors: { rowIndex: number; message: string }[];
}

const SAMPLE_CSV = `Doctor Name,Specialty,Qualification,Reg No,Phone,Clinic Name,Hospital Name,Area,City,Linked Pharmacies,Associated Products,Notes
Dr. Nandini Iyer,Endocrinology,MD DM,KMC-71204,+91 98451 11200,Balance Endocrine Clinic,Apollo Multispeciality Hospital,Jayanagar,Bengaluru,"MedPlus Jayanagar Main; Sri Venkateshwara Medicals","GlycoSure XR 500; NeuroVerve Plus",Prefers morning calls
Dr. Karthik Menon,Cardiology,MD DM,KMC-68310,+91 99004 22311,Pulse Heart Care,Fortis Bannerghatta,Bannerghatta,Bengaluru,Sri Venkateshwara Medicals,Telmivas 40,New cardiology lead
Dr. Arvind Subramanian,Cardiology,MD DM (Cardiology),KMC-48219,+91 98450 11223,HeartBeat Specialty Clinic,Apollo Multispeciality Hospital,Jayanagar,Bengaluru,MedPlus Jayanagar Main,Telmivas 40,Updated via sheet`;

export const ImportScreen: React.FC = () => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const orgId = activeOrg?.id ?? '';

  const [step, setStep] = useState<WizardStep>('upload');
  const [target, setTarget] = useState<ImportTargetEntity>('doctors');
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [workbookRef, setWorkbookRef] = useState<XLSX.WorkBook | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [duplicateStrategy, setDuplicateStrategy] = useState<'update' | 'skip'>('update');
  const [createMissingRelations, setCreateMissingRelations] = useState(true);
  const [flaggedOverrides, setFlaggedOverrides] = useState<Record<number, 'create' | 'skip'>>({});
  const [pharmacySheetLookup, setPharmacySheetLookup] = useState<PharmacySheetLookup | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);

  const doctorsSlimQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });
  const pharmaciesQuery = useQuery({
    queryKey: ['pharmacies', orgId],
    queryFn: () => repository.listPharmacies(orgId),
    enabled: Boolean(orgId),
  });
  const hospitalsQuery = useQuery({
    queryKey: ['hospitals', orgId],
    queryFn: () => repository.listHospitals(orgId),
    enabled: Boolean(orgId),
  });
  const productsQuery = useQuery({
    queryKey: ['products', orgId],
    queryFn: () => repository.listProducts(orgId, undefined, true),
    enabled: Boolean(orgId),
  });
  const campsQuery = useQuery({
    queryKey: ['camps', orgId],
    queryFn: () => repository.listCamps(orgId),
    enabled: Boolean(orgId),
  });
  const batchesQuery = useQuery({
    queryKey: ['import-batches', orgId],
    queryFn: () => repository.listImportBatches(orgId),
    enabled: Boolean(orgId),
  });

  const loadSheetData = (wb: XLSX.WorkBook, sheetName: string, targetEntity: ImportTargetEntity) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (matrix.length === 0) {
      showToast('Empty sheet', { description: 'No rows were found in the selected sheet.', variant: 'error' });
      return;
    }
    const rawHeaders = (matrix[0] ?? []).map((h, i) => String(h ?? '').trim() || `Column ${i + 1}`);
    const parsedRows: Record<string, string>[] = [];
    for (let i = 1; i < matrix.length; i++) {
      const arr = matrix[i] as unknown[];
      if (!arr || arr.every((c) => String(c ?? '').trim() === '')) continue;
      const obj: Record<string, string> = {};
      rawHeaders.forEach((h, colIdx) => {
        obj[h] = String(arr[colIdx] ?? '').trim();
      });
      parsedRows.push(obj);
    }
    setHeaders(rawHeaders);
    setRows(parsedRows);
    setMapping(autoSuggestMapping(rawHeaders, targetEntity));
    setFlaggedOverrides({});

    if (targetEntity === 'doctors') {
      let foundLookup: PharmacySheetLookup | null = null;
      for (const otherName of wb.SheetNames) {
        if (otherName === sheetName) continue;
        const otherWs = wb.Sheets[otherName];
        if (!otherWs) continue;
        const otherMatrix = XLSX.utils.sheet_to_json<unknown[]>(otherWs, { header: 1, defval: '' });
        const parsedLookup = buildPharmacyLookupFromMatrix(otherName, otherMatrix);
        if (parsedLookup) {
          foundLookup = parsedLookup;
          break;
        }
      }
      setPharmacySheetLookup(foundLookup);
    } else {
      setPharmacySheetLookup(null);
    }
  };

  const handleFile = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      setWorkbookRef(wb);
      setFileName(file.name);
      setSheets(wb.SheetNames);
      const firstSheet = wb.SheetNames[0];
      setSelectedSheet(firstSheet);
      loadSheetData(wb, firstSheet, target);
      setStep('map');
    } catch (err) {
      showToast('Could not read spreadsheet', {
        description: err instanceof Error ? err.message : 'Ensure the file is a valid .xlsx, .xls, or .csv file.',
        variant: 'error',
      });
    }
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'curafield_sample_doctors.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const existingPharmacyIdToName = useMemo(() => {
    const map: Record<string, string> = {};
    if (pharmacySheetLookup) {
      for (const [key, entry] of Object.entries(pharmacySheetLookup.entriesById)) {
        map[key] = entry.name;
      }
    }
    for (const p of pharmaciesQuery.data ?? []) {
      const extId = extractExternalId(p.notes, 'pharmacy');
      if (extId) {
        map[normalizeText(extId)] = p.name;
      }
    }
    return map;
  }, [pharmacySheetLookup, pharmaciesQuery.data]);

  const existingRecords = useMemo(() => {
    if (target === 'doctors') {
      return (doctorsSlimQuery.data ?? []).map((d) => ({
        id: d.id,
        name: d.name,
        external_id: extractExternalId(d.notes, 'doctor'),
        city: d.city,
        phone: d.phone,
        registration_number: d.registration_number,
      }));
    }
    if (target === 'pharmacies') {
      return (pharmaciesQuery.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        external_id: extractExternalId(p.notes, 'pharmacy'),
        city: p.city,
        phone: p.phone,
      }));
    }
    if (target === 'hospitals') {
      return (hospitalsQuery.data ?? []).map((h) => ({ id: h.id, name: h.name, city: h.city, phone: h.phone }));
    }
    if (target === 'products') {
      return (productsQuery.data ?? []).map((p) => ({ id: p.id, name: p.name, brand_name: p.brand_name }));
    }
    return (campsQuery.data ?? []).map((c) => ({ id: c.id, name: c.name, city: c.city }));
  }, [target, doctorsSlimQuery.data, pharmaciesQuery.data, hospitalsQuery.data, productsQuery.data, campsQuery.data]);

  const sampleValuesByHeader = useMemo(() => {
    const samples: Record<string, string> = {};
    for (const h of headers) {
      for (const r of rows) {
        const val = (r[h] ?? '').trim();
        if (val) {
          samples[h] = val;
          break;
        }
      }
    }
    return samples;
  }, [headers, rows]);

  const duplicateHeaderFields = useMemo(() => {
    const byHeader = new Map<string, string[]>();
    for (const field of TARGET_FIELDS[target]) {
      const h = mapping[field.key];
      if (!h) continue;
      byHeader.set(h, [...(byHeader.get(h) ?? []), field.label]);
    }
    return Array.from(byHeader.entries()).filter(([, labels]) => labels.length > 1);
  }, [mapping, target]);

  const duplicateHeaderSet = useMemo(
    () => new Set(duplicateHeaderFields.map(([h]) => h)),
    [duplicateHeaderFields]
  );

  const plan = useMemo(() => {
    if (rows.length === 0) return null;
    return buildImportPlan(rows, mapping, target, existingRecords, duplicateStrategy, {
      hospitals: (hospitalsQuery.data ?? []).map((h) => h.name),
      pharmacies: (pharmaciesQuery.data ?? []).map((p) => p.name),
      pharmacyIdToName: existingPharmacyIdToName,
      products: (productsQuery.data ?? []).map((p) => p.name),
      camps: (campsQuery.data ?? []).map((c) => c.name),
    });
  }, [rows, mapping, target, existingRecords, duplicateStrategy, existingPharmacyIdToName, hospitalsQuery.data, pharmaciesQuery.data, productsQuery.data, campsQuery.data]);

  const executeImport = async () => {
    if (!plan || !orgId) return;
    setImporting(true);
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let flagged = 0;
    let invalid = 0;
    const errors: { rowIndex: number; message: string }[] = [];

    // Local lookup caches so relations created mid-import are reused
    const hospitalCache = new Map((hospitalsQuery.data ?? []).map((h) => [normalizeText(h.name), h.id]));
    const pharmacyCache = new Map((pharmaciesQuery.data ?? []).map((p) => [normalizeText(p.name), p.id]));
    const pharmacyByExtId = new Map<string, string>();
    for (const p of pharmaciesQuery.data ?? []) {
      const extId = extractExternalId(p.notes, 'pharmacy');
      if (extId) {
        pharmacyByExtId.set(normalizeText(extId), p.id);
      }
    }
    const productCache = new Map((productsQuery.data ?? []).map((p) => [normalizeText(p.name), p.id]));
    const campCache = new Map((campsQuery.data ?? []).map((c) => [normalizeText(c.name), c.id]));
    const doctorCache = new Map((doctorsSlimQuery.data ?? []).map((d) => [normalizeText(d.name), d.id]));

    const ensureHospital = async (name: string): Promise<string | null> => {
      const key = normalizeText(name);
      if (hospitalCache.has(key)) return hospitalCache.get(key)!;
      if (!createMissingRelations) return null;
      const h = await repository.createHospital(orgId, { name: name.trim(), is_active: true });
      hospitalCache.set(key, h.id);
      return h.id;
    };
    const ensurePharmacy = async (token: string): Promise<string | null> => {
      const tokenKey = normalizeText(token);
      if (pharmacyByExtId.has(tokenKey)) return pharmacyByExtId.get(tokenKey)!;

      const resolved = resolvePharmacyTokenLabel(token, existingPharmacyIdToName);
      const nameKey = normalizeText(resolved.label);
      if (pharmacyCache.has(nameKey)) {
        const existingId = pharmacyCache.get(nameKey)!;
        if (resolved.fromIdLookup) pharmacyByExtId.set(tokenKey, existingId);
        return existingId;
      }

      if (!createMissingRelations) return null;
      const lookupEntry = pharmacySheetLookup?.entriesById[tokenKey];
      const p = await repository.createPharmacy(orgId, {
        name: resolved.label,
        area: lookupEntry?.area ?? null,
        notes: lookupEntry
          ? composeImportedPharmacyNotes({
              external_id: lookupEntry.externalId,
              camp: lookupEntry.camp,
              stockist: lookupEntry.stockist,
              identity_status: lookupEntry.identity_status,
              notes: lookupEntry.notes,
            })
          : null,
        is_active: lookupEntry ? parseStatusBoolean(lookupEntry.active ?? undefined) : true,
      });
      pharmacyCache.set(nameKey, p.id);
      if (lookupEntry) pharmacyByExtId.set(tokenKey, p.id);
      return p.id;
    };
    const ensureProduct = async (name: string): Promise<string | null> => {
      const key = normalizeText(name);
      if (productCache.has(key)) return productCache.get(key)!;
      if (!createMissingRelations) return null;
      const p = await repository.createProduct(orgId, { name: name.trim(), is_active: true });
      productCache.set(key, p.id);
      return p.id;
    };
    const ensureCamp = async (name: string): Promise<string | null> => {
      const key = normalizeText(name);
      if (campCache.has(key)) return campCache.get(key)!;
      if (!createMissingRelations) return null;
      const c = await repository.createCamp(orgId, { name: name.trim(), status: 'planned' });
      campCache.set(key, c.id);
      return c.id;
    };

    try {
      for (const row of plan.rows) {
        const override = flaggedOverrides[row.rowIndex] as 'create' | 'skip' | undefined;
        const effectiveAction: PlannedImportRow['action'] =
          row.action === 'flagged' ? (override ?? 'flagged') : row.action;

        if (effectiveAction === 'invalid') {
          invalid += 1;
          errors.push({ rowIndex: row.rowIndex, message: row.reason ?? 'Invalid row' });
          continue;
        }
        if (effectiveAction === 'skip') {
          skipped += 1;
          continue;
        }
        if (effectiveAction === 'flagged') {
          flagged += 1;
          errors.push({ rowIndex: row.rowIndex, message: row.reason ?? 'Needs manual review' });
          continue;
        }

        try {
          const m = row.mapped;
          if (target === 'doctors') {
            const primaryHospitalId = m.hospital_name ? await ensureHospital(m.hospital_name) : null;
            const pharmacyIdSet = new Set<string>();
            for (const pName of splitMultiValue(m.pharmacies)) {
              const id = await ensurePharmacy(pName);
              if (id) pharmacyIdSet.add(id);
            }
            const pharmacyIds = Array.from(pharmacyIdSet).slice(0, 1);
            const productIdSet = new Set<string>();
            for (const pName of splitMultiValue(m.products)) {
              const id = await ensureProduct(pName);
              if (id) productIdSet.add(id);
            }
            const productIds = Array.from(productIdSet);
            const campIdSet = new Set<string>();
            for (const cName of splitMultiValue(m.camps)) {
              const id = await ensureCamp(cName);
              if (id) campIdSet.add(id);
            }
            const campIds = Array.from(campIdSet);

            const safeSpecialty =
              m.specialty && !isSpecialtyLikelyDoctorName(m.specialty, m.name)
                ? m.specialty
                : null;

            const payload = {
              name: m.name,
              specialty: safeSpecialty,
              qualification: m.qualification || null,
              registration_number: m.registration_number || null,
              phone: m.phone || null,
              alternate_phone: m.alternate_phone || null,
              email: m.email || null,
              clinic_name: m.clinic_name || null,
              primary_hospital_id: primaryHospitalId,
              address: m.address || null,
              area: m.area || null,
              city: m.city || null,
              district: m.district || null,
              state: m.state || null,
              pin_code: m.pin_code || null,
              notes: composeImportedDoctorNotes({
                external_id: m.external_id,
                prescriber_status: m.prescriber_status,
                call_schedule: m.call_schedule,
                potential: m.potential,
                stockist: m.stockist,
                op_timing: m.op_timing,
                notes: m.notes,
              }),
              is_active: parseStatusBoolean(m.status),
              ...(pharmacyIds.length > 0 ? { pharmacy_ids: pharmacyIds } : {}),
              ...(productIds.length > 0 ? { product_ids: productIds } : {}),
              ...(campIds.length > 0 ? { camp_ids: campIds } : {}),
              ...(primaryHospitalId ? { hospital_ids: [primaryHospitalId] } : {}),
            };

            if (effectiveAction === 'update' && row.matchedId) {
              await repository.updateDoctor(orgId, row.matchedId, payload);
              updated += 1;
            } else {
              await repository.createDoctor(orgId, payload);
              created += 1;
            }
          } else if (target === 'pharmacies') {
            const docIds = splitMultiValue(m.doctors)
              .map((name) => doctorCache.get(normalizeText(name)))
              .filter((id): id is string => Boolean(id));
            const payload = {
              name: m.name,
              contact_person: m.contact_person || null,
              phone: m.phone || null,
              email: m.email || null,
              address: m.address || null,
              area: m.area || null,
              city: m.city || null,
              district: m.district || null,
              state: m.state || null,
              pin_code: m.pin_code || null,
              notes: composeImportedPharmacyNotes({
                external_id: m.external_id,
                camp: m.camp,
                stockist: m.stockist,
                identity_status: m.identity_status,
                notes: m.notes,
              }),
              is_active: parseStatusBoolean(m.status),
              ...(docIds.length > 0 ? { doctor_ids: docIds } : {}),
            };
            if (effectiveAction === 'update' && row.matchedId) {
              await repository.updatePharmacy(orgId, row.matchedId, payload);
              updated += 1;
            } else {
              await repository.createPharmacy(orgId, payload);
              created += 1;
            }
          } else if (target === 'hospitals') {
            const payload = {
              name: m.name,
              phone: m.phone || null,
              email: m.email || null,
              address: m.address || null,
              area: m.area || null,
              city: m.city || null,
              district: m.district || null,
              state: m.state || null,
              pin_code: m.pin_code || null,
              notes: m.notes || null,
              is_active: true,
            };
            if (effectiveAction === 'update' && row.matchedId) {
              await repository.updateHospital(orgId, row.matchedId, payload);
              updated += 1;
            } else {
              await repository.createHospital(orgId, payload);
              created += 1;
            }
          } else if (target === 'products') {
            const payload = {
              name: m.name,
              brand_name: m.brand_name || null,
              category: m.category || null,
              description: m.description || null,
              is_active: parseStatusBoolean(m.status),
            };
            if (effectiveAction === 'update' && row.matchedId) {
              await repository.updateProduct(orgId, row.matchedId, payload);
              updated += 1;
            } else {
              await repository.createProduct(orgId, payload);
              created += 1;
            }
          } else if (target === 'camps') {
            const docIds = splitMultiValue(m.doctors)
              .map((name) => doctorCache.get(normalizeText(name)))
              .filter((id): id is string => Boolean(id));
            const validStatuses = ['planned', 'ongoing', 'completed', 'cancelled'] as const;
            const st = validStatuses.includes(m.status?.toLowerCase() as typeof validStatuses[number])
              ? (m.status.toLowerCase() as typeof validStatuses[number])
              : 'planned';
            const payload = {
              name: m.name,
              camp_date: m.camp_date || null,
              venue: m.venue || null,
              area: m.area || null,
              city: m.city || null,
              description: m.description || null,
              status: st,
              ...(docIds.length > 0 ? { doctor_ids: docIds } : {}),
            };
            if (effectiveAction === 'update' && row.matchedId) {
              await repository.updateCamp(orgId, row.matchedId, payload);
              updated += 1;
            } else {
              await repository.createCamp(orgId, payload);
              created += 1;
            }
          }
        } catch (err) {
          invalid += 1;
          errors.push({
            rowIndex: row.rowIndex,
            message: err instanceof Error ? err.message : 'Failed to save row',
          });
        }
      }

      await repository.recordImportBatch(orgId, {
        file_name: fileName,
        target_entity: target,
        total_rows: plan.total,
        created_count: created,
        updated_count: updated,
        skipped_count: skipped,
        error_count: invalid + flagged,
      });

      setResult({
        fileName,
        target,
        total: plan.total,
        created,
        updated,
        skipped,
        flagged,
        invalid,
        errors,
      });
      setStep('summary');
      void queryClient.invalidateQueries();
      showToast('Import completed', {
        description: `${created} created, ${updated} updated, ${skipped} skipped.`,
      });
    } finally {
      setImporting(false);
    }
  };

  const resetWizard = () => {
    setStep('upload');
    setWorkbookRef(null);
    setSheets([]);
    setHeaders([]);
    setRows([]);
    setMapping({});
    setFileName('');
    setFlaggedOverrides({});
    setPharmacySheetLookup(null);
    setResult(null);
  };

  const actionColor = (action: PlannedImportRow['action']) => {
    if (action === 'create') return 'text-emerald-700';
    if (action === 'update') return 'text-blue-700';
    if (action === 'flagged') return 'text-amber-700';
    if (action === 'invalid') return 'text-rose-700';
    return 'text-slate-500';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Import Data</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Migrate existing Excel (.xlsx, .xls) or CSV spreadsheets with flexible column mapping and duplicate checks.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadSample}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          Download sample CSV
        </button>
      </div>

      {/* Stepper */}
      <ol className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 pb-3 text-xs font-medium">
        {([
          ['upload', '1. Upload'],
          ['map', '2. Map columns'],
          ['preview', '3. Review & duplicates'],
          ['summary', '4. Summary'],
        ] as const).map(([id, label]) => (
          <li
            key={id}
            className={`whitespace-nowrap px-2.5 py-1 rounded-md ${
              step === id ? 'bg-blue-50 text-blue-800' : 'text-slate-500'
            }`}
          >
            {label}
          </li>
        ))}
      </ol>

      {step === 'upload' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
            <div className="space-y-4">
              <div>
                <label htmlFor="import-target" className="text-xs font-semibold text-slate-800">
                  What are you importing?
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(['doctors', 'pharmacies', 'hospitals', 'products', 'camps'] as ImportTargetEntity[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTarget(t)}
                      className={`min-h-[38px] rounded-lg border px-3.5 text-xs font-medium capitalize transition-colors ${
                        target === t
                          ? 'border-blue-700 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
                <FileSpreadsheet className="mx-auto h-9 w-9 text-blue-700" />
                <p className="mt-3 text-sm font-medium text-slate-900">Select an Excel or CSV file</p>
                <p className="mt-1 text-xs text-slate-500">
                  Supports .xlsx, .xls, and .csv. Headers are read automatically and never assumed.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800"
                >
                  <Upload className="h-4 w-4" />
                  Choose spreadsheet
                </button>
              </div>
            </div>
          </section>

          {/* Past Imports */}
          {(batchesQuery.data ?? []).length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900">Recent imports</h2>
              <ul className="mt-3 divide-y divide-slate-100 text-xs">
                {(batchesQuery.data ?? []).map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-medium text-slate-800">{b.file_name}</p>
                      <p className="text-slate-500 capitalize">
                        {b.target_entity} · {formatDateTime(b.created_at)}
                      </p>
                    </div>
                    <p className="font-mono tabular-nums text-slate-600">
                      {b.created_count} created · {b.updated_count} updated · {b.skipped_count} skipped
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {step === 'map' && (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Map columns for {target}</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {fileName} · {rows.length} data row{rows.length === 1 ? '' : 's'} detected
              </p>
            </div>
            {sheets.length > 1 && (
              <select
                aria-label="Select worksheet"
                value={selectedSheet}
                onChange={(e) => {
                  setSelectedSheet(e.target.value);
                  if (workbookRef) loadSheetData(workbookRef, e.target.value, target);
                }}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
              >
                {sheets.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </div>

          {target === 'doctors' && pharmacySheetLookup && (
            <p className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
              Detected <span className="font-semibold">{pharmacySheetLookup.count}</span> pharmacies in tab{' '}
              <span className="font-semibold">{pharmacySheetLookup.sheetName}</span> —{' '}
              <span className="font-medium">Pharmacy_ID</span> values will auto-link to their real pharmacy names.
            </p>
          )}

          {duplicateHeaderFields.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Same spreadsheet column mapped to multiple fields
              </p>
              <ul className="mt-1 space-y-0.5 pl-5 list-disc">
                {duplicateHeaderFields.map(([header, labels]) => (
                  <li key={header}>
                    <span className="font-mono font-medium">{header}</span> is mapped to {labels.join(' and ')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TARGET_FIELDS[target].map((field) => {
              const selectedHeader = mapping[field.key] ?? '';
              const isDup = Boolean(selectedHeader && duplicateHeaderSet.has(selectedHeader));
              const sampleVal = selectedHeader ? sampleValuesByHeader[selectedHeader] : undefined;
              return (
                <div key={field.key} className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    {field.label}
                    {field.required && <span className="ml-0.5 text-rose-700">*</span>}
                  </label>
                  <select
                    value={selectedHeader}
                    onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className={`h-10 w-full rounded-lg border bg-white px-3 text-sm text-slate-800 focus:border-blue-600 focus:outline-none ${
                      isDup ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200'
                    }`}
                  >
                    <option value="">— Skip field —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                  {selectedHeader && (
                    <p className={`truncate text-[11px] ${isDup ? 'text-amber-700' : 'text-slate-500'}`}>
                      {isDup ? 'Duplicate column · ' : ''}
                      {sampleVal ? `Sample: ${sampleVal}` : 'Empty in all rows'}
                    </p>
                  )}
                  {field.isMultiRelation && (
                    <p className="text-[11px] text-slate-400">Separate multiple values with ; , or |</p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={resetWizard}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              disabled={!mapping.name}
              onClick={() => setStep('preview')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              Preview import
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {step === 'preview' && plan && (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ['Create', plan.createCount, 'text-emerald-700'],
              ['Update', plan.updateCount, 'text-blue-700'],
              ['Skip', plan.skipCount, 'text-slate-600'],
              ['Flagged', plan.flaggedCount, 'text-amber-700'],
              ['Invalid', plan.invalidCount, 'text-rose-700'],
            ].map(([label, count, color]) => (
              <div key={String(label)} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">{label}</p>
                <p className={`mt-0.5 font-display text-xl font-semibold tabular-nums ${color}`}>{count}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 border-y border-slate-100 py-3 text-xs">
            <label className="flex items-center gap-2 text-slate-700">
              <span className="font-medium">When duplicate matches:</span>
              <select
                value={duplicateStrategy}
                onChange={(e) => setDuplicateStrategy(e.target.value as 'update' | 'skip')}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-900"
              >
                <option value="update">Update existing record</option>
                <option value="skip">Skip duplicate row</option>
              </select>
            </label>
            {target === 'doctors' && (
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={createMissingRelations}
                  onChange={(e) => setCreateMissingRelations(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                Create new linked hospitals, pharmacies, products &amp; camps automatically
              </label>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Row</th>
                  <th className="py-2 pr-3 font-medium">Name</th>
                  {target === 'doctors' && <th className="py-2 pr-3 font-medium">Specialty</th>}
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 font-medium">Details / Relationships</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plan.rows.slice(0, 60).map((row) => {
                  const chosen = row.action === 'flagged' ? flaggedOverrides[row.rowIndex] : undefined;
                  const hasWarning = Boolean(row.warnings && row.warnings.length > 0);
                  return (
                    <tr key={row.rowIndex}>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500">{row.rowIndex}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{row.mapped.name || '—'}</td>
                      {target === 'doctors' && (
                        <td className={`py-2.5 pr-3 ${hasWarning ? 'font-medium text-amber-700' : 'text-slate-600'}`}>
                          {row.mapped.specialty || '—'}
                        </td>
                      )}
                      <td className="py-2.5 pr-3">
                        <span className={`font-medium capitalize ${actionColor(chosen ?? row.action)}`}>
                          {chosen ?? row.action}
                        </span>
                      </td>
                      <td className="py-2.5 text-slate-600">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <span>
                              {row.reason || (row.unresolvedRelations?.length ? row.unresolvedRelations.join(' · ') : 'Ready to import')}
                            </span>
                            {hasWarning && (
                              <p className="text-[11px] font-medium text-amber-700">
                                {row.warnings!.join(' · ')}
                              </p>
                            )}
                          </div>
                          {row.action === 'flagged' && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setFlaggedOverrides((p) => ({ ...p, [row.rowIndex]: 'create' }))}
                                className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                                  chosen === 'create' ? 'border-emerald-700 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-700'
                                }`}
                              >
                                Import as new
                              </button>
                              <button
                                type="button"
                                onClick={() => setFlaggedOverrides((p) => ({ ...p, [row.rowIndex]: 'skip' }))}
                                className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                                  chosen === 'skip' ? 'border-slate-700 bg-slate-100 text-slate-900' : 'border-slate-200 text-slate-700'
                                }`}
                              >
                                Skip
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {plan.rows.length > 60 && (
              <p className="mt-2 text-xs text-slate-500">Showing first 60 of {plan.rows.length} rows in preview; all rows will be processed.</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setStep('map')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700"
            >
              <ArrowLeft className="h-4 w-4" />
              Edit mapping
            </button>
            <button
              type="button"
              disabled={importing || (plan.createCount + plan.updateCount + Object.values(flaggedOverrides).filter((v) => v === 'create').length) === 0}
              onClick={() => void executeImport()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {importing ? 'Importing records...' : 'Run import'}
            </button>
          </div>
        </section>
      )}

      {step === 'summary' && result && (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Import complete</h2>
              <p className="text-xs text-slate-500">
                {result.fileName} · {result.total} total row{result.total === 1 ? '' : 's'} processed
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ['Created', result.created, 'text-emerald-700'],
              ['Updated', result.updated, 'text-blue-700'],
              ['Skipped', result.skipped, 'text-slate-600'],
              ['Flagged', result.flagged, 'text-amber-700'],
              ['Invalid', result.invalid, 'text-rose-700'],
            ].map(([label, val, cls]) => (
              <div key={String(label)} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">{label}</p>
                <p className={`mt-0.5 font-display text-xl font-semibold tabular-nums ${cls}`}>{val}</p>
              </div>
            ))}
          </div>

          {result.errors.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4" />
                Rows not imported ({result.errors.length})
              </p>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-amber-900">
                {result.errors.map((e, i) => (
                  <li key={i}>Row {e.rowIndex}: {e.message}</li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            onClick={resetWizard}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800"
          >
            Import another file
          </button>
        </section>
      )}
    </div>
  );
};
