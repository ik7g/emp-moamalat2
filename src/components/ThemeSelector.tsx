import React from 'react';
import { Moon, Sun } from 'lucide-react';

interface ThemeSelectorProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({
  darkMode,
  onToggleDarkMode,
}) => {
  return (
    <button
      type="button"
      onClick={onToggleDarkMode}
      aria-label={darkMode ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الليلي'}
      title={darkMode ? 'الوضع الفاتح' : 'الوضع الليلي'}
      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] text-slate-700 dark:text-amber-400 shadow-xs hover:bg-[var(--surface-hover)] transition-all shrink-0 cursor-pointer"
    >
      {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
};

