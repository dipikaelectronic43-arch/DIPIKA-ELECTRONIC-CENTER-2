import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Party, SalesInvoice } from '../types/business';
import { amountInWordsNPR, PartyLedgerEntry } from './accounting';
import { formatNPR } from './utils';

export function buildSalesInvoicePdf(invoice: SalesInvoice): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const biz = invoice.businessSnapshot;
  const pageW = doc.internal.pageSize.getWidth();
  const isVat = invoice.taxMode === 'vat';

  // Header accent bar
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, pageW, 4, 'F');

  let y = 16;

  // Business Logo if provided
  let textX = 14;
  if (biz.logoDataUrl && biz.logoDataUrl.startsWith('data:image')) {
    try {
      const fmt = biz.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(biz.logoDataUrl, fmt, 14, 10, 20, 20);
      textX = 38;
    } catch {
      textX = 14;
    }
  }

  // Business Header
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(biz.businessName || 'Dipika Electronic Center', textX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  y += 5.5;
  if (biz.address) {
    doc.text(biz.address, textX, y);
    y += 4.5;
  }
  const contactParts: string[] = [];
  if (biz.phone) contactParts.push(`Tel: ${biz.phone}`);
  if (biz.email) contactParts.push(`Email: ${biz.email}`);
  if (contactParts.length > 0) {
    doc.text(contactParts.join('  |  '), textX, y);
    y += 4.5;
  }
  if (isVat && biz.vatNumber) {
    doc.setFont('helvetica', 'bold');
    doc.text(`VAT Reg. No.: ${biz.vatNumber}`, textX, y);
  } else if (biz.panNumber) {
    doc.setFont('helvetica', 'bold');
    doc.text(`PAN No.: ${biz.panNumber}`, textX, y);
  }

  // Document Type Label (Strict: never label a PAN invoice as a VAT invoice)
  doc.setTextColor(29, 78, 216);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(isVat ? 'TAX INVOICE (VAT)' : 'SALES BILL / PAN INVOICE', pageW - 14, 16, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Invoice No: ${invoice.invoiceNumber}`, pageW - 14, 23, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Date (BS): ${invoice.dateBs}`, pageW - 14, 28, { align: 'right' });
  doc.text(`Date (AD): ${invoice.dateAd}`, pageW - 14, 33, { align: 'right' });
  if (invoice.revisionCount > 0) {
    doc.text(`Revision #${invoice.revisionCount}`, pageW - 14, 38, { align: 'right' });
  }

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(14, 42, pageW - 14, 42);

  // Customer Details Box
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 46, pageW - 28, 23, 2, 2, 'F');
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('BILL TO (CUSTOMER DETAILS)', 18, 52);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.text(invoice.customerName, 18, 58);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  const custMeta: string[] = [];
  if (invoice.customerPhone) custMeta.push(`Phone: ${invoice.customerPhone}`);
  if (invoice.customerAddress) custMeta.push(invoice.customerAddress);
  if (invoice.customerPan) custMeta.push(`PAN: ${invoice.customerPan}`);
  doc.text(custMeta.join('  ·  ') || 'Walk-in / Direct Customer', 18, 63.5);

  // Payment Status right side of box
  const statusLabel =
    invoice.status === 'paid' ? 'PAID' : invoice.status === 'partial' ? 'PARTIAL PAID' : 'UNPAID / DUE';
  if (invoice.status === 'paid') doc.setTextColor(5, 150, 105);
  else if (invoice.status === 'partial') doc.setTextColor(217, 119, 6);
  else doc.setTextColor(220, 38, 38);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(statusLabel, pageW - 18, 56, { align: 'right' });
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(`Method: ${invoice.paymentMethod}`, pageW - 18, 62, { align: 'right' });
  if (invoice.dueDateAd && invoice.dueAmount > 0) {
    doc.text(`Due Date: ${invoice.dueDateAd}`, pageW - 18, 66.5, { align: 'right' });
  }

  // Line Items Table
  const tableRows = invoice.items.map((it, idx) => [
    String(idx + 1),
    it.sku ? `${it.productName}\nSKU: ${it.sku}` : it.productName,
    `${it.quantity} ${it.unit}`,
    formatNPR(it.rate, true),
    it.discount > 0 ? formatNPR(it.discount, true) : '-',
    formatNPR(it.lineTotal, true),
  ]);

  autoTable(doc, {
    startY: 74,
    head: [['S.N.', 'Product / Description', 'Qty', 'Rate (NPR)', 'Discount', 'Amount (NPR)']],
    body: tableRows,
    theme: 'grid',
    headStyles: {
      fillColor: [29, 78, 216],
      textColor: 255,
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'left',
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 74 },
      2: { cellWidth: 22, halign: 'center' },
      3: { cellWidth: 26, halign: 'right' },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 140;

  // Totals Summary Right Side
  let ty = finalY + 8;
  const labelX = pageW - 78;
  const valX = pageW - 14;

  const drawTotalRow = (label: string, value: string, bold = false, color?: [number, number, number]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 8.8);
    if (color) doc.setTextColor(...color);
    else doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    doc.text(label, labelX, ty);
    doc.text(value, valX, ty, { align: 'right' });
    ty += bold ? 6.5 : 5.2;
  };

  drawTotalRow('Subtotal', formatNPR(invoice.subtotal, true));
  if (invoice.discount > 0) drawTotalRow('Discount', `- ${formatNPR(invoice.discount, true)}`);
  if (invoice.additionalCharges > 0) drawTotalRow('Additional Charges', formatNPR(invoice.additionalCharges, true));
  if (isVat && invoice.taxAmount > 0) {
    drawTotalRow(`VAT (${invoice.taxRate}%)`, formatNPR(invoice.taxAmount, true));
  }
  doc.setDrawColor(203, 213, 225);
  doc.line(labelX, ty - 2, valX, ty - 2);
  ty += 2;
  drawTotalRow('Grand Total', formatNPR(invoice.grandTotal, true), true, [29, 78, 216]);
  drawTotalRow('Amount Paid', formatNPR(invoice.paidAmount, true), false, [5, 150, 105]);
  drawTotalRow(
    'Remaining Due',
    formatNPR(invoice.dueAmount, true),
    true,
    invoice.dueAmount > 0 ? [220, 38, 38] : [5, 150, 105]
  );

  // Amount in Words (Left side)
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('AMOUNT IN WORDS (NPR)', 14, finalY + 10);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'italic');
  const wordsLines = doc.splitTextToSize(amountInWordsNPR(invoice.grandTotal), 100);
  doc.text(wordsLines, 14, finalY + 15.5);

  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('REMARKS / NOTES', 14, finalY + 29);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(doc.splitTextToSize(invoice.notes, 100), 14, finalY + 34);
  }

  // Footer signatures
  const footerY = Math.max(ty + 24, 255);
  doc.setDrawColor(203, 213, 225);
  doc.line(14, footerY, 70, footerY);
  doc.line(pageW - 70, footerY, pageW - 14, footerY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Customer Signature', 42, footerY + 4.5, { align: 'center' });
  doc.text(`For ${biz.businessName}`, pageW - 42, footerY + 4.5, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated by Dipika Electronic Center · Currency: NPR · Thank you for your business.`,
    pageW / 2,
    285,
    { align: 'center' }
  );

  return doc;
}

export function downloadSalesInvoicePdf(invoice: SalesInvoice): void {
  const pdf = buildSalesInvoicePdf(invoice);
  pdf.save(`${invoice.invoiceNumber}.pdf`);
}

export function buildSalesInvoicePdfFile(invoice: SalesInvoice): File {
  const pdf = buildSalesInvoicePdf(invoice);
  const blob = pdf.output('blob');
  return new File([blob], `${invoice.invoiceNumber}.pdf`, { type: 'application/pdf' });
}

export async function shareInvoicePdfNative(invoice: SalesInvoice): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    const file = buildSalesInvoicePdfFile(invoice);
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
      await nav.share({
        title: `Invoice ${invoice.invoiceNumber} — ${invoice.businessSnapshot.businessName}`,
        text: `Sales Bill ${invoice.invoiceNumber} for ${invoice.customerName}. Grand Total: ${formatNPR(invoice.grandTotal, true)}. Due: ${formatNPR(invoice.dueAmount, true)}.`,
        files: [file],
      });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
  }
  downloadSalesInvoicePdf(invoice);
  return 'downloaded';
}

export function buildPartyStatementPdf(
  businessName: string,
  party: Party,
  entries: PartyLedgerEntry[],
  summaryLabel: string
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, pageW, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(businessName, 14, 16);
  doc.setFontSize(11);
  doc.setTextColor(29, 78, 216);
  doc.text('PARTY ACCOUNT STATEMENT', pageW - 14, 16, { align: 'right' });

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Party: ${party.name} (${party.roles.join(', ')})`, 14, 24);
  doc.text(`Phone: ${party.phone || '-'}  |  PAN: ${party.panNumber || '-'}  |  Address: ${party.address || '-'}`, 14, 29);
  doc.setFont('helvetica', 'bold');
  doc.text(summaryLabel, 14, 35);

  autoTable(doc, {
    startY: 41,
    head: [['Date (AD)', 'Date (BS)', 'Ref No.', 'Particulars', 'Debit', 'Credit', 'Balance']],
    body: entries.map((e) => [
      e.dateAd === '0000-01-01' ? 'Opening' : e.dateAd,
      e.dateBs,
      e.refNumber,
      e.particulars,
      e.debit > 0 ? `${formatNPR(e.debit)} Dr` : '-',
      e.credit > 0 ? `${formatNPR(e.credit)} Cr` : '-',
      Math.abs(e.runningBalance) < 0.01
        ? 'Settled'
        : `${formatNPR(Math.abs(e.runningBalance))} ${e.runningBalance > 0 ? 'Dr' : 'Cr'}`,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 216], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2.5 },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const text = String(hookData.cell.raw ?? '');
      if (text.endsWith(' Dr')) {
        hookData.cell.styles.textColor = [4, 120, 87];
      } else if (text.endsWith(' Cr')) {
        hookData.cell.styles.textColor = [190, 18, 60];
      }
    },
  });

  doc.save(`Statement_${party.name.replace(/\s+/g, '_')}.pdf`);
}

export function exportReportPdf(
  businessName: string,
  title: string,
  subtitle: string,
  columns: string[],
  rows: (string | number)[][]
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: columns.length > 6 ? 'landscape' : 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, pageW, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(businessName, 14, 15);
  doc.setFontSize(11);
  doc.setTextColor(29, 78, 216);
  doc.text(title, pageW - 14, 15, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, 21);

  autoTable(doc, {
    startY: 26,
    head: [columns],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 216], fontSize: 8 },
    styles: { fontSize: 7.8, cellPadding: 2.5 },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const text = String(hookData.cell.raw ?? '');
      if (text.endsWith(' Dr')) {
        hookData.cell.styles.textColor = [4, 120, 87];
        hookData.cell.styles.fontStyle = 'bold';
      } else if (text.endsWith(' Cr')) {
        hookData.cell.styles.textColor = [190, 18, 60];
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  doc.save(`${title.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`);
}
