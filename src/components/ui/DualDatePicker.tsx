import React, { useState } from 'react';
import {
  adToBs,
  BS_MONTHS,
  bsToAd,
  formatBsDate,
  getBsMonthDays,
} from '../../lib/nepaliCalendar';

interface DualDatePickerProps {
  label?: string;
  dateAd: string;
  dateBs: string;
  onChange: (ad: string, bs: string) => void;
}

export const DualDatePicker: React.FC<DualDatePickerProps> = ({
  label = 'Transaction Date',
  dateAd,
  dateBs,
  onChange,
}) => {
  const [mode, setMode] = useState<'ad' | 'bs'>('ad');
  const [bsY, bsM, bsD] = dateBs.split('-').map(Number);

  const handleAdChange = (val: string) => {
    if (!val) return;
    const bs = adToBs(val);
    onChange(val, formatBsDate(bs));
  };

  const handleBsPart = (ny: number, nm: number, nd: number) => {
    const maxD = getBsMonthDays(ny, nm);
    const clampedD = Math.min(Math.max(1, nd), maxD);
    const newBs = `${ny}-${String(nm).padStart(2, '0')}-${String(clampedD).padStart(2, '0')}`;
    const newAd = bsToAd(ny, nm, clampedD);
    onChange(newAd, newBs);
  };

  const daysInMonth = getBsMonthDays(bsY || 2083, bsM || 1);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setMode('ad')}
            className={`px-2 py-0.5 rounded-md transition-colors whitespace-nowrap ${
              mode === 'ad'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            AD
          </button>
          <button
            type="button"
            onClick={() => setMode('bs')}
            className={`px-2 py-0.5 rounded-md transition-colors whitespace-nowrap ${
              mode === 'bs'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            BS
          </button>
        </div>
      </div>

      {mode === 'ad' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="date"
            value={dateAd}
            onChange={(e) => handleAdChange(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          <div className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>BS Date</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {dateBs}
            </span>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <select
            value={bsY || 2083}
            onChange={(e) => handleBsPart(Number(e.target.value), bsM || 1, bsD || 1)}
            className="h-10 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
          >
            {Array.from({ length: 26 }, (_, i) => 2070 + i).map((yr) => (
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>
          <select
            value={bsM || 1}
            onChange={(e) => handleBsPart(bsY || 2083, Number(e.target.value), bsD || 1)}
            className="h-10 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          >
            {BS_MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
          <select
            value={bsD || 1}
            onChange={(e) => handleBsPart(bsY || 2083, bsM || 1, Number(e.target.value))}
            className="h-10 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
          >
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <div className="col-span-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Equivalent AD Date: <strong className="text-slate-800 dark:text-slate-200">{dateAd}</strong>
          </div>
        </div>
      )}
    </div>
  );
};
