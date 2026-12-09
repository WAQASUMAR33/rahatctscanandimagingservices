'use client';

import { buildPublicReportUrl, generateQrDataUrl } from '@/lib/utils/qrCode';

/**
 * Executive A4 Vector PDF Report Generator for Official Patient CT Scan Slip.
 * Produces a crisp 210 × 297 mm A4 PDF document using live Admin Branding settings,
 * structured clinical panels, bordered multi-test table, payment summary card,
 * signature block, and pinned operator footer.
 */

function formatSlipDateTime(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatPkrAmount(value) {
  const num = Number(value || 0);
  if (Number.isNaN(num)) return '0/-';
  const rounded = Number.isInteger(num)
    ? num.toLocaleString('en-US')
    : num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  return `${rounded}/-`;
}

function normalizeSlipItems(order = {}) {
  if (Array.isArray(order.ordered_tests) && order.ordered_tests.length > 0) {
    return order.ordered_tests.map((item) => ({
      code: item.test_id_snapshot || '—',
      accession: order.accession_number || '—',
      description: item.test_title_snapshot || 'Diagnostic CT Scan',
      price: Number(item.test_fee_snapshot ?? 0),
    }));
  }
  return [
    {
      code: order.test_id_snapshot || 'TST-0001',
      accession: order.accession_number || '—',
      description: order.test_title_snapshot || 'CT Brain Plain',
      price: Number(order.test_fee_snapshot ?? 0),
    },
  ];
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

function getPaymentStatusRgb(status) {
  const s = String(status || 'Paid').toLowerCase();
  if (s === 'paid') return [21, 128, 61]; // emerald
  if (s === 'partial') return [180, 83, 9]; // amber
  return [185, 28, 28]; // red
}

export async function generatePatientSlipPdfDoc({
  branding = {},
  order = {},
  printedByName = '',
  copyLabel = '***Original***',
} = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const rightX = pageW - marginX; // 198 mm
  const contentW = rightX - marginX; // 186 mm

  // Brand Palette (High contrast in both color and monochrome laser printing)
  const NAVY = [7, 54, 74];       // #07364a
  const PRIMARY = [11, 85, 116];  // #0b5574
  const TEAL = [13, 148, 136];    // #0d9488
  const DARK = [15, 23, 42];      // #0f172a
  const SLATE = [71, 85, 105];    // #475569
  const BORDER = [203, 213, 225]; // #cbd5e1
  const SOFT_BG = [248, 250, 252];// #f8fafc
  const HEADER_BG = [241, 245, 249]; // #f1f5f9
  const NOTE_BG = [240, 249, 255];   // #f0f9ff

  const hospitalName = (branding.hospital_name || 'Rahat CT Scan & Imaging Services').trim();
  const tagline = (branding.tagline || '').trim();
  const address = (branding.address || '').trim();
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const emailWeb = [branding.email, branding.website].filter(Boolean).join('  |  ');
  const regNo = (branding.registration_no || '').trim();
  const footerNote =
    (branding.receipt_footer_note || '').trim() ||
    'Please bring this official slip along when collecting your CT scan report.';

  const items = normalizeSlipItems(order);
  const totalAmount = Number(
    order.test_fee_snapshot ?? items.reduce((sum, item) => sum + Number(item.price || 0), 0)
  );
  const discountAmount = Number(order.discount_amount ?? 0);
  const totalPayable = Number(order.net_fee ?? Math.max(0, totalAmount - discountAmount));
  const amountPaid = Number(order.amount_paid ?? totalPayable);
  const balanceDue = Math.max(0, totalPayable - amountPaid);
  const paymentStatus = String(order.payment_status || 'Paid');
  const statusRgb = getPaymentStatusRgb(paymentStatus);

  const qrUrl = buildPublicReportUrl(order);
  const [logo, qrDataUrl] = await Promise.all([
    loadLogoAsPng(branding.logo_url),
    qrUrl ? generateQrDataUrl(qrUrl, 260) : Promise.resolve(null),
  ]);

  // =========================================================================
  // 0. TOP EXECUTIVE COLOR ACCENT BAR
  // =========================================================================
  doc.setFillColor(...PRIMARY);
  doc.rect(0, 0, pageW, 3.2, 'F');
  doc.setFillColor(...TEAL);
  doc.rect(0, 3.2, pageW, 0.9, 'F');

  // =========================================================================
  // 1. EXECUTIVE HOSPITAL BRANDING HEADER CARD
  // =========================================================================
  const headerTopY = 9;
  const headerH = 26;
  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.rect(marginX, headerTopY, contentW, headerH, 'FD');

  // Left Logo Frame
  const logoMaxW = 28;
  const logoMaxH = 20;
  if (logo?.dataUrl) {
    const ratio = Math.min(logoMaxW / logo.width, logoMaxH / logo.height);
    const drawW = logo.width * ratio;
    const drawH = logo.height * ratio;
    const lx = marginX + 4 + (logoMaxW - drawW) / 2;
    const ly = headerTopY + (headerH - drawH) / 2;
    doc.addImage(logo.dataUrl, 'PNG', lx, ly, drawW, drawH);
  }

  // Right Status Badge Box
  const stampW = 40;
  const stampH = 20;
  const stampX = rightX - stampW - 3;
  const stampY = headerTopY + 3;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...PRIMARY);
  doc.setLineWidth(0.35);
  doc.rect(stampX, stampY, stampW, stampH, 'FD');

  doc.setFillColor(...PRIMARY);
  doc.rect(stampX, stampY, stampW, 5.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(255, 255, 255);
  doc.text('PATIENT SLIP', stampX + stampW / 2, stampY + 3.8, { align: 'center' });

  doc.setFontSize(7.8);
  doc.setTextColor(...DARK);
  doc.text(String(order.receipt_number || 'RCP-0001'), stampX + stampW / 2, stampY + 10.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE);
  doc.text(String(order.order_id || 'ORD-0001'), stampX + stampW / 2, stampY + 14.1, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...statusRgb);
  doc.text(paymentStatus.toUpperCase(), stampX + stampW / 2, stampY + 18.2, { align: 'center' });

  // Center Hospital Typography
  const centerLeft = marginX + (logo ? logoMaxW + 8 : 6);
  const centerRight = stampX - 4;
  const centerBlockW = centerRight - centerLeft;
  const centerX = centerLeft + centerBlockW / 2;

  let hy = headerTopY + 7.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  const nameLines = doc.splitTextToSize(hospitalName.toUpperCase(), centerBlockW);
  doc.text(nameLines, centerX, hy, { align: 'center' });
  hy += nameLines.length * 4.8;

  if (tagline) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...TEAL);
    const tagLines = doc.splitTextToSize(tagline, centerBlockW);
    doc.text(tagLines, centerX, hy, { align: 'center' });
    hy += tagLines.length * 3.8;
  }

  if (address) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.7);
    doc.setTextColor(...SLATE);
    const addrLines = doc.splitTextToSize(address, centerBlockW);
    doc.text(addrLines, centerX, hy, { align: 'center' });
    hy += addrLines.length * 3.5;
  }

  const contactBits = [phones ? `Ph: ${phones}` : '', emailWeb, regNo ? `Reg: ${regNo}` : '']
    .filter(Boolean)
    .join('   |   ');
  if (contactBits) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...SLATE);
    const contactLines = doc.splitTextToSize(contactBits, centerBlockW);
    doc.text(contactLines, centerX, hy, { align: 'center' });
  }

  let y = headerTopY + headerH + 4;

  // =========================================================================
  // 2. TITLE RIBBON (OFFICIAL PATIENT SLIP | ***Original*** | ORDER DATE)
  // =========================================================================
  const ribbonH = 8;
  doc.setFillColor(...HEADER_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, contentW, ribbonH, 'FD');
  doc.setFillColor(...PRIMARY);
  doc.rect(marginX, y, 2.6, ribbonH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text('OFFICIAL PATIENT REGISTRATION SLIP', marginX + 5.5, y + 5.3);

  doc.setFontSize(8.8);
  doc.setTextColor(...DARK);
  doc.text(copyLabel, pageW / 2, y + 5.3, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE);
  doc.text(`Order Date: ${formatSlipDateTime(order.created_at)}`, rightX - 3.5, y + 5.3, { align: 'right' });

  y += ribbonH + 5;

  // =========================================================================
  // 3. TWO-COLUMN STRUCTURED PATIENT & ORDER INFORMATION PANELS
  // =========================================================================
  const gap = 4;
  const leftCardW = 114;
  const rightCardW = contentW - leftCardW - gap; // 68 mm
  const rightCardX = marginX + leftCardW + gap;
  const cardHeaderH = 6.8;

  const guardianLabel =
    order.guardian_relation === 'W/O'
      ? 'Husband Name'
      : order.guardian_relation === 'C/O'
        ? 'Guardian Name'
        : 'Father/Husband';
  const guardianFormatted = order.guardian_name
    ? `${order.guardian_relation ? `${order.guardian_relation} ` : ''}${String(order.guardian_name).trim().toUpperCase()}`
    : '—';

  const patientRows = [
    ['Patient ID', order.patient_id || '—', true, PRIMARY],
    ['Patient Name', String(order.patient_name || '—').toUpperCase(), true, DARK],
    [guardianLabel, guardianFormatted, false, DARK],
    ['CNIC / National ID', order.cnic_or_id || '—', false, DARK],
    ['Contact Number', order.phone || '—', false, DARK],
    ['Address / City', order.address || '—', false, DARK],
    ['Age / Gender', `${order.age ? `${order.age} Years` : '—'}${order.gender ? ` / ${order.gender}` : ''}`, false, DARK],
    ['Order Location', hospitalName, false, DARK],
  ];

  const visitRows = [
    ['Receipt #', order.receipt_number || '—', true, DARK],
    ['Order ID', order.order_id || '—', true, DARK],
    ['Accession #', order.accession_number || '—', true, PRIMARY],
    ['Patient Type', order.priority || 'Routine', true, DARK],
    ['Payment Method', order.payment_method || 'Cash', false, DARK],
    ['Payment Status', paymentStatus, true, statusRgb],
    ['Scan Advised By', order.referred_by || 'Self / Walk-in', false, DARK],
    ['Order Date', formatSlipDateTime(order.created_at).slice(0, 16), false, DARK],
  ];

  const rowH = 5.9;
  const infoCardH = cardHeaderH + Math.max(patientRows.length, visitRows.length) * rowH + 2.5;

  // Left Card: Patient Information
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, leftCardW, infoCardH, 'FD');
  doc.setFillColor(...NAVY);
  doc.rect(marginX, y, leftCardW, cardHeaderH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text('PATIENT INFORMATION', marginX + 3.5, y + 4.7);

  let py = y + cardHeaderH + 4.6;
  patientRows.forEach(([lbl, val, isBold, colorRgb], idx) => {
    if (idx > 0) {
      doc.setDrawColor(236, 240, 245);
      doc.setLineWidth(0.2);
      doc.line(marginX + 2.5, py - 4.1, marginX + leftCardW - 2.5, py - 4.1);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(...SLATE);
    doc.text(`${lbl}:`, marginX + 3.5, py);

    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(...colorRgb);
    const clipped = doc.splitTextToSize(String(val), leftCardW - 41)[0] || String(val);
    doc.text(clipped, marginX + 38, py);
    py += rowH;
  });

  // Right Card: Order & Visit Summary
  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.rect(rightCardX, y, rightCardW, infoCardH, 'FD');
  doc.setFillColor(...PRIMARY);
  doc.rect(rightCardX, y, rightCardW, cardHeaderH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text('ORDER & VISIT DETAILS', rightCardX + 3.5, y + 4.7);

  let vy = y + cardHeaderH + 4.6;
  visitRows.forEach(([lbl, val, isBold, colorRgb], idx) => {
    if (idx > 0) {
      doc.setDrawColor(232, 237, 243);
      doc.setLineWidth(0.2);
      doc.line(rightCardX + 2.5, vy - 4.1, rightCardX + rightCardW - 2.5, vy - 4.1);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE);
    doc.text(`${lbl}:`, rightCardX + 3, vy);

    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...colorRgb);
    const clipped = doc.splitTextToSize(String(val), rightCardW - 30)[0] || String(val);
    doc.text(clipped, rightCardX + rightCardW - 3, vy, { align: 'right' });
    vy += rowH;
  });

  y += infoCardH + 6;

  // =========================================================================
  // 4. ORDER DETAILS — BORDERED DIAGNOSTIC TESTS TABLE
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...NAVY);
  doc.text('ORDER DETAILS — DIAGNOSTIC SCANS', marginX, y);
  y += 2.5;

  const tblHeaderH = 7.2;
  doc.setFillColor(...NAVY);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, contentW, tblHeaderH, 'FD');

  const colNumX = marginX + 3;
  const colCodeX = marginX + 12;
  const colAccX = marginX + 37;
  const colDescX = marginX + 74;
  const colPriceX = rightX - 3.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(255, 255, 255);
  doc.text('#', colNumX, y + 4.9);
  doc.text('Test Code', colCodeX, y + 4.9);
  doc.text('Acc No.', colAccX, y + 4.9);
  doc.text('Test / Scan Description', colDescX, y + 4.9);
  doc.text('Price (PKR)', colPriceX, y + 4.9, { align: 'right' });

  y += tblHeaderH;

  const descMaxW = colPriceX - colDescX - 24;
  items.forEach((item, idx) => {
    const descLines = doc.splitTextToSize(String(item.description), descMaxW);
    const rH = Math.max(8, descLines.length * 4.4 + 3.4);

    doc.setFillColor(idx % 2 === 1 ? 248 : 255, idx % 2 === 1 ? 250 : 255, idx % 2 === 1 ? 252 : 255);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, contentW, rH, 'FD');

    const textY = y + 5.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(...SLATE);
    doc.text(String(idx + 1), colNumX, textY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...PRIMARY);
    doc.text(String(item.code), colCodeX, textY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...DARK);
    doc.text(String(item.accession), colAccX, textY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARK);
    doc.text(descLines, colDescX, textY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(formatPkrAmount(item.price), colPriceX, textY, { align: 'right' });

    y += rH;
  });

  y += 6.5;

  // =========================================================================
  // 5. TWO-COLUMN CLINICAL HISTORY & PAYMENT SUMMARY SECTION
  // =========================================================================
  const histW = 104;
  const payW = contentW - histW - gap; // 78 mm
  const payX = marginX + histW + gap;

  const historyText = String(order.clinical_history || '').trim() || 'No clinical history recorded.';
  const rawHistoryLines = historyText.replace(/\r\n/g, '\n').split('\n');
  const wrappedHistory = [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  for (const line of rawHistoryLines) {
    const parts = doc.splitTextToSize(line.trim() || ' ', histW - 7);
    wrappedHistory.push(...parts);
  }
  const shownHistory = wrappedHistory.slice(0, 10);

  const paymentRows = [
    ['Total Amount', `${formatPkrAmount(totalAmount)} PKR`, false, DARK, false],
  ];
  if (discountAmount > 0) {
    paymentRows.push([
      `Discount${order.discount_reason ? ` (${order.discount_reason})` : ''}`,
      `- ${formatPkrAmount(discountAmount)} PKR`,
      false,
      [180, 83, 9],
      false,
    ]);
  }
  paymentRows.push(['Total Payable', `${formatPkrAmount(totalPayable)} PKR`, true, NAVY, true]);
  paymentRows.push([`Amount Paid (${order.payment_method || 'Cash'})`, `${formatPkrAmount(amountPaid)} PKR`, true, [21, 128, 61], false]);
  paymentRows.push([
    'Balance Due',
    `${formatPkrAmount(balanceDue)} PKR`,
    balanceDue > 0,
    balanceDue > 0 ? [185, 28, 28] : SLATE,
    false,
  ]);

  const histNeededH = cardHeaderH + Math.max(26, shownHistory.length * 4.5 + 8);
  const payNeededH = cardHeaderH + paymentRows.length * 7.2 + 5;
  const lowerCardH = Math.max(histNeededH, payNeededH);

  // Left Panel: Clinical History
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, histW, lowerCardH, 'FD');
  doc.setFillColor(...HEADER_BG);
  doc.rect(marginX, y, histW, cardHeaderH, 'F');
  doc.setDrawColor(...BORDER);
  doc.line(marginX, y + cardHeaderH, marginX + histW, y + cardHeaderH);
  doc.setFillColor(...TEAL);
  doc.rect(marginX, y, 2.2, cardHeaderH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...NAVY);
  doc.text('CLINICAL HISTORY / INDICATION', marginX + 5, y + 4.7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(...DARK);
  doc.text(shownHistory, marginX + 3.5, y + cardHeaderH + 5.2);

  // Right Panel: Payment Summary
  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...PRIMARY);
  doc.setLineWidth(0.35);
  doc.rect(payX, y, payW, lowerCardH, 'FD');
  doc.setFillColor(...PRIMARY);
  doc.rect(payX, y, payW, cardHeaderH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text('PAYMENT SUMMARY', payX + 3.5, y + 4.7);

  let payY = y + cardHeaderH + 5.6;
  for (const [pLbl, pVal, bold, colorRgb, highlight] of paymentRows) {
    if (highlight) {
      doc.setFillColor(226, 238, 244);
      doc.rect(payX + 0.4, payY - 4.5, payW - 0.8, 6.8, 'F');
    }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 8.6 : 8.2);
    doc.setTextColor(...colorRgb);
    doc.text(pLbl, payX + 3.5, payY);
    doc.text(pVal, payX + payW - 3.5, payY, { align: 'right' });
    payY += 7.2;
  }

  y += lowerCardH + 6;

  // =========================================================================
  // 6. IMPORTANT PATIENT NOTICE BANNER + ONLINE REPORT QR VERIFICATION BOX
  // =========================================================================
  const qrCardW = 36;
  const noticeGap = 4;
  const noticeW = qrDataUrl ? contentW - qrCardW - noticeGap : contentW; // 146 mm when QR present
  const qrBoxH = 34;

  const notePrefixed = /^note\s*:/i.test(footerNote) ? footerNote : `Note: ${footerNote}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  const noteLines = doc.splitTextToSize(notePrefixed, noticeW - 10);
  const qrHintText =
    'Scan the QR code with your mobile camera to check report status or view & download your finalized CT scan report online.';
  const qrHintLines = doc.splitTextToSize(qrHintText, noticeW - 10);

  const noteBoxH = qrDataUrl
    ? Math.max(qrBoxH, noteLines.length * 4.2 + qrHintLines.length * 4.0 + 11)
    : Math.max(10, noteLines.length * 4.4 + 4.5);

  doc.setFillColor(...NOTE_BG);
  doc.setDrawColor(186, 230, 253);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, noticeW, noteBoxH, 'FD');
  doc.setFillColor(...PRIMARY);
  doc.rect(marginX, y, 2.4, noteBoxH, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(...NAVY);
  doc.text(noteLines, marginX + 5.5, y + 5.2);

  if (qrDataUrl) {
    const hintStartY = y + 5.2 + noteLines.length * 4.2 + 2.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...PRIMARY);
    doc.text('ONLINE DIGITAL REPORT ACCESS:', marginX + 5.5, hintStartY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...SLATE);
    doc.text(qrHintLines, marginX + 5.5, hintStartY + 4.1);

    // Right Framed QR Code Box
    const qrX = marginX + noticeW + noticeGap;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...PRIMARY);
    doc.setLineWidth(0.35);
    doc.rect(qrX, y, qrCardW, noteBoxH, 'FD');

    doc.setFillColor(...PRIMARY);
    doc.rect(qrX, y, qrCardW, 5.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(255, 255, 255);
    doc.text('SCAN FOR REPORT', qrX + qrCardW / 2, y + 3.6, { align: 'center' });

    const qrImgSize = Math.min(23.5, noteBoxH - 10.5);
    const qrImgX = qrX + (qrCardW - qrImgSize) / 2;
    const qrImgY = y + 6.4;
    doc.addImage(qrDataUrl, 'PNG', qrImgX, qrImgY, qrImgSize, qrImgSize);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...NAVY);
    doc.text(
      String(order.receipt_number || order.order_id || ''),
      qrX + qrCardW / 2,
      y + noteBoxH - 1.7,
      { align: 'center' }
    );
  }

  // =========================================================================
  // 7. SIGNATURE & STAMP ROW (Above pinned bottom footer)
  // =========================================================================
  const sigY = pageH - 44;
  doc.setDrawColor(...SLATE);
  doc.setLineWidth(0.25);
  doc.line(marginX, sigY, marginX + 54, sigY);
  doc.line(rightX - 58, sigY, rightX, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE);
  doc.text('Patient / Attendant Signature', marginX + 27, sigY + 4.2, { align: 'center' });
  doc.text('Reception / Cashier Signature & Stamp', rightX - 29, sigY + 4.2, { align: 'center' });

  // =========================================================================
  // 8. PINNED BOTTOM OPERATOR & AUDIT FOOTER BAND
  // =========================================================================
  const footerBoxY = pageH - 34;
  const footerBoxH = 19;

  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.rect(marginX, footerBoxY, contentW, footerBoxH, 'FD');
  doc.setFillColor(...PRIMARY);
  doc.rect(marginX, footerBoxY, contentW, 0.9, 'F');

  const empId = order.registered_by_code || '—';
  const empName = order.registered_by_name || 'Reception Desk';
  const designation = order.registered_by_role || 'Receptionist';
  const printedBy = printedByName || empName;
  const advisedBy = order.referred_by || 'Self / Walk-in';

  const drawFooterField = (xPos, yPos, label, val) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...SLATE);
    doc.text(`${label}: `, xPos, yPos);
    const lw = doc.getTextWidth(`${label}: `);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARK);
    doc.text(String(val), xPos + lw, yPos);
  };

  drawFooterField(marginX + 3.5, footerBoxY + 6.4, 'Employee ID', empId);
  drawFooterField(marginX + 62, footerBoxY + 6.4, 'Employee Name', empName);
  drawFooterField(marginX + 132, footerBoxY + 6.4, 'Designation', designation);

  drawFooterField(marginX + 3.5, footerBoxY + 12.2, 'Work Order By', empName);
  drawFooterField(marginX + 62, footerBoxY + 12.2, 'Printed By', printedBy);
  drawFooterField(marginX + 132, footerBoxY + 12.2, 'Advised By', advisedBy);

  // Micro bottom line + bottom brand edge accent
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE);
  doc.text(hospitalName, marginX, pageH - 9);
  doc.text(`Printed At: ${formatSlipDateTime(new Date())}`, rightX, pageH - 9, { align: 'right' });

  doc.setFillColor(...PRIMARY);
  doc.rect(0, pageH - 2.5, pageW, 2.5, 'F');

  return doc;
}

/**
 * Triggers native A4 PDF report printing via hidden PDF iframe (NO browser HTML print chrome!).
 */
export async function printPatientSlipPdf(options = {}) {
  const doc = await generatePatientSlipPdfDoc(options);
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

/**
 * Opens the crisp A4 PDF report in a dedicated browser PDF tab (for viewing or printing).
 */
export async function openPatientSlipPdfTab(options = {}) {
  const doc = await generatePatientSlipPdfDoc(options);
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
}

/**
 * Downloads the A4 PDF report directly.
 */
export async function downloadPatientSlipPdf(options = {}) {
  const doc = await generatePatientSlipPdfDoc(options);
  const receipt = String(options?.order?.receipt_number || 'Slip').replace(/[^a-zA-Z0-9_-]/g, '_');
  const patId = String(options?.order?.patient_id || 'Patient').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Patient_Slip_${receipt}_${patId}.pdf`);
}
