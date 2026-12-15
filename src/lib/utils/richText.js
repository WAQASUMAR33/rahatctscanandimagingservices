/**
 * Safe rich-text HTML utilities for clinical radiology reports.
 * Works identically in browser (React components) and Node.js (API routes).
 */

const BLOCK_OR_INLINE_TAG_RE = /<\/?(p|div|br|strong|b|em|i|u|s|strike|sub|sup|ul|ol|li|h[1-6]|blockquote|hr|span|font|table|thead|tbody|tr|th|td)(\s[^>]*)?>/i;

const ALLOWED_TAGS = new Set([
  'p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
  'sub', 'sup', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4',
  'blockquote', 'hr', 'span', 'font', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
]);

const ALLOWED_STYLE_PROPS = new Set([
  'text-align',
  'color',
  'background-color',
  'font-weight',
  'font-style',
  'text-decoration',
  'margin-left',
  'padding-left',
]);

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isRichHtml(value) {
  if (!value || typeof value !== 'string') return false;
  return BLOCK_OR_INLINE_TAG_RE.test(value);
}

export function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/\u00A0/g, ' ')
    .replace(/\u200B/g, '');
}

/**
 * Strips HTML tags and decodes common entities into clean plain text.
 * Useful for table summary previews and empty-content validation.
 */
export function stripHtmlToText(value = '') {
  if (!value) return '';
  return decodeHtmlEntities(
    String(value)
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts rich HTML (or plain text) into clean, multi-line plain text
 * preserving paragraphs, line breaks, bullet points, and numbered lists.
 */
export function htmlToPlainText(value = '') {
  if (!value || typeof value !== 'string') return '';
  const raw = String(value);
  if (!raw.trim()) return '';

  if (!isRichHtml(raw)) {
    return decodeHtmlEntities(raw)
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const clean = sanitizeRichHtml(raw);
  const text = clean
    .replace(/<hr\s*\/?>/gi, '\n---\n')
    .replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
      let n = 0;
      const listText = inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, liInner) => {
        n += 1;
        return `\n${n}. ${liInner.trim()}`;
      });
      return `\n${listText}\n`;
    })
    .replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner) => {
      const listText = inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, liInner) => `\n- ${liInner.trim()}`);
      return `\n${listText}\n`;
    })
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, liInner) => `\n- ${liInner.trim()}`)
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, _lvl, inner) => `\n\n${inner.trim()}\n`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|blockquote|tr)>/gi, '\n')
    .replace(/<(p|div|blockquote|tr)[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '');

  return decodeHtmlEntities(text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeStyleValue(styleStr = '') {
  const safeParts = [];
  const declarations = String(styleStr).split(';');
  for (const decl of declarations) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    if (!val || /expression|javascript:|vbscript:|url\s*\(|@import/i.test(val)) continue;
    if (/^[#a-zA-Z0-9(),.\s%-]+$/.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    }
  }
  return safeParts.join('; ');
}

function sanitizeTagAttributes(tagName, attrString = '') {
  if (!attrString || !attrString.trim()) return '';
  const kept = [];

  // Extract style="..." or style='...'
  const styleMatch = attrString.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (styleMatch) {
    const cleanStyle = sanitizeStyleValue(styleMatch[1] ?? styleMatch[2] ?? '');
    if (cleanStyle) kept.push(`style="${escapeHtml(cleanStyle)}"`);
  }

  // Extract align="..." (produced by execCommand justify* in some browsers)
  const alignMatch = attrString.match(/\balign\s*=\s*(?:"(left|center|right|justify)"|'(left|center|right|justify)'|(left|center|right|justify))/i);
  if (alignMatch) {
    const alignVal = (alignMatch[1] || alignMatch[2] || alignMatch[3] || '').toLowerCase();
    if (alignVal) kept.push(`align="${alignVal}"`);
  }

  // Extract color="..." on <font> tags (produced by execCommand foreColor)
  if (tagName === 'font') {
    const colorMatch = attrString.match(/\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const colorVal = (colorMatch?.[1] ?? colorMatch?.[2] ?? '').trim();
    if (colorVal && /^[#a-zA-Z0-9(),.\s]+$/.test(colorVal)) {
      kept.push(`color="${escapeHtml(colorVal)}"`);
    }
  }

  return kept.length ? ` ${kept.join(' ')}` : '';
}

/**
 * Sanitizes rich HTML for safe rendering and storage.
 * Converts plain text (legacy reports) into safe paragraph/line-break HTML.
 */
export function sanitizeRichHtml(value = '') {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';

  // Legacy plain text report (or contentEditable single-line with &nbsp;): decode entities first so &nbsp; never renders literally
  if (!isRichHtml(trimmed)) {
    return escapeHtml(decodeHtmlEntities(trimmed)).replace(/\r\n|\r|\n/g, '<br />');
  }

  // Strip dangerous container tags completely
  let cleaned = trimmed
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|button|select|meta|link|svg|math)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|button|select|meta|link|svg|math)[^>]*\/?>/gi, '');

  // Filter every remaining tag against allowlist
  cleaned = cleaned.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (match, rawTag, rawAttrs) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (match.startsWith('</')) return `</${tag}>`;
    if (tag === 'br' || tag === 'hr') return `<${tag} />`;
    const safeAttrs = sanitizeTagAttributes(tag, rawAttrs);
    return `<${tag}${safeAttrs}>`;
  });

  return cleaned.trim();
}

/**
 * Converts a stored value (plain text or HTML) into safe HTML suitable for contentEditable.
 */
export function toEditorHtml(value = '') {
  if (!value || !String(value).trim()) return '';
  const str = String(value);
  if (isRichHtml(str)) {
    return sanitizeRichHtml(str);
  }
  const decoded = decodeHtmlEntities(str);
  const paragraphs = decoded
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => (line.trim() ? `<p>${escapeHtml(line)}</p>` : '<p><br /></p>'));
  return paragraphs.join('');
}

