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

const LEADING_LIST_MARKER_RE =
  /^[\s\u00A0\t]*(?:[·∙•●○◦▪▫■□‣⁃–—*+➢➣➤➔►▸▹✓✔\uF000-\uF0FF]|-(?=\s)|(?:\(?\d+[.)])|(?:\(?[a-zA-Z]\)))[\s\u00A0\t]+/;

const STANDALONE_BULLET_LINE_RE =
  /^[\s\u00A0\t]*[·∙•●○◦▪▫■□‣⁃–—*+➢➣➤➔►▸▹✓✔\uF000-\uF0FF]+[\s\u00A0\t]*$/;

// Word sub-bullets sometimes paste as lowercase "o" followed by 2+ spaces or a tab (e.g. "o   Findings...")
const WORD_O_BULLET_RE = /^[\s\u00A0\t]*o(?:[\t]|[\s\u00A0]{2,})/;

function getFontWeightFromAttrs(attrs = '') {
  const m = String(attrs).match(/\bfont-weight\s*:\s*([^;"']+)/i);
  if (!m) return null;
  const val = m[1].trim().toLowerCase();
  if (val === 'bold' || val === 'bolder') return 'bold';
  if (val === 'normal' || val === 'lighter') return 'normal';
  const num = Number(val);
  if (Number.isFinite(num)) return num >= 600 ? 'bold' : 'normal';
  return null;
}

function stripLeadingListMarkersFromText(str = '') {
  let out = String(str || '').replace(/^[\s\u00A0\t]+/, '');
  if (!out) return '';
  if (STANDALONE_BULLET_LINE_RE.test(out)) return '';
  let prev;
  do {
    prev = out;
    out = out.replace(LEADING_LIST_MARKER_RE, '').replace(WORD_O_BULLET_RE, '');
  } while (out !== prev);
  return out;
}

function stripLeadingMarkerFromRuns(runs = []) {
  if (!runs || runs.length === 0) return [];
  const combined = runs.map((r) => r.text).join('');
  const cleaned = stripLeadingListMarkersFromText(combined);
  if (!cleaned) return [];
  const stripCount = combined.length - cleaned.length;
  if (stripCount <= 0) return runs;

  const out = [];
  let remaining = stripCount;
  for (const run of runs) {
    if (remaining >= run.text.length) {
      remaining -= run.text.length;
      continue;
    }
    const sliced = remaining > 0 ? run.text.slice(remaining) : run.text;
    remaining = 0;
    if (sliced) {
      out.push({ text: sliced, bold: Boolean(run.bold) });
    }
  }
  return out;
}

function mergeAdjacentRuns(runs = []) {
  const merged = [];
  for (const run of runs) {
    if (!run?.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.bold === Boolean(run.bold)) {
      prev.text += run.text;
    } else {
      merged.push({ text: run.text, bold: Boolean(run.bold) });
    }
  }
  // Trim outer whitespace while keeping internal word spacing intact
  while (merged.length > 0) {
    merged[0].text = merged[0].text.replace(/^\s+/, '');
    if (!merged[0].text) merged.shift();
    else break;
  }
  while (merged.length > 0) {
    const last = merged[merged.length - 1];
    last.text = last.text.replace(/\s+$/, '');
    if (!last.text) merged.pop();
    else break;
  }
  return merged;
}

/**
 * Returns true if the HTML or plain text looks like a bulleted or numbered list
 * (e.g., <ul>, <ol>, Word MsoListParagraph, or lines starting with bullet/number markers).
 */
export function containsListFormatting(htmlOrText = '') {
  if (!htmlOrText || typeof htmlOrText !== 'string') return false;
  if (/<(ul|ol|li)\b/i.test(htmlOrText) || /MsoListParagraph/i.test(htmlOrText)) {
    return true;
  }
  const plain = htmlToPlainText(htmlOrText);
  const lines = plain
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return false;
  const bulletLines = lines.filter(
    (l) => LEADING_LIST_MARKER_RE.test(l) || WORD_O_BULLET_RE.test(l)
  );
  return bulletLines.length >= 1;
}

/**
 * Converts any formatted rich HTML or plain-text list into clean paragraph runs:
 * removes bulleted/numbered lists (including Word middle-dot · bullets), extra styles, colors, and breaks,
 * joining all items into a single flowing paragraph while preserving original simple & bold text.
 */
export function convertToParagraphRuns(value = '') {
  if (!value || typeof value !== 'string') return [];
  const raw = String(value).trim();
  if (!raw) return [];

  if (!isRichHtml(raw)) {
    const lines = decodeHtmlEntities(raw)
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => stripLeadingListMarkersFromText(line).replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean);
    const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
    return joined ? [{ text: joined, bold: false }] : [];
  }

  const clean = sanitizeRichHtml(raw);
  // Split into block segments (each <li>, <p>, <div>, <br>, <tr>, <blockquote> becomes a segment).
  // Keep <h1>-<h6> inline-style weight aware instead of blindly forcing nested <p> blocks bold.
  const segmented = clean
    .replace(/<hr\s*\/?>/gi, '\n[[SEG]]\n')
    .replace(/<br\s*\/?>/gi, '\n[[SEG]]\n')
    .replace(/<\/?(ul|ol|table|thead|tbody)[^>]*>/gi, '\n[[SEG]]\n')
    .replace(/<(li|p|div|blockquote|tr)[^>]*>/gi, '\n[[SEG]]\n')
    .replace(/<\/(li|p|div|blockquote|tr)>/gi, '\n[[SEG]]\n')
    .replace(/<h[1-6][^>]*>/gi, '\n[[SEG]]\n')
    .replace(/<\/h[1-6]>/gi, '\n[[SEG]]\n');

  const rawSegments = segmented.split('[[SEG]]');
  const allRuns = [];
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;

  const isStackBold = (stack) => {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].weight === 'bold') return true;
      if (stack[i].weight === 'normal') return false;
    }
    return false;
  };

  for (const seg of rawSegments) {
    if (!seg || !seg.trim()) continue;
    const segRuns = [];
    const styleStack = [];
    let lastIdx = 0;
    let match;
    tagRe.lastIndex = 0;

    while ((match = tagRe.exec(seg)) !== null) {
      if (match.index > lastIdx) {
        const chunk = decodeHtmlEntities(seg.slice(lastIdx, match.index)).replace(/[\r\n\t]+/g, ' ');
        if (chunk) {
          segRuns.push({ text: chunk, bold: isStackBold(styleStack) });
        }
      }
      const isClosing = match[1] === '/';
      const tag = match[2].toLowerCase();
      const attrs = match[3] || '';

      if (!isClosing) {
        if (tag !== 'br' && tag !== 'hr') {
          let weight = getFontWeightFromAttrs(attrs);
          if (!weight && (tag === 'strong' || tag === 'b')) {
            weight = 'bold';
          }
          styleStack.push({ tag, weight });
        }
      } else {
        for (let i = styleStack.length - 1; i >= 0; i -= 1) {
          if (styleStack[i].tag === tag) {
            styleStack.splice(i, 1);
            break;
          }
        }
      }
      lastIdx = tagRe.lastIndex;
    }

    if (lastIdx < seg.length) {
      const tail = decodeHtmlEntities(seg.slice(lastIdx)).replace(/[\r\n\t]+/g, ' ');
      if (tail) {
        segRuns.push({ text: tail, bold: isStackBold(styleStack) });
      }
    }

    // Collapse internal multiple spaces per run & strip leading bullet/number markers across run boundaries
    const normalizedSegRuns = segRuns
      .map((r) => ({ text: r.text.replace(/[ \u00A0]+/g, ' '), bold: r.bold }))
      .filter((r) => r.text.length > 0);
    const cleanedSegRuns = mergeAdjacentRuns(stripLeadingMarkerFromRuns(normalizedSegRuns));
    if (cleanedSegRuns.length === 0) continue;

    if (allRuns.length > 0) {
      allRuns.push({ text: ' ', bold: false });
    }
    allRuns.push(...cleanedSegRuns);
  }

  return mergeAdjacentRuns(allRuns);
}

