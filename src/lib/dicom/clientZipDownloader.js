'use client';

/**
 * Zero-dependency streaming ZIP (STORE method 0) packager for large CT DICOM studies (50 MB – 4 GB).
 * Downloads pure 16-bit .dcm slices directly from signed Hostinger URLs using 6x parallel streams
 * (zero Vercel / Hostinger PHP timeout, zero server storage overhead).
 * Uses File System Access API (showSaveFilePicker) on Chrome/Edge to stream straight to disk with < 15 MB RAM,
 * with automatic Blob download fallback for Firefox/Safari.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function buildLocalHeader(nameBytes, crc, size, dosTime, dosDate) {
  const buf = new Uint8Array(30 + nameBytes.length);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, 0x04034b50, true); // Local file header signature
  dv.setUint16(4, 20, true); // Version needed to extract (2.0)
  dv.setUint16(6, 0x0800, true); // UTF-8 filename flag
  dv.setUint16(8, 0, true); // Compression method 0 (STORE)
  dv.setUint16(10, dosTime, true);
  dv.setUint16(12, dosDate, true);
  dv.setUint32(14, crc, true);
  dv.setUint32(18, size, true);
  dv.setUint32(22, size, true);
  dv.setUint16(26, nameBytes.length, true);
  dv.setUint16(28, 0, true);
  buf.set(nameBytes, 30);
  return buf;
}

function buildCentralDirEntry(entry) {
  const buf = new Uint8Array(46 + entry.nameBytes.length);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, 0x02014b50, true); // Central file header signature
  dv.setUint16(4, 20, true); // Version made by
  dv.setUint16(6, 20, true); // Version needed
  dv.setUint16(8, 0x0800, true); // UTF-8
  dv.setUint16(10, 0, true); // STORE
  dv.setUint16(12, entry.dosTime, true);
  dv.setUint16(14, entry.dosDate, true);
  dv.setUint32(16, entry.crc, true);
  dv.setUint32(20, entry.size, true);
  dv.setUint32(24, entry.size, true);
  dv.setUint16(28, entry.nameBytes.length, true);
  dv.setUint16(30, 0, true);
  dv.setUint16(32, 0, true);
  dv.setUint16(34, 0, true);
  dv.setUint16(36, 0, true);
  dv.setUint32(38, 0, true);
  dv.setUint32(42, entry.offset, true);
  buf.set(entry.nameBytes, 46);
  return buf;
}

function buildEndOfCentralDir(entryCount, cdSize, cdOffset) {
  const buf = new Uint8Array(22);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, 0x06054b50, true); // EOCD signature
  dv.setUint16(4, 0, true);
  dv.setUint16(6, 0, true);
  dv.setUint16(8, entryCount, true);
  dv.setUint16(10, entryCount, true);
  dv.setUint32(12, cdSize, true);
  dv.setUint32(16, cdOffset, true);
  dv.setUint16(20, 0, true);
  return buf;
}

async function fetchSliceBytesWithRetry(url, signal) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const resp = await fetch(url, { mode: 'cors', signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const ab = await resp.arrayBuffer();
      return new Uint8Array(ab);
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      lastErr = err;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
      }
    }
  }
  throw lastErr || new Error('Failed to fetch CT slice');
}

export function triggerBlobDownload(blob, zipFileName) {
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = zipFileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
}

export function prepareStudyZipItems(study, allFiles = [], resolveFallbackUrl = null, patientLabel = '') {
  const dcmFiles = allFiles.filter(
    (f) => !(f.mime_type || '').startsWith('image/') || /\.dcm$/i.test(f.original_name || f.file_name || '')
  );
  const sourceFiles = dcmFiles.length > 0 ? dcmFiles : allFiles;

  const rawPatient = patientLabel || study?.patient_name || study?.patient_name_dicom || `Study_${study?.id || 'CT'}`;
  const safePatient =
    String(rawPatient)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 42) || 'CT_STUDY';
  const studyTag = study?.id ? `_S${study.id}` : '';
  const zipFileName = `${safePatient}${studyTag}_DICOM.zip`;

  const seenNames = new Map();
  const items = sourceFiles.map((f, idx) => {
    const serPrefix = f.series_number != null ? `S${String(f.series_number).padStart(2, '0')}_` : '';
    const rawBase = (f.original_name || f.file_name || `slice_${String(idx + 1).padStart(4, '0')}.dcm`).replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    );
    const withExt =
      /\.dcm$/i.test(rawBase) || (f.mime_type || '').startsWith('image/') ? rawBase : `${rawBase}.dcm`;
    const base = `${serPrefix}${String(idx + 1).padStart(4, '0')}_${withExt}`;
    const count = seenNames.get(base) || 0;
    seenNames.set(base, count + 1);
    const uniqueName = count > 0 ? base.replace(/(\.[^.]+)?$/, `_${count}$1`) : base;
    const rawUrl = f.signed_url || (resolveFallbackUrl ? resolveFallbackUrl(f) : `/api/dicom/files/${f.id}`);
    const url = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : typeof window !== 'undefined'
        ? `${window.location.origin}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`
        : rawUrl;
    return {
      name: uniqueName,
      size: Number(f.file_size || 0),
      url,
    };
  });

  const estimatedBytes = items.reduce((sum, it) => sum + Number(it.size || 0), 0);
  return { zipFileName, items, estimatedBytes };
}

/**
 * Downloads an array of { name, url, size } items in parallel and builds a valid .zip Blob
 * suitable for IndexedDB caching or instant client-side download.
 */
