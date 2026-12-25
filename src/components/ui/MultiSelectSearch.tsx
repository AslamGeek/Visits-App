import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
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
  quickCreateAriaLabel?: string;
  single?: boolean;
  floatingLabel?: boolean;
  forceFloat?: boolean;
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
  quickCreateAriaLabel,
  single = false,
  floatingLabel = false,
  forceFloat = false,
}) => {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    let pointerActive = false;
    let resetTimer: number | null = null;

    const clearResetTimer = () => {
      if (resetTimer !== null) {
        window.clearTimeout(resetTimer);
        resetTimer = null;
      }
    };

    const handlePointerDown = () => {
      clearResetTimer();
      pointerActive = true;
    };

    const handlePointerReset = () => {
      clearResetTimer();
      resetTimer = window.setTimeout(() => {
        pointerActive = false;
        resetTimer = null;
      }, 80);
    };

    // Close on bubble-phase `click` (after the tapped control receives its own click)
    // so collapsing the inline dropdown never shifts fields below out from under a finger.
    const handleOutsideClick = (e: MouseEvent) => {
      clearResetTimer();
      pointerActive = false;
      const target = e.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (pointerActive) return;
      const target = e.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('pointerup', handlePointerReset, true);
    document.addEventListener('pointercancel', handlePointerReset, true);
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('keydown', handleEscape, true);

    return () => {
      clearResetTimer();
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointerup', handlePointerReset, true);
      document.removeEventListener('pointercancel', handlePointerReset, true);
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('keydown', handleEscape, true);
    };
  }, [open]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedOptions = useMemo(
    () => options.filter((o) => selectedSet.has(o.id)),
    [options, selectedSet]
  );

  const floated = forceFloat || query.length > 0 || selectedOptions.length > 0;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 60);
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel?.toLowerCase().includes(q) ?? false)
    );
  }, [options, query]);

  const toggle = (id: string, clearQuery = false) => {
    if (single) {
      if (selectedSet.has(id)) {
        onChange([]);
      } else {
        onChange([id]);
        setOpen(false);
      }
      if (clearQuery) setQuery('');
      return;
    }
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((s) => s !== id));
    } else {
      onChange([...selectedIds, id]);
    }
    if (clearQuery) setQuery('');
  };

  const handleQuickCreate = () => {
    if (!onQuickCreate) return;
    const initial = query.trim();
    setQuery('');
    onQuickCreate(initial);
  };

  return (
    <div
      ref={containerRef}
      className={floatingLabel && selectedOptions.length > 0 ? 'space-y-2.5' : 'space-y-1.5'}
    >
      {!floatingLabel && (label || onQuickCreate) && (
        <div className="flex items-center justify-between gap-2">
          {label ? <label htmlFor={inputId} className="text-xs font-medium text-slate-700">{label}</label> : <span />}
          {onQuickCreate && (
            <button
              type="button"
              onClick={handleQuickCreate}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {quickCreateLabel}
            </button>
          )}
        </div>
      )}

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
            id={inputId}
            type="text"
            data-multiselect-input="true"
            value={query}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder={floatingLabel ? ' ' : placeholder}
            className={`peer w-full rounded-lg border border-slate-200 bg-white pl-9 text-sm text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 ${
              floatingLabel
                ? `h-11 placeholder-transparent ${onQuickCreate && open ? 'pr-28' : onQuickCreate ? 'pr-20' : open ? 'pr-9' : 'pr-3'}`
                : 'h-10 pr-9 placeholder:text-slate-400'
            }`}
          />
          {floatingLabel && label && (
            <label
              htmlFor={inputId}
              className={`pointer-events-none absolute z-10 max-w-[calc(100%-120px)] truncate leading-none transition-all duration-150 ease-out ${
                floated
                  ? 'left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[11px] font-medium text-slate-600 peer-focus:text-blue-700'
                  : 'left-9 top-1/2 -translate-y-1/2 bg-transparent px-0 text-sm font-normal text-slate-500'
              }`}
            >
              {label}
            </label>
          )}
          <div className="absolute right-2 flex items-center gap-0.5">
            {floatingLabel && onQuickCreate && (
              <button
                type="button"
                aria-label={quickCreateAriaLabel ?? quickCreateLabel}
                onClick={handleQuickCreate}
                className="inline-flex min-h-[30px] items-center gap-0.5 rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {quickCreateLabel}
              </button>
            )}
            {open && (
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close options"
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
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
                      handleQuickCreate();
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
                    onClick={() => toggle(opt.id, true)}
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
