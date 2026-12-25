import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type {
  Camp,
  DoctorFacetOptions,
  DoctorFilters,
  DoctorListItem,
  Hospital,
  Pharmacy,
  Product,
} from '../../types/crm';
import { computeFacetedFilterOptions, type FacetOptionItem } from '../../lib/doctors/doctorFilter';
import { Modal } from '../ui/Modal';

interface DoctorFiltersSheetProps {
  open: boolean;
  onClose: () => void;
  filters: DoctorFilters;
  doctors: DoctorListItem[];
  facets: DoctorFacetOptions;
  hospitals: Hospital[];
  pharmacies: Pharmacy[];
  products: Product[];
  camps: Camp[];
  onApply: (next: Partial<DoctorFilters>) => void;
  onClearAll: () => void;
}

function toggleInList(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export const DoctorFiltersSheet: React.FC<DoctorFiltersSheetProps> = ({
  open,
  onClose,
  filters,
  doctors,
  facets,
  products,
  camps,
  onApply,
  onClearAll,
}) => {
  const [draft, setDraft] = useState({
    specialties: filters.specialties,
    areas: filters.areas,
    hospitalIds: filters.hospitalIds,
    pharmacyIds: filters.pharmacyIds,
    productIds: filters.productIds,
    campIds: filters.campIds,
    status: filters.status,
  });

  React.useEffect(() => {
    if (open) {
      setDraft({
        specialties: filters.specialties,
        areas: filters.areas,
        hospitalIds: filters.hospitalIds,
        pharmacyIds: filters.pharmacyIds,
        productIds: filters.productIds,
        campIds: filters.campIds,
        status: filters.status,
      });
    }
  }, [open, filters]);

  const faceted = useMemo(
    () =>
      computeFacetedFilterOptions(doctors, camps, products, facets.specialties, {
        campIds: draft.campIds,
        specialties: draft.specialties,
        productIds: draft.productIds,
      }),
    [doctors, camps, products, facets.specialties, draft.campIds, draft.specialties, draft.productIds]
  );

  const activeCount =
    draft.campIds.length +
    draft.specialties.length +
    draft.productIds.length;

  const renderToggleGroup = (
    title: string,
    items: FacetOptionItem[],
    selected: string[],
    onToggle: (id: string) => void
  ) => (
    <div className="space-y-2 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400">No matching options for current filters</p>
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
                {doctors.length > 0 && (
                  <span className={`tabular-nums text-[10px] ${active ? 'text-blue-700/80' : 'text-slate-400'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Filter doctors"
      subtitle={
        activeCount > 0
          ? `${faceted.matchingCount} matching doctor${faceted.matchingCount === 1 ? '' : 's'} · ${activeCount} filter${activeCount === 1 ? '' : 's'} selected`
          : 'Options narrow automatically as you pick filters'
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
              onApply({ ...draft, page: 1 });
              onClose();
            }}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            {activeCount > 0
              ? `Show ${faceted.matchingCount} doctor${faceted.matchingCount === 1 ? '' : 's'}`
              : 'Apply filters'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {renderToggleGroup(
          'Camp',
          faceted.camps,
          draft.campIds,
          (id) => setDraft((d) => ({ ...d, campIds: toggleInList(d.campIds, id) }))
        )}

        {renderToggleGroup(
          'Specialty',
          faceted.specialties,
          draft.specialties,
          (id) => setDraft((d) => ({ ...d, specialties: toggleInList(d.specialties, id) }))
        )}

        {renderToggleGroup(
          'Products',
          faceted.products,
          draft.productIds,
          (id) => setDraft((d) => ({ ...d, productIds: toggleInList(d.productIds, id) }))
        )}
      </div>
    </Modal>
  );
};