export async function buildStudyZipBlob({ items, concurrency = 4, signal, onProgress }) {
  if (!items || items.length === 0) {
    throw new Error('No DICOM files available to package.');
  }

  const encoder = new TextEncoder();
  const { dosTime, dosDate } = getDosDateTime();
  const totalCount = items.length;
  const estimatedBytes = items.reduce((sum, it) => sum + Number(it.size || 0), 0);
  const memoryChunks = [];

  let offset = 0;
  let completed = 0;
  let failed = 0;
  let downloadedBytes = 0;
  const centralEntries = [];

  let nextIdx = 0;
  const workerCount = Math.min(concurrency, items.length);

  onProgress?.({ completed: 0, total: totalCount, bytes: 0, totalBytes: estimatedBytes, failed: 0 });

  const runWorker = async () => {
    while (true) {
      if (signal?.aborted) return;
      const myIdx = nextIdx;
      nextIdx += 1;
      if (myIdx >= items.length) return;

      const item = items[myIdx];
      try {
        const bytes = await fetchSliceBytesWithRetry(item.url, signal);
        if (signal?.aborted) return;

        const nameBytes = encoder.encode(`dicom/${item.name}`);
        const crc = crc32(bytes);
        const size = bytes.byteLength;
        const entryOffset = offset;
        const header = buildLocalHeader(nameBytes, crc, size, dosTime, dosDate);
        memoryChunks.push(header, bytes);
        offset += header.byteLength + size;
        centralEntries.push({
          nameBytes,
          crc,
          size,
          dosTime,
          dosDate,
          offset: entryOffset,
        });

        completed += 1;
        downloadedBytes += size;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) return;
        failed += 1;
      }

      onProgress?.({
        completed,
        total: totalCount,
        bytes: downloadedBytes,
        totalBytes: Math.max(estimatedBytes, downloadedBytes),
        failed,
      });
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  if (signal?.aborted) {
    return { cancelled: true };
  }

  if (centralEntries.length === 0) {
    throw new Error('Unable to download CT slices from storage. Please check your internet connection.');
  }

  const cdStart = offset;
  let cdSize = 0;
  for (const entry of centralEntries) {
    const cdEntry = buildCentralDirEntry(entry);
    memoryChunks.push(cdEntry);
    cdSize += cdEntry.byteLength;
  }
  const eocd = buildEndOfCentralDir(centralEntries.length, cdSize, cdStart);
  memoryChunks.push(eocd);

  const blob = new Blob(memoryChunks, { type: 'application/zip' });
  return { cancelled: false, blob, completed, failed, totalBytes: downloadedBytes };
}

/**
 * Downloads an array of { name, url, size } items directly from Hostinger in parallel
 * and writes them into a valid .zip archive saved to the user's computer.
 */
export async function downloadStudyAsClientZip({
  zipFileName,
  items,
  concurrency = 6,
  signal,
  onProgress,
}) {
  if (!items || items.length === 0) {
    throw new Error('No DICOM files available to package.');
  }

  const encoder = new TextEncoder();
  const { dosTime, dosDate } = getDosDateTime();
  const totalCount = items.length;
  const estimatedBytes = items.reduce((sum, it) => sum + Number(it.size || 0), 0);

  // Use File System Access API on Chrome/Edge for true disk streaming (< 15 MB RAM even for 2 GB studies!)
  let writable = null;
  const memoryChunks = [];
  const canStreamToDisk = typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';

  if (canStreamToDisk) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: zipFileName,
        types: [{ description: 'ZIP Archive', accept: { 'application/zip': ['.zip'] } }],
      });
      writable = await handle.createWritable();
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { cancelled: true };
      }
      // If browser denied picker or unsupported, fall back cleanly to in-memory Blob download
      writable = null;
    }
  }

  let offset = 0;
  let completed = 0;
  let failed = 0;
  let downloadedBytes = 0;
  const centralEntries = [];

  // Serialize writes so local headers + file bytes stay in strict order while downloads run 6x in parallel
  let writeChain = Promise.resolve();
  const appendChunk = (chunk) => {
    if (writable) {
      return writable.write(chunk);
    }
    memoryChunks.push(chunk);
    return Promise.resolve();
  };

  let nextIdx = 0;
  const workerCount = Math.min(concurrency, items.length);

  onProgress?.({ completed: 0, total: totalCount, bytes: 0, totalBytes: estimatedBytes, failed: 0 });

  const runWorker = async () => {
    while (true) {
      if (signal?.aborted) return;
      const myIdx = nextIdx;
      nextIdx += 1;
      if (myIdx >= items.length) return;

      const item = items[myIdx];
      try {
        const bytes = await fetchSliceBytesWithRetry(item.url, signal);
        if (signal?.aborted) return;

        const nameBytes = encoder.encode(`dicom/${item.name}`);
        const crc = crc32(bytes);
        const size = bytes.byteLength;

        writeChain = writeChain.then(async () => {
          if (signal?.aborted) return;
          const entryOffset = offset;
          const header = buildLocalHeader(nameBytes, crc, size, dosTime, dosDate);
          await appendChunk(header);
          await appendChunk(bytes);
          offset += header.byteLength + size;
          centralEntries.push({
            nameBytes,
            crc,
            size,
            dosTime,
            dosDate,
            offset: entryOffset,
          });
        });
        await writeChain;

        completed += 1;
        downloadedBytes += size;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) return;
        failed += 1;
      }

      onProgress?.({
        completed,
        total: totalCount,
        bytes: downloadedBytes,
        totalBytes: Math.max(estimatedBytes, downloadedBytes),
        failed,
      });
    }
  };

  try {
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    await writeChain;

    if (signal?.aborted) {
      if (writable) {
        try {
          await writable.abort();
        } catch {
          // ignore
        }
      }
      return { cancelled: true };
    }

    if (centralEntries.length === 0) {
      throw new Error('Unable to download CT slices from storage. Please check your internet connection.');
    }

    // Write Central Directory + End of Central Directory
    const cdStart = offset;
    let cdSize = 0;
    for (const entry of centralEntries) {
      const cdEntry = buildCentralDirEntry(entry);
      await appendChunk(cdEntry);
      cdSize += cdEntry.byteLength;
    }
    const eocd = buildEndOfCentralDir(centralEntries.length, cdSize, cdStart);
    await appendChunk(eocd);

    if (writable) {
      await writable.close();
    } else {
      const blob = new Blob(memoryChunks, { type: 'application/zip' });
      triggerBlobDownload(blob, zipFileName);
    }

    return { cancelled: false, completed, failed, totalBytes: downloadedBytes };
  } catch (err) {
    if (writable) {
      try {
        await writable.abort();
      } catch {
        // ignore
      }
    }
    throw err;
  }
}
