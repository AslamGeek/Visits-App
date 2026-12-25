import React, { useState } from 'react';
import { Check } from 'lucide-react';
import type { Camp, DoctorFacetOptions, DoctorFilters, Hospital, Pharmacy, Product } from '../../types/crm';
import { Modal } from '../ui/Modal';

interface DoctorFiltersSheetProps {
  open: boolean;
  onClose: () => void;
  filters: DoctorFilters;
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
  facets,
  hospitals,
  pharmacies,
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

  const activeCount =
    draft.specialties.length +
    draft.areas.length +
    draft.hospitalIds.length +
    draft.pharmacyIds.length +
    draft.productIds.length +
    draft.campIds.length +
    (draft.status !== 'all' ? 1 : 0);

  const renderToggleGroup = (
    title: string,
    items: { id: string; label: string }[],
    selected: string[],
    onToggle: (id: string) => void
  ) => (
    <div className="space-y-2 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400">None available yet</p>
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
      subtitle={activeCount > 0 ? `${activeCount} filter${activeCount === 1 ? '' : 's'} selected` : 'Combine multiple filters at once'}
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
            Apply filters
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-800">Status</h3>
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(['all', 'active', 'inactive'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setDraft((d) => ({ ...d, status: s }))}
                className={`min-h-[34px] rounded-md px-4 text-xs font-medium capitalize transition-colors ${
                  draft.status === s
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {renderToggleGroup(
          'Specialty',
          facets.specialties.map((s) => ({ id: s, label: s })),
          draft.specialties,
          (id) => setDraft((d) => ({ ...d, specialties: toggleInList(d.specialties, id) }))
        )}

        {renderToggleGroup(
          'Area / City',
          facets.areas.map((a) => ({ id: a, label: a })),
          draft.areas,
          (id) => setDraft((d) => ({ ...d, areas: toggleInList(d.areas, id) }))
        )}

        {renderToggleGroup(
          'Hospital',
          hospitals.map((h) => ({ id: h.id, label: h.name })),
          draft.hospitalIds,
          (id) => setDraft((d) => ({ ...d, hospitalIds: toggleInList(d.hospitalIds, id) }))
        )}

        {renderToggleGroup(
          'Linked Pharmacy',
          pharmacies.map((p) => ({ id: p.id, label: p.name })),
          draft.pharmacyIds,
          (id) => setDraft((d) => ({ ...d, pharmacyIds: toggleInList(d.pharmacyIds, id) }))
        )}

        {renderToggleGroup(
          'Associated Product',
          products.filter((p) => !p.archived_at).map((p) => ({ id: p.id, label: p.name })),
          draft.productIds,
          (id) => setDraft((d) => ({ ...d, productIds: toggleInList(d.productIds, id) }))
        )}

        {renderToggleGroup(
          'Camp',
          camps.map((c) => ({ id: c.id, label: c.name })),
          draft.campIds,
          (id) => setDraft((d) => ({ ...d, campIds: toggleInList(d.campIds, id) }))
        )}
      </div>
    </Modal>
  );
};
