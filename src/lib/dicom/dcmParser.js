/**
 * Lightweight, zero-dependency DICOM Part 10 parser & 16-bit CT Hounsfield Unit (HU) renderer.
 * Supports Explicit VR Little Endian, Implicit VR Little Endian, and Explicit VR Big Endian
 * uncompressed 8-bit and 16-bit monochrome CT slices (standard Hitachi / Orthanc CT exports).
 */

const LONG_EXPLICIT_VRS = new Set(['OB', 'OD', 'OF', 'OL', 'OW', 'SQ', 'UC', 'UN', 'UR', 'UT']);
const UNCOMPRESSED_TS = new Set([
  '',
  '1.2.840.10008.1.2', // Implicit VR Little Endian
  '1.2.840.10008.1.2.1', // Explicit VR Little Endian
  '1.2.840.10008.1.2.2', // Explicit VR Big Endian
]);

function readAscii(bytes, offset, length) {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i += 1) {
    const c = bytes[i];
    if (c === 0) break;
    out += String.fromCharCode(c);
  }
  return out.trim();
}

function parseFirstNumber(str, fallback = null) {
  if (!str) return fallback;
  const first = String(str).split('\\')[0].trim();
  const n = Number(first);
  return Number.isFinite(n) ? n : fallback;
}