/**
 * Converts formatted rich HTML or plain-text lists into a single clean HTML paragraph
 * preserving only simple text and <strong> bold text.
 */
export function convertToParagraphHtml(value = '') {
  const runs = convertToParagraphRuns(value);
  if (runs.length === 0) return '';
  const inner = runs
    .map((r) => (r.bold ? `<strong>${escapeHtml(r.text)}</strong>` : escapeHtml(r.text)))
    .join('');
  return `<p>${inner}</p>`;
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

  // Strip dangerous container tags, Office XML/conditional directives, and comments
  let cleaned = trimmed
    .replace(/<!--\[if\s+gte\s+mso[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[if[^\]]*\]>/gi, '')
    .replace(/<!\[endif\]>/gi, '')
    .replace(/<\/?(?:o|w|m|v):[^>]*>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|button|select|meta|link|svg|math|xml|title)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|button|select|meta|link|svg|math|xml|title)[^>]*\/?>/gi, '');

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

const ORDERED_MARKER_RE = /^[\s\u00A0\t]*(?:\(?\d+[.)]|\(?[a-zA-Z]\)|\(?[ivxlcdmIVXLCDM]+[.)])[\s\u00A0\t]*/;
const BULLET_ONLY_RE =
  /^[\s\u00A0\t]*(?:[·∙•●○◦▪▫■□‣⁃–—*+➢➣➤➔►▸▹✓✔\uF000-\uF0FF]|-(?=\s)|o(?:[\t]|[\s\u00A0]{2,}))[\s\u00A0\t]*/;

