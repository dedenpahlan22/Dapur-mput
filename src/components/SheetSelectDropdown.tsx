import React, { useState } from 'react';
import { Calendar, Check, ChevronDown } from 'lucide-react';
import type { Sheet } from '../types/mputpos';

interface SheetSelectDropdownProps {
  sheets: Sheet[];
  selectedSheetId: string;
  onSelectSheet: (sheetId: string) => void;
  allowAll?: boolean;
  allLabel?: string;
  variant?: 'dark' | 'light';
  countBySheet?: Record<string, number>;
  totalAllCount?: number;
  countSuffix?: string;
}

export const SheetSelectDropdown: React.FC<SheetSelectDropdownProps> = ({
  sheets,
  selectedSheetId,
  onSelectSheet,
  allowAll = false,
  allLabel = 'Semua Sheet',
  variant = 'light',
  countBySheet,
  totalAllCount,
  countSuffix = '',
}) => {
  const [open, setOpen] = useState(false);

  const isAll = allowAll && selectedSheetId === 'ALL';
  const activeSheet =
    sheets.find((s) => s.id === selectedSheetId) || sheets[0] || null;
  const isNewestActive =
    !isAll && activeSheet && sheets[0]?.id === activeSheet.id;

  const triggerLabel = isAll
    ? allLabel
    : activeSheet?.name || 'Pilih Sheet';

  return (
    <div className="relative inline-block max-w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors max-w-full min-h-[36px] ${
          variant === 'dark'
            ? 'bg-slate-900 text-white hover:bg-slate-800'
            : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 shadow-2xs'
        }`}
      >
        <Calendar
          className={`h-3.5 w-3.5 shrink-0 ${
            variant === 'dark' ? 'text-orange-400' : 'text-orange-600'
          }`}
        />
        <span className="truncate">{triggerLabel}</span>
        {isNewestActive && sheets.length > 1 && (
          <span
            className={`hidden sm:inline-block rounded-md px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
              variant === 'dark'
                ? 'bg-white/15 text-orange-200'
                : 'bg-orange-50 text-orange-700'
            }`}
          >
            Terbaru
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          } ${variant === 'dark' ? 'text-slate-300' : 'text-slate-400'}`}
        />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            role="listbox"
            className="absolute left-0 top-full z-50 mt-1.5 w-64 max-w-[85vw] rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl max-h-72 overflow-y-auto"
          >
            <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Pilih Sheet (Terbaru di Atas)
            </div>

            {allowAll && (
              <button
                type="button"
                role="option"
                aria-selected={isAll}
                onClick={() => {
                  onSelectSheet('ALL');
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                  isAll
                    ? 'bg-orange-50 text-orange-700'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">{allLabel}</p>
                  {typeof totalAllCount === 'number' && (
                    <p className="text-[11px] text-slate-400">
                      {totalAllCount} {countSuffix || 'item'}
                    </p>
                  )}
                </div>
                {isAll && <Check className="h-4 w-4 shrink-0 text-orange-600" />}
              </button>
            )}

            {sheets.map((sheet, index) => {
              const selected = !isAll && sheet.id === activeSheet?.id;
              const itemCount = countBySheet ? countBySheet[sheet.id] ?? 0 : null;
              return (
                <button
                  key={sheet.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onSelectSheet(sheet.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    selected
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold truncate">{sheet.name}</span>
                      {index === 0 && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                            selected
                              ? 'bg-orange-500 text-white'
                              : 'bg-orange-50 text-orange-700'
                          }`}
                        >
                          Terbaru
                        </span>
                      )}
                    </div>
                    {(sheet.dateLabel || itemCount !== null) && (
                      <p
                        className={`text-[11px] truncate ${
                          selected ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        {[
                          sheet.dateLabel,
                          itemCount !== null
                            ? `${itemCount}${countSuffix ? ` ${countSuffix}` : ''}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                  {selected && (
                    <Check className="h-4 w-4 shrink-0 text-orange-400" />
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
