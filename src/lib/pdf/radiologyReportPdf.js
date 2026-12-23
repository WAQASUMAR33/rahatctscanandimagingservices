'use client';

import { convertToParagraphRuns, htmlToPdfBlocks, stripHtmlToText } from '@/lib/utils/richText';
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

export function resolveReportScanDate(report = {}) {
  return (
    report.scan_completed_at ||
    report.scan_date ||
    report.order_created_at ||
    report.registered_at ||
    report.created_at ||
    null
  );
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

export async function generateRadiologyReportPdfDoc({ branding = {}, report = {}, paragraphMode = true } = {}) {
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
  const maxContentY = 258; // reserve compact bottom space for electronic signature, clinical notes paragraph & page counter
  const bodyFontSize = 9.0;
  const bodyLineStep = 4.15;
  const bodyParaGap = 0.9;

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
  const scanTimestamp = formatReportDate(resolveReportScanDate(report));
  const printTimestamp = formatReportDate(new Date());
  const procedureTitle = buildReportProcedureTitle(report);

  // Draws top branding header on page 1 (and continuation pages)
  const drawHeader = () => {
    const headerTopY = 8;
    const logoMaxW = 44;
    const logoMaxH = 30;

    if (logo?.dataUrl) {
      const ratio = Math.min(logoMaxW / logo.width, logoMaxH / logo.height);
      const drawW = logo.width * ratio;
      const drawH = logo.height * ratio;
      const offsetY = headerTopY + (logoMaxH - drawH) / 2;
      doc.addImage(logo.dataUrl, 'PNG', marginX, offsetY, drawW, drawH);
    }

    // Right clinical Report Reference Stamp Box (vertically centered with larger logo)
    const stampW = 38;
    const stampH = 21;
    const stampX = rightX - stampW;
    const stampY = headerTopY + (logo ? (logoMaxH - stampH) / 2 : 0);
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.3);
    doc.rect(stampX, stampY, stampW, stampH);
    doc.setFillColor(241, 245, 249);
    doc.rect(stampX, stampY, stampW, 5.2, 'F');
    doc.line(stampX, stampY + 5.2, stampX + stampW, stampY + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    doc.text('RADIOLOGY REPORT', stampX + stampW / 2, stampY + 3.6, { align: 'center' });

    doc.setFontSize(7.2);
    doc.text(String(report.report_id || 'RPT-0001'), stampX + stampW / 2, stampY + 10.2, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    doc.text(String(report.order_id || 'ORD-0001'), stampX + stampW / 2, stampY + 14.5, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(11, 85, 116);
    doc.text(String(report.status || 'Finalized').toUpperCase(), stampX + stampW / 2, stampY + 18.8, { align: 'center' });

    // Center Branding Block (no extra receipt_header_note banner line)
    const centerBlockW = contentW - (logo ? logoMaxW + 4 : 6) - (stampW + 4);
    const centerX = marginX + (logo ? logoMaxW + 2 : 3) + centerBlockW / 2;

    let hy = headerTopY + (logo ? 7.5 : 4.5);
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.2);
    const nameLines = doc.splitTextToSize(hospitalName.toUpperCase(), centerBlockW);
    doc.text(nameLines, centerX, hy, { align: 'center' });
    hy += nameLines.length * 4.7;

    if (tagline) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(15, 23, 42);
      const tagLines = doc.splitTextToSize(tagline, centerBlockW);
      doc.text(tagLines, centerX, hy, { align: 'center' });
      hy += tagLines.length * 3.7;
    }

    if (address) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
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
      doc.setFontSize(7.3);
      doc.setTextColor(51, 65, 85);
      const contactLines = doc.splitTextToSize(contactBits, centerBlockW);
      doc.text(contactLines, centerX, hy, { align: 'center' });
      hy += contactLines.length * 3.3;
    }

    const bottomY = Math.max(stampY + stampH + 2.5, headerTopY + (logo ? logoMaxH : 0) + 1.5, hy + 1.5);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.65);
    doc.line(marginX, bottomY, rightX, bottomY);
    return bottomY + 5.8;
  };

  let y = drawHeader();

  const ensureSpace = (neededMm = 7) => {
    if (y + neededMm > maxContentY) {
      const prevFont = doc.getFont();
      const prevSize = doc.getFontSize();
      doc.addPage();
      y = drawHeader();
      doc.setFont(prevFont.fontName || 'helvetica', prevFont.fontStyle || 'normal');
      doc.setFontSize(prevSize || bodyFontSize);
      doc.setTextColor(0, 0, 0);
    }
  };

  // =========================================================================
  // 2. PATIENT INFORMATION BLOCK (Matching exact 2-column paired layout)
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text('Patient Information:', marginX, y);
  y += 5.5;

  const col1LabelX = marginX;
  const col1ValX = marginX + 41;
  const col2LabelX = marginX + 98;
  const col2ValX = marginX + 131;

  const guardianFormatted = report.guardian_name
    ? `${report.guardian_relation ? `${report.guardian_relation} ` : ''}${String(report.guardian_name).trim().toUpperCase()}`
    : '—';

  const pairedRows = [
    ['Patient ID:', report.patient_id || '—', 'Gender:', report.gender || '—'],
    ['Name:', String(report.patient_name || '—').toUpperCase(), 'Age:', report.age ? `${report.age} Years` : '—'],
    ['Father/Husband Name:', guardianFormatted, 'Order #:', report.order_id || '—'],
    ['CNIC / ID:', report.cnic_or_id || '—', 'Accession #:', report.accession_number || '—'],
    ['Contact Number:', report.phone || '—', 'Report ID:', report.report_id || '—'],
    ['Address:', report.address || '—', 'Scan Date:', scanTimestamp],
    ['', '', 'Printing Date:', printTimestamp],
  ];

  doc.setFontSize(8.9);
  for (const [l1, v1, l2, v2] of pairedRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    if (l1) doc.text(l1, col1LabelX, y);
    if (l2) doc.text(l2, col2LabelX, y);

    const isBoldCol1 = l1 === 'Name:' || l1 === 'Patient ID:';
    doc.setFont('helvetica', isBoldCol1 ? 'bold' : 'normal');
    doc.setTextColor(0, 0, 0);
    const w1 = v1 ? doc.splitTextToSize(String(v1), 54) : [];
    if (w1.length) doc.text(w1, col1ValX, y);

    doc.setFont('helvetica', 'normal');
    const w2 = v2 ? doc.splitTextToSize(String(v2), rightX - col2ValX - 1) : [];
    if (w2.length) doc.text(w2, col2ValX, y);
    y += Math.max(4.6, Math.max(w1.length, w2.length, 1) * 4.1 + 0.6);
  }

  y += 1.0;

  // Thick solid divider line beneath Patient Information (matching uploaded report photo)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.65);
  doc.line(marginX, y, rightX, y);
  y += 5.8;

  // =========================================================================
  // 3. BOLD UPPERCASE TEST / PROCEDURE TITLE
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(0, 0, 0);
  const titleLines = doc.splitTextToSize(procedureTitle, contentW - 1);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 4.5 + 3.2;

  // Safe single-line drawer that guarantees exact font, size, color, and A4 right-margin fit across page breaks
  const drawBodyLine = (text, x, { bold = false, fontSize = bodyFontSize } = {}) => {
    ensureSpace(bodyLineStep + 1);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(0, 0, 0);
    doc.text(String(text || ''), x, y);
  };

  // Renders inline mixed simple + bold paragraph runs with full justification & exact A4 right-margin wrapping
  const renderParagraphRuns = (rawHtml, { indentX = marginX + 3, defaultBold = false, justify = true } = {}) => {
    const runs = convertToParagraphRuns(rawHtml);
    if (runs.length === 0) return;

    const maxW = Math.max(40, rightX - indentX - 1.5);
    const measureToken = (text, bold) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(bodyFontSize);
      return doc.getTextWidth(text);
    };

    // Group adjacent non-space segments into atomic word clusters so punctuation (e.g. <strong>VUJ</strong>.) never splits across lines
    const units = [];
    let activeCluster = null;
    const flushCluster = () => {
      if (activeCluster && activeCluster.parts.length > 0) {
        units.push(activeCluster);
      }
      activeCluster = null;
    };

    for (const run of runs) {
      const isBold = Boolean(run.bold || defaultBold);
      const parts = String(run.text || '').split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          flushCluster();
          const prevUnit = units[units.length - 1];
          if (!prevUnit || !prevUnit.isSpace) {
            units.push({ isSpace: true, text: ' ', bold: false, width: measureToken(' ', false) });
          }
        } else {
          const w = measureToken(part, isBold);
          if (!activeCluster) {
            activeCluster = { isSpace: false, parts: [{ text: part, bold: isBold, width: w }], width: w };
          } else {
            activeCluster.parts.push({ text: part, bold: isBold, width: w });
            activeCluster.width += w;
          }
        }
      }
    }
    flushCluster();

    const lines = [];
    let currentLine = [];
    let currentW = 0;

    const pushCurrentLine = () => {
      while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
        currentLine.pop();
      }
      if (currentLine.length > 0) lines.push(currentLine);
      currentLine = [];
      currentW = 0;
    };

    for (const unit of units) {
      if (unit.isSpace && currentLine.length === 0) continue;

      if (currentLine.length > 0 && currentW + unit.width > maxW) {
        pushCurrentLine();
        if (unit.isSpace) continue;
      }

      // If a single long unbreakable word cluster exceeds maxW, split safely via jsPDF
      if (currentLine.length === 0 && !unit.isSpace && unit.width > maxW) {
        const plainWord = unit.parts.map((p) => p.text).join('');
        const wordBold = Boolean(unit.parts[0]?.bold);
        doc.setFont('helvetica', wordBold ? 'bold' : 'normal');
        doc.setFontSize(bodyFontSize);
        const chunks = doc.splitTextToSize(plainWord, maxW);
        for (let c = 0; c < chunks.length; c += 1) {
          const ch = chunks[c];
          const cw = measureToken(ch, wordBold);
          const chunkUnit = { isSpace: false, parts: [{ text: ch, bold: wordBold, width: cw }], width: cw };
          if (c < chunks.length - 1) {
            lines.push([chunkUnit]);
          } else {
            currentLine = [chunkUnit];
            currentW = cw;
          }
        }
        continue;
      }

      currentLine.push(unit);
      currentW += unit.width;
    }
    pushCurrentLine();

    for (let i = 0; i < lines.length; i += 1) {
      if (i > 0) y += bodyLineStep;
      ensureSpace(bodyLineStep + 1);

      const lineUnits = lines[i];
      const isLastLine = i === lines.length - 1;
      const spaceCount = lineUnits.reduce((acc, u) => acc + (u.isSpace ? 1 : 0), 0);
      const naturalW = lineUnits.reduce((acc, u) => acc + u.width, 0);
      const remaining = Math.max(0, maxW - naturalW);
      // Full typographic justification on every line except the final line of the paragraph
      const extraPerSpace = justify && !isLastLine && spaceCount > 0 ? remaining / spaceCount : 0;

      let cursorX = indentX;
      for (const u of lineUnits) {
        if (u.isSpace) {
          cursorX += u.width + extraPerSpace;
          continue;
        }
        for (const seg of u.parts) {
          doc.setFont('helvetica', seg.bold ? 'bold' : 'normal');
          doc.setFontSize(bodyFontSize);
          doc.setTextColor(0, 0, 0);
          doc.text(seg.text, cursorX, y);
          cursorX += seg.width;
        }
      }
    }
    y += bodyLineStep + bodyParaGap;
  };

  // Helper to render structured rich-text blocks with strict A4 width wrapping & automatic page-break support
  const renderRichBlocks = (rawHtml, { indentX = marginX + 3, defaultBold = false } = {}) => {
    if (paragraphMode) {
      renderParagraphRuns(rawHtml, { indentX, defaultBold });
      return;
    }
    const blocks = htmlToPdfBlocks(rawHtml);
    if (blocks.length === 0) return;

    const maxW = Math.max(40, rightX - indentX - 1.5);

    for (const blk of blocks) {
      if (blk.type === 'spacer') {
        y += 2.0;
        continue;
      }
      if (blk.type === 'hr') {
        ensureSpace(4.5);
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.25);
        doc.line(indentX, y, rightX, y);
        y += 3.5;
        continue;
      }

      if (blk.type === 'heading') {
        y += 1.2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.4);
        doc.setTextColor(0, 0, 0);
        const hLines = doc.splitTextToSize(String(blk.fullText || blk.text || ''), maxW);
        for (let i = 0; i < hLines.length; i += 1) {
          if (i > 0) y += 4.3;
          drawBodyLine(hLines[i], indentX, { bold: true, fontSize: 9.4 });
        }
        y += 4.8;
        continue;
      }

      const prefix = blk.type === 'bullet' ? '- ' : blk.type === 'numbered' ? blk.prefix || '' : '';
      const lineStartX = blk.type === 'bullet' || blk.type === 'numbered' ? indentX + 1.5 : indentX;
      const lineMaxW = Math.max(40, rightX - lineStartX - 1.5);

      if (blk.leadBold) {
        const leadWithPrefix = `${prefix}${blk.leadBold}`;
        const restText = String(blk.text || '').trim();

        // Measure bold lead-in accurately BEFORE wrapping the remaining normal text
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(bodyFontSize);
        const leadW = doc.getTextWidth(leadWithPrefix);

        if (leadW < lineMaxW * 0.75 && restText) {
          // Wrap the rest text against remaining width for line 1, then full width for lines 2..N
          const restFirstWidth = Math.max(20, lineMaxW - leadW - 1);
          doc.setFont('helvetica', defaultBold ? 'bold' : 'normal');
          doc.setFontSize(bodyFontSize);
          const words = restText.split(/\s+/);
          let line1Rest = '';
          let splitIdx = 0;
          for (let w = 0; w < words.length; w += 1) {
            const cand = line1Rest ? `${line1Rest} ${words[w]}` : ` ${words[w]}`;
            if (doc.getTextWidth(cand) <= restFirstWidth) {
              line1Rest = cand;
              splitIdx = w + 1;
            } else {
              break;
            }
          }

          ensureSpace(bodyLineStep + 1);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(bodyFontSize);
          doc.setTextColor(0, 0, 0);
          doc.text(leadWithPrefix, lineStartX, y);
          if (line1Rest) {
            doc.setFont('helvetica', defaultBold ? 'bold' : 'normal');
            doc.setFontSize(bodyFontSize);
            doc.text(line1Rest, lineStartX + leadW, y);
          }

          const remainingText = words.slice(splitIdx).join(' ');
          if (remainingText) {
            doc.setFont('helvetica', defaultBold ? 'bold' : 'normal');
            doc.setFontSize(bodyFontSize);
            const tailLines = doc.splitTextToSize(remainingText, lineMaxW);
            for (let i = 0; i < tailLines.length; i += 1) {
              y += bodyLineStep;
              drawBodyLine(tailLines[i], lineStartX, { bold: defaultBold });
            }
          }
          y += bodyLineStep + bodyParaGap;
        } else {
          // Long bold lead-in: wrap cleanly with bold width
          const combined = `${leadWithPrefix}${restText ? ` ${restText}` : ''}`;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(bodyFontSize);
          const wrapped = doc.splitTextToSize(combined, lineMaxW);
          for (let i = 0; i < wrapped.length; i += 1) {
            if (i > 0) y += bodyLineStep;
            drawBodyLine(wrapped[i], lineStartX, { bold: i === 0 || defaultBold });
          }
          y += bodyLineStep + bodyParaGap;
        }
      } else {
        const isBold = Boolean(blk.bold || defaultBold);
        const full = `${prefix}${blk.text || ''}`;
        // CRITICAL: set EXACT font weight & size BEFORE splitTextToSize so bold text NEVER overflows A4 right margin!
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(bodyFontSize);
        const wrapped = doc.splitTextToSize(full, lineMaxW);
        for (let i = 0; i < wrapped.length; i += 1) {
          if (i > 0) y += bodyLineStep;
          drawBodyLine(wrapped[i], lineStartX, { bold: isBold });
        }
        y += bodyLineStep + bodyParaGap;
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
    ensureSpace(11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(0, 0, 0);
    doc.text('History:', marginX, y);
    y += 4.8;
    renderRichBlocks(historyContent, { indentX: marginX + 3 });
    y += 2.0;
  }

  // =========================================================================
  // 5. RESULT SECTION (Technique + Findings)
  // =========================================================================
  ensureSpace(14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(0, 0, 0);
  doc.text(`Result (${reportTimestamp}):`, marginX, y);
  y += 5.0;

  if (stripHtmlToText(report.technique)) {
    const techPlain = stripHtmlToText(report.technique).replace(/^technique\s*:\s*/i, '');
    if (paragraphMode) {
      renderParagraphRuns(`Technique: ${techPlain}`, { indentX: marginX + 3, defaultBold: false, justify: true });
      y += 0.4;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(bodyFontSize);
      const techLines = doc.splitTextToSize(`Technique: ${techPlain}`, contentW - 4.5);
      for (let i = 0; i < techLines.length; i += 1) {
        if (i > 0) y += bodyLineStep;
        drawBodyLine(techLines[i], marginX + 3, { bold: false });
      }
      y += bodyLineStep + 1.2;
    }
  }

  if (stripHtmlToText(report.findings)) {
    ensureSpace(9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(bodyFontSize);
    doc.setTextColor(0, 0, 0);
    doc.text('Findings:', marginX + 3, y);
    y += 5.0;
    renderRichBlocks(report.findings, { indentX: marginX + 3 });
    y += 2.2;
  }

  // =========================================================================
  // 6. IMPRESSION SECTION
  // =========================================================================
  if (stripHtmlToText(report.impression)) {
    ensureSpace(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(0, 0, 0);
    doc.text(`Impression (${reportTimestamp}):`, marginX, y);
    y += 5.0;
    renderRichBlocks(report.impression, { indentX: marginX + 3, defaultBold: false });
    y += 2.0;
  }

  // =========================================================================
  // 7. RECOMMENDATIONS SECTION (When present)
  // =========================================================================
  if (stripHtmlToText(report.recommendations)) {
    ensureSpace(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(0, 0, 0);
    doc.text('Recommendations:', marginX, y);
    y += 5.0;
    renderRichBlocks(report.recommendations, { indentX: marginX + 3 });
  }

  // =========================================================================
  // 8. PINNED BOTTOM ELECTRONIC SIGNATURE, COMPACT CLINICAL NOTES PARAGRAPH & PAGE NUMBER
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  const radiologistName = report.radiologist_name || 'Consultant Radiologist';
  const qual = report.radiologist_department ? ` (${report.radiologist_department})` : '';
  const signLine = `Electronically Signed and Verified by Consultant, RADIOLOGIST ${radiologistName}${qual}`;
  const clinicalNotesParagraph =
    'Clinical Notes: Findings are based on the current examination and are subject to its inherent limitations. Clinical correlation is advised. Repeat or additional imaging may be performed if clinically indicated. This report is intended for treatment purposes only and is not valid for medico-legal purposes.';

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    const sigTopY = pageH - 36;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.45);
    doc.line(marginX, sigTopY, rightX, sigTopY);

    const qrBlockW = qrDataUrl ? 23 : 0;
    const footerTextW = qrDataUrl ? contentW - qrBlockW - 5 : contentW;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(0, 0, 0);
    doc.text(signLine, marginX, sigTopY + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(30, 41, 59);
    const wrappedNotes = doc.splitTextToSize(clinicalNotesParagraph, footerTextW);
    doc.text(wrappedNotes, marginX, sigTopY + 9.6, { lineHeightFactor: 1.32 });

    // Bottom-right Verification QR Code on every page
    if (qrDataUrl) {
      const qrBoxX = rightX - qrBlockW;
      const qrBoxY = sigTopY + 1.4;
      const qrBoxH = 22.4;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(11, 85, 116);
      doc.setLineWidth(0.3);
      doc.rect(qrBoxX, qrBoxY, qrBlockW, qrBoxH, 'FD');

      doc.addImage(qrDataUrl, 'PNG', qrBoxX + 2.2, qrBoxY + 1.1, 18.6, 18.6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.2);
      doc.setTextColor(11, 85, 116);
      doc.text('SCAN TO VERIFY', qrBoxX + qrBlockW / 2, qrBoxY + qrBoxH - 1, { align: 'center' });
    }

    // Bottom horizontal line + centered page number ("1 of 1")
    const bottomRuleY = pageH - 10.5;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.45);
    doc.line(marginX, bottomRuleY, rightX, bottomRuleY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(0, 0, 0);
    doc.text(`${p} of ${totalPages}`, pageW / 2, pageH - 5.8, { align: 'center' });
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
