import React from 'react';
import { Moon, Sun } from '@phosphor-icons/react';
import { useTheme } from '../../context/ThemeContext';

interface ThemeToggleProps {
  variant?: 'icon' | 'row';
  className?: string;
  tabIndex?: number;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ variant = 'icon', className = '', tabIndex }) => {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  if (variant === 'row') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={label}
        tabIndex={tabIndex}
        onClick={toggleTheme}
        className={`flex h-10 w-full items-center justify-between gap-3 rounded-lg px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 ${className}`}
      >
        <span className="flex items-center gap-2.5">
          {isDark ? (
            <Moon weight="duotone" className="h-4 w-4 text-blue-500" aria-hidden="true" />
          ) : (
            <Sun weight="duotone" className="h-4 w-4 text-amber-700" aria-hidden="true" />
          )}
          <span>{isDark ? 'Dark mode' : 'Light mode'}</span>
        </span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 ${
            isDark
              ? 'border-blue-500/60 bg-blue-600'
              : 'border-slate-300 bg-slate-200'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
              isDark ? 'translate-x-4.5' : 'translate-x-0.5'
            }`}
          />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      tabIndex={tabIndex}
      aria-label={label}
      title={label}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-[background-color,color,transform] duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-90 ${className}`}
    >
      {isDark ? (
        <Sun key="sun" weight="duotone" className="cf-icon-pop h-[18px] w-[18px] text-amber-400" aria-hidden="true" />
      ) : (
        <Moon key="moon" weight="duotone" className="cf-icon-pop h-[18px] w-[18px] text-slate-600" aria-hidden="true" />
      )}
    </button>
  );
};
