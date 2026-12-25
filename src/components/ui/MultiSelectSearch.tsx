import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';

export interface SelectOption {
  id: string;
  label: string;
  sublabel?: string;
}

interface MultiSelectSearchProps {
  label: string;
  options: SelectOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  emptyText?: string;
  onQuickCreate?: (initialName: string) => void;
  quickCreateLabel?: string;
  single?: boolean;
}

export const MultiSelectSearch: React.FC<MultiSelectSearchProps> = ({
  label,
  options,
  selectedIds,
  onChange,
  placeholder = 'Search...',
  emptyText = 'No matching items',
  onQuickCreate,
  quickCreateLabel = 'Create new',
  single = false,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedOptions = useMemo(
    () => options.filter((o) => selectedSet.has(o.id)),
    [options, selectedSet]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 60);
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel?.toLowerCase().includes(q) ?? false)
    );
  }, [options, query]);

  const toggle = (id: string) => {
    if (single) {
      if (selectedSet.has(id)) {
        onChange([]);
      } else {
        onChange([id]);
        setOpen(false);
      }
      return;
    }
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((s) => s !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-700">{label}</label>
        {onQuickCreate && (
          <button
            type="button"
            onClick={() => onQuickCreate(query.trim())}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            {quickCreateLabel}
          </button>
        )}
      </div>

      {selectedOptions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => toggle(opt.id)}
              className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-100"
              aria-label={`Remove ${opt.label}`}
            >
              <span className="max-w-[200px] truncate">{opt.label}</span>
              <X className="h-3 w-3 shrink-0 text-blue-700" />
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder={placeholder}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          {open && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close options"
              className="absolute right-2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {open && (
          <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-md">
            {filtered.length === 0 ? (
              <div className="px-3 py-3 text-center text-xs text-slate-500">
                <p>{emptyText}</p>
                {onQuickCreate && query.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      onQuickCreate(query.trim());
                      setOpen(false);
                    }}
                    className="mt-2 inline-flex items-center gap-1 rounded-md bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add "{query.trim()}"
                  </button>
                )}
              </div>
            ) : (
              filtered.map((opt) => {
                const active = selectedSet.has(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggle(opt.id)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors ${
                      active ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{opt.label}</p>
                      {opt.sublabel && <p className="truncate text-xs text-slate-500">{opt.sublabel}</p>}
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-blue-700" />}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