/**
 * Converts rich HTML (or legacy plain text) into structured text blocks for crisp A4 PDF generation.
 * Preserves headings, bullet points, numbered lists, line breaks, and bold runs.
 */
export function htmlToPdfBlocks(value = '') {
  if (!value || !String(value).trim()) return [];
  const raw = String(value).trim();

  if (!isRichHtml(raw)) {
    return decodeHtmlEntities(raw)
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => {
        const t = line.trim();
        if (!t) return { type: 'spacer', text: '' };
        if (/^[-•*]\s+/.test(t)) return { type: 'bullet', text: t.replace(/^[-•*]\s+/, '') };
        return { type: 'paragraph', text: t };
      });
  }

  const clean = sanitizeRichHtml(raw);
  const blocks = [];

  // Normalize block boundaries into tagged tokens
  const withMarkers = clean
    .replace(/<hr\s*\/?>/gi, '\n[[HR]]\n')
    .replace(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, _lvl, inner) => `\n[[H]]${inner}\n`)
    .replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
      let n = 0;
      return inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, liInner) => {
        n += 1;
        return `\n[[OL:${n}]]${liInner}\n`;
      });
    })
    .replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner) =>
      inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, liInner) => `\n[[UL]]${liInner}\n`)
    )
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, liInner) => `\n[[UL]]${liInner}\n`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|blockquote|tr)>/gi, '\n')
    .replace(/<(p|div|blockquote|tr)[^>]*>/gi, '');

  const lines = withMarkers.split('\n');
  for (const rawLine of lines) {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine) continue;

    if (trimmedLine === '[[HR]]') {
      blocks.push({ type: 'hr', text: '' });
      continue;
    }

    let type = 'paragraph';
    let numPrefix = '';
    let content = trimmedLine;

    if (content.startsWith('[[H]]')) {
      type = 'heading';
      content = content.slice(5);
    } else if (content.startsWith('[[UL]]')) {
      type = 'bullet';
      content = content.slice(6);
    } else if (/^\[\[OL:(\d+)\]\]/.test(content)) {
      const m = content.match(/^\[\[OL:(\d+)\]\]/);
      type = 'numbered';
      numPrefix = `${m[1]}. `;
      content = content.slice(m[0].length);
    }

    // Detect if entire line is wrapped in a single <strong> or <b> (not two separate bold spans)
    const isWholeBold = /^<(strong|b)[^>]*>(?:(?!<\/\1>)[\s\S])*<\/\1>$/i.test(content.trim());
    // Extract optional bold lead-in like "<strong>Lung parenchyma:</strong> Normal..."
    const leadBoldMatch = !isWholeBold
      ? content.trim().match(/^<(strong|b)[^>]*>([\s\S]*?)<\/\1>([\s\S]*)$/i)
      : null;

    const plainText = decodeHtmlEntities(content.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!plainText) continue;

    if (leadBoldMatch) {
      const lead = decodeHtmlEntities(leadBoldMatch[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      const rest = decodeHtmlEntities(leadBoldMatch[3].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      blocks.push({
        type,
        prefix: numPrefix,
        leadBold: lead,
        text: rest ? ` ${rest}` : '',
        fullText: `${lead}${rest ? ` ${rest}` : ''}`,
        bold: false,
      });
    } else {
      blocks.push({
        type,
        prefix: numPrefix,
        text: plainText,
        fullText: plainText,
        bold: isWholeBold || type === 'heading',
      });
    }
  }

  return blocks;
}

/**
 * Structured clinical CT reporting templates for 1-click insertion in the Radiologist Editor.
 */
export const CT_FINDINGS_TEMPLATES = [
  {
    id: 'ct-brain-plain',
    label: 'CT Brain (Plain)',
    html:
      '<h4>CT BRAIN (NON-CONTRAST)</h4>' +
      '<ul>' +
      '<li><strong>Cerebral Parenchyma:</strong> Normal grey-white matter differentiation. No acute intracranial hemorrhage, space-occupying lesion, or territorial infarction seen.</li>' +
      '<li><strong>Ventricles &amp; Cisterns:</strong> Ventricular system and basal cisterns are normal in size, shape, and position.</li>' +
      '<li><strong>Midline Structures:</strong> No midline shift or herniation.</li>' +
      '<li><strong>Posterior Fossa:</strong> Brainstem and cerebellar hemispheres appear unremarkable.</li>' +
      '<li><strong>Calvarium &amp; Sinuses:</strong> Visualized calvarium, orbits, mastoid air cells, and paranasal sinuses are unremarkable.</li>' +
      '</ul>',
  },
  {
    id: 'ct-brain-contrast',
    label: 'CT Brain (With Contrast)',
    html:
      '<h4>CT BRAIN (PRE &amp; POST CONTRAST)</h4>' +
      '<ul>' +
      '<li><strong>Cerebral Parenchyma:</strong> Normal parenchymal attenuation with no focal mass lesion, edema, or acute hemorrhage.</li>' +
      '<li><strong>Contrast Enhancement:</strong> No abnormal parenchymal, leptomeningeal, or dural enhancement noted following IV contrast administration.</li>' +
      '<li><strong>Ventricles &amp; Midline:</strong> Ventricular caliber is age-appropriate with preserved midline symmetry.</li>' +
      '<li><strong>Posterior Fossa &amp; Bones:</strong> Cerebellum, brainstem, and visualized bony calvarium are unremarkable.</li>' +
      '</ul>',
  },
  {
    id: 'ct-chest-hrct',
    label: 'CT Chest / HRCT',
    html:
      '<h4>CT CHEST / HRCT</h4>' +
      '<ul>' +
      '<li><strong>Lung Parenchyma:</strong> Both lung fields are clear. No focal consolidation, ground-glass opacity, pulmonary nodule, or cavitary lesion seen.</li>' +
      '<li><strong>Airways:</strong> Trachea and major bronchi are patent without endobronchial obstruction or bronchiectasis.</li>' +
      '<li><strong>Mediastinum &amp; Hilum:</strong> Mediastinal vascular structures and cardiac silhouette are normal. No significant mediastinal or hilar lymphadenopathy.</li>' +
      '<li><strong>Pleura:</strong> No pleural effusion, pleural thickening, or pneumothorax.</li>' +
      '<li><strong>Chest Wall &amp; Bones:</strong> Visualized thoracic cage, spine, and soft tissues are unremarkable.</li>' +
      '</ul>',
  },
  {
    id: 'ct-abdomen-pelvis',
    label: 'CT Abdomen & Pelvis',
    html:
      '<h4>CT ABDOMEN &amp; PELVIS</h4>' +
      '<ul>' +
      '<li><strong>Liver &amp; Biliary Tree:</strong> Liver is normal in size and attenuation with no focal lesion. No intra- or extra-hepatic biliary dilatation.</li>' +
      '<li><strong>Gallbladder, Pancreas &amp; Spleen:</strong> Gallbladder is well distended without radiopaque calculi. Pancreas and spleen are unremarkable.</li>' +
      '<li><strong>Kidneys &amp; Adrenals:</strong> Both kidneys are normal in size, position, and cortical thickness with no hydronephrosis or calculus. Adrenals are normal.</li>' +
      '<li><strong>Bowel &amp; Peritoneum:</strong> Bowel loops show normal caliber without wall thickening or obstruction. No free intraperitoneal fluid or air.</li>' +
      '<li><strong>Pelvis &amp; Lymph Nodes:</strong> Urinary bladder and pelvic organs are unremarkable. No significant abdominopelvic lymphadenopathy.</li>' +
      '</ul>',
  },
  {
    id: 'ct-kub',
    label: 'CT KUB (Non-Contrast)',
    html:
      '<h4>CT KUB (NON-CONTRAST)</h4>' +
      '<ul>' +
      '<li><strong>Right Kidney &amp; Ureter:</strong> Normal size, contour, and attenuation. No renal or ureteric calculus or hydronephrosis seen.</li>' +
      '<li><strong>Left Kidney &amp; Ureter:</strong> Normal size, contour, and attenuation. No renal or ureteric calculus or hydronephrosis seen.</li>' +
      '<li><strong>Urinary Bladder:</strong> Adequately distended with smooth wall contour and no intraluminal calculus or mass.</li>' +
      '<li><strong>Other Visualized Organs:</strong> Visualized liver, spleen, bowel loops, and pelvic bones appear unremarkable.</li>' +
      '</ul>',
  },
];
