import React, { useMemo, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import type { Camp, DoctorFilters, DoctorListItem, Product } from '../../types/crm';
import { computeFacetedFilterOptions, type FacetOptionItem } from '../../lib/doctors/doctorFilter';
import { Modal } from '../ui/Modal';

interface DoctorFiltersSheetProps {
  open: boolean;
  onClose: () => void;
  filters: DoctorFilters;
  doctors: DoctorListItem[];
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
  products,
  camps,
  onApply,
  onClearAll,
}) => {
  const [draft, setDraft] = useState({
    campIds: filters.campIds,
    specialties: filters.specialties,
    productIds: filters.productIds,
    callSchedules: filters.callSchedules ?? [],
  });

  React.useEffect(() => {
    if (open) {
      setDraft({
        campIds: filters.campIds,
        specialties: filters.specialties,
        productIds: filters.productIds,
        callSchedules: filters.callSchedules ?? [],
      });
    }
  }, [open, filters]);

  const faceted = useMemo(
    () =>
      open
        ? computeFacetedFilterOptions(doctors, camps, products, draft)
        : {
            camps: [] as FacetOptionItem[],
            specialties: [] as FacetOptionItem[],
            products: [] as FacetOptionItem[],
            callSchedules: [] as FacetOptionItem[],
            matchingCount: 0,
          },
    [open, doctors, camps, products, draft]
  );

  const activeCount =
    draft.campIds.length +
    draft.specialties.length +
    draft.productIds.length +
    draft.callSchedules.length;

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
                className={`cf-chip-tap inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  active
                    ? 'border-blue-700 bg-blue-50 text-blue-800 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {active && <Check weight="bold" className="cf-icon-pop h-3.5 w-3.5 shrink-0 text-blue-700" />}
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

        {renderToggleGroup(
          'Call Schedule',
          faceted.callSchedules,
          draft.callSchedules,
          (id) => setDraft((d) => ({ ...d, callSchedules: toggleInList(d.callSchedules, id) }))
        )}
      </div>
    </Modal>
  );
};
