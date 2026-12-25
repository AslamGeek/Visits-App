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
  quickCreateLabel: _quickCreateLabel,
  quickCreateAriaLabel: _quickCreateAriaLabel,
  single = false,
  floatingLabel = false,
  forceFloat = false,
}) => {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);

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

  const trimmedQuery = query.trim();
  const hasExactMatch = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return false;
    return options.some((o) => o.label.toLowerCase() === q);
  }, [options, trimmedQuery]);
  const showQuickCreatePrompt = Boolean(onQuickCreate && trimmedQuery && !hasExactMatch);

  const floated = forceFloat || focused || query.length > 0 || selectedOptions.length > 0;

  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return options.slice(0, 60);
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel?.toLowerCase().includes(q) ?? false)
    );
  }, [options, trimmedQuery]);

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
    if (!onQuickCreate || !trimmedQuery) return;
    setQuery('');
    setOpen(false);
    onQuickCreate(trimmedQuery);
  };

  return (
    <div ref={containerRef} className="space-y-1.5">
      {!floatingLabel && label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
          {label}
        </label>
      )}

      <div className="relative">
        <div
          onClick={() => {
            inputRef.current?.focus();
            setOpen(true);
          }}
          className={`relative flex w-full cursor-text flex-wrap items-center gap-1.5 rounded-lg border bg-white pl-9 py-1.5 transition-colors ${
            floatingLabel ? 'min-h-[44px]' : 'min-h-[40px]'
          } ${open ? 'pr-9' : 'pr-3'} ${
            focused
              ? 'border-blue-600 ring-2 ring-blue-600/15'
              : 'border-slate-200'
          }`}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

          {selectedOptions.map((opt) => (
            <span
              key={opt.id}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-900"
            >
              <span className="min-w-0 truncate">{opt.label}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(opt.id);
                }}
                aria-label={`Remove ${opt.label}`}
                className="shrink-0 rounded-sm p-0.5 text-blue-700 hover:bg-blue-100 hover:text-blue-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          <input
            ref={inputRef}
            id={inputId}
            type="text"
            data-multiselect-input="true"
            value={query}
            onFocus={() => {
              setFocused(true);
              setOpen(true);
            }}
            onBlur={() => setFocused(false)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !query && selectedOptions.length > 0) {
                toggle(selectedOptions[selectedOptions.length - 1].id);
              }
            }}
            placeholder={
              selectedOptions.length > 0
                ? ''
                : floatingLabel
                  ? ''
                  : placeholder
            }
            className={`min-w-[60px] flex-1 bg-transparent py-0.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
              selectedOptions.length === 0 ? 'w-full' : ''
            }`}
          />

          {floatingLabel && label && (
            <label
              htmlFor={inputId}
              className={`pointer-events-none absolute z-10 max-w-[calc(100%-48px)] truncate leading-none transition-all duration-150 ease-out ${
                floated
                  ? `left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[11px] font-medium ${
                      focused ? 'text-blue-700' : 'text-slate-600'
                    }`
                  : 'left-9 top-1/2 -translate-y-1/2 bg-transparent px-0 text-sm font-normal text-slate-500'
              }`}
            >
              {label}
            </label>
          )}

          {open && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              aria-label="Close options"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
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
                {showQuickCreatePrompt && (
                  <button
                    type="button"
                    onClick={handleQuickCreate}
                    className="mt-2 inline-flex items-center gap-1 rounded-md bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add &ldquo;{trimmedQuery}&rdquo;
                  </button>
                )}
              </div>
            ) : (
              <>
                {filtered.map((opt) => {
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
                })}
                {showQuickCreatePrompt && (
                  <div className="border-t border-slate-100 px-2 pt-1.5 pb-1">
                    <button
                      type="button"
                      onClick={handleQuickCreate}
                      className="flex w-full items-center gap-1.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-blue-700 hover:bg-blue-50"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Add &ldquo;{trimmedQuery}&rdquo;</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
