import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Doctor, Product, ProductInput } from '../../types/crm';
import { productSchema, type ProductFormValues } from '../../lib/validation';
import {
  DEFAULT_GST,
  DOSAGE_FORMS,
  GST_OPTIONS,
  PACK_UNIT_GROUPS,
  SCHEME_PRESETS,
  composeProductMeta,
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
} from '../../lib/products/productMeta';
import { DEFAULT_SPECIALTIES, parseSpecialties } from '../../lib/doctors/doctorMeta';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingSelect, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';

type DoctorOption = Pick<Doctor, 'id' | 'name' | 'specialty' | 'area' | 'city'>;

interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  editing: Product | null;
  doctors: DoctorOption[];
  onSaved: () => void;
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  open,
  onClose,
  editing,
  doctors,
  onSaved,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const orgId = activeOrg?.id ?? '';
  const prevFormDefaultUnitRef = useRef<string>('');

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
  });

  const specialtyOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ id: string; label: string }> = [];
    const add = (raw: string) => {
      const cleaned = raw.trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      options.push({ id: cleaned, label: cleaned });
    };

    for (const s of DEFAULT_SPECIALTIES) add(s);

    const extra: string[] = [];
    for (const d of doctors) {
      for (const s of parseSpecialties(d.specialty)) {
        extra.push(s);
      }
    }
    if (editing) {
      for (const s of parseProductMeta(editing.description).specialties) {
        extra.push(s);
      }
    }
    extra.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    for (const s of extra) add(s);

    return options;
  }, [doctors, editing]);

  const canonicalSpecialtyMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of specialtyOptions) {
      map.set(opt.id.toLowerCase(), opt.id);
    }
    return map;
  }, [specialtyOptions]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    if (editing) {
      const meta = parseProductMeta(editing.description);
      const packParts = parsePackSizeParts(meta.packSize);
      prevFormDefaultUnitRef.current = getDefaultUnitForForm(meta.dosageForm);
      reset({
        name: editing.name,
        brand_name: editing.brand_name ?? '',
        category: editing.category ?? '',
        mrp: meta.mrp,
        ptr: meta.ptr,
        pts: meta.pts,
        scheme_paid: meta.schemePaid,
        scheme_offer: meta.schemeOffer,
        pack_qty: packParts.qty,
        pack_unit: packParts.unit,
        dosage_form: meta.dosageForm,
        gst: getEffectiveGst(meta.gst),
        hsn_code: meta.hsnCode,
        specialties: meta.specialties.map((s) => canonicalSpecialtyMap.get(s.toLowerCase()) ?? s),
        description: meta.cleanDescription,
        is_active: editing.is_active,
        doctor_ids: [],
      });

      if (orgId) {
        void repository.getProductDoctors(orgId, editing.id).then((linked) => {
          if (!cancelled) {
            setValue(
              'doctor_ids',
              linked.map((d) => d.id),
              { shouldDirty: false }
            );
          }
        });
      }
    } else {
      prevFormDefaultUnitRef.current = '';
      reset({
        name: '',
        brand_name: '',
        category: '',
        mrp: '',
        ptr: '',
        pts: '',
        scheme_paid: '',
        scheme_offer: '',
        pack_qty: '',
        pack_unit: '',
        dosage_form: '',
        gst: DEFAULT_GST,
        hsn_code: '',
        specialties: [],
        description: '',
        is_active: true,
        doctor_ids: [],
      });
    }

    return () => {
      cancelled = true;
    };
  }, [open, editing, orgId, repository, reset, setValue, canonicalSpecialtyMap]);

  const watchedMrp = watch('mrp');
  const watchedPtr = watch('ptr');
  const watchedPts = watch('pts');
  const watchedSchemePaid = watch('scheme_paid');
  const watchedSchemeOffer = watch('scheme_offer');
  const watchedDosageForm = watch('dosage_form');
  const watchedPackQty = watch('pack_qty');
  const watchedPackUnit = watch('pack_unit');
  const packSizePresets = getPackSizePresetsForForm(watchedDosageForm);
  const watchedPackSize = formatPackSizeParts(watchedPackQty, watchedPackUnit);
  const watchedScheme = formatSchemeParts(watchedSchemePaid, watchedSchemeOffer);
  const liveMargins = computeProductMargins(watchedMrp, watchedPtr, watchedPts);

  const onSubmit = async (raw: ProductFormValues) => {
    if (!orgId) return;
    try {
      const parsed = productSchema.parse(raw);
      const composedDescription = composeProductMeta({
        mrp: parsed.mrp,
        ptr: parsed.ptr,
        pts: parsed.pts,
        scheme: formatSchemeParts(parsed.scheme_paid, parsed.scheme_offer),
        packSize: formatPackSizeParts(parsed.pack_qty, parsed.pack_unit),
        dosageForm: parsed.dosage_form,
        gst: parsed.gst,
        hsnCode: parsed.hsn_code,
        specialties: parsed.specialties,
        description: parsed.description,
      });
      const payload: ProductInput = {
        name: parsed.name,
        brand_name: parsed.brand_name,
        category: editing?.category ?? null,
        description: composedDescription,
        is_active: parsed.is_active,
        doctor_ids: parsed.doctor_ids,
      };
      if (editing) {
        await repository.updateProduct(orgId, editing.id, payload);
        showToast('Product updated', { description: payload.name });
      } else {
        await repository.createProduct(orgId, payload);
        showToast('Product added', { description: payload.name });
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast('Could not save product', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit product' : 'Add product'}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="product-form"
            disabled={isSubmitting}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Save product'}
          </button>
        </>
      }
    >
      <form id="product-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4 pt-1.5">
        <FloatingInput
          id="prod-name"
          type="text"
          label="Product Name *"
          error={errors.name?.message}
          {...register('name')}
        />
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
          <p className="text-xs font-semibold tracking-wide text-slate-600">Pricing &amp; Trade Terms</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FloatingInput
              id="prod-mrp"
              type="text"
              inputMode="decimal"
              label="MRP (₹)"
              error={errors.mrp?.message}
              {...register('mrp')}
            />
            <FloatingInput
              id="prod-ptr"
              type="text"
              inputMode="decimal"
              label="PTR (₹)"
              error={errors.ptr?.message}
              {...register('ptr')}
            />
            <FloatingInput
              id="prod-pts"
              type="text"
              inputMode="decimal"
              label="PTS (₹)"
              error={errors.pts?.message}
              {...register('pts')}
            />
          </div>

          {(liveMargins.retailerMarginPct !== null || liveMargins.stockistMarginPct !== null) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
              {liveMargins.retailerMarginPct !== null && (
                <span>
                  Retailer margin:{' '}
                  <span className="font-semibold text-blue-700">
                    {liveMargins.retailerMarginPct.toFixed(1)}%
                  </span>
                  {liveMargins.retailerMarginAmt !== null && (
                    <span className="text-slate-500"> ({formatInr(liveMargins.retailerMarginAmt)})</span>
                  )}
                </span>
              )}
              {liveMargins.stockistMarginPct !== null && (
                <span>
                  Stockist margin:{' '}
                  <span className="font-semibold text-emerald-700">
                    {liveMargins.stockistMarginPct.toFixed(1)}%
                  </span>
                  {liveMargins.stockistMarginAmt !== null && (
                    <span className="text-slate-500"> ({formatInr(liveMargins.stockistMarginAmt)})</span>
                  )}
                </span>
              )}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-600">Scheme</p>
              {watchedScheme && (
                <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                  {watchedScheme}
                </span>
              )}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
              <FloatingInput
                id="prod-scheme-paid"
                type="text"
                inputMode="decimal"
                label="Paid Qty"
                error={errors.scheme_paid?.message}
                {...register('scheme_paid')}
              />
              <span className="mt-3 text-sm font-semibold text-slate-400" aria-hidden="true">+</span>
              <FloatingInput
                id="prod-scheme-offer"
                type="text"
                inputMode="decimal"
                label="Offer Qty"
                error={errors.scheme_offer?.message}
                {...register('scheme_offer')}
              />
            </div>
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {SCHEME_PRESETS.map((preset) => {
                const active = watchedScheme === preset;
                const parts = parseSchemeParts(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setValue('scheme_paid', active ? '' : parts.paid, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      setValue('scheme_offer', active ? '' : parts.offer, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    className={`text-[11px] font-medium transition-colors ${
                      active
                        ? 'text-blue-700 underline underline-offset-2'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <FloatingSelect id="prod-gst" label="GST %" {...register('gst')}>
              {GST_OPTIONS.map((rate) => (
                <option key={rate} value={rate}>{rate}{rate === DEFAULT_GST ? ' (Default)' : ''}</option>
              ))}
            </FloatingSelect>
            <FloatingInput
              id="prod-hsn"
              type="text"
              inputMode="numeric"
              label="HSN Code"
              {...register('hsn_code')}
            />
          </div>
        </div>

        <FloatingInput
          id="prod-brand"
          type="text"
          label="Brand / Composition"
          {...register('brand_name')}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1.2fr]">
          <div>
            <FloatingInput
              id="prod-form"
              type="text"
              list="prod-dosage-forms"
              label="Dosage Form"
              {...register('dosage_form', {
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                  const nextDefaultUnit = getDefaultUnitForForm(e.target.value);
                  if (!nextDefaultUnit) return;
                  const currentUnit = (watchedPackUnit ?? '').trim();
                  if (!currentUnit || currentUnit === prevFormDefaultUnitRef.current) {
                    setValue('pack_unit', nextDefaultUnit, { shouldDirty: true });
                  }
                  prevFormDefaultUnitRef.current = nextDefaultUnit;
                },
              })}
            />
            <datalist id="prod-dosage-forms">
              {DOSAGE_FORMS.map((f) => <option key={f} value={f} />)}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <div className="grid grid-cols-[1fr_118px] gap-2">
              <FloatingInput
                id="prod-pack-qty"
                type="text"
                label="Pack / Qty"
                {...register('pack_qty')}
              />
              <FloatingSelect id="prod-pack-unit" label="Unit" {...register('pack_unit')}>
                <option value="">Unit</option>
                {PACK_UNIT_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.units.map((unit) => (
                      <option key={unit} value={unit}>{unit}</option>
                    ))}
                  </optgroup>
                ))}
              </FloatingSelect>
            </div>
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {packSizePresets.map((preset) => {
                const active = watchedPackSize.trim().toLowerCase() === preset.toLowerCase();
                const parts = parsePackSizeParts(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setValue('pack_qty', active ? '' : parts.qty, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      setValue('pack_unit', active ? '' : parts.unit, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    className={`text-[11px] font-medium transition-colors ${
                      active
                        ? 'text-blue-700 underline underline-offset-2'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <Controller
          control={control}
          name="specialties"
          render={({ field }) => (
            <MultiSelectSearch
              label="Specialties"
              floatingLabel
              selectedIds={field.value ?? []}
              onChange={field.onChange}
              options={specialtyOptions}
              placeholder="Select specialties..."
            />
          )}
        />

        <FloatingTextarea
          id="prod-desc"
          label="Notes / Description"
          rows={2}
          {...register('description')}
        />
        <Controller
          control={control}
          name="doctor_ids"
          render={({ field }) => (
            <MultiSelectSearch
              label="Associated Doctors"
              floatingLabel
              selectedIds={field.value ?? []}
              onChange={field.onChange}
              options={doctors.map((d) => ({
                id: d.id,
                label: d.name,
                sublabel: [d.specialty, d.area || d.city].filter(Boolean).join(' · '),
              }))}
            />
          )}
        />
      </form>
    </Modal>
  );
};
