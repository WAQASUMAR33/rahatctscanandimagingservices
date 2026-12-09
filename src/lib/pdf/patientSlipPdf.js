'use client';

/**
 * Native A4 Vector PDF Report Generator for Official Patient CT Scan Slip.
 * Produces a genuine 210 × 297 mm A4 PDF document (no browser HTML print chrome,
 * no URL headers/footers) matching the hospital A4 slip layout using live branding settings.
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
  const rounded = Number.isInteger(num) ? num.toLocaleString('en-US') : num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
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
        const dataUrl = canvas.toDataURL('image/png');
        resolve({ dataUrl, width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = logoUrl;
  });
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
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182 mm
  const rightX = pageW - marginX; // 196 mm

  const hospitalName = (branding.hospital_name || 'Rahat CT Scan & Imaging Services').trim();
  const tagline = (branding.tagline || '').trim();
  const address = (branding.address || '').trim();
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const emailWeb = [branding.email, branding.website].filter(Boolean).join('  |  ');
  const regNo = (branding.registration_no || '').trim();
  const headerBanner = (branding.receipt_header_note || '').trim();
  const footerNote =
    (branding.receipt_footer_note || '').trim() ||
    'Note: Please bring this official slip along when collecting your CT scan report.';

  const items = normalizeSlipItems(order);
  const totalAmount = Number(
    order.test_fee_snapshot ?? items.reduce((sum, item) => sum + Number(item.price || 0), 0)
  );
  const discountAmount = Number(order.discount_amount ?? 0);
  const totalPayable = Number(order.net_fee ?? Math.max(0, totalAmount - discountAmount));
  const amountPaid = Number(order.amount_paid ?? totalPayable);
  const balanceDue = Math.max(0, totalPayable - amountPaid);

  const logo = await loadLogoAsPng(branding.logo_url);

  // =========================================================================
  // 1. TOP OFFICIAL HOSPITAL BRANDING HEADER
  // =========================================================================
  const headerTopY = 12;
  const logoMaxW = 26;
  const logoMaxH = 20;

  // Left logo
  if (logo?.dataUrl) {
    const ratio = Math.min(logoMaxW / logo.width, logoMaxH / logo.height);
    const drawW = logo.width * ratio;
    const drawH = logo.height * ratio;
    const offsetY = headerTopY + (logoMaxH - drawH) / 2;
    doc.addImage(logo.dataUrl, 'PNG', marginX, offsetY, drawW, drawH);
  }

  // Right balanced clinical receipt stamp box
  const stampW = 36;
  const stampH = 20;
  const stampX = rightX - stampW;
  doc.setDrawColor(40, 48, 60);
  doc.setLineWidth(0.3);
  doc.rect(stampX, headerTopY, stampW, stampH);
  doc.setFillColor(241, 245, 249);
  doc.rect(stampX, headerTopY, stampW, 5.2, 'F');
  doc.line(stampX, headerTopY + 5.2, stampX + stampW, headerTopY + 5.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text('PATIENT SLIP', stampX + stampW / 2, headerTopY + 3.6, { align: 'center' });

  doc.setFontSize(7.2);
  doc.setTextColor(30, 41, 59);
  doc.text(String(order.receipt_number || 'RCP-0001'), stampX + stampW / 2, headerTopY + 10, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(String(order.order_id || 'ORD-0001'), stampX + stampW / 2, headerTopY + 14.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(11, 85, 116);
  doc.text(String(order.payment_status || 'Paid').toUpperCase(), stampX + stampW / 2, headerTopY + 18.2, { align: 'center' });

  // Center Hospital Branding Typography
  const centerBlockW = contentW - (logo ? logoMaxW + 4 : 6) - (stampW + 4);
  const centerX = marginX + (logo ? logoMaxW + 2 : 3) + centerBlockW / 2;

  let hy = headerTopY + 4.5;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  const nameLines = doc.splitTextToSize(hospitalName.toUpperCase(), centerBlockW);
  doc.text(nameLines, centerX, hy, { align: 'center' });
  hy += nameLines.length * 4.8;

  if (tagline) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    const tagLines = doc.splitTextToSize(tagline, centerBlockW);
    doc.text(tagLines, centerX, hy, { align: 'center' });
    hy += tagLines.length * 3.8;
  }

  if (address) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const addrLines = doc.splitTextToSize(address, centerBlockW);
    doc.text(addrLines, centerX, hy, { align: 'center' });
    hy += addrLines.length * 3.4;
  }

  const contactBits = [phones ? `Ph: ${phones}` : '', emailWeb, regNo ? `Reg: ${regNo}` : '']
    .filter(Boolean)
    .join('   |   ');
  if (contactBits) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    const contactLines = doc.splitTextToSize(contactBits, centerBlockW);
    doc.text(contactLines, centerX, hy, { align: 'center' });
    hy += contactLines.length * 3.3;
  }

  if (headerBanner) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(headerBanner, centerX, hy + 0.5, { align: 'center' });
    hy += 4;
  }

  let y = Math.max(headerTopY + stampH + 3, hy + 1.5);

  // Crisp full-width header divider
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, rightX, y);
  y += 5;

  // =========================================================================
  // 2. ***Original*** CENTERED COPY LABEL
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(copyLabel, pageW / 2, y, { align: 'center' });
  y += 6.5;

  // =========================================================================
  // 3. PATIENT INFORMATION SECTION
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Patient Information:', marginX, y);
  y += 5.5;

  const infoRows = [
    ['Patient ID:', order.patient_id || '—', true],
    ['Name:', String(order.patient_name || '—').toUpperCase(), true],
    ['CNIC / National ID:', order.cnic_or_id || '—', false],
    ['Contact Number:', order.phone || '—', false],
    ['Address / City:', order.address || '—', false],
    ['Age / Gender:', `${order.age ? `${order.age} Years` : '—'}${order.gender ? ` / ${order.gender}` : ''}`, false],
    ['Patient Type:', order.priority || 'Routine', false],
    ['Order Location:', hospitalName, false],
    ['Order Date:', formatSlipDateTime(order.created_at), false],
  ];

  const labelColW = 37;
  const valColX = marginX + labelColW;
  const leftValMaxW = 86;

  // Right-side clean Order / Visit Summary box aligned with Patient Info
  const metaBoxX = 142;
  const metaBoxW = rightX - metaBoxX;
  const metaBoxTop = y - 3.5;
  const metaRows = [
    ['Receipt #', order.receipt_number || '—'],
    ['Order ID', order.order_id || '—'],
    ['Accession #', order.accession_number || '—'],
    ['Method', order.payment_method || 'Cash'],
    ['Status', order.payment_status || 'Paid'],
  ];
  const metaBoxH = metaRows.length * 6.2 + 5;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.rect(metaBoxX, metaBoxTop, metaBoxW, metaBoxH);
  let my = metaBoxTop + 5.2;
  for (const [mLabel, mVal] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    doc.text(`${mLabel}:`, metaBoxX + 2.5, my);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(String(mVal), metaBoxX + metaBoxW - 2.5, my, { align: 'right' });
    my += 6.2;
  }

  for (const [lbl, val, isBold] of infoRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    doc.text(lbl, marginX, y);

    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setTextColor(15, 23, 42);
    const wrappedVal = doc.splitTextToSize(String(val), leftValMaxW);
    doc.text(wrappedVal, valColX, y);
    y += Math.max(4.9, wrappedVal.length * 4.2 + 0.8);
  }

  y = Math.max(y + 4, metaBoxTop + metaBoxH + 6);

  // Horizontal divider
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, rightX, y);
  y += 6.5;

  // =========================================================================
  // 4. ORDER DETAILS SECTION (CPT/Test Code | Acc No. | Test Description | Price)
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Order Details', marginX, y);
  y += 5.8;

  const colCodeX = marginX;
  const colAccX = marginX + 27;
  const colDescX = marginX + 61;
  const descMaxW = rightX - colDescX - 24;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  doc.text('Test Code', colCodeX, y);
  doc.text('Acc No.', colAccX, y);
  doc.text('Test / Scan Description', colDescX, y);
  doc.text('Price', rightX, y, { align: 'right' });
  y += 5.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  for (const item of items) {
    const descLines = doc.splitTextToSize(String(item.description), descMaxW);
    doc.text(String(item.code), colCodeX, y);
    doc.text(String(item.accession), colAccX, y);
    doc.text(descLines, colDescX, y);
    doc.text(formatPkrAmount(item.price), rightX, y, { align: 'right' });
    y += Math.max(5.5, descLines.length * 4.4 + 1.4);
  }

  y += 6;
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, rightX, y);
  y += 6.5;

  // =========================================================================
  // 5. CLINICAL HISTORY SECTION
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('History', marginX, y);
  y += 5.5;

  const historyText = String(order.clinical_history || '').trim() || 'No clinical history recorded.';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  const rawHistoryLines = historyText.replace(/\r\n/g, '\n').split('\n');
  const wrappedHistory = [];
  for (const line of rawHistoryLines) {
    const parts = doc.splitTextToSize(line.trim() || ' ', contentW);
    wrappedHistory.push(...parts);
  }
  const maxHistoryLines = 12;
  const shownHistory = wrappedHistory.slice(0, maxHistoryLines);
  doc.text(shownHistory, marginX, y);
  y += Math.max(12, shownHistory.length * 4.4 + 5);

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, rightX, y);
  y += 6.5;

  // =========================================================================
  // 6. PAYMENT SECTION
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Payment', marginX, y);
  y += 5.8;

  const paymentRows = [
    ['Total Amount', `${formatPkrAmount(totalAmount)} PKR`, false],
  ];
  if (discountAmount > 0) {
    paymentRows.push([
      `Discount${order.discount_reason ? ` (${order.discount_reason})` : ''}`,
      `- ${formatPkrAmount(discountAmount)} PKR`,
      false,
    ]);
  }
  paymentRows.push(['Total Payable', `${formatPkrAmount(totalPayable)} PKR`, true]);
  paymentRows.push([`Amount Paid (${order.payment_method || 'Cash'})`, `${formatPkrAmount(amountPaid)} PKR`, false]);
  if (balanceDue > 0) {
    paymentRows.push(['Balance Due', `${formatPkrAmount(balanceDue)} PKR`, true]);
  }

  for (const [pLbl, pVal, bold] of paymentRows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(pLbl, marginX, y);
    doc.text(pVal, rightX, y, { align: 'right' });
    y += 5.3;
  }

  // Footer Note / Contract / Collection Terms
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  const notePrefixed = /^note\s*:/i.test(footerNote) ? footerNote : `Note: ${footerNote}`;
  const noteLines = doc.splitTextToSize(notePrefixed, contentW);
  doc.text(noteLines, marginX, y);

  // =========================================================================
  // 7. PINNED A4 BOTTOM OPERATOR & ADVISOR FOOTER
  // =========================================================================
  const footerLineY = pageH - 33;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(marginX, footerLineY, rightX, footerLineY);

  const empId = order.registered_by_code || '—';
  const empName = order.registered_by_name || 'Reception Desk';
  const designation = order.registered_by_role || 'Receptionist';
  const printedBy = printedByName || empName;
  const advisedBy = order.referred_by || 'Self / Walk-in';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);

  const row1Y = footerLineY + 5.5;
  doc.text(`Employee ID : ${empId}`, marginX, row1Y);
  doc.text(`Employee Name : ${empName}`, marginX + 58, row1Y);
  doc.text(`Designation : ${designation}`, marginX + 126, row1Y);

  const row2Y = row1Y + 5.5;
  doc.text(`Work Order By : ${empName}`, marginX, row2Y);
  doc.text(`Printed By : ${printedBy}`, marginX + 58, row2Y);

  const row3Y = row2Y + 5.5;
  doc.text(`Scan Advised By : ${advisedBy}`, marginX, row3Y);
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Printed At : ${formatSlipDateTime(new Date())}`, rightX, row3Y, { align: 'right' });

  // Subtle bottom border line
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(marginX, pageH - 11, rightX, pageH - 11);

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
