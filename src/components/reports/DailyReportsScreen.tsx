import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Plus,
  Printer,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { formatShortDate } from '../../lib/utils/format';
import {
  buildDailyReport,
  formatDailyReportCsv,
  formatDailyReportText,
  shiftDateKey,
  toLocalDateKey,
} from '../../lib/reports/dailyReport';
import { VisitFormModal } from '../visits/VisitFormModal';

interface DailyReportsScreenProps {
  onOpenDoctor: (doctorId: string) => void;
}

export const DailyReportsScreen: React.FC<DailyReportsScreenProps> = ({ onOpenDoctor }) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const orgId = activeOrg?.id ?? '';

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [visitModalOpen, setVisitModalOpen] = useState(false);

  const visitsQuery = useQuery({
    queryKey: ['visits', orgId, '', 'all'],
    queryFn: () => repository.listVisits(orgId, { search: '', followUpStatus: 'all' }),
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

  const report = useMemo(
    () => buildDailyReport(visitsQuery.data ?? [], doctorsQuery.data ?? [], selectedDate),
    [visitsQuery.data, doctorsQuery.data, selectedDate]
  );

  const upcomingFollowUps = useMemo(() => {
    return (visitsQuery.data ?? [])
      .filter((v) => v.follow_up_status === 'pending' && v.follow_up_date && v.follow_up_date >= selectedDate)
      .sort((a, b) => (a.follow_up_date ?? '').localeCompare(b.follow_up_date ?? ''))
      .slice(0, 8);
  }, [visitsQuery.data, selectedDate]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
  };

  const handleCopySummary = async () => {
    const text = formatDailyReportText(report, activeOrg?.name);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Report copied', { description: 'Ready to paste into WhatsApp or email.' });
    } catch {
      showToast('Could not copy report', {
        description: 'Clipboard access was blocked by the browser.',
        variant: 'error',
      });
    }
  };

  const handleExportCsv = () => {
    const csv = formatDailyReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `daily-report-${report.dateKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('CSV exported', { description: `daily-report-${report.dateKey}.csv` });
  };

  const formattedHeaderDate = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    if (!y || !m || !d) return selectedDate;
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, [selectedDate]);

  const isLoading = visitsQuery.isLoading || doctorsQuery.isLoading;

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Daily Reports</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {formattedHeaderDate}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={report.rows.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => setVisitModalOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Visit
          </button>
        </div>
      </div>

      {/* Date Navigator */}
      <div className="flex items-center gap-2 print:hidden">
        <button
          type="button"
          onClick={() => setSelectedDate((d) => shiftDateKey(d, -1))}
          aria-label="Previous day"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <input
          type="date"
          aria-label="Select report date"
          value={selectedDate}
          onChange={(e) => {
            if (e.target.value) setSelectedDate(e.target.value);
          }}
          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 sm:max-w-[200px] sm:flex-none"
        />

        <button
          type="button"
          onClick={() => setSelectedDate((d) => shiftDateKey(d, 1))}
          aria-label="Next day"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        {selectedDate !== todayKey && (
          <button
            type="button"
            onClick={() => setSelectedDate(todayKey)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
          >
            Today
          </button>
        )}
      </div>

      {/* Compact Metrics Strip */}
      <section aria-label="Daily report metrics" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">Calls Logged</p>
          <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
            {isLoading ? '—' : report.totalVisits}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">Doctors Met</p>
          <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
            {isLoading ? '—' : report.uniqueDoctors}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">Products Detailed</p>
          <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
            {isLoading ? '—' : report.uniqueProducts}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">Follow-ups Set</p>
          <p className="mt-0.5 font-display text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
            {isLoading ? '—' : report.followUpsSet}
          </p>
        </div>
      </section>

      {/* Main Call Log Table/List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3 md:px-5">
          <h2 className="text-sm font-semibold text-slate-900">Doctor Call Log</h2>
        </div>
        {isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}
          </div>
        ) : report.rows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-900">No visits logged on {selectedDate}</p>
            <p className="mt-1 text-xs text-slate-500">
              Record calls under Visits or directly from a doctor profile to build your daily report automatically.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {report.rows.map((row) => {
              const time = new Date(row.visitedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              const meta = [row.specialty, row.clinicName, row.location].filter(Boolean).join(' · ');

              return (
                <li key={row.visitId} className="px-4 py-3.5 md:px-5">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <button
                          type="button"
                          onClick={() => onOpenDoctor(row.doctorId)}
                          className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {row.doctorName}
                        </button>
                        {meta && <span className="text-xs text-slate-500">{meta}</span>}
                      </div>
                      {row.notes && (
                        <p className="text-sm leading-relaxed text-slate-700">{row.notes}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        {row.products.length > 0 && (
                          <span>Products: {row.products.join(', ')}</span>
                        )}
                        {row.products.length > 0 && row.followUpDate && (
                          <span aria-hidden="true">·</span>
                        )}
                        {row.followUpDate && (
                          <span className="font-medium text-amber-700">
                            Follow-up {formatShortDate(row.followUpDate)} ({row.followUpStatus})
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                      {time}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Secondary breakdowns */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3 md:px-5">
            <h2 className="text-sm font-semibold text-slate-900">Products Discussed</h2>
          </div>
          {report.productsBreakdown.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">
              No products logged on this date.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {report.productsBreakdown.map((item) => (
                <li key={item.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm md:px-5">
                  <span className="truncate text-slate-800">{item.name}</span>
                  <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                    {item.count} {item.count === 1 ? 'call' : 'calls'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3 md:px-5">
            <h2 className="text-sm font-semibold text-slate-900">Upcoming Follow-ups</h2>
          </div>
          {upcomingFollowUps.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">
              No pending follow-ups scheduled from {selectedDate}.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {upcomingFollowUps.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm md:px-5">
                  <button
                    type="button"
                    onClick={() => onOpenDoctor(v.doctor_id)}
                    className="truncate text-left font-medium text-slate-800 hover:text-blue-700"
                  >
                    {v.doctor_name}
                  </button>
                  <span className="shrink-0 font-mono text-xs text-amber-700 tabular-nums">
                    {formatShortDate(v.follow_up_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <VisitFormModal
        open={visitModalOpen}
        onClose={() => setVisitModalOpen(false)}
        doctors={doctorsQuery.data ?? []}
        products={productsQuery.data ?? []}
        onSaved={refresh}
      />
    </div>
  );
};
