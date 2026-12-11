'use client';

/**
 * Executive A4 Landscape Vector PDF Financial Report Generator.
 * Produces a crisp 297 × 210 mm multi-page A4 financial statement using live Admin Branding,
 * applied filter summary, KPI cards, Revenue by Diagnostic Test table, and full Billing Ledger
 * (with Receptionist, Technician, Radiologist, and Referred Doctor breakdown).
 */

function formatDateTimeShort(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatPkr(value) {
  const num = Number(value || 0);
  if (Number.isNaN(num)) return 'PKR 0';
  return `PKR ${Math.round(num).toLocaleString('en-US')}`;
}

function formatNum(value) {
  const num = Number(value || 0);
  if (Number.isNaN(num)) return '0';
  return Math.round(num).toLocaleString('en-US');
}

function formatTestList(tx = {}) {
  if (Array.isArray(tx.ordered_tests) && tx.ordered_tests.length > 0) {
    return tx.ordered_tests
      .map((item) => item.test_title_snapshot || item.test_id_snapshot)
      .filter(Boolean)
      .join(', ');
  }
  return tx.test_title_snapshot || 'Diagnostic CT Scan';
}

function loadLogoAsPng(logoUrl) {
  return new Promise((resolve) => {
    if (!logoUrl || typeof window === 'undefined') {
      resolve(null);
      return;
    }
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 200;
        const h = img.naturalHeight || 200;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = logoUrl;
  });
}

export async function generateFinancialReportPdfDoc({
  branding = {},
  data = {},
  filtersSummary = [],
  generatedBy = 'Administrator',
} = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 297;
  const pageH = 210;
  const marginX = 11;
  const rightX = pageW - marginX; // 286 mm
  const contentW = rightX - marginX; // 275 mm
  const maxContentY = pageH - 18;

  const NAVY = [7, 54, 74];
  const PRIMARY = [11, 85, 116];
  const TEAL = [13, 148, 136];
  const DARK = [15, 23, 42];
  const SLATE = [71, 85, 105];
  const BORDER = [203, 213, 225];
  const SOFT_BG = [248, 250, 252];
  const HEADER_BG = [241, 245, 249];
  const GREEN = [21, 128, 61];
  const AMBER = [180, 83, 9];
  const RED = [185, 28, 28];

  const hospitalName = (branding.hospital_name || 'Rahat CT Scan & Imaging Services').trim();
  const tagline = (branding.tagline || '').trim();
  const address = (branding.address || '').trim();
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const emailWeb = [branding.email, branding.website].filter(Boolean).join('  |  ');
  const regNo = (branding.registration_no || '').trim();
  const logo = await loadLogoAsPng(branding.logo_url);
  const generatedAtStr = formatDateTimeShort(new Date());

  const totals = data?.totals || {};
  const byTest = Array.isArray(data?.byTest) ? data.byTest : [];
  const transactions = Array.isArray(data?.recentTransactions) ? data.recentTransactions : [];

  const drawPageHeader = (isContinuation = false) => {
    doc.setFillColor(...PRIMARY);
    doc.rect(0, 0, pageW, 3.2, 'F');
    doc.setFillColor(...TEAL);
    doc.rect(0, 3.2, pageW, 0.8, 'F');

    if (isContinuation) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...NAVY);
      doc.text(`${hospitalName.toUpperCase()} — FINANCIAL & REVENUE REPORT (CONTINUED)`, marginX, 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...SLATE);
      doc.text(`Generated: ${generatedAtStr}`, rightX, 11, { align: 'right' });
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.3);
      doc.line(marginX, 13.5, rightX, 13.5);
      return 18;
    }

    const headerTopY = 7.5;
    const headerH = 23;
    doc.setFillColor(...SOFT_BG);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.rect(marginX, headerTopY, contentW, headerH, 'FD');

    const logoMaxW = 26;
    const logoMaxH = 18;
    if (logo?.dataUrl) {
      const ratio = Math.min(logoMaxW / logo.width, logoMaxH / logo.height);
      const drawW = logo.width * ratio;
      const drawH = logo.height * ratio;
      doc.addImage(
        logo.dataUrl,
        'PNG',
        marginX + 3.5 + (logoMaxW - drawW) / 2,
        headerTopY + (headerH - drawH) / 2,
        drawW,
        drawH
      );
    }

    // Right Financial Report Badge
    const stampW = 48;
    const stampH = 18;
    const stampX = rightX - stampW - 3;
    const stampY = headerTopY + 2.5;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...PRIMARY);
    doc.setLineWidth(0.35);
    doc.rect(stampX, stampY, stampW, stampH, 'FD');
    doc.setFillColor(...PRIMARY);
    doc.rect(stampX, stampY, stampW, 5.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text('FINANCIAL REPORT', stampX + stampW / 2, stampY + 3.6, { align: 'center' });

    doc.setFontSize(7.5);
    doc.setTextColor(...DARK);
    doc.text(`Orders: ${formatNum(totals.totalOrders || 0)}`, stampX + stampW / 2, stampY + 9.8, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE);
    doc.text(generatedAtStr, stampX + stampW / 2, stampY + 14.5, { align: 'center' });

    // Center Branding
    const centerLeft = marginX + (logo ? logoMaxW + 8 : 5);
    const centerRight = stampX - 4;
    const centerBlockW = centerRight - centerLeft;
    const centerX = centerLeft + centerBlockW / 2;

    let hy = headerTopY + 6.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...NAVY);
    doc.text(hospitalName.toUpperCase(), centerX, hy, { align: 'center' });
    hy += 4.8;

    if (tagline) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(...TEAL);
      doc.text(tagline, centerX, hy, { align: 'center' });
      hy += 3.8;
    }

    const contactLine = [address, phones ? `Ph: ${phones}` : '', emailWeb, regNo ? `Reg: ${regNo}` : '']
      .filter(Boolean)
      .join('   |   ');
    if (contactLine) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...SLATE);
      const cLines = doc.splitTextToSize(contactLine, centerBlockW);
      doc.text(cLines.slice(0, 2), centerX, hy, { align: 'center' });
    }

    return headerTopY + headerH + 4;
  };

  let y = drawPageHeader(false);

  const ensureSpace = (neededMm = 10, onNewPage = null) => {
    if (y + neededMm > maxContentY) {
      doc.addPage();
      y = drawPageHeader(true);
      if (typeof onNewPage === 'function') onNewPage();
    }
  };

  // =========================================================================
  // 1. APPLIED FILTERS RIBBON
  // =========================================================================
  const filterLine =
    filtersSummary.length > 0
      ? filtersSummary.join('   |   ')
      : 'All Receptionists   |   All Technologists   |   All Radiologists   |   All Referred Doctors   |   All Dates';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  const filterLines = doc.splitTextToSize(`Filters Applied: ${filterLine}`, contentW - 8);
  const filterBoxH = Math.max(7.5, filterLines.length * 4 + 3.5);

  doc.setFillColor(...HEADER_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, contentW, filterBoxH, 'FD');
  doc.setFillColor(...PRIMARY);
  doc.rect(marginX, y, 2.5, filterBoxH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...NAVY);
  doc.text(filterLines, marginX + 5, y + 4.8);
  y += filterBoxH + 4.5;

  // =========================================================================
  // 2. EXECUTIVE FINANCIAL KPI SUMMARY CARDS (5 Columns across 275mm)
  // =========================================================================
  const kpiCards = [
    { label: 'TOTAL ORDERS', value: formatNum(totals.totalOrders || 0), color: NAVY },
    { label: 'GROSS TEST FEES', value: formatPkr(totals.grossFees), color: PRIMARY },
    { label: 'DISCOUNTS', value: formatPkr(totals.totalDiscounts), color: AMBER },
    { label: 'TOTAL COLLECTED', value: formatPkr(totals.totalPaid), color: GREEN },
    { label: 'OUTSTANDING DUE', value: formatPkr(totals.totalDue), color: Number(totals.totalDue || 0) > 0 ? RED : SLATE },
  ];
  const kpiGap = 3.5;
  const kpiW = (contentW - kpiGap * (kpiCards.length - 1)) / kpiCards.length;
  const kpiH = 16.5;

  kpiCards.forEach((card, idx) => {
    const cx = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.rect(cx, y, kpiW, kpiH, 'FD');
    doc.setFillColor(...card.color);
    doc.rect(cx, y, kpiW, 1.4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE);
    doc.text(card.label, cx + 3.5, y + 6.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...card.color);
    doc.text(card.value, cx + 3.5, y + 13.2);
  });
  y += kpiH + 6;

  // =========================================================================
  // 3. REVENUE BY DIAGNOSTIC TEST TABLE
  // =========================================================================
  const drawTestTableHeader = () => {
    const th = 7;
    doc.setFillColor(...NAVY);
    doc.rect(marginX, y, contentW, th, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(255, 255, 255);
    doc.text('Test ID', marginX + 3, y + 4.8);
    doc.text('Diagnostic Test Title', marginX + 32, y + 4.8);
    doc.text('Orders', marginX + 166, y + 4.8, { align: 'right' });
    doc.text('Gross Fees', marginX + 202, y + 4.8, { align: 'right' });
    doc.text('Discounts', marginX + 236, y + 4.8, { align: 'right' });
    doc.text('Net Revenue', rightX - 3, y + 4.8, { align: 'right' });
    y += th;
  };

  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text('REVENUE BY DIAGNOSTIC TEST', marginX, y);
  y += 2.5;
  drawTestTableHeader();

  if (byTest.length === 0) {
    doc.setDrawColor(...BORDER);
    doc.rect(marginX, y, contentW, 7.5, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE);
    doc.text('No diagnostic test revenue matching the selected filters.', marginX + contentW / 2, y + 5, { align: 'center' });
    y += 7.5;
  } else {
    byTest.forEach((row, idx) => {
      ensureSpace(7, drawTestTableHeader);
      const rH = 6.6;
      doc.setFillColor(idx % 2 === 1 ? 248 : 255, idx % 2 === 1 ? 250 : 255, idx % 2 === 1 ? 252 : 255);
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, rH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...PRIMARY);
      doc.text(String(row.test_id_snapshot || '—'), marginX + 3, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...DARK);
      const titleClipped = doc.splitTextToSize(String(row.test_title_snapshot || '—'), 122)[0] || '';
      doc.text(titleClipped, marginX + 32, y + 4.5);

      doc.text(formatNum(row.orderCount), marginX + 166, y + 4.5, { align: 'right' });
      doc.text(formatPkr(row.grossAmount), marginX + 202, y + 4.5, { align: 'right' });
      doc.text(formatPkr(row.discountAmount), marginX + 236, y + 4.5, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...NAVY);
      doc.text(formatPkr(row.netAmount), rightX - 3, y + 4.5, { align: 'right' });
      y += rH;
    });

    // Summary Total Row
    ensureSpace(8);
    doc.setFillColor(226, 238, 244);
    doc.setDrawColor(...PRIMARY);
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, contentW, 7.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text('TOTAL', marginX + 3, y + 4.9);
    doc.text(formatNum(totals.totalOrders || 0), marginX + 166, y + 4.9, { align: 'right' });
    doc.text(formatPkr(totals.grossFees), marginX + 202, y + 4.9, { align: 'right' });
    doc.text(formatPkr(totals.totalDiscounts), marginX + 236, y + 4.9, { align: 'right' });
    doc.text(formatPkr(totals.netRevenue), rightX - 3, y + 4.9, { align: 'right' });
    y += 7.2;
  }

  y += 6.5;

  // =========================================================================
  // 4. BILLING & RECEIPT TRANSACTIONS LEDGER (All Columns Cleanly Spaced)
  // =========================================================================
  const cols = {
    num: marginX + 2.5,
    receipt: marginX + 10,
    patient: marginX + 41,
    test: marginX + 78,
    doctor: marginX + 125,
    rec: marginX + 157,
    techRad: marginX + 185,
    fee: marginX + 234,
    paid: marginX + 258,
    status: rightX - 2.5,
  };

  const drawLedgerHeader = () => {
    const th = 7.4;
    doc.setFillColor(...NAVY);
    doc.rect(marginX, y, contentW, th, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text('#', cols.num, y + 5);
    doc.text('Receipt / Date', cols.receipt, y + 5);
    doc.text('Patient', cols.patient, y + 5);
    doc.text('Diagnostic Test(s)', cols.test, y + 5);
    doc.text('Referred Doctor', cols.doctor, y + 5);
    doc.text('Receptionist', cols.rec, y + 5);
    doc.text('Technologist / Rad', cols.techRad, y + 5);
    doc.text('Gross / Disc', cols.fee, y + 5, { align: 'right' });
    doc.text('Net / Paid', cols.paid, y + 5, { align: 'right' });
    doc.text('Status', cols.status, y + 5, { align: 'right' });
    y += th;
  };

  ensureSpace(22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(`BILLING & RECEIPT TRANSACTIONS LEDGER (${transactions.length} RECORD${transactions.length === 1 ? '' : 'S'})`, marginX, y);
  y += 2.5;
  drawLedgerHeader();

  if (transactions.length === 0) {
    doc.setDrawColor(...BORDER);
    doc.rect(marginX, y, contentW, 8, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE);
    doc.text('No billing transactions found for the selected criteria.', marginX + contentW / 2, y + 5.2, { align: 'center' });
    y += 8;
  } else {
    transactions.forEach((t, idx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      const testLines = doc.splitTextToSize(formatTestList(t), 45).slice(0, 2);
      const docLines = doc.splitTextToSize(String(t.referred_doctor_name || 'Self / Walk-in'), 30).slice(0, 2);
      const rH = Math.max(9.2, Math.max(testLines.length, docLines.length) * 3.8 + 3.2);

      ensureSpace(rH + 1, drawLedgerHeader);

      doc.setFillColor(idx % 2 === 1 ? 248 : 255, idx % 2 === 1 ? 250 : 255, idx % 2 === 1 ? 252 : 255);
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, rH, 'FD');

      const line1Y = y + 3.9;
      const line2Y = y + 7.6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(...SLATE);
      doc.text(String(idx + 1), cols.num, line1Y);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...DARK);
      doc.text(String(t.receipt_number || t.order_id || '—'), cols.receipt, line1Y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...SLATE);
      doc.text(formatDateTimeShort(t.created_at), cols.receipt, line2Y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...DARK);
      doc.text(doc.splitTextToSize(String(t.patient_name || '—'), 35)[0] || '', cols.patient, line1Y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...SLATE);
      doc.text(String(t.patient_id || '—'), cols.patient, line2Y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...DARK);
      doc.text(testLines, cols.test, line1Y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...NAVY);
      doc.text(docLines, cols.doctor, line1Y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(...DARK);
      doc.text(doc.splitTextToSize(String(t.registered_by_name || '—'), 26)[0] || '—', cols.rec, line1Y);

      doc.setFontSize(6.5);
      doc.setTextColor(...SLATE);
      doc.text(`T: ${doc.splitTextToSize(String(t.technician_name || '—'), 26)[0] || '—'}`, cols.techRad, line1Y);
      doc.text(`R: ${doc.splitTextToSize(String(t.radiologist_name || '—'), 26)[0] || '—'}`, cols.techRad, line2Y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(...DARK);
      doc.text(formatNum(t.test_fee_snapshot), cols.fee, line1Y, { align: 'right' });
      doc.setFontSize(6.5);
      doc.setTextColor(...(Number(t.discount_amount || 0) > 0 ? AMBER : SLATE));
      doc.text(Number(t.discount_amount || 0) > 0 ? `-${formatNum(t.discount_amount)}` : '0', cols.fee, line2Y, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...NAVY);
      doc.text(formatNum(t.net_fee), cols.paid, line1Y, { align: 'right' });
      doc.setFontSize(6.6);
      doc.setTextColor(...GREEN);
      doc.text(formatNum(t.amount_paid), cols.paid, line2Y, { align: 'right' });

      const st = String(t.payment_status || 'Paid');
      const stColor = st === 'Paid' ? GREEN : st === 'Partial' ? AMBER : RED;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...stColor);
      doc.text(st.toUpperCase(), cols.status, line1Y, { align: 'right' });

      y += rH;
    });
  }

  // =========================================================================
  // 5. PINNED FOOTER ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    const fy = pageH - 10.5;
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.line(marginX, fy - 3, rightX, fy - 3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE);
    doc.text(`${hospitalName}  |  Generated By: ${generatedBy}`, marginX, fy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(`Page ${p} of ${totalPages}`, pageW / 2, fy, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE);
    doc.text(`Printed: ${generatedAtStr}`, rightX, fy, { align: 'right' });

    doc.setFillColor(...PRIMARY);
    doc.rect(0, pageH - 2.5, pageW, 2.5, 'F');
  }

  return doc;
}

export async function generateFinancialReportPdfBlobUrl(options = {}) {
  const doc = await generateFinancialReportPdfDoc(options);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

export async function printFinancialReportPdf(options = {}) {
  const doc = await generateFinancialReportPdfDoc(options);
  doc.autoPrint();
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.src = blobUrl;

  const cleanup = () => {
    window.setTimeout(() => {
      try {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore cleanup errors
      }
    }, 60000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    }
    cleanup();
  };

  document.body.appendChild(iframe);
}

export async function openFinancialReportPdfTab(options = {}) {
  const blobUrl = await generateFinancialReportPdfBlobUrl(options);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
}

export async function downloadFinancialReportPdf(options = {}) {
  const doc = await generateFinancialReportPdfDoc(options);
  const today = new Date().toISOString().slice(0, 10);
  doc.save(`Financial_Report_${today}.pdf`);
}
