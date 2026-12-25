import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Search, Trash2, X } from 'lucide-react';
import type { VisitItem } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { formatDateTime, formatShortDate } from '../../lib/utils/format';
import { VisitFormModal } from './VisitFormModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export const VisitsScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
  onOpenDoctor,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const orgId = activeOrg?.id ?? '';

  const [search, setSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebounce(search, 250);
  const [followUpFilter, setFollowUpFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState<VisitItem | null>(null);
  const [busy, setBusy] = useState(false);

  const visitsQuery = useQuery({
    queryKey: ['visits', orgId, debounced, followUpFilter],
    queryFn: () => repository.listVisits(orgId, { search: debounced, followUpStatus: followUpFilter }),
    enabled: Boolean(orgId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });

  const productsQuery = useQuery({
    queryKey: ['products', orgId],
    queryFn: () => repository.listProducts(orgId, undefined, false),
    enabled: Boolean(orgId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
  };

  const markCompleted = async (visit: VisitItem) => {
    await repository.updateVisitFollowUp(orgId, visit.id, 'completed');
    showToast('Follow-up marked completed');
    refresh();
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await repository.deleteVisit(orgId, deleting.id);
      showToast('Visit deleted');
      setDeleting(null);
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const items = visitsQuery.data ?? [];

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Visits &amp; Activity</h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">Log calls in a few taps and keep follow-ups on schedule.</p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Record Visit
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search doctor name, notes, or products..."
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          {search && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSearch('');
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          aria-label="Filter by follow-up status"
          value={followUpFilter}
          onChange={(e) => setFollowUpFilter(e.target.value)}
          className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">All visits</option>
          <option value="pending">Pending follow-ups</option>
          <option value="completed">Completed follow-ups</option>
          <option value="missed">Missed follow-ups</option>
        </select>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {visitsQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-100" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900">No visits logged</p>
            <p className="mt-1 text-xs text-slate-500">Record a doctor call to build your activity history.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((v) => (
              <li key={v.id} className="px-4 py-4 md:px-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenDoctor(v.doctor_id)}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {v.doctor_name}
                      </button>
                      {v.doctor_specialty && <span className="text-xs text-slate-500">{v.doctor_specialty}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">{formatDateTime(v.visited_at)}</span>
                      {v.follow_up_date && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              v.follow_up_status === 'completed'
                                ? 'font-medium text-emerald-700'
                                : v.follow_up_status === 'missed'
                                ? 'font-medium text-rose-700'
                                : 'font-medium text-amber-700'
                            }
                          >
                            Follow-up {formatShortDate(v.follow_up_date)} ({v.follow_up_status})
                          </span>
                        </>
                      )}
                    </div>
                    {v.product_names && v.product_names.length > 0 && (
                      <p className="text-xs font-medium text-slate-800">
                        {v.product_names.join(', ')}
                      </p>
                    )}
                    <p className="pt-0.5 text-sm leading-relaxed text-slate-600">{v.notes}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {v.follow_up_status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void markCompleted(v)}
                        title="Mark follow-up completed"
                        aria-label={`Complete follow-up for ${v.doctor_name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-50"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleting(v)}
                      aria-label="Delete visit"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <VisitFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        doctors={doctorsQuery.data ?? []}
        products={productsQuery.data ?? []}
        onSaved={refresh}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
        title="Delete this visit entry?"
        description="This permanently removes the visit note from activity history."
        confirmLabel="Delete visit"
        isBusy={busy}
      />
    </div>
  );
};