function classifyListMarker(markerText = '') {
  const txt = decodeHtmlEntities(String(markerText || '')).trim();
  if (!txt) return 'ul';
  if (/^\(?\d+[.)]?$/.test(txt) || /^\(?[a-zA-Z][.)]$/.test(txt) || /^\(?[ivxlcdmIVXLCDM]+[.)]$/.test(txt)) {
    return 'ol';
  }
  if (/^\(?\d+[.)][\s\u00A0\t]+/.test(markerText) || /^\(?[a-zA-Z]\)[ \u00A0\t]+/.test(markerText)) {
    return 'ol';
  }
  return 'ul';
}

function stripLeadingMarkerFromDomNode(el) {
  // Remove Word's explicit mso-list:Ignore marker spans first
  let detectedMarker = '';
  const ignoreSpans = Array.from(el.querySelectorAll('span')).filter((sp) =>
    /mso-list\s*:\s*ignore/i.test(sp.getAttribute('style') || '')
  );
  if (ignoreSpans.length > 0) {
    detectedMarker = ignoreSpans.map((sp) => sp.textContent || '').join(' ').trim();
    ignoreSpans.forEach((sp) => sp.remove());
  }

  // Strip any remaining leading bullet/number prefix from the first text nodes
  const walker = el.ownerDocument.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
  const textNodes = [];
  let n;
  while ((n = walker.nextNode())) {
    textNodes.push(n);
  }
  const combined = textNodes.map((tn) => tn.nodeValue || '').join('');
  const cleaned = stripLeadingListMarkersFromText(combined);
  if (!detectedMarker) {
    detectedMarker = combined.slice(0, Math.max(0, combined.length - cleaned.length)).trim();
  }
  let toRemove = combined.length - cleaned.length;
  for (const tn of textNodes) {
    if (toRemove <= 0) break;
    const val = tn.nodeValue || '';
    if (toRemove >= val.length) {
      toRemove -= val.length;
      tn.nodeValue = '';
    } else {
      tn.nodeValue = val.slice(toRemove);
      toRemove = 0;
    }
  }
  return detectedMarker;
}

function convertPlainTextToStructuredHtml(text = '') {
  const lines = decodeHtmlEntities(String(text || ''))
    .replace(/\r\n?/g, '\n')
    .split('\n');

  const out = [];
  let activeList = null; // 'ul' | 'ol' | null
  let listItems = [];

  const flushList = () => {
    if (activeList && listItems.length > 0) {
      out.push(`<${activeList}>${listItems.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</${activeList}>`);
    }
    activeList = null;
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/[ \t]+$/g, '');
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    if (ORDERED_MARKER_RE.test(trimmed) && /^\(?(?:\d+[.)]|[a-zA-Z]\))[\s\u00A0\t]+/.test(trimmed)) {
      const content = stripLeadingListMarkersFromText(trimmed);
      if (content) {
        if (activeList !== 'ol') {
          flushList();
          activeList = 'ol';
        }
        listItems.push(content);
        continue;
      }
    }

    if (LEADING_LIST_MARKER_RE.test(trimmed) || WORD_O_BULLET_RE.test(trimmed) || BULLET_ONLY_RE.test(trimmed)) {
      const content = stripLeadingListMarkersFromText(trimmed);
      if (content) {
        if (activeList !== 'ul') {
          flushList();
          activeList = 'ul';
        }
        listItems.push(content);
        continue;
      }
    }

    flushList();
    out.push(`<p>${escapeHtml(trimmed)}</p>`);
  }

  flushList();
  return out.join('');
}