function parseNumberPair(str) {
  if (!str) return null;
  const parts = String(str)
    .split('\\')
    .map((p) => Number(p.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (parts.length >= 2) return [parts[0], parts[1]];
  if (parts.length === 1) return [parts[0], parts[0]];
  return null;
}

/**
 * Skip over a DICOM sequence (SQ) with undefined length (0xFFFFFFFF) by scanning for
 * Sequence Delimitation Item (FFFE,E0DD) while tracking nesting depth.
 */
function skipUndefinedSequence(view, startOffset, littleEndian) {
  let pos = startOffset;
  const len = view.byteLength;
  let depth = 1;

  while (pos + 8 <= len && depth > 0) {
    const group = view.getUint16(pos, littleEndian);
    const elem = view.getUint16(pos + 2, littleEndian);
    const itemLen = view.getUint32(pos + 4, littleEndian);
    pos += 8;

    if (group === 0xfffe && elem === 0xe0dd) {
      depth -= 1;
      continue;
    }
    if (group === 0xfffe && elem === 0xe000) {
      if (itemLen === 0xffffffff) {
        // Scan until Item Delimitation (FFFE,E00D)
        let itemDepth = 1;
        while (pos + 8 <= len && itemDepth > 0) {
          const g = view.getUint16(pos, littleEndian);
          const e = view.getUint16(pos + 2, littleEndian);
          if (g === 0xfffe && e === 0xe00d) {
            pos += 8;
            itemDepth -= 1;
          } else if (g === 0xfffe && e === 0xe000) {
            const subLen = view.getUint32(pos + 4, littleEndian);
            pos += 8;
            if (subLen === 0xffffffff) itemDepth += 1;
            else pos += subLen;
          } else {
            pos += 2;
          }
        }
      } else {
        pos += itemLen;
      }
      continue;
    }
  }
  return pos;
}

/**
 * Parses a raw DICOM (.dcm) ArrayBuffer into true calibrated 16-bit CT Hounsfield Units.
 */
export function parseDicomArrayBuffer(arrayBuffer) {
  if (!arrayBuffer || arrayBuffer.byteLength < 132) {
    return { supported: false, reason: 'Invalid or truncated DICOM file.' };
  }

  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const hasDicmMagic =
    bytes[128] === 0x44 && bytes[129] === 0x49 && bytes[130] === 0x43 && bytes[131] === 0x4d;

  let pos = hasDicmMagic ? 132 : 0;
  let transferSyntax = '';
  let explicitVR = true;
  let littleEndian = true;

  // Meta fields we care about
  let rows = 0;
  let cols = 0;
  let samplesPerPixel = 1;
  let photometric = 'MONOCHROME2';
  let bitsAllocated = 16;
  let bitsStored = 16;
  let pixelRepresentation = 0; // 0 = unsigned, 1 = signed
  let rescaleIntercept = 0;
  let rescaleSlope = 1;
  let windowCenter = null;
  let windowWidth = null;
  let pixelSpacing = null;
  let sliceThickness = null;
  let sliceLocation = null;
  let seriesDescription = '';
  let instanceNumber = null;
  let kvp = null;

  let pixelDataOffset = -1;
  let pixelDataLength = 0;

  // If no DICM preamble, detect Implicit vs Explicit VR from the first tag
  if (!hasDicmMagic && bytes.length >= 8) {
    const vr0 = bytes[4];
    const vr1 = bytes[5];
    const looksLikeAsciiVR = vr0 >= 65 && vr0 <= 90 && vr1 >= 65 && vr1 <= 90;
    explicitVR = looksLikeAsciiVR;
  }

  const totalLen = bytes.length;
  let inMetaHeader = hasDicmMagic;

  while (pos + 8 <= totalLen) {
    // Group 0002 is ALWAYS Explicit VR Little Endian per DICOM Part 10
    const peekGroupLE = view.getUint16(pos, true);
    if (inMetaHeader && peekGroupLE !== 0x0002) {
      inMetaHeader = false;
      if (transferSyntax === '1.2.840.10008.1.2') {
        explicitVR = false;
        littleEndian = true;
      } else if (transferSyntax === '1.2.840.10008.1.2.2') {
        explicitVR = true;
        littleEndian = false;
      } else {
        explicitVR = true;
        littleEndian = true;
      }
    }

    const useLE = inMetaHeader ? true : littleEndian;
    const useExplicit = inMetaHeader ? true : explicitVR;

    const group = view.getUint16(pos, useLE);
    const elem = view.getUint16(pos + 2, useLE);
    pos += 4;

    // Delimitation tags (FFFE,xxxx) always have 4-byte length and no VR
    if (group === 0xfffe) {
      const dLen = view.getUint32(pos, useLE);
      pos += 4;
      if (dLen !== 0xffffffff && dLen > 0) pos += dLen;
      continue;
    }

    let vr = '';
    let valueLen = 0;

    if (useExplicit) {
      if (pos + 4 > totalLen) break;
      vr = String.fromCharCode(bytes[pos], bytes[pos + 1]);
      pos += 2;
      if (LONG_EXPLICIT_VRS.has(vr)) {
        if (pos + 6 > totalLen) break;
        pos += 2; // reserved 2 bytes
        valueLen = view.getUint32(pos, useLE);
        pos += 4;
      } else {
        valueLen = view.getUint16(pos, useLE);
        pos += 2;
      }
    } else {
      if (pos + 4 > totalLen) break;
      valueLen = view.getUint32(pos, useLE);
      pos += 4;
    }

    // PixelData tag (7FE0,0010)
    if (group === 0x7fe0 && elem === 0x0010) {
      if (valueLen === 0xffffffff) {
        return {
          supported: false,
          reason: 'Encapsulated / compressed DICOM pixel data (using high-speed preview).',
          transferSyntax,
        };
      }
      pixelDataOffset = pos;
      pixelDataLength = valueLen;
      break;
    }

    // Sequence or undefined-length non-pixel element
    if (valueLen === 0xffffffff) {
      pos = skipUndefinedSequence(view, pos, useLE);
      continue;
    }

    if (pos + valueLen > totalLen) break;

    // Extract tags of interest
    if (group === 0x0002 && elem === 0x0010) {
      transferSyntax = readAscii(bytes, pos, valueLen);
    } else if (group === 0x0008 && elem === 0x103e) {
      seriesDescription = readAscii(bytes, pos, valueLen);
    } else if (group === 0x0018 && elem === 0x0050) {
      sliceThickness = parseFirstNumber(readAscii(bytes, pos, valueLen), null);
    } else if (group === 0x0018 && elem === 0x0060) {
      kvp = parseFirstNumber(readAscii(bytes, pos, valueLen), null);
    } else if (group === 0x0020 && elem === 0x0013) {
      instanceNumber = parseFirstNumber(readAscii(bytes, pos, valueLen), null);
    } else if (group === 0x0020 && elem === 0x1041) {
      sliceLocation = parseFirstNumber(readAscii(bytes, pos, valueLen), null);
    } else if (group === 0x0028) {
      if (elem === 0x0002 && valueLen >= 2) samplesPerPixel = view.getUint16(pos, useLE);
      else if (elem === 0x0004) photometric = readAscii(bytes, pos, valueLen) || 'MONOCHROME2';
      else if (elem === 0x0010 && valueLen >= 2) rows = view.getUint16(pos, useLE);
      else if (elem === 0x0011 && valueLen >= 2) cols = view.getUint16(pos, useLE);
      else if (elem === 0x0030) pixelSpacing = parseNumberPair(readAscii(bytes, pos, valueLen));
      else if (elem === 0x0100 && valueLen >= 2) bitsAllocated = view.getUint16(pos, useLE);
      else if (elem === 0x0101 && valueLen >= 2) bitsStored = view.getUint16(pos, useLE);
      else if (elem === 0x0103 && valueLen >= 2) pixelRepresentation = view.getUint16(pos, useLE);
      else if (elem === 0x1050) windowCenter = parseFirstNumber(readAscii(bytes, pos, valueLen), null);
      else if (elem === 0x1051) windowWidth = parseFirstNumber(readAscii(bytes, pos, valueLen), null);
      else if (elem === 0x1052) rescaleIntercept = parseFirstNumber(readAscii(bytes, pos, valueLen), 0);
      else if (elem === 0x1053) rescaleSlope = parseFirstNumber(readAscii(bytes, pos, valueLen), 1);
    }

    pos += valueLen;
  }

  if (transferSyntax && !UNCOMPRESSED_TS.has(transferSyntax)) {
    return {
      supported: false,
      reason: `Compressed transfer syntax (${transferSyntax}) — showing PNG preview.`,
      transferSyntax,
    };
  }

  if (pixelDataOffset < 0 || !rows || !cols || samplesPerPixel !== 1) {
    return {
      supported: false,
      reason: 'Unsupported pixel layout (non-monochrome or missing pixel data).',
    };
  }

  const totalPixels = rows * cols;
  const huPixels = new Float32Array(totalPixels);
  const bytesPerPixel = bitsAllocated === 8 ? 1 : 2;
  if (pixelDataOffset + totalPixels * bytesPerPixel > totalLen) {
    return { supported: false, reason: 'Pixel buffer truncated.' };
  }

  const signBitMask = bitsStored < 16 ? 1 << (bitsStored - 1) : 0;
  const valueMask = bitsStored < 16 ? (1 << bitsStored) - 1 : 0xffff;

  let minHu = Infinity;
  let maxHu = -Infinity;

  if (bytesPerPixel === 1) {
    for (let i = 0; i < totalPixels; i += 1) {
      const raw = pixelRepresentation === 1 ? view.getInt8(pixelDataOffset + i) : bytes[pixelDataOffset + i];
      const hu = raw * rescaleSlope + rescaleIntercept;
      huPixels[i] = hu;
      if (hu < minHu) minHu = hu;
      if (hu > maxHu) maxHu = hu;
    }
  } else {
    for (let i = 0; i < totalPixels; i += 1) {
      const byteOff = pixelDataOffset + i * 2;
      let raw;
      if (pixelRepresentation === 1) {
        if (bitsStored === 16) {
          raw = view.getInt16(byteOff, littleEndian);
        } else {
          const u = view.getUint16(byteOff, littleEndian) & valueMask;
          raw = u & signBitMask ? u - (1 << bitsStored) : u;
        }
      } else {
        raw = view.getUint16(byteOff, littleEndian) & valueMask;
      }
      const hu = raw * rescaleSlope + rescaleIntercept;
      huPixels[i] = hu;
      if (hu < minHu) minHu = hu;
      if (hu > maxHu) maxHu = hu;
    }
  }

  const defaultWW = windowWidth && windowWidth > 1 ? windowWidth : Math.max(100, Math.round(maxHu - minHu));
  const defaultWL = windowCenter !== null ? windowCenter : Math.round((maxHu + minHu) / 2);

  return {
    supported: true,
    rows,
    cols,
    huPixels,
    photometric,
    bitsAllocated,
    bitsStored,
    rescaleIntercept,
    rescaleSlope,
    defaultWW,
    defaultWL,
    minHu,
    maxHu,
    pixelSpacing, // [rowMm, colMm] or null
    sliceThickness,
    sliceLocation,
    seriesDescription,
    instanceNumber,
    kvp,
  };
}

/**
 * Renders 16-bit Hounsfield Unit pixels onto a 2D HTMLCanvasElement using true clinical CT WW/WL.
 */
export function renderHuToCanvas(canvas, parsed, { ww, wl, invert = false }) {
  if (!canvas || !parsed?.supported || !parsed.huPixels) return;
  const { rows, cols, huPixels, photometric } = parsed;

  if (canvas.width !== cols) canvas.width = cols;
  if (canvas.height !== rows) canvas.height = rows;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const imgData = ctx.createImageData(cols, rows);
  const out = imgData.data;

  const safeWW = Math.max(1, Number(ww) || 400);
  const safeWL = Number.isFinite(Number(wl)) ? Number(wl) : 40;
  const low = safeWL - safeWW / 2;
  const scale = 255 / safeWW;
  const shouldInvert = photometric === 'MONOCHROME1' ? !invert : invert;

  const total = rows * cols;
  for (let i = 0; i < total; i += 1) {
    const hu = huPixels[i];
    let gray = (hu - low) * scale;
    if (gray <= 0) gray = 0;
    else if (gray >= 255) gray = 255;
    else gray = gray | 0;

    if (shouldInvert) gray = 255 - gray;
    const p = i * 4;
    out[p] = gray;
    out[p + 1] = gray;
    out[p + 2] = gray;
    out[p + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Samples the exact CT Hounsfield Unit (HU) value at normalized [0..1] coordinates.
 */
export function sampleHuAt(parsed, nx, ny) {
  if (!parsed?.supported || !parsed.huPixels) return null;
  const x = Math.max(0, Math.min(parsed.cols - 1, Math.round(nx * (parsed.cols - 1))));
  const y = Math.max(0, Math.min(parsed.rows - 1, Math.round(ny * (parsed.rows - 1))));
  const hu = parsed.huPixels[y * parsed.cols + x];
  return {
    x,
    y,
    hu: Math.round(hu),
  };
}

/**
 * Computes Mean, Min, Max, and SD Hounsfield Units inside an Ellipse ROI defined by normalized p1 & p2.
 */
export function computeEllipseHuStats(parsed, p1, p2) {
  if (!parsed?.supported || !parsed.huPixels || !p1 || !p2) return null;
  const { rows, cols, huPixels } = parsed;
  const cx = ((p1.x + p2.x) / 2) * cols;
  const cy = ((p1.y + p2.y) / 2) * rows;
  const rx = (Math.abs(p2.x - p1.x) * cols) / 2;
  const ry = (Math.abs(p2.y - p1.y) * rows) / 2;
  if (rx < 1 || ry < 1) return null;

  const x0 = Math.max(0, Math.floor(cx - rx));
  const x1 = Math.min(cols - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const y1 = Math.min(rows - 1, Math.ceil(cy + ry));

  let count = 0;
  let sum = 0;
  let sumSq = 0;
  let min = Infinity;
  let max = -Infinity;

  for (let y = y0; y <= y1; y += 1) {
    const dy = (y - cy) / ry;
    const dy2 = dy * dy;
    if (dy2 > 1) continue;
    const rowOff = y * cols;
    for (let x = x0; x <= x1; x += 1) {
      const dx = (x - cx) / rx;
      if (dx * dx + dy2 <= 1) {
        const val = huPixels[rowOff + x];
        count += 1;
        sum += val;
        sumSq += val * val;
        if (val < min) min = val;
        if (val > max) max = val;
      }
    }
  }

  if (count === 0) return null;
  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  return {
    count,
    mean: Math.round(mean),
    sd: Math.round(Math.sqrt(variance)),
    min: Math.round(min),
    max: Math.round(max),
  };
}
