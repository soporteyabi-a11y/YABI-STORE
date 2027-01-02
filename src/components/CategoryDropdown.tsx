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
  storeTheme?: 'azul' | 'gris';
}

export const CategoryDropdown: React.FC<CategoryDropdownProps> = ({
  value,
  options,
  onChange,
  labelPrefix = 'Categoría',
  align = 'left',
  className = '',
  storeTheme,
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
  const isStore = Boolean(storeTheme);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full sm:w-auto min-h-[42px] px-4 rounded-full border text-xs sm:text-sm font-medium inline-flex items-center justify-between gap-2.5 whitespace-nowrap transition-colors duration-200 ${
          isFiltered
            ? 'bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] border-[#233345] font-semibold shadow-sm'
            : storeTheme === 'azul'
            ? 'bg-[#F3ECE1] border-[#DFD4C3] text-[#233345] hover:border-[#8AA1B8] hover:bg-[#E7EEF6]'
            : 'bg-[#F3ECE1] border-[#DFD4C3] text-[#233345] hover:border-[#8AA1B8] hover:bg-[#E8DEC9]'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Layers
            className={`w-4 h-4 shrink-0 ${
              isFiltered ? 'text-[#FBF8F3]' : 'text-[#5A738E]'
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
                  ? 'bg-[#FBF8F3]/20 text-[#FBF8F3]'
                  : 'bg-[#FBF8F3] text-[#556577]'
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
          className={`absolute top-full mt-2 z-50 min-w-[230px] w-max max-w-[calc(100vw-2rem)] sm:w-64 max-h-72 overflow-y-auto rounded-2xl border p-1.5 space-y-0.5 shadow-xl ${
            isStore
              ? 'border-[#DFD4C3] bg-[#FBF8F3]'
              : 'border-[#DFD4C3] dark:border-[#324256] bg-[#FBF8F3]/95 dark:bg-[#1E2A38]/95 backdrop-blur-xl'
          } ${align === 'right' ? 'left-0 sm:left-auto sm:right-0' : 'left-0'}`}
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
                    ? 'bg-[#E7EEF6] text-[#233345] font-semibold'
                    : 'text-[#233345] hover:bg-[#F3ECE1]'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 ${
                      selected ? 'opacity-100 text-[#233345]' : 'opacity-0'
                    }`}
                  />
                  <span className="truncate">{opt.name}</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums shrink-0 text-[#556577]">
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