/**
 * Cleans and normalizes clipboard HTML/text pasted from Microsoft Word, Google Docs, or LibreOffice
 * so original formatting (bold, italic, underline, headings, alignment, tables, and real bulleted/numbered lists)
 * is faithfully preserved inside the Rich Text Editor.
 */
export function cleanWordPastedHtml(rawHtml = '', rawText = '') {
  const html = String(rawHtml || '').trim();
  const text = String(rawText || '').trim();

  if (!html) {
    return text ? convertPlainTextToStructuredHtml(text) : '';
  }

  // 1. Extract Microsoft Word / Windows clipboard fragment if present
  let fragment = html;
  const startFrag = fragment.indexOf('<!--StartFragment-->');
  const endFrag = fragment.indexOf('<!--EndFragment-->');
  if (startFrag !== -1 && endFrag > startFrag) {
    fragment = fragment.slice(startFrag + '<!--StartFragment-->'.length, endFrag);
  } else {
    const bodyMatch = fragment.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) fragment = bodyMatch[1];
  }

  // 2. Strip Office XML/conditional metadata while keeping ![if !supportLists] inner marker spans for list detection
  fragment = fragment
    .replace(/<!--\[if\s+gte\s+mso[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--\[if\s+!supportLists\]-->/gi, '')
    .replace(/<!--\[endif\]-->/gi, '')
    .replace(/<!\[if\s+!supportLists\]>/gi, '')
    .replace(/<!\[endif\]>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<o:p>\s*(?:&nbsp;|\u00A0)?\s*<\/o:p>/gi, '')
    .replace(/<\/?(?:o|w|m|v):[^>]*>/gi, '')
    .replace(/<(script|style|xml|title|meta|link|iframe|object|embed)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|xml|title|meta|link|iframe|object|embed)[^>]*\/?>/gi, '');

  // 3. Browser DOM normalization (converts Word MsoListParagraph & inline styles into real semantic HTML)
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${fragment}</div>`, 'text/html');
      const root = doc.body.firstElementChild || doc.body;

      // Remove empty/noise nodes
      root.querySelectorAll('style, script, meta, link, title, xml, iframe, object, embed, svg').forEach((n) => n.remove());

      // Normalize Word inline styles on <span>/<font> into semantic <strong>/<em>/<u> and clean noisy colors
      const spans = Array.from(root.querySelectorAll('span, font'));
      for (const sp of spans) {
        const styleAttr = sp.getAttribute('style') || '';
        const weight = getFontWeightFromAttrs(styleAttr);
        const isItalic = /\bfont-style\s*:\s*italic/i.test(styleAttr);
        const isUnderline = /\btext-decoration(?:-[a-z]+)?\s*:\s*[^;]*underline/i.test(styleAttr);

        // Preserve intentional non-black colors only (strip Word's default black/windowtext noise)
        const colorMatch = styleAttr.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
        const rawColor = (colorMatch?.[1] || sp.getAttribute('color') || '').trim().toLowerCase();
        const isDefaultBlack =
          !rawColor ||
          rawColor === 'windowtext' ||
          rawColor === 'black' ||
          rawColor === '#000' ||
          rawColor === '#000000' ||
          rawColor === 'rgb(0, 0, 0)' ||
          rawColor === 'auto';

        const keptStyles = [];
        if (!isDefaultBlack && /^[#a-zA-Z0-9(),.\s%-]+$/.test(rawColor)) {
          keptStyles.push(`color: ${rawColor}`);
        }
        const bgMatch = styleAttr.match(/\bbackground(?:-color)?\s*:\s*([^;]+)/i);
        const rawBg = (bgMatch?.[1] || '').trim().toLowerCase();
        if (
          rawBg &&
          rawBg !== 'white' &&
          rawBg !== '#fff' &&
          rawBg !== '#ffffff' &&
          rawBg !== 'transparent' &&
          rawBg !== 'window' &&
          rawBg !== 'none' &&
          /^[#a-zA-Z0-9(),.\s%-]+$/.test(rawBg)
        ) {
          keptStyles.push(`background-color: ${rawBg}`);
        }

        if (keptStyles.length > 0) {
          sp.setAttribute('style', keptStyles.join('; '));
        } else {
          sp.removeAttribute('style');
        }
        sp.removeAttribute('color');
        sp.removeAttribute('face');
        sp.removeAttribute('size');

        // Wrap semantic inline tags cleanly if style had bold/italic/underline
        if (weight === 'bold' || isItalic || isUnderline) {
          let innerTarget = sp;
          if (weight === 'bold' && !sp.closest('strong, b')) {
            const strong = doc.createElement('strong');
            while (innerTarget.firstChild) strong.appendChild(innerTarget.firstChild);
            innerTarget.appendChild(strong);
            innerTarget = strong;
          }
          if (isItalic && !sp.closest('em, i')) {
            const em = doc.createElement('em');
            while (innerTarget.firstChild) em.appendChild(innerTarget.firstChild);
            innerTarget.appendChild(em);
            innerTarget = em;
          }
          if (isUnderline && !sp.closest('u')) {
            const u = doc.createElement('u');
            while (innerTarget.firstChild) u.appendChild(innerTarget.firstChild);
            innerTarget.appendChild(u);
          }
        }
      }

      // Convert Word MsoListParagraph / mso-list paragraphs AND literal bullet/numbered <p>/<div> blocks into real <ul>/<ol>
      const convertListsInContainer = (container) => {
        const children = Array.from(container.children);
        let activeListEl = null;
        let activeListType = null;

        for (const child of children) {
          const tag = child.tagName.toLowerCase();
          if (tag === 'div' || tag === 'blockquote' || tag === 'td' || tag === 'th') {
            // Recurse into containers that hold block children
            if (child.querySelector('p, div')) {
              activeListEl = null;
              activeListType = null;
              convertListsInContainer(child);
              continue;
            }
          }

          if (tag === 'p' || tag === 'div') {
            const cls = child.getAttribute('class') || '';
            const style = child.getAttribute('style') || '';
            const rawTextContent = (child.textContent || '').trim();
            const isWordList = /MsoListParagraph/i.test(cls) || /mso-list\s*:/i.test(style);
            const hasLiteralOrdered = /^\(?(?:\d+[.)]|[a-zA-Z]\))[\s\u00A0\t]+/.test(rawTextContent);
            const hasLiteralBullet =
              !hasLiteralOrdered &&
              (LEADING_LIST_MARKER_RE.test(rawTextContent) || WORD_O_BULLET_RE.test(rawTextContent));

            if (isWordList || hasLiteralOrdered || hasLiteralBullet) {
              const marker = stripLeadingMarkerFromDomNode(child);
              const listType = hasLiteralOrdered
                ? 'ol'
                : hasLiteralBullet
                  ? 'ul'
                  : classifyListMarker(marker);

              // Skip completely empty list items
              if (!(child.textContent || '').trim()) {
                child.remove();
                continue;
              }

              if (!activeListEl || activeListType !== listType) {
                activeListEl = doc.createElement(listType);
                activeListType = listType;
                container.insertBefore(activeListEl, child);
              }
              const li = doc.createElement('li');
              // Preserve text alignment if set on the list item
              const alignMatch = style.match(/\btext-align\s*:\s*(left|center|right|justify)/i);
              if (alignMatch) {
                li.setAttribute('style', `text-align: ${alignMatch[1].toLowerCase()}`);
              }
              while (child.firstChild) li.appendChild(child.firstChild);
              activeListEl.appendChild(li);
              child.remove();
              continue;
            }
          }

          // Any non-list element breaks the current list group
          activeListEl = null;
          activeListType = null;
        }
      };

      convertListsInContainer(root);

      // Clean leftover Word styles on paragraphs/headings (keep text-align only, drop huge negative text-indent / mso margins)
      root.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li').forEach((el) => {
        const style = el.getAttribute('style') || '';
        const alignMatch = style.match(/\btext-align\s*:\s*(left|center|right|justify)/i);
        if (alignMatch) {
          el.setAttribute('style', `text-align: ${alignMatch[1].toLowerCase()}`);
        } else {
          el.removeAttribute('style');
        }
        el.removeAttribute('class');
      });

      // Unwrap style-less <span>/<font> wrappers so edited HTML stays crisp
      Array.from(root.querySelectorAll('span, font')).forEach((el) => {
        if (!el.getAttribute('style') && el.parentNode) {
          while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el);
          el.remove();
        }
      });

      const normalized = sanitizeRichHtml(root.innerHTML);
      if (stripHtmlToText(normalized)) return normalized;
    } catch {
      // Fall through to standard sanitizer below
    }
  }

  return sanitizeRichHtml(fragment);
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
