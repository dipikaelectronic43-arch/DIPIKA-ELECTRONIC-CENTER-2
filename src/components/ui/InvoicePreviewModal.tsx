import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Mail,
  MessageCircle,
  Phone,
  Printer,
  Share2,
} from 'lucide-react';
import { Party, SalesInvoice, WhatsAppLinkConfig } from '../../types/business';
import { amountInWordsNPR } from '../../lib/accounting';
import { buildWhatsAppUrl, formatWhatsAppTemplate, resolveWhatsAppConfig } from '../../lib/contacts';
import { downloadSalesInvoicePdf, shareInvoicePdfNative } from '../../lib/pdfGenerator';
import { formatNPR } from '../../lib/utils';
import { ContactPhoneInput } from './ContactPhoneInput';
import { Modal } from './Modal';

interface InvoicePreviewModalProps {
  invoice: SalesInvoice | null;
  parties?: Party[];
  whatsappConfig?: WhatsAppLinkConfig;
  onClose: () => void;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  invoice,
  parties = [],
  whatsappConfig,
  onClose,
}) => {
  const [phoneOverride, setPhoneOverride] = useState('');
  const [emailOverride, setEmailOverride] = useState('');
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  if (!invoice) return null;

  const isVat = invoice.taxMode === 'vat';
  const biz = invoice.businessSnapshot;
  const activePhone = (phoneOverride || invoice.customerPhone || '').replace(/[^\d+]/g, '');
  const activeEmail = emailOverride || invoice.customerEmail || '';

  const shareSummaryText = [
    `${biz.businessName}`,
    `${isVat ? 'VAT Tax Invoice' : 'Sales Bill'}: ${invoice.invoiceNumber}`,
    `Date: ${invoice.dateBs} BS (${invoice.dateAd} AD)`,
    `Customer: ${invoice.customerName}`,
    `Grand Total: ${formatNPR(invoice.grandTotal, true)}`,
    `Paid: ${formatNPR(invoice.paidAmount, true)}`,
    `Balance Due: ${formatNPR(invoice.dueAmount, true)}`,
    `Status: ${invoice.status.toUpperCase()}`,
  ].join('\n');

  const handleDownload = () => {
    downloadSalesInvoicePdf(invoice);
    setShareNotice(`Downloaded ${invoice.invoiceNumber}.pdf to your device.`);
  };

  const handleNativeShare = async () => {
    const result = await shareInvoicePdfNative(invoice);
    if (result === 'shared') {
      setShareNotice('Sharing initiated via device share menu with actual PDF attached.');
    } else if (result === 'downloaded') {
      setShareNotice('Direct file sharing is not supported in this browser — PDF downloaded instead so you can attach it.');
    }
  };

  const handleWhatsApp = () => {
    downloadSalesInvoicePdf(invoice);
    const waCfg = resolveWhatsAppConfig(whatsappConfig, biz.businessName);
    const msg = formatWhatsAppTemplate(waCfg.templates.saleInvoice, {
      business: biz.businessName,
      party: invoice.customerName,
      label: isVat ? 'VAT Tax Invoice' : 'Sales Bill',
      number: invoice.invoiceNumber,
      date: `${invoice.dateBs} BS (${invoice.dateAd} AD)`,
      total: formatNPR(invoice.grandTotal, true),
      paid: formatNPR(invoice.paidAmount, true),
      due: formatNPR(invoice.dueAmount, true),
      signature: waCfg.signature,
    });
    const url =
      buildWhatsAppUrl(activePhone, msg, waCfg) ||
      `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setShareNotice(
      'WhatsApp sharing initiated with your linked template and PDF downloaded — attach the downloaded PDF inside WhatsApp to complete delivery.'
    );
  };

  const handleEmail = () => {
    downloadSalesInvoicePdf(invoice);
    const subject = encodeURIComponent(`Invoice ${invoice.invoiceNumber} — ${biz.businessName}`);
    const body = encodeURIComponent(`${shareSummaryText}\n\nPlease find the PDF invoice attached.`);
    window.location.href = `mailto:${encodeURIComponent(activeEmail)}?subject=${subject}&body=${body}`;
    setShareNotice('Email client sharing initiated and PDF downloaded — attach the PDF before sending.');
  };

  const handleSms = () => {
    downloadSalesInvoicePdf(invoice);
    const url = `sms:${encodeURIComponent(activePhone)}?body=${encodeURIComponent(shareSummaryText)}`;
    window.location.href = url;
    setShareNotice('SMS / Phone sharing initiated. Delivery cannot be confirmed automatically.');
  };

  const handleMessenger = async () => {
    const result = await shareInvoicePdfNative(invoice);
    if (result === 'shared') {
      setShareNotice('Share menu opened — select Facebook Messenger to share the attached PDF.');
    } else {
      window.open('https://www.messenger.com/', '_blank', 'noopener,noreferrer');
      setShareNotice('Messenger opened and PDF downloaded — please attach the PDF manually.');
    }
  };

  return (
    <Modal
      open={!!invoice}
      onClose={onClose}
      title={`${isVat ? 'VAT Tax Invoice' : 'Sales Bill'} — ${invoice.invoiceNumber}`}
      subtitle={`${invoice.customerName} · ${invoice.dateBs} BS (${invoice.dateAd} AD)`}
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share PDF
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      }
    >
      {/* Direct Sharing Strip */}
      <div className="mb-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Share bill directly with customer
          </span>
          <span className="text-[11px] text-slate-500">
            Honest status: delivery is confirmed in the target app
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <ContactPhoneInput
            value={phoneOverride}
            onChange={setPhoneOverride}
            parties={parties}
            placeholder={invoice.customerPhone || 'Customer phone (e.g. 98XXXXXXXX)'}
            inputClassName="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            onSelectContact={(c) => {
              if (!emailOverride && c.email) setEmailOverride(c.email);
            }}
          />
          <input
            type="email"
            placeholder={invoice.customerEmail || 'Customer email address'}
            value={emailOverride}
            onChange={(e) => setEmailOverride(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleWhatsApp}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </button>
          <button
            type="button"
            onClick={handleEmail}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-900"
          >
            <Mail className="w-3.5 h-3.5" />
            Email
          </button>
          <button
            type="button"
            onClick={handleMessenger}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Share2 className="w-3.5 h-3.5" />
            Messenger
          </button>
          <button
            type="button"
            onClick={handleSms}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Phone className="w-3.5 h-3.5" />
            SMS / Phone
          </button>
        </div>
        {shareNotice && (
          <div className="flex items-start gap-2 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 rounded-xl p-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{shareNotice}</span>
          </div>
        )}
      </div>

      {/* Printable Invoice Sheet Preview */}
      <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-3">
            {biz.logoDataUrl && (
              <img src={biz.logoDataUrl} alt={biz.businessName} className="w-12 h-12 rounded-lg object-contain border border-slate-200" />
            )}
            <div>
              <h2 className="text-xl font-bold text-slate-900">{biz.businessName}</h2>
              {biz.address && <p className="text-xs text-slate-600">{biz.address}</p>}
              <p className="text-xs text-slate-600">
                {[biz.phone && `Tel: ${biz.phone}`, biz.email].filter(Boolean).join(' · ')}
              </p>
              <p className="text-xs font-semibold text-slate-800 mt-0.5">
                {isVat && biz.vatNumber
                  ? `VAT Reg. No.: ${biz.vatNumber}`
                  : biz.panNumber
                  ? `PAN No.: ${biz.panNumber}`
                  : 'PAN Registration Pending'}
              </p>
            </div>
          </div>
          <div className="sm:text-right">
            <p className="text-sm font-bold text-blue-700">
              {isVat ? 'TAX INVOICE (VAT)' : 'SALES BILL / PAN INVOICE'}
            </p>
            <p className="text-xs font-mono font-semibold text-slate-900 mt-1">{invoice.invoiceNumber}</p>
            <p className="text-xs text-slate-600 tabular-nums">BS: {invoice.dateBs}</p>
            <p className="text-xs text-slate-600 tabular-nums">AD: {invoice.dateAd}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-3.5 border border-slate-200">
          <div>
            <p className="font-semibold text-slate-500">Customer</p>
            <p className="font-bold text-slate-900 text-sm mt-0.5">{invoice.customerName}</p>
            {invoice.customerPhone && <p className="text-slate-600">{invoice.customerPhone}</p>}
            {invoice.customerAddress && <p className="text-slate-600">{invoice.customerAddress}</p>}
            {invoice.customerPan && <p className="text-slate-600">PAN: {invoice.customerPan}</p>}
          </div>
          <div className="sm:text-right">
            <p className="font-semibold text-slate-500">Payment Status</p>
            <p className={`text-sm font-bold mt-0.5 ${
              invoice.status === 'paid' ? 'text-emerald-700' : invoice.status === 'partial' ? 'text-amber-700' : 'text-rose-700'
            }`}>
              {invoice.status === 'paid' ? 'Paid in Full' : invoice.status === 'partial' ? 'Partially Paid' : 'Unpaid / Due'}
            </p>
            <p className="text-slate-600">Method: {invoice.paymentMethod}</p>
            {invoice.dueDateAd && invoice.dueAmount > 0 && (
              <p className="text-slate-600 tabular-nums">Due Date: {invoice.dueDateAd}</p>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 text-left text-slate-600">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 px-2">Product</th>
                <th className="py-2 px-2 text-center">Qty</th>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-2 text-right">Disc.</th>
                <th className="py-2 pl-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((it, idx) => (
                <tr key={`${it.productId}-${idx}`}>
                  <td className="py-2 pr-2 tabular-nums text-slate-500">{idx + 1}</td>
                  <td className="py-2 px-2">
                    <div className="font-semibold text-slate-900">{it.productName}</div>
                    {it.sku && <div className="text-[11px] text-slate-500 font-mono">{it.sku}</div>}
                  </td>
                  <td className="py-2 px-2 text-center tabular-nums">{it.quantity} {it.unit}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatNPR(it.rate, true)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{it.discount > 0 ? formatNPR(it.discount, true) : '-'}</td>
                  <td className="py-2 pl-2 text-right font-semibold tabular-nums">{formatNPR(it.lineTotal, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
          <div className="text-xs space-y-2">
            <div>
              <p className="font-semibold text-slate-500">Amount in Words</p>
              <p className="italic text-slate-800 mt-0.5">{amountInWordsNPR(invoice.grandTotal)}</p>
            </div>
            {invoice.notes && (
              <div>
                <p className="font-semibold text-slate-500">Remarks</p>
                <p className="text-slate-700 mt-0.5">{invoice.notes}</p>
              </div>
            )}
          </div>
          <div className="text-xs space-y-1.5 tabular-nums">
            <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span>{formatNPR(invoice.subtotal, true)}</span></div>
            {invoice.discount > 0 && <div className="flex justify-between"><span className="text-slate-600">Discount</span><span>- {formatNPR(invoice.discount, true)}</span></div>}
            {invoice.additionalCharges > 0 && <div className="flex justify-between"><span className="text-slate-600">Additional Charges</span><span>{formatNPR(invoice.additionalCharges, true)}</span></div>}
            {isVat && invoice.taxAmount > 0 && <div className="flex justify-between"><span className="text-slate-600">VAT ({invoice.taxRate}%)</span><span>{formatNPR(invoice.taxAmount, true)}</span></div>}
            <div className="flex justify-between text-sm font-bold text-blue-700 pt-1.5 border-t border-slate-200">
              <span>Grand Total</span>
              <span>{formatNPR(invoice.grandTotal, true)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Amount Paid</span>
              <span>{formatNPR(invoice.paidAmount, true)}</span>
            </div>
            <div className={`flex justify-between font-bold ${invoice.dueAmount > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
              <span>Remaining Due</span>
              <span>{formatNPR(invoice.dueAmount, true)}</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
