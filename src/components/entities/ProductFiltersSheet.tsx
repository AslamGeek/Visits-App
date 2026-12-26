import React, { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { Product } from '../../types/crm';
import {
  computeProductFilterOptions,
  countActiveProductFilters,
  filterAndSortProducts,
  type ProductFacetOption,
  type ProductFilters,
} from '../../lib/products/productFilter';
import { Modal } from '../ui/Modal';

interface ProductFiltersSheetProps {
  open: boolean;
  onClose: () => void;
  filters: ProductFilters;
  products: Product[];
  onApply: (next: Partial<ProductFilters>) => void;
  onClearAll: () => void;
}

function toggleInList(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export const ProductFiltersSheet: React.FC<ProductFiltersSheetProps> = ({
  open,
  onClose,
  filters,
  products,
  onApply,
  onClearAll,
}) => {
  const [draft, setDraft] = useState<ProductFilters>(filters);

  useEffect(() => {
    if (open) {
      setDraft(filters);
    }
  }, [open, filters]);

  const options = useMemo(() => computeProductFilterOptions(products), [products]);
  const matchingCount = useMemo(
    () => filterAndSortProducts(products, draft).length,
    [products, draft]
  );
  const activeCount = countActiveProductFilters(draft);

  const renderMultiGroup = (
    title: string,
    items: ProductFacetOption[],
    selected: string[],
    onToggle: (id: string) => void
  ) => (
    <div className="space-y-2 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400">No options available</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item) => {
            const active = selected.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggle(item.id)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-blue-700" />}
                <span className="max-w-[200px] truncate">{item.label}</span>
                <span className={`tabular-nums text-[10px] ${active ? 'text-blue-700/80' : 'text-slate-400'}`}>
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderSingleGroup = <T extends string>(
    title: string,
    items: Array<{ value: T; label: string }>,
    current: T,
    onSelect: (value: T) => void
  ) => (
    <div className="space-y-2 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const active = current === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => onSelect(item.value)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {active && <Check className="h-3.5 w-3.5 shrink-0 text-blue-700" />}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Filter products"
      subtitle={
        activeCount > 0
          ? `${matchingCount} matching product${matchingCount === 1 ? '' : 's'} · ${activeCount} filter${activeCount === 1 ? '' : 's'} selected`
          : 'Filter by category, scheme, dosage form, GST, or doctor links'
      }
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onClearAll();
              onClose();
            }}
            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Clear all
          </button>
          <button
            type="button"
            onClick={() => {
              onApply({
                specialties: draft.specialties,
                categories: draft.categories,
                dosageForms: draft.dosageForms,
                gstRates: draft.gstRates,
                schemeFilter: draft.schemeFilter,
                doctorFilter: draft.doctorFilter,
                status: draft.status,
              });
              onClose();
            }}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            {activeCount > 0
              ? `Show ${matchingCount} product${matchingCount === 1 ? '' : 's'}`
              : 'Apply filters'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {renderSingleGroup(
          'Scheme',
          [
            { value: 'all', label: 'All' },
            { value: 'with_scheme', label: 'With scheme' },
            { value: 'no_scheme', label: 'No scheme' },
          ],
          draft.schemeFilter,
          (schemeFilter) => setDraft((d) => ({ ...d, schemeFilter }))
        )}

        {options.specialties.length > 0 &&
          renderMultiGroup(
            'Specialties',
            options.specialties,
            draft.specialties,
            (id) => setDraft((d) => ({ ...d, specialties: toggleInList(d.specialties, id) }))
          )}

        {options.categories.length > 0 &&
          renderMultiGroup(
            'Category / Therapy',
            options.categories,
            draft.categories,
            (id) => setDraft((d) => ({ ...d, categories: toggleInList(d.categories, id) }))
          )}

        {options.dosageForms.length > 0 &&
          renderMultiGroup(
            'Dosage Form',
            options.dosageForms,
            draft.dosageForms,
            (id) => setDraft((d) => ({ ...d, dosageForms: toggleInList(d.dosageForms, id) }))
          )}

        {options.gstRates.length > 0 &&
          renderMultiGroup(
            'GST %',
            options.gstRates,
            draft.gstRates,
            (id) => setDraft((d) => ({ ...d, gstRates: toggleInList(d.gstRates, id) }))
          )}

        {renderSingleGroup(
          'Associated Doctors',
          [
            { value: 'all', label: 'All' },
            { value: 'linked', label: 'Has doctors' },
            { value: 'unlinked', label: 'No doctors' },
          ],
          draft.doctorFilter,
          (doctorFilter) => setDraft((d) => ({ ...d, doctorFilter }))
        )}

        {renderSingleGroup(
          'Status',
          [
            { value: 'all', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ],
          draft.status,
          (status) => setDraft((d) => ({ ...d, status }))
        )}
      </div>
    </Modal>
  );
};
