import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { addAttachment, deleteAttachment } from '../../lib/dataService';
import {
  AD_MONTHS,
  adToBs,
  BS_MONTHS,
  bsToAd,
  formatBsDate,
  getBsMonthDays,
  getHolidayLabel,
  NepalNow,
  pad2,
  WEEKDAYS_SHORT,
} from '../../lib/nepaliCalendar';
import {
  compressImageToDataUrl,
  formatNPR,
  readFileAsDataUrl,
} from '../../lib/utils';
import { Attachment, AttachmentKind, BusinessDataState } from '../../types/business';

export const BillsView: React.FC<{ uid: string; data: BusinessDataState; now: NepalNow }> = ({
  uid,
  data,
  now,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | AttachmentKind>('all');
  const [search, setSearch] = useState('');
  const [uploadKind, setUploadKind] = useState<AttachmentKind>('import_bill');
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [uploading, setUploading] = useState(false);

  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.attachments.filter((a) => {
      if (kindFilter !== 'all' && a.kind !== kindFilter) return false;
      if (q && !`${a.fileName} ${a.refLabel} ${a.dateAd} ${a.dateBs}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.attachments, kindFilter, search]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    setUploading(true);
    try {
      const f = files[0];
      const isImg = f.type.startsWith('image/');
      const dataUrl = isImg
        ? await compressImageToDataUrl(f, 1024, 0.75)
        : await readFileAsDataUrl(f);
      if (dataUrl.length > 740000) {
        alert('File is too large for cloud sync (max ~500 KB after compression).');
        return;
      }
      await addAttachment(uid, {
        kind: uploadKind,
        refId: '',
        refLabel: label.trim() || f.name,
        fileName: f.name,
        mimeType: isImg ? 'image/jpeg' : f.type || 'application/pdf',
        dataUrl,
        dateAd: now.adIso,
        dateBs: now.bsIso,
        amount: Number(amount) || 0,
      });
      setLabel('');
      setAmount('');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Bills & Document Vault
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Store import bills, expense receipts, payment slips, and product images securely across devices.
        </p>
      </div>

      {/* Upload Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
        <select value={uploadKind} onChange={(e) => setUploadKind(e.target.value as AttachmentKind)} className="md:col-span-3 h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs">
          <option value="import_bill">Import Bill</option>
          <option value="sales_bill">Sales Bill</option>
          <option value="expense_receipt">Expense Receipt</option>
          <option value="payment_receipt">Payment Receipt</option>
          <option value="other">Other Document</option>
        </select>
        <input placeholder="Party / Bill label" value={label} onChange={(e) => setLabel(e.target.value)} className="md:col-span-3 h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
        <input type="number" placeholder="Amount (optional)" value={amount} onChange={(e) => setAmount(e.target.value)} className="md:col-span-2 h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs tabular-nums" />
        <div className="md:col-span-4 flex gap-2">
          <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handleUpload(e.target.files)} />
          <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => handleUpload(e.target.files)} />
          <button type="button" disabled={uploading} onClick={() => camRef.current?.click()} className="flex-1 h-10 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5">
            <Camera className="w-4 h-4" />
            Scan
          </button>
          <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="flex-1 h-10 rounded-xl bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5">
            <Upload className="w-4 h-4" />
            {uploading ? 'Saving...' : 'Upload'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="search" placeholder="Search bills..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
          </div>
          <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as 'all' | AttachmentKind)} className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
            <option value="all">All Types</option>
            <option value="import_bill">Import Bills</option>
            <option value="sales_bill">Sales Bills</option>
            <option value="expense_receipt">Expense Receipts</option>
            <option value="payment_receipt">Payment Receipts</option>
            <option value="product">Product Photos</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          No documents uploaded yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {filtered.map((att) => {
            const isPdf = att.mimeType.includes('pdf');
            return (
              <div key={att.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => setPreview(att)}
                  className="aspect-[4/3] bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden"
                >
                  {isPdf ? (
                    <FileText className="w-10 h-10 text-rose-500" />
                  ) : (
                    <img src={att.dataUrl} alt={att.refLabel} className="w-full h-full object-cover" />
                  )}
                </button>
                <div className="p-3 text-xs space-y-1 flex-1 flex flex-col">
                  <p className="font-bold truncate">{att.refLabel}</p>
                  <p className="text-[10px] text-slate-500 truncate">{att.dateBs} BS · {att.kind.replace('_', ' ')}</p>
                  <div className="mt-auto pt-2 flex justify-between items-center">
                    <a href={att.dataUrl} download={att.fileName} className="text-blue-600 inline-flex items-center gap-1 font-semibold">
                      <Download className="w-3.5 h-3.5" />
                      Save
                    </a>
                    <button type="button" onClick={() => window.confirm('Delete document?') && deleteAttachment(uid, att.id)} className="text-rose-500">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="max-w-3xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl overflow-hidden p-3" onClick={(e) => e.stopPropagation()}>
            {preview.mimeType.includes('pdf') ? (
              <iframe src={preview.dataUrl} title={preview.fileName} className="w-[80vw] max-w-2xl h-[75vh] rounded-lg" />
            ) : (
              <img src={preview.dataUrl} alt={preview.refLabel} className="max-h-[80vh] max-w-full rounded-lg object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const CalendarView: React.FC<{ data: BusinessDataState; now: NepalNow }> = ({ data, now }) => {
  const [calMode, setCalMode] = useState<'bs' | 'ad'>('bs');
  const [bsYear, setBsYear] = useState(now.bs.year);
  const [bsMonth, setBsMonth] = useState(now.bs.month);
  const [adYear, setAdYear] = useState(Number(now.adIso.slice(0, 4)));
  const [adMonth, setAdMonth] = useState(Number(now.adIso.slice(5, 7)));
  const [selectedAd, setSelectedAd] = useState(now.adIso);

  // Map every transaction by AD date
  const txByDate = useMemo(() => {
    const map = new Map<string, Array<{ kind: string; title: string; amount: number; color: string }>>();
    const push = (d: string, item: { kind: string; title: string; amount: number; color: string }) => {
      if (!d) return;
      const arr = map.get(d) || [];
      arr.push(item);
      map.set(d, arr);
    };
    data.sales.forEach((s) => push(s.dateAd, { kind: 'Sale', title: `${s.invoiceNumber} · ${s.customerName}`, amount: s.grandTotal, color: 'text-blue-600' }));
    data.imports.forEach((i) => push(i.dateAd, { kind: 'Import', title: `${i.billNumber} · ${i.supplierName}`, amount: i.totalCost, color: 'text-slate-600' }));
    data.payments.forEach((p) => push(p.dateAd, { kind: p.direction === 'in' ? 'Receipt' : 'Payment', title: p.partyName, amount: p.amount, color: p.direction === 'in' ? 'text-emerald-600' : 'text-rose-600' }));
    data.expenses.forEach((e) => push(e.dateAd, { kind: 'Expense', title: e.description, amount: e.amount, color: 'text-rose-600' }));
    return map;
  }, [data]);

  const cells = useMemo(() => {
    if (calMode === 'bs') {
      const totalDays = getBsMonthDays(bsYear, bsMonth);
      const firstAd = bsToAd(bsYear, bsMonth, 1);
      const firstWeekday = new Date(`${firstAd}T00:00:00Z`).getUTCDay();
      const blanks = Array.from({ length: firstWeekday }, () => null);
      const days = Array.from({ length: totalDays }, (_, i) => {
        const d = i + 1;
        const adIso = bsToAd(bsYear, bsMonth, d);
        const bsIso = `${bsYear}-${pad2(bsMonth)}-${pad2(d)}`;
        return { main: d, sub: Number(adIso.slice(8)), adIso, bsIso, holiday: getHolidayLabel(adIso, bsIso) };
      });
      return [...blanks, ...days];
    } else {
      const totalDays = new Date(Date.UTC(adYear, adMonth, 0)).getUTCDate();
      const firstWeekday = new Date(Date.UTC(adYear, adMonth - 1, 1)).getUTCDay();
      const blanks = Array.from({ length: firstWeekday }, () => null);
      const days = Array.from({ length: totalDays }, (_, i) => {
        const d = i + 1;
        const adIso = `${adYear}-${pad2(adMonth)}-${pad2(d)}`;
        const bs = adToBs(adIso);
        const bsIso = formatBsDate(bs);
        return { main: d, sub: bs.day, adIso, bsIso, holiday: getHolidayLabel(adIso, bsIso) };
      });
      return [...blanks, ...days];
    }
  }, [calMode, bsYear, bsMonth, adYear, adMonth]);

  const prevMonth = () => {
    if (calMode === 'bs') {
      if (bsMonth === 1) { setBsMonth(12); setBsYear((y) => y - 1); } else setBsMonth((m) => m - 1);
    } else {
      if (adMonth === 1) { setAdMonth(12); setAdYear((y) => y - 1); } else setAdMonth((m) => m - 1);
    }
  };
  const nextMonth = () => {
    if (calMode === 'bs') {
      if (bsMonth === 12) { setBsMonth(1); setBsYear((y) => y + 1); } else setBsMonth((m) => m + 1);
    } else {
      if (adMonth === 12) { setAdMonth(1); setAdYear((y) => y + 1); } else setAdMonth((m) => m + 1);
    }
  };

  const selectedEvents = txByDate.get(selectedAd) || [];
  const selectedBs = formatBsDate(adToBs(selectedAd));
  const selectedHoliday = getHolidayLabel(selectedAd, selectedBs);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Dual AD & BS Calendar
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Today in Nepal (NST): <strong>{now.bsDisplay}</strong> · {now.adDisplay}
          </p>
        </div>
        <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          <button type="button" onClick={() => setCalMode('bs')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${calMode === 'bs' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600'}`}>BS (Nepali)</button>
          <button type="button" onClick={() => setCalMode('ad')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${calMode === 'ad' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600'}`}>AD (English)</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-4">
            <button type="button" onClick={prevMonth} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><ChevronLeft className="w-5 h-5" /></button>
            <h2 className="text-base font-bold">
              {calMode === 'bs' ? `${BS_MONTHS[bsMonth - 1]} ${bsYear} BS` : `${AD_MONTHS[adMonth - 1]} ${adYear} AD`}
            </h2>
            <button type="button" onClick={nextMonth} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><ChevronRight className="w-5 h-5" /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 mb-2">
            {WEEKDAYS_SHORT.map((w) => <div key={w} className={w === 'Sat' ? 'text-rose-500' : ''}>{w}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell) return <div key={`b-${idx}`} className="h-14" />;
              const count = txByDate.get(cell.adIso)?.length || 0;
              const isToday = cell.adIso === now.adIso;
              const isSelected = cell.adIso === selectedAd;
              return (
                <button
                  key={cell.adIso}
                  type="button"
                  onClick={() => setSelectedAd(cell.adIso)}
                  className={`h-14 p-1.5 rounded-xl border text-left flex flex-col justify-between transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50'
                      : isToday
                      ? 'border-blue-300 dark:border-blue-800 bg-slate-50 dark:bg-slate-800/60'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <span className={`text-xs font-bold tabular-nums ${cell.holiday ? 'text-rose-600' : 'text-slate-900 dark:text-white'}`}>{cell.main}</span>
                    <span className="text-[9px] text-slate-400 tabular-nums">{cell.sub}</span>
                  </div>
                  {count > 0 && (
                    <span className="text-[9px] font-semibold text-blue-700 dark:text-blue-400 truncate">
                      {count} txn
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div>
            <p className="text-xs text-slate-500">Selected Date</p>
            <p className="text-base font-bold mt-0.5 tabular-nums">{selectedBs} BS</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">{selectedAd} AD</p>
          </div>
          {selectedHoliday && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-700 dark:text-rose-300">
              Holiday: {selectedHoliday}
            </div>
          )}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {selectedEvents.length === 0 ? (
              <p className="py-6 text-xs text-slate-500 text-center">No business transactions on this date.</p>
            ) : (
              selectedEvents.map((ev, i) => (
                <div key={i} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className={`font-bold ${ev.color}`}>{ev.kind}</p>
                    <p className="text-slate-600 dark:text-slate-300 truncate">{ev.title}</p>
                  </div>
                  <span className="font-mono font-bold tabular-nums shrink-0">{formatNPR(ev.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
