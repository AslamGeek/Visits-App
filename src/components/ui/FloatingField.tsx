import React from 'react';
import { CaretDown } from '@phosphor-icons/react';

interface BaseProps {
  id: string;
  label: string;
  error?: string;
  alwaysFloat?: boolean;
  className?: string;
}

type FloatingInputProps = BaseProps &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id' | 'placeholder'>;

export const FloatingInput = React.forwardRef<HTMLInputElement, FloatingInputProps>(
  ({ id, label, error, alwaysFloat = false, className = '', type = 'text', ...rest }, ref) => {
    const labelPositionClass = alwaysFloat
      ? 'left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[11px] font-medium'
      : 'left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[11px] font-medium peer-placeholder-shown:left-3 peer-placeholder-shown:top-1/2 peer-placeholder-shown:-translate-y-1/2 peer-placeholder-shown:bg-transparent peer-placeholder-shown:px-0 peer-placeholder-shown:text-sm peer-placeholder-shown:font-normal';

    const labelColorClass = error
      ? 'text-rose-700 peer-placeholder-shown:text-rose-600 peer-focus:text-rose-700'
      : 'text-slate-600 peer-placeholder-shown:text-slate-500 peer-focus:text-blue-700';

    return (
      <div className={className}>
        <div className="relative">
          <input
            ref={ref}
            id={id}
            type={type}
            placeholder=" "
            className={`peer h-11 w-full rounded-lg border bg-white px-3 text-sm text-slate-900 placeholder-transparent transition-colors focus:outline-none focus:ring-2 ${
              error
                ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-600/15'
                : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/15'
            }`}
            {...rest}
          />
          <label
            htmlFor={id}
            className={`pointer-events-none absolute z-10 max-w-[calc(100%-24px)] truncate leading-none transition-all duration-150 ease-out ${labelPositionClass} ${labelColorClass}`}
          >
            {label}
          </label>
        </div>
        {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
      </div>
    );
  }
);

FloatingInput.displayName = 'FloatingInput';

type FloatingTextareaProps = BaseProps &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'placeholder'>;

export const FloatingTextarea = React.forwardRef<HTMLTextAreaElement, FloatingTextareaProps>(
  ({ id, label, error, alwaysFloat = false, className = '', rows = 3, ...rest }, ref) => {
    const labelPositionClass = alwaysFloat
      ? 'left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[11px] font-medium'
      : 'left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[11px] font-medium peer-placeholder-shown:left-3 peer-placeholder-shown:top-3.5 peer-placeholder-shown:translate-y-0 peer-placeholder-shown:bg-transparent peer-placeholder-shown:px-0 peer-placeholder-shown:text-sm peer-placeholder-shown:font-normal';

    const labelColorClass = error
      ? 'text-rose-700 peer-placeholder-shown:text-rose-600 peer-focus:text-rose-700'
      : 'text-slate-600 peer-placeholder-shown:text-slate-500 peer-focus:text-blue-700';

    return (
      <div className={className}>
        <div className="relative">
          <textarea
            ref={ref}
            id={id}
            rows={rows}
            placeholder=" "
            className={`peer w-full rounded-lg border bg-white px-3 py-3 text-sm text-slate-900 placeholder-transparent transition-colors focus:outline-none focus:ring-2 ${
              error
                ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-600/15'
                : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/15'
            }`}
            {...rest}
          />
          <label
            htmlFor={id}
            className={`pointer-events-none absolute z-10 max-w-[calc(100%-24px)] truncate leading-none transition-all duration-150 ease-out ${labelPositionClass} ${labelColorClass}`}
          >
            {label}
          </label>
        </div>
        {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
      </div>
    );
  }
);

FloatingTextarea.displayName = 'FloatingTextarea';

type FloatingSelectProps = BaseProps &
  Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
    children: React.ReactNode;
  };

export const FloatingSelect = React.forwardRef<HTMLSelectElement, FloatingSelectProps>(
  ({ id, label, error, className = '', children, ...rest }, ref) => {
    const labelColorClass = error
      ? 'text-rose-700 peer-focus:text-rose-700'
      : 'text-slate-600 peer-focus:text-blue-700';

    return (
      <div className={className}>
        <div className="relative">
          <select
            ref={ref}
            id={id}
            className={`peer h-11 w-full appearance-none rounded-lg border bg-white pl-3 pr-9 text-sm text-slate-900 transition-colors focus:outline-none focus:ring-2 ${
              error
                ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-600/15'
                : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/15'
            }`}
            {...rest}
          >
            {children}
          </select>
          <label
            htmlFor={id}
            className={`pointer-events-none absolute left-2.5 top-0 z-10 max-w-[calc(100%-36px)] -translate-y-1/2 truncate bg-white px-1 text-[11px] font-medium leading-none transition-colors duration-150 ease-out ${labelColorClass}`}
          >
            {label}
          </label>
          <CaretDown
            weight="bold"
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          />
        </div>
        {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
      </div>
    );
  }
);

FloatingSelect.displayName = 'FloatingSelect';

