import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { getStoreBranding } from './storeBranding';

export interface PdfSummaryCard {
  label: string;
  value: string;
}

export interface PdfExportOptions {
  filename: string;
  title: string;
  subtitle?: string;
  summaryCards?: PdfSummaryCard[];
  headers: string[];
  rows: (string | number)[][];
  footerRow?: (string | number)[];
  storeName?: string;
  storeLogoDataUrl?: string;
}

function waitForImageReady(img: HTMLImageElement, timeoutMs = 1500): Promise<void> {
  return new Promise((resolve) => {
    if (img.complete && img.naturalWidth > 0) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    img.addEventListener(
      'load',
      () => {
        window.clearTimeout(timer);
        finish();
      },
      { once: true }
    );
    img.addEventListener(
      'error',
      () => {
        window.clearTimeout(timer);
        img.style.display = 'none';
        finish();
      },
      { once: true }
    );
  });
}

export async function exportTableToArabicPdf(options: PdfExportOptions): Promise<void> {
  const { filename, title, subtitle, summaryCards, headers, rows, footerRow } = options;

  const savedBranding = getStoreBranding();
  const effectiveStoreName = (options.storeName ?? savedBranding.storeName).trim();
  const rawLogo = options.storeLogoDataUrl ?? savedBranding.storeLogoDataUrl;
  const effectiveLogoUrl =
    typeof rawLogo === 'string' && rawLogo.startsWith('data:image/') ? rawLogo : '';

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-99999px';
  iframe.style.top = '0';
  iframe.style.width = '840px';
  iframe.style.height = '1200px';
  iframe.style.border = 'none';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) {
      throw new Error('Could not initialize PDF rendering frame');
    }

    doc.open();
    doc.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" /></head><body></body></html>');
    doc.close();

    const style = doc.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: 'IBM Plex Sans Arabic', 'Cairo', Tahoma, Arial, 'Segoe UI', sans-serif;
        background: #ffffff;
        color: #0f172a;
        padding: 28px 32px;
        width: 840px;
        direction: rtl;
        line-height: 1.5;
      }
      .header {
        border-bottom: 2px solid #0f766e;
        padding-bottom: 14px;
        margin-bottom: 18px;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
      }
      .header-main {
        flex: 1;
        min-width: 0;
      }
      .store-identity {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 8px;
      }
      .store-logo {
        width: 56px;
        height: 56px;
        object-fit: contain;
        border-radius: 10px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        padding: 4px;
        flex-shrink: 0;
      }
      .store-text {
        min-width: 0;
      }
      .store-name {
        font-size: 18px;
        font-weight: bold;
        color: #0f172a;
        line-height: 1.3;
        margin-bottom: 2px;
      }
      .brand {
        font-size: 12px;
        font-weight: bold;
        color: #0f766e;
        margin-bottom: 4px;
      }
      .title {
        font-size: 20px;
        font-weight: bold;
        color: #0f172a;
      }
      .subtitle {
        font-size: 12px;
        color: #475569;
        margin-top: 4px;
      }
      .meta {
        font-size: 11px;
        color: #475569;
        text-align: left;
        white-space: nowrap;
      }
      .kpis {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
        margin-bottom: 18px;
      }
      .kpi-card {
        background: #f8fafc;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 10px 12px;
      }
      .kpi-label {
        font-size: 10px;
        color: #475569;
        margin-bottom: 4px;
      }
      .kpi-value {
        font-size: 14px;
        font-weight: bold;
        color: #0f172a;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 11px;
      }
      th, td {
        border: 1px solid #cbd5e1;
        padding: 7px 8px;
        text-align: right;
        word-break: break-word;
      }
      thead th {
        background: #0f766e;
        color: #ffffff;
        font-weight: bold;
      }
      tbody tr:nth-child(even) {
        background: #f8fafc;
      }
      tfoot td {
        background: #f1f5f9;
        font-weight: bold;
        color: #0f172a;
      }
      .footer-note {
        margin-top: 16px;
        font-size: 10px;
        color: #64748b;
        text-align: center;
      }
    `;
    doc.head.appendChild(style);

    const header = doc.createElement('div');
    header.className = 'header';

    const titleWrap = doc.createElement('div');
    titleWrap.className = 'header-main';

    let logoImgEl: HTMLImageElement | null = null;

    if (effectiveLogoUrl || effectiveStoreName) {
      const storeIdentity = doc.createElement('div');
      storeIdentity.className = 'store-identity';

      if (effectiveLogoUrl) {
        logoImgEl = doc.createElement('img');
        logoImgEl.className = 'store-logo';
        logoImgEl.src = effectiveLogoUrl;
        logoImgEl.alt = effectiveStoreName || 'شعار المتجر';
        storeIdentity.appendChild(logoImgEl);
      }

      const storeText = doc.createElement('div');
      storeText.className = 'store-text';

      if (effectiveStoreName) {
        const storeNameEl = doc.createElement('div');
        storeNameEl.className = 'store-name';
        storeNameEl.textContent = effectiveStoreName;
        storeText.appendChild(storeNameEl);
      }

      const brandEl = doc.createElement('div');
      brandEl.className = 'brand';
      brandEl.textContent = 'حسابات سلة — إدارة حسابات المتجر الإلكتروني';
      storeText.appendChild(brandEl);

      storeIdentity.appendChild(storeText);
      titleWrap.appendChild(storeIdentity);
    } else {
      const brandEl = doc.createElement('div');
      brandEl.className = 'brand';
      brandEl.textContent = 'حسابات سلة — إدارة حسابات المتجر الإلكتروني';
      titleWrap.appendChild(brandEl);
    }

    const titleEl = doc.createElement('div');
    titleEl.className = 'title';
    titleEl.textContent = title;
    titleWrap.appendChild(titleEl);

    if (subtitle) {
      const subEl = doc.createElement('div');
      subEl.className = 'subtitle';
      subEl.textContent = subtitle;
      titleWrap.appendChild(subEl);
    }

    const metaEl = doc.createElement('div');
    metaEl.className = 'meta';
    const nowStr = new Date().toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    metaEl.textContent = `تاريخ التصدير: ${nowStr}`;

    header.appendChild(titleWrap);
    header.appendChild(metaEl);
    doc.body.appendChild(header);

    if (summaryCards && summaryCards.length > 0) {
      const kpisEl = doc.createElement('div');
      kpisEl.className = 'kpis';
      for (const card of summaryCards) {
        const cardEl = doc.createElement('div');
        cardEl.className = 'kpi-card';
        const lbl = doc.createElement('div');
        lbl.className = 'kpi-label';
        lbl.textContent = card.label;
        const val = doc.createElement('div');
        val.className = 'kpi-value';
        val.textContent = card.value;
        cardEl.appendChild(lbl);
        cardEl.appendChild(val);
        kpisEl.appendChild(cardEl);
      }
      doc.body.appendChild(kpisEl);
    }

    const table = doc.createElement('table');
    const thead = doc.createElement('thead');
    const headRow = doc.createElement('tr');
    for (const h of headers) {
      const th = doc.createElement('th');
      th.textContent = h;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = doc.createElement('tbody');
    if (rows.length === 0) {
      const tr = doc.createElement('tr');
      const td = doc.createElement('td');
      td.colSpan = Math.max(1, headers.length);
      td.style.textAlign = 'center';
      td.style.padding = '20px';
      td.textContent = 'لا توجد بيانات مسجلة لعرضها';
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      for (const row of rows) {
        const tr = doc.createElement('tr');
        for (const cell of row) {
          const td = doc.createElement('td');
          td.textContent = String(cell ?? '-');
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
    }
    table.appendChild(tbody);

    if (footerRow && footerRow.length > 0) {
      const tfoot = doc.createElement('tfoot');
      const ftr = doc.createElement('tr');
      for (const cell of footerRow) {
        const td = doc.createElement('td');
        td.textContent = String(cell ?? '');
        ftr.appendChild(td);
      }
      tfoot.appendChild(ftr);
      table.appendChild(tfoot);
    }

    doc.body.appendChild(table);

    const footerNote = doc.createElement('div');
    footerNote.className = 'footer-note';
    footerNote.textContent = effectiveStoreName
      ? `${effectiveStoreName} — تم إنشاء هذا التقرير عبر تطبيق حسابات سلة — عدد السجلات: ${rows.length}`
      : `تم إنشاء هذا التقرير عبر تطبيق حسابات سلة — عدد السجلات: ${rows.length}`;
    doc.body.appendChild(footerNote);

    if (logoImgEl) {
      await waitForImageReady(logoImgEl);
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const canvas = await html2canvas(doc.body, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      windowWidth: 840,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const printableWidth = pageWidth - margin * 2;
    const printableHeight = pageHeight - margin * 2;

    const imgWidthPx = canvas.width;
    const imgHeightPx = canvas.height;
    const pageSliceHeightPx = Math.floor((printableHeight * imgWidthPx) / printableWidth);

    let offsetY = 0;
    let pageIdx = 0;

    while (offsetY < imgHeightPx) {
      const sliceHeight = Math.min(pageSliceHeightPx, imgHeightPx - offsetY);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = imgWidthPx;
      pageCanvas.height = sliceHeight;
      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          offsetY,
          imgWidthPx,
          sliceHeight,
          0,
          0,
          imgWidthPx,
          sliceHeight
        );
      }

      const sliceImgData = pageCanvas.toDataURL('image/png');
      const sliceRenderHeightMm = (sliceHeight * printableWidth) / imgWidthPx;

      if (pageIdx > 0) {
        pdf.addPage();
      }
      pdf.addImage(sliceImgData, 'PNG', margin, margin, printableWidth, sliceRenderHeightMm);
      offsetY += sliceHeight;
      pageIdx += 1;
    }

    const safeName = filename.replace(/[^a-zA-Z0-9_\-\u0600-\u06FF]+/g, '_');
    pdf.save(`${safeName}.pdf`);
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}
