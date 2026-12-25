import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';

export interface LinkableOption {
  id: string;
  label: string;
  sublabel?: string;
  searchText?: string;
}

interface SearchableLinkListProps {
  items: LinkableOption[];
  nounSingular: string;
  nounPlural: string;
  placeholder: string;
  emptyAllLinkedText: string;
  busy?: boolean;
  onSelect: (id: string) => void;
}

const MAX_VISIBLE = 60;

export const SearchableLinkList: React.FC<SearchableLinkListProps> = ({
  items,
  nounSingular,
  nounPlural,
  placeholder,
  emptyAllLinkedText,
  busy = false,
  onSelect,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel?.toLowerCase().includes(q) ?? false) ||
        (item.searchText?.toLowerCase().includes(q) ?? false)
    );
  }, [items, query]);

  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">{emptyAllLinkedText}</p>;
  }

  const visible = filtered.slice(0, MAX_VISIBLE);
  const countLabel =
    query.trim().length > 0
      ? `${filtered.length} of ${items.length} ${items.length === 1 ? nounSingular : nounPlural}`
      : `${items.length} ${items.length === 1 ? nounSingular : nounPlural}`;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="tabular-nums">{countLabel}</span>
        {filtered.length > MAX_VISIBLE && (
          <span>Showing first {MAX_VISIBLE} — type to narrow down</span>
        )}
      </div>

      {visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          No {nounPlural} match &ldquo;{query.trim()}&rdquo;.
        </p>
      ) : (
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200/80">
          {visible.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSelect(item.id)}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{item.label}</p>
                  {item.sublabel && (
                    <p className="truncate text-xs text-slate-500">{item.sublabel}</p>
                  )}
                </div>
                <Plus className="h-4 w-4 shrink-0 text-blue-700" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
