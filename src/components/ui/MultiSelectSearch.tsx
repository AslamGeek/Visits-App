import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CaretDown, Check, Plus, X } from '@phosphor-icons/react';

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
  autoFocusOpen?: boolean;
  onAutoFocusHandled?: () => void;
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
  autoFocusOpen = false,
  onAutoFocusHandled,
}) => {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  // Freeze the selected-first ordering while the dropdown is open so toggling
  // items never jumps rows to the top or forces the user to scroll again.
  const [snapshotSelected, setSnapshotSelected] = useState<Set<string>>(() => new Set());

  const openDropdown = () => {
    if (!open) {
      setSnapshotSelected(new Set(selectedIds));
      setOpen(true);
    }
  };

  useEffect(() => {
    if (!autoFocusOpen) return;
    const raf = window.requestAnimationFrame(() => {
      setSnapshotSelected(new Set(selectedIds));
      setOpen(true);
      inputRef.current?.focus();
      inputRef.current?.scrollIntoView({ block: 'nearest' });
      onAutoFocusHandled?.();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [autoFocusOpen, onAutoFocusHandled, selectedIds]);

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
        setQuery('');
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (pointerActive) return;
      const target = e.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
        setQuery('');
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        setQuery('');
        inputRef.current?.blur();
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

  const selectedSummary = useMemo(
    () => selectedOptions.map((o) => o.label).join(', '),
    [selectedOptions]
  );

  const trimmedQuery = query.trim();
  const hasExactMatch = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return false;
    return options.some((o) => o.label.toLowerCase() === q);
  }, [options, trimmedQuery]);
  const showQuickCreatePrompt = Boolean(onQuickCreate && trimmedQuery && !hasExactMatch);

  const floated =
    forceFloat || focused || open || query.length > 0 || selectedOptions.length > 0;

  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) {
      const selected = options.filter((o) => snapshotSelected.has(o.id));
      const unselected = options.filter((o) => !snapshotSelected.has(o.id));
      return [...selected, ...unselected].slice(0, 60);
    }
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel?.toLowerCase().includes(q) ?? false)
    );
  }, [options, trimmedQuery, snapshotSelected]);

  const toggle = (id: string) => {
    if (single) {
      if (selectedSet.has(id)) {
        onChange([]);
      } else {
        onChange([id]);
        setOpen(false);
        setQuery('');
        inputRef.current?.blur();
      }
      return;
    }
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((s) => s !== id));
    } else {
      onChange([...selectedIds, id]);
    }
    setQuery('');
  };

  const handleQuickCreate = () => {
    if (!onQuickCreate || !trimmedQuery) return;
    const nextName = trimmedQuery;
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
    onQuickCreate(nextName);
  };

  const showClearButton = Boolean(
    query.length > 0 || (single && selectedOptions.length > 0)
  );

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (query.length > 0) {
      setQuery('');
      inputRef.current?.focus();
      return;
    }
    if (single && selectedOptions.length > 0) {
      onChange([]);
      setQuery('');
      inputRef.current?.focus();
      openDropdown();
    }
  };

  const inputValue = open ? query : selectedSummary;
  const inputPlaceholder = open
    ? selectedSummary || (floatingLabel ? ' ' : placeholder)
    : floatingLabel
      ? ' '
      : placeholder;

  return (
    <div ref={containerRef} className="space-y-1.5">
      {!floatingLabel && label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
          {label}
        </label>
      )}

      <div className="relative">
        <div className="relative">
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            data-multiselect-input="true"
            autoComplete="off"
            value={inputValue}
            title={!open && selectedSummary ? selectedSummary : undefined}
            onFocus={() => {
              setFocused(true);
              openDropdown();
            }}
            onClick={() => {
              openDropdown();
            }}
            onBlur={() => {
              setFocused(false);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              openDropdown();
            }}
            placeholder={inputPlaceholder}
            className={`w-full truncate rounded-lg border border-slate-200 bg-white pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 ${
              floatingLabel ? 'h-11' : 'h-10'
            }`}
          />

          {floatingLabel && label && (
            <label
              htmlFor={inputId}
              className={`pointer-events-none absolute z-10 max-w-[calc(100%-36px)] truncate leading-none transition-all duration-150 ease-out ${
                floated
                  ? `left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[11px] font-medium ${
                      focused ? 'text-blue-700' : 'text-slate-600'
                    }`
                  : 'left-3 top-1/2 -translate-y-1/2 bg-transparent px-0 text-sm font-normal text-slate-500'
              }`}
            >
              {label}
            </label>
          )}

          {showClearButton ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label={query.length > 0 ? 'Clear search' : `Clear ${label}`}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <CaretDown
              weight="bold"
              aria-hidden="true"
              className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform duration-150 ${
                open ? 'rotate-180 text-slate-600' : ''
              }`}
            />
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
                      onClick={() => toggle(opt.id)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors ${
                        active ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{opt.label}</p>
                        {opt.sublabel && <p className="truncate text-xs text-slate-500">{opt.sublabel}</p>}
                      </div>
                      {active && <Check weight="bold" className="h-4 w-4 shrink-0 text-blue-700" />}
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
