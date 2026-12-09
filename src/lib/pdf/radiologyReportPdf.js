'use client';

import { htmlToPdfBlocks, stripHtmlToText } from '@/lib/utils/richText';
import { buildPublicReportUrl, generateQrDataUrl } from '@/lib/utils/qrCode';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * Formats dates exactly like the hospital report format: "28 November 2026 - 14:03 PM"
 */
export function formatReportDate(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  const day = pad(d.getDate());
  const month = MONTHS[d.getMonth()];
  const year = d.getFullYear();
  const hours24 = d.getHours();
  const mins = pad(d.getMinutes());
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  return `${day} ${month} ${year} - ${pad(hours24)}:${mins} ${ampm}`;
}

export function buildReportProcedureTitle(report = {}) {
  if (Array.isArray(report.ordered_tests) && report.ordered_tests.length > 0) {
    return report.ordered_tests
      .map((t) => `${t.test_id_snapshot || ''} - ${t.test_title_snapshot || ''}`.replace(/^\s*-\s*/, '').trim())
      .filter(Boolean)
      .join('  |  ')
      .toUpperCase();
  }
  const code = String(report.test_id_snapshot || '').trim();
  const title = String(report.test_title_snapshot || 'CT SCAN DIAGNOSTIC REPORT').trim();
  return (code ? `${code} - ${title}` : title).toUpperCase();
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

export async function generateRadiologyReportPdfDoc({ branding = {}, report = {} } = {}) {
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
  const maxContentY = 248; // reserve bottom space for electronic signature, clinical notes list & page counter

  const hospitalName = (branding.hospital_name || 'Rahat CT Scan & Imaging Services').trim();
  const tagline = (branding.tagline || '').trim();
  const address = (branding.address || '').trim();
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const emailWeb = [branding.email, branding.website].filter(Boolean).join('  |  ');
  const regNo = (branding.registration_no || '').trim();

  const qrUrl = buildPublicReportUrl(report);
  const [logo, qrDataUrl] = await Promise.all([
    loadLogoAsPng(branding.logo_url),
    qrUrl ? generateQrDataUrl(qrUrl, 220) : Promise.resolve(null),
  ]);
  const reportTimestamp = formatReportDate(report.finalized_at || report.updated_at || report.created_at);
  const printTimestamp = formatReportDate(new Date());
  const procedureTitle = buildReportProcedureTitle(report);

  // Draws top branding header on page 1 (and continuation pages)
  const drawHeader = () => {
    const headerTopY = 10;
    const logoMaxW = 28;
    const logoMaxH = 20;

    if (logo?.dataUrl) {
      const ratio = Math.min(logoMaxW / logo.width, logoMaxH / logo.height);
      const drawW = logo.width * ratio;
      const drawH = logo.height * ratio;
      const offsetY = headerTopY + (logoMaxH - drawH) / 2;
      doc.addImage(logo.dataUrl, 'PNG', marginX, offsetY, drawW, drawH);
    }

    // Right clinical Report Reference Stamp Box
    const stampW = 38;
    const stampH = 20;
    const stampX = rightX - stampW;
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.3);
    doc.rect(stampX, headerTopY, stampW, stampH);
    doc.setFillColor(241, 245, 249);
    doc.rect(stampX, headerTopY, stampW, 5.2, 'F');
    doc.line(stampX, headerTopY + 5.2, stampX + stampW, headerTopY + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    doc.text('RADIOLOGY REPORT', stampX + stampW / 2, headerTopY + 3.6, { align: 'center' });

    doc.setFontSize(7.2);
    doc.text(String(report.report_id || 'RPT-0001'), stampX + stampW / 2, headerTopY + 10, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    doc.text(String(report.order_id || 'ORD-0001'), stampX + stampW / 2, headerTopY + 14.2, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(11, 85, 116);
    doc.text(String(report.status || 'Finalized').toUpperCase(), stampX + stampW / 2, headerTopY + 18.2, { align: 'center' });

    // Center Branding Block (no extra receipt_header_note banner line)
    const centerBlockW = contentW - (logo ? logoMaxW + 4 : 6) - (stampW + 4);
    const centerX = marginX + (logo ? logoMaxW + 2 : 3) + centerBlockW / 2;

    let hy = headerTopY + 4.5;
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    const nameLines = doc.splitTextToSize(hospitalName.toUpperCase(), centerBlockW);
    doc.text(nameLines, centerX, hy, { align: 'center' });
    hy += nameLines.length * 4.7;

    if (tagline) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      const tagLines = doc.splitTextToSize(tagline, centerBlockW);
      doc.text(tagLines, centerX, hy, { align: 'center' });
      hy += tagLines.length * 3.7;
    }

    if (address) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(30, 41, 59);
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
      doc.setTextColor(51, 65, 85);
      const contactLines = doc.splitTextToSize(contactBits, centerBlockW);
      doc.text(contactLines, centerX, hy, { align: 'center' });
      hy += contactLines.length * 3.3;
    }

    const bottomY = Math.max(headerTopY + stampH + 2.5, hy + 1.5);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.65);
    doc.line(marginX, bottomY, rightX, bottomY);
    return bottomY + 6;
  };

  let y = drawHeader();

  const ensureSpace = (neededMm = 8) => {
    if (y + neededMm > maxContentY) {
      doc.addPage();
      y = drawHeader();
    }
  };

  // =========================================================================
  // 2. PATIENT INFORMATION BLOCK (Matching exact 2-column paired layout)
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Patient Information:', marginX, y);
  y += 6.5;

  const col1LabelX = marginX;
  const col1ValX = marginX + 42;
  const col2LabelX = marginX + 98;
  const col2ValX = marginX + 132;

  const guardianFormatted = report.guardian_name
    ? `${report.guardian_relation ? `${report.guardian_relation} ` : ''}${String(report.guardian_name).trim().toUpperCase()}`
    : '—';

  const pairedRows = [
    ['Patient ID:', report.patient_id || '—', 'Gender:', report.gender || '—'],
    ['Name:', String(report.patient_name || '—').toUpperCase(), 'Age:', report.age ? `${report.age} Years` : '—'],
    ['Father/Husband Name:', guardianFormatted, 'Order #:', report.order_id || '—'],
    ['CNIC / ID:', report.cnic_or_id || '—', 'Accession #:', report.accession_number || '—'],
    ['Contact Number:', report.phone || '—', 'Referred By:', report.referred_by || 'Self / Walk-in'],
    ['Address:', report.address || '—', 'Report ID:', report.report_id || '—'],
  ];

  doc.setFontSize(9.2);
  for (const [l1, v1, l2, v2] of pairedRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(l1, col1LabelX, y);
    doc.text(l2, col2LabelX, y);

    doc.setFont('helvetica', l1 === 'Name:' || l1 === 'Patient ID:' ? 'bold' : 'normal');
    doc.setTextColor(0, 0, 0);
    const w1 = doc.splitTextToSize(String(v1), 52);
    const w2 = doc.splitTextToSize(String(v2), rightX - col2ValX);
    doc.text(w1, col1ValX, y);
    doc.setFont('helvetica', 'normal');
    doc.text(w2, col2ValX, y);
    y += Math.max(5.2, Math.max(w1.length, w2.length) * 4.4 + 0.8);
  }

  // Printing Date row across full width
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  doc.text('Printing Date:', col1LabelX, y);
  doc.setTextColor(0, 0, 0);
  doc.text(printTimestamp, col1ValX, y);
  y += 6;

  // Thick solid divider line beneath Patient Information (matching uploaded report photo)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.65);
  doc.line(marginX, y, rightX, y);
  y += 6.5;

  // =========================================================================
  // 3. BOLD UPPERCASE TEST / PROCEDURE TITLE
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(0, 0, 0);
  const titleLines = doc.splitTextToSize(procedureTitle, contentW);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 4.8 + 4;

  // Helper to render structured rich-text blocks with automatic page-break support
  const renderRichBlocks = (rawHtml, { indentX = marginX + 3, defaultBold = false } = {}) => {
    const blocks = htmlToPdfBlocks(rawHtml);
    if (blocks.length === 0) return;

    const maxW = rightX - indentX;
    doc.setFontSize(9.4);

    for (const blk of blocks) {
      if (blk.type === 'spacer') {
        y += 2.6;
        continue;
      }
      if (blk.type === 'hr') {
        ensureSpace(5);
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.25);
        doc.line(indentX, y, rightX, y);
        y += 4;
        continue;
      }

      if (blk.type === 'heading') {
        ensureSpace(7);
        y += 1.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.8);
        doc.setTextColor(0, 0, 0);
        const hLines = doc.splitTextToSize(blk.fullText || blk.text, maxW);
        doc.text(hLines, indentX, y);
        y += hLines.length * 4.6 + 1.5;
        doc.setFontSize(9.4);
        continue;
      }

      const prefix = blk.type === 'bullet' ? '- ' : blk.type === 'numbered' ? blk.prefix || '' : '';
      const lineStartX = blk.type === 'bullet' || blk.type === 'numbered' ? indentX + 1.5 : indentX;
      const lineMaxW = rightX - lineStartX;

      if (blk.leadBold) {
        const combined = `${prefix}${blk.leadBold}${blk.text || ''}`;
        const wrapped = doc.splitTextToSize(combined, lineMaxW);
        ensureSpace(wrapped.length * 4.5 + 2);

        // Render first line with bold lead-in, remaining lines normal
        const firstLine = wrapped[0] || '';
        const leadWithPrefix = `${prefix}${blk.leadBold}`;
        if (firstLine.startsWith(leadWithPrefix)) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(0, 0, 0);
          doc.text(leadWithPrefix, lineStartX, y);
          const leadW = doc.getTextWidth(leadWithPrefix);
          doc.setFont('helvetica', defaultBold ? 'bold' : 'normal');
          doc.text(firstLine.slice(leadWithPrefix.length), lineStartX + leadW, y);
        } else {
          doc.setFont('helvetica', defaultBold ? 'bold' : 'normal');
          doc.setTextColor(0, 0, 0);
          doc.text(firstLine, lineStartX, y);
        }

        if (wrapped.length > 1) {
          doc.setFont('helvetica', defaultBold ? 'bold' : 'normal');
          for (let i = 1; i < wrapped.length; i += 1) {
            y += 4.5;
            ensureSpace(5);
            doc.text(wrapped[i], lineStartX, y);
          }
        }
        y += 5.2;
      } else {
        const full = `${prefix}${blk.text || ''}`;
        const wrapped = doc.splitTextToSize(full, lineMaxW);
        ensureSpace(wrapped.length * 4.5 + 2);
        doc.setFont('helvetica', blk.bold || defaultBold ? 'bold' : 'normal');
        doc.setTextColor(0, 0, 0);
        for (let i = 0; i < wrapped.length; i += 1) {
          if (i > 0) {
            y += 4.5;
            ensureSpace(5);
          }
          doc.text(wrapped[i], lineStartX, y);
        }
        y += 5.2;
      }
    }
  };

  // =========================================================================
  // 4. HISTORY SECTION
  // =========================================================================
  const historyContent = stripHtmlToText(report.clinical_indication)
    ? report.clinical_indication
    : report.clinical_history || '';
  if (stripHtmlToText(historyContent)) {
    ensureSpace(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(0, 0, 0);
    doc.text('History:', marginX, y);
    y += 5.2;
    renderRichBlocks(historyContent, { indentX: marginX + 3 });
    y += 3;
  }

  // =========================================================================
  // 5. RESULT SECTION (Technique + Findings)
  // =========================================================================
  ensureSpace(16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(0, 0, 0);
  doc.text(`Result (${reportTimestamp}):`, marginX, y);
  y += 5.5;

  if (stripHtmlToText(report.technique)) {
    const techPlain = stripHtmlToText(report.technique);
    const techLines = doc.splitTextToSize(`Technique: ${techPlain}`, contentW - 3);
    ensureSpace(techLines.length * 4.6 + 3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.4);
    doc.setTextColor(0, 0, 0);
    doc.text(techLines, marginX + 3, y);
    y += techLines.length * 4.6 + 1.5;
  }

  if (stripHtmlToText(report.findings)) {
    ensureSpace(10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.4);
    doc.setTextColor(0, 0, 0);
    doc.text('Findings:', marginX + 3, y);
    y += 6;
    renderRichBlocks(report.findings, { indentX: marginX + 3 });
    y += 3.5;
  }

  // =========================================================================
  // 6. IMPRESSION SECTION
  // =========================================================================
  if (stripHtmlToText(report.impression)) {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(0, 0, 0);
    doc.text(`Impression (${reportTimestamp}):`, marginX, y);
    y += 5.5;
    renderRichBlocks(report.impression, { indentX: marginX + 3, defaultBold: false });
    y += 3;
  }

  // =========================================================================
  // 7. RECOMMENDATIONS SECTION (When present)
  // =========================================================================
  if (stripHtmlToText(report.recommendations)) {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(0, 0, 0);
    doc.text('Recommendations:', marginX, y);
    y += 5.5;
    renderRichBlocks(report.recommendations, { indentX: marginX + 3 });
  }

  // =========================================================================
  // 8. PINNED BOTTOM ELECTRONIC SIGNATURE, CLINICAL NOTES LIST & PAGE NUMBER ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  const radiologistName = report.radiologist_name || 'Consultant Radiologist';
  const qual = report.radiologist_department ? ` (${report.radiologist_department})` : '';
  const signLine = `Electronically Signed and Verified by Consultant, RADIOLOGIST ${radiologistName}${qual}`;
  const clinicalNotesList = [
    'Findings are based on the current examination and are subject to its inherent limitations.',
    'Clinical correlation is advised. Repeat or additional imaging may be performed if clinically indicated.',
    'This report is intended for treatment purposes only and is not valid for medico-legal purposes.',
  ];

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    const sigTopY = pageH - 42;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.45);
    doc.line(marginX, sigTopY, rightX, sigTopY);

    const qrBlockW = qrDataUrl ? 26 : 0;
    const footerTextW = qrDataUrl ? contentW - qrBlockW - 5 : contentW;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(0, 0, 0);
    doc.text(signLine, marginX, sigTopY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text('Clinical Notes:', marginX, sigTopY + 10.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(30, 41, 59);
    doc.setFillColor(30, 41, 59);
    let ny = sigTopY + 14.4;
    for (const point of clinicalNotesList) {
      doc.circle(marginX + 2.2, ny - 0.9, 0.55, 'F');
      const wrapped = doc.splitTextToSize(point, footerTextW - 5.5);
      doc.text(wrapped, marginX + 4.8, ny);
      ny += wrapped.length * 3.8 + 0.8;
    }

    // Bottom-right Verification QR Code on every page
    if (qrDataUrl) {
      const qrBoxX = rightX - qrBlockW;
      const qrBoxY = sigTopY + 2;
      const qrBoxH = 26.5;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(11, 85, 116);
      doc.setLineWidth(0.3);
      doc.rect(qrBoxX, qrBoxY, qrBlockW, qrBoxH, 'FD');

      doc.addImage(qrDataUrl, 'PNG', qrBoxX + 2.5, qrBoxY + 1.4, 21, 21);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.6);
      doc.setTextColor(11, 85, 116);
      doc.text('SCAN TO VERIFY', qrBoxX + qrBlockW / 2, qrBoxY + qrBoxH - 1.3, { align: 'center' });
    }

    // Bottom horizontal line + centered page number ("1 of 1")
    const bottomRuleY = pageH - 12;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.45);
    doc.line(marginX, bottomRuleY, rightX, bottomRuleY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 0, 0);
    doc.text(`${p} of ${totalPages}`, pageW / 2, pageH - 6.8, { align: 'center' });
  }

  return doc;
}

export async function printRadiologyReportPdf(options = {}) {
  const doc = await generateRadiologyReportPdfDoc(options);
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

export async function openRadiologyReportPdfTab(options = {}) {
  const doc = await generateRadiologyReportPdfDoc(options);
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
}

export async function downloadRadiologyReportPdf(options = {}) {
  const doc = await generateRadiologyReportPdfDoc(options);
  const repId = String(options?.report?.report_id || 'Report').replace(/[^a-zA-Z0-9_-]/g, '_');
  const patId = String(options?.report?.patient_id || 'Patient').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Radiology_Report_${repId}_${patId}.pdf`);
}
