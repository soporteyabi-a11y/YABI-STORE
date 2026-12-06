import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Check, ChevronDown, Layers} from 'lucide-react';

export interface CategoryOption {
  name: string;
  count: number;
}

interface CategoryDropdownProps {
  value: string;
  options: CategoryOption[];
  onChange: (category: string) => void;
  labelPrefix?: string;
  align?: 'left' | 'right';
  className?: string;
}

export const CategoryDropdown: React.FC<CategoryDropdownProps> = ({
  value,
  options,
  onChange,
  labelPrefix = 'Categoría',
  align = 'left',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeOption = useMemo(
    () => options.find((opt) => opt.name === value) || options[0],
    [options, value]
  );

  const isFiltered = value !== 'Todas';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full sm:w-auto min-h-[42px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-between gap-2.5 whitespace-nowrap transition-colors ${
          isFiltered
            ? 'bg-slate-900 text-white border-transparent dark:bg-[#00C8FF] dark:text-[#050A14] font-semibold'
            : 'bg-white/75 dark:bg-[#0B1525]/60 border-slate-200/80 dark:border-[#0D1E35] text-slate-700 dark:text-slate-200 hover:border-sky-500/60 dark:hover:border-[#00C8FF]/60'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Layers
            className={`w-4 h-4 shrink-0 ${
              isFiltered
                ? 'text-white dark:text-[#050A14]'
                : 'text-sky-600 dark:text-[#00C8FF]'
            }`}
          />
          <span className="truncate">
            <span className="opacity-75 font-normal">{labelPrefix}: </span>
            <span className="font-semibold">{activeOption?.name || value}</span>
          </span>
          {activeOption && (
            <span
              className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums ${
                isFiltered
                  ? 'bg-white/20 text-white dark:bg-[#050A14]/15 dark:text-[#050A14]'
                  : 'bg-slate-100 dark:bg-[#070E1A] text-slate-500 dark:text-slate-400'
              }`}
            >
              {activeOption.count}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Seleccionar categoría"
          className={`absolute top-full mt-2 z-50 min-w-[230px] w-max max-w-[calc(100vw-2rem)] sm:w-64 max-h-72 overflow-y-auto rounded-2xl border border-slate-200/90 dark:border-[#122642] bg-white/95 dark:bg-[#081222]/95 backdrop-blur-xl shadow-2xl p-1.5 space-y-0.5 ${
            align === 'right' ? 'left-0 sm:left-auto sm:right-0' : 'left-0'
          }`}
        >
          {options.map((opt) => {
            const selected = opt.name === value;
            return (
              <button
                key={opt.name}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(opt.name);
                  setOpen(false);
                }}
                className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors ${
                  selected
                    ? 'bg-sky-500/12 dark:bg-[#00C8FF]/15 text-sky-700 dark:text-[#00C8FF] font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-[#0E1A2E]/75'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 ${
                      selected ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                  <span className="truncate">{opt.name}</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
