import React from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Edit3,
} from 'lucide-react';
import type { Doctor, Product } from '../../types/crm';
import {
  computeEffectivePriceExGst,
  computeLandingRateInclGst,
  computeProductMargins,
  formatInr,
  getEffectiveGst,
  parseProductMeta,
} from '../../lib/products/productMeta';

interface ProductDetailViewProps {
  product: Product;
  doctors: Doctor[];
  isLoadingDoctors?: boolean;
  onBack: () => void;
  onEdit: () => void;
  onOpenDoctor: (doctorId: string) => void;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  product,
  doctors,
  isLoadingDoctors = false,
  onBack,
  onEdit,
  onOpenDoctor,
}) => {
  const meta = parseProductMeta(product.description);
  const margins = computeProductMargins(meta.mrp, meta.ptr, meta.pts);
  const effectivePrice = computeEffectivePriceExGst(meta.ptr, meta.schemePaid, meta.schemeOffer);
  const landingRate = effectivePrice
    ? computeLandingRateInclGst(effectivePrice.effectivePtr, meta.gst)
    : null;
  const isActive = product.is_active && !product.archived_at;

  const subtitleLine = [product.brand_name, product.category, meta.dosageForm, meta.packSize]
    .filter(Boolean)
    .join(' · ');

  const statusLabel = product.archived_at
    ? 'Archived'
    : !product.is_active
      ? 'Inactive'
      : '';

  const pricingRows: Array<{
    label: string;
    value: string | null;
    emptyText: string;
    accentClass?: string;
    mono?: boolean;
  }> = [
    {
      label: 'MRP',
      value: formatInr(meta.mrp),
      emptyText: 'Not set',
      mono: true,
    },
    {
      label: 'PTR (Retailer)',
      value: formatInr(meta.ptr),
      emptyText: 'Not set',
      mono: true,
    },
    {
      label: 'PTS (Stockist)',
      value: formatInr(meta.pts),
      emptyText: 'Not set',
      mono: true,
    },
    {
      label: 'Scheme',
      value:
        meta.schemePaid && meta.schemeOffer
          ? `${meta.scheme} (${meta.schemePaid} paid + ${meta.schemeOffer} offer)`
          : meta.scheme || null,
      emptyText: 'None',
      accentClass: meta.scheme ? 'text-emerald-700' : undefined,
    },
    ...(effectivePrice !== null
      ? [
          {
            label: 'Effective Price (ex-GST)',
            value: effectivePrice.hasSchemeDiscount && effectivePrice.discountPct !== null
              ? `${formatInr(effectivePrice.effectivePtr)} (${effectivePrice.discountPct.toFixed(1)}% off PTR)`
              : formatInr(effectivePrice.effectivePtr),
            emptyText: 'Not set',
            accentClass: effectivePrice.hasSchemeDiscount ? 'text-emerald-700' : undefined,
            mono: true,
          },
          ...(landingRate !== null
            ? [
                {
                  label: `Landing Rate (incl. ${landingRate.gstLabel} GST)`,
                  value: formatInr(landingRate.landingRate),
                  emptyText: 'Not set',
                  accentClass: 'text-blue-700',
                  mono: true,
                },
              ]
            : []),
        ]
      : []),
    ...(margins.retailerMarginPct !== null
      ? [
          {
            label: 'Retailer Margin',
            value: `${margins.retailerMarginPct.toFixed(1)}%${
              margins.retailerMarginAmt !== null ? ` (${formatInr(margins.retailerMarginAmt)})` : ''
            }`,
            emptyText: '—',
            accentClass: 'text-blue-700',
            mono: true,
          },
        ]
      : []),
    ...(margins.stockistMarginPct !== null
      ? [
          {
            label: 'Stockist Margin',
            value: `${margins.stockistMarginPct.toFixed(1)}%${
              margins.stockistMarginAmt !== null ? ` (${formatInr(margins.stockistMarginAmt)})` : ''
            }`,
            emptyText: '—',
            accentClass: 'text-emerald-700',
            mono: true,
          },
        ]
      : []),
    {
      label: 'GST Tax',
      value: getEffectiveGst(meta.gst),
      emptyText: '5%',
      mono: true,
    },
    {
      label: 'Pack Size',
      value: meta.packSize || null,
      emptyText: 'Not set',
    },
    {
      label: 'Dosage Form',
      value: meta.dosageForm || null,
      emptyText: 'Not set',
    },
    {
      label: 'HSN Code',
      value: meta.hsnCode || null,
      emptyText: 'Not set',
      mono: true,
    },
    {
      label: 'Specialties',
      value: meta.specialties.length > 0 ? meta.specialties.join(', ') : null,
      emptyText: 'Not set',
    },
  ];

  const hasHeroMeta = Boolean(subtitleLine || statusLabel || meta.scheme);

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Top action bar: Edit on the left, Back to Products on the right */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onEdit}
          aria-label="Edit product"
          title="Edit product"
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-[background-color,border-color,color,transform] duration-150 hover:bg-slate-50 hover:text-slate-900 active:scale-95 whitespace-nowrap"
        >
          <Edit3 className="h-3.5 w-3.5" />
          <span>Edit</span>
        </button>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[36px] items-center gap-1.5 px-1 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Products
        </button>
      </div>

      {/* Single elevated product dossier sheet */}
      <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        {/* Full-width Hero Band */}
        <header
          className={`relative px-4 py-5 sm:px-8 sm:py-7 ${
            isActive
              ? 'bg-gradient-to-br from-[#0f295c] via-[#133575] to-[#0b1f47] text-white'
              : 'bg-gradient-to-br from-[#131d2e] via-[#182438] to-[#0f1726] text-white'
          }`}
        >
          <div className="min-w-0 space-y-1.5 sm:space-y-2">
            <h1
              title={product.name}
              className="truncate whitespace-nowrap font-display text-[17px] font-semibold leading-tight tracking-tight text-white sm:text-2xl md:text-3xl"
            >
              {product.name}
            </h1>

            {hasHeroMeta && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-sm">
                {subtitleLine && (
                  <span
                    title={subtitleLine}
                    className={`min-w-0 truncate text-xs font-medium tracking-wide ${
                      isActive ? 'text-blue-100' : 'text-slate-200'
                    }`}
                  >
                    {subtitleLine}
                  </span>
                )}
                {subtitleLine && (statusLabel || meta.scheme) && (
                  <span className="shrink-0 text-white/30" aria-hidden="true">·</span>
                )}
                {meta.scheme && (
                  <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold tracking-wider text-emerald-300">
                    Scheme {meta.scheme}
                  </span>
                )}
                {meta.scheme && statusLabel && (
                  <span className="shrink-0 text-white/30" aria-hidden="true">·</span>
                )}
                {statusLabel && (
                  <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium tracking-wider text-amber-300">
                    {statusLabel}
                  </span>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Two-Column Editorial Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Pricing & Trade Terms Ledger */}
          <section
            aria-label="Pricing and trade terms"
            className="border-b border-slate-200 px-5 py-5 sm:px-8 sm:py-6 lg:col-span-5 lg:border-b-0 lg:border-r dark:border-slate-800"
          >
            <h2 className="mb-3 font-display text-xs font-semibold tracking-wide text-slate-500">
              Pricing &amp; Trade Terms
            </h2>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {pricingRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0"
                >
                  <dt className="shrink-0 text-xs font-medium text-slate-500">
                    {row.label}
                  </dt>
                  <dd className="min-w-0 text-right">
                    {row.value ? (
                      <span
                        className={`text-sm font-semibold leading-snug ${
                          row.mono ? 'tabular-nums ' : ''
                        }${row.accentClass ?? 'text-slate-900'}`}
                      >
                        {row.value}
                      </span>
                    ) : (
                      <span className="text-sm text-slate-400">{row.emptyText}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            {meta.cleanDescription && (
              <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800/80">
                <h2 className="font-display text-xs font-semibold tracking-wide text-slate-500">
                  Notes
                </h2>
                <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {meta.cleanDescription}
                </p>
              </div>
            )}
          </section>

          {/* Associated Doctors */}
          <section
            aria-label="Associated doctors"
            className="px-5 py-5 sm:px-8 sm:py-6 lg:col-span-7"
          >
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-xs font-semibold tracking-wide text-slate-500">
                Associated Doctors
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {doctors.length}
              </span>
            </div>

            {isLoadingDoctors ? (
              <div className="mt-3 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : doctors.length === 0 ? (
              <p className="mt-4 border-t border-slate-100 py-8 text-sm text-slate-400 dark:border-slate-800/80">
                No doctors linked to this product yet.
              </p>
            ) : (
              <ol className="mt-3 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800/80 dark:border-slate-800/80">
                {doctors.map((d, index) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => onOpenDoctor(d.id)}
                      className="flex w-full items-center gap-3.5 rounded-lg py-3.5 text-left transition-colors hover:bg-slate-50/80 active:bg-slate-100/70"
                    >
                      <span className="w-5 shrink-0 font-mono text-xs tabular-nums text-slate-400">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold leading-snug text-slate-900">
                          {d.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {[d.specialty || 'Doctor', d.area || d.city].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </article>
    </div>
  );
};
