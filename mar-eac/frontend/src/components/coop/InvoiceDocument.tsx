import React, { useMemo, useRef } from 'react';
import { X, Printer } from 'lucide-react';

// Invoice / quote / delivery note printed on the cooperative's letterhead
// (wave header with logo and name, wave footer with address, phones, email and legal identifiers).

export interface PrintableInvoice {
  type: string; number: string; status: string; date: string; dueDate?: string | null;
  clientName: string; clientPhone?: string | null; clientAddress?: string | null; notes?: string | null;
  totalAmount: number;
  items: { description: string; quantity: number; unitPrice: number; subtotal: number; product?: { unit?: string } | null }[];
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
const money = (n: number) => (Number(n) || 0).toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR') : '');

const TITLES: Record<string, [string, string]> = {
  FACTURE: ['FACTURE', 'فاتورة'],
  DEVIS: ['DEVIS', 'عرض أثمان'],
  BL: ['BON DE LIVRAISON', 'وصل التسليم'],
};

const WAVE_TOP = `<svg class="wave" viewBox="0 0 800 70" preserveAspectRatio="none"><path d="M0 0H800V18C640 40 520 8 360 22 220 34 110 52 0 70Z" fill="#0b2a55"/><path d="M0 70C110 52 220 34 360 22 520 8 640 40 800 18V30C650 52 520 22 380 34 230 46 120 62 0 78Z" fill="#1565c0"/><path d="M0 78C120 62 230 46 380 34 520 22 650 52 800 30V36C660 60 520 32 390 42 240 54 130 68 0 84Z" fill="#bbdefb"/></svg>`;
const WAVE_BOTTOM = `<svg class="wave" viewBox="0 0 800 70" preserveAspectRatio="none"><path d="M0 70H800V20C680 4 560 30 420 40 260 52 120 36 0 52Z" fill="#0b2a55"/><path d="M0 52C120 36 260 52 420 40 560 30 680 4 800 20V12C680 -2 560 22 420 32 260 44 120 28 0 44Z" fill="#1565c0"/><path d="M0 44C120 28 260 44 420 32 560 22 680 -2 800 12V6C680 -8 560 16 420 26 260 38 120 22 0 38Z" fill="#bbdefb"/></svg>`;

export function buildInvoiceHtml(inv: PrintableInvoice, org: any): string {
  const [titleFr, titleAr] = TITLES[inv.type] || TITLES.FACTURE;
  const initials = String(org?.name || 'C').split(/\s+/).filter(Boolean).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase();
  const logo = org?.logo
    ? `<img class="logo" src="${esc(org.logo)}" alt=""/>`
    : `<div class="logo initials">${esc(initials)}</div>`;
  const tagline = [org?.nameAr, org?.city, org?.cityAr].filter(Boolean).map((x: string) => `<bdi>${esc(x)}</bdi>`).join(' · ');
  const address = [org?.address, org?.city].filter(Boolean).join(', ');
  const legal = [
    org?.ice && `ICE : ${org.ice}`,
    org?.identifiantFiscal && `IF : ${org.identifiantFiscal}`,
    org?.registreCommerce && `RC : ${org.registreCommerce}`,
    org?.tribunalRegNumber && `N° registre coop. : ${org.tribunalRegNumber}`,
  ].filter(Boolean).map(esc).join(' &nbsp;|&nbsp; ');
  const bank = org?.bankRib ? `${esc(org.bankName || 'Banque')} — RIB : ${esc(org.bankRib)}` : '';
  const rows = inv.items.map((it, i) => `
    <tr><td class="c">${i + 1}</td><td>${esc(it.description)}</td><td class="c">${esc(it.quantity)}${it.product?.unit ? ' ' + esc(it.product.unit) : ''}</td>
    <td class="r">${money(it.unitPrice)}</td><td class="r">${money(it.subtotal ?? it.quantity * it.unitPrice)}</td></tr>`).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(titleFr)} ${esc(inv.number)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #e5e7eb; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #1f2937; }
  .page { width: 210mm; min-height: 297mm; margin: 12px auto; background: #fff; position: relative; display: flex; flex-direction: column; box-shadow: 0 4px 18px rgba(0,0,0,.15); }
  .wave { display: block; width: 100%; height: 26mm; }
  header { display: flex; align-items: center; gap: 18px; padding: 0 16mm; margin-top: -6mm; }
  .logo { width: 30mm; height: 30mm; border-radius: 50%; object-fit: contain; border: 2px solid #1565c0; padding: 2mm; background: #fff; }
  .initials { display: flex; align-items: center; justify-content: center; font-size: 26px; font-weight: 800; color: #0b2a55; }
  .org h1 { margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 23px; letter-spacing: .5px; color: #0b2a55; text-transform: uppercase; }
  .org .tag { margin-top: 5px; font-family: Georgia, serif; font-style: italic; color: #1565c0; font-size: 15px; display: flex; align-items: center; gap: 10px; }
  .org .tag::before, .org .tag::after { content: ''; width: 34px; height: 1px; background: #1565c0; }
  main { flex: 1; padding: 8mm 16mm 4mm; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 7mm; }
  .doc h2 { margin: 0; color: #0b2a55; font-size: 22px; letter-spacing: 1px; }
  .doc .ar { color: #1565c0; font-size: 16px; }
  .doc table td { padding: 2px 10px 2px 0; font-size: 13px; }
  .client { border: 1px solid #bbdefb; border-radius: 8px; padding: 10px 14px; min-width: 70mm; background: #f5f9ff; font-size: 13px; }
  .client b { color: #0b2a55; display: block; margin-bottom: 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .5px; }
  table.items { width: 100%; border-collapse: collapse; font-size: 13px; }
  table.items th { background: #0b2a55; color: #fff; padding: 8px; text-align: left; font-weight: 600; }
  table.items td { padding: 7px 8px; border-bottom: 1px solid #e5e7eb; }
  table.items tr:nth-child(even) td { background: #f8fafc; }
  .c { text-align: center !important; } .r { text-align: right !important; white-space: nowrap; }
  .total { margin-top: 5mm; display: flex; justify-content: flex-end; }
  .total div { background: #1565c0; color: #fff; padding: 9px 18px; border-radius: 8px; font-size: 16px; font-weight: 700; }
  .notes { margin-top: 6mm; font-size: 12px; color: #4b5563; white-space: pre-wrap; }
  .sign { margin-top: 12mm; display: flex; justify-content: flex-end; }
  .sign div { width: 65mm; height: 28mm; border: 1px dashed #9ca3af; border-radius: 8px; font-size: 11px; color: #6b7280; padding: 6px 10px; }
  footer { padding: 0 16mm; text-align: center; font-size: 11.5px; color: #374151; line-height: 1.7; }
  footer .line { height: 1px; background: #d1d5db; margin-bottom: 3mm; }
  footer .ico { color: #1565c0; font-weight: 700; }
  footer .legal { color: #0b2a55; font-weight: 600; }
  @media print { body { background: #fff; } .page { margin: 0; box-shadow: none; } }
</style></head><body><div class="page">
  ${WAVE_TOP}
  <header>${logo}<div class="org"><h1>${esc(org?.name || '')}</h1>${tagline ? `<div class="tag">${tagline}</div>` : ''}</div></header>
  <main>
    <div class="head">
      <div class="doc"><h2><bdi>${esc(titleFr)}</bdi> <span class="ar">— <bdi>${esc(titleAr)}</bdi></span></h2>
        <table><tr><td>N° / الرقم</td><td><b>${esc(inv.number)}</b></td></tr>
        <tr><td>Date / التاريخ</td><td>${day(inv.date)}</td></tr>
        ${inv.dueDate ? `<tr><td>Échéance / الاستحقاق</td><td>${day(inv.dueDate)}</td></tr>` : ''}</table></div>
      <div class="client"><b>Client / الزبون</b>${esc(inv.clientName)}
        ${inv.clientAddress ? `<br/>${esc(inv.clientAddress)}` : ''}${inv.clientPhone ? `<br/>Tél : ${esc(inv.clientPhone)}` : ''}</div>
    </div>
    <table class="items"><thead><tr><th class="c">#</th><th>Désignation / البيان</th><th class="c">Qté / الكمية</th><th class="r">P.U. (MAD)</th><th class="r">Montant (MAD)</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="total"><div><bdi>Total</bdi> / <bdi>المجموع</bdi> : <bdi>${money(inv.totalAmount)} MAD</bdi></div></div>
    ${inv.notes ? `<div class="notes">${esc(inv.notes)}</div>` : ''}
    <div class="sign"><div>Cachet et signature / الخاتم والتوقيع</div></div>
  </main>
  <footer><div class="line"></div>
    ${address ? `<div><span class="ico">●</span> Adresse : ${esc(address)}${org?.addressAr ? ' — <bdi>' + esc(org.addressAr) + '</bdi>' : ''}</div>` : ''}
    <div>${org?.phone ? `<span class="ico">✆</span> ${esc(org.phone)}` : ''}${org?.whatsapp && org.whatsapp !== org.phone ? ` &nbsp;/&nbsp; <span class="ico">✆</span> ${esc(org.whatsapp)}` : ''}
      ${org?.email ? ` &nbsp; <span class="ico">✉</span> ${esc(org.email)}` : ''}</div>
    ${legal ? `<div class="legal">${legal}</div>` : ''}
    ${bank ? `<div>${bank}</div>` : ''}
  </footer>
  ${WAVE_BOTTOM}
</div></body></html>`;
}

export function printInvoice(inv: PrintableInvoice, org: any) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open(); doc.write(buildInvoiceHtml(inv, org)); doc.close();
  const go = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); setTimeout(() => frame.remove(), 1000); };
  const img = doc.querySelector('img');
  if (img && !img.complete) img.onload = img.onerror = go; else setTimeout(go, 150);
}

export function InvoicePreviewModal({ invoice, org, ar, onClose }: { invoice: PrintableInvoice; org: any; ar: boolean; onClose: () => void }) {
  const html = useMemo(() => buildInvoiceHtml(invoice, org), [invoice, org]);
  const ref = useRef<HTMLIFrameElement>(null);
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-4xl h-[92vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700">
          <h3 className="font-bold text-gray-900 dark:text-white">{ar ? 'معاينة' : 'Aperçu'} — {invoice.number}</h3>
          <div className="flex gap-2">
            <button onClick={() => ref.current?.contentWindow?.print()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
              <Printer size={15} /> {ar ? 'طباعة / PDF' : 'Imprimer / PDF'}
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500"><X size={18} /></button>
          </div>
        </div>
        <iframe ref={ref} title="invoice" srcDoc={html} className="flex-1 w-full bg-gray-200" />
      </div>
    </div>
  );
}
