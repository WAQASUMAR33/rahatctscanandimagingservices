'use client';

import api, { getAuthFileUrl } from '@/services/api';
import {
  buildStudyZipBlob,
  downloadStudyAsClientZip,
  prepareStudyZipItems,
  triggerBlobDownload,
} from '@/lib/dicom/clientZipDownloader';

const DB_NAME = 'rahat_dicom_zip_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'studies';

const MAX_CACHED_STUDIES = 12;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_AUTO_CACHE_BYTES = 750 * 1024 * 1024; // 750 MB safety cap for browser disk cache
const MAX_PARALLEL_STUDIES = 2; // Download 2 DICOM studies simultaneously in parallel
const AUTO_SLICES_PER_STUDY = 4; // 4 parallel slice streams per study (8 total concurrent streams)
const PRIORITY_SLICES_PER_STUDY = 6; // Boosted concurrency when user clicks a study directly
const MAX_AUTO_QUEUE_STUDIES = 8;
const RADIANT_LINK_TTL_MS = 45 * 60 * 1000; // 45 minutes (signed manifest valid 60 min)

// In-memory fallback if IndexedDB is unavailable (e.g. strict private browsing)
const memoryFallbackCache = new Map();

let dbPromise = null;

function openCacheDb() {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'studyId' });
          store.createIndex('cachedAt', 'cachedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGetAllRecords() {
  const db = await openCacheDb();
  if (!db) return Array.from(memoryFallbackCache.values());
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function idbGetStudy(studyId) {
  const numId = Number(studyId);
  if (memoryFallbackCache.has(numId)) {
    return memoryFallbackCache.get(numId);
  }
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(numId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbDeleteStudy(studyId) {
  const numId = Number(studyId);
  memoryFallbackCache.delete(numId);
  const db = await openCacheDb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(numId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbPruneOldRecords(keepCount = MAX_CACHED_STUDIES) {
  const all = await idbGetAllRecords();
  const now = Date.now();
  const expired = all.filter((r) => !r.cachedAt || now - r.cachedAt > CACHE_TTL_MS);
  for (const rec of expired) {
    await idbDeleteStudy(rec.studyId);
  }
  const fresh = all
    .filter((r) => r.cachedAt && now - r.cachedAt <= CACHE_TTL_MS)
    .sort((a, b) => (b.cachedAt || 0) - (a.cachedAt || 0));
  if (fresh.length > keepCount) {
    for (const oldRec of fresh.slice(keepCount)) {
      await idbDeleteStudy(oldRec.studyId);
    }
  }
}

async function idbPutStudy(record) {
  const db = await openCacheDb();
  if (!db) {
    // Keep max 2 blobs in memory fallback to avoid RAM pressure
    if (memoryFallbackCache.size >= 2) {
      const oldestKey = memoryFallbackCache.keys().next().value;
      memoryFallbackCache.delete(oldestKey);
    }
    memoryFallbackCache.set(record.studyId, record);
    return true;
  }

  await idbPruneOldRecords(MAX_CACHED_STUDIES - 1);

  const tryWrite = () =>
    new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
      } catch (err) {
        reject(err);
      }
    });

  try {
    return await tryWrite();
  } catch (err) {
    // If browser storage quota was hit, evict oldest cached studies and retry once
    if (err?.name === 'QuotaExceededError') {
      await idbPruneOldRecords(1);
      try {
        return await tryWrite();
      } catch {
        return false;
      }
    }
    return false;
  }
}

async function idbClearAll() {
  memoryFallbackCache.clear();
  const db = await openCacheDb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

class StudyPrefetchManager {
  constructor() {
    this.states = new Map(); // studyId -> state object
    this.queue = []; // array of { studyId, patientLabel, priority }
    this.activeControllers = new Map(); // studyId -> AbortController
    this.autoSavePending = new Set(); // studyIds waiting to auto-trigger save when finished
    this.radiantLinks = new Map(); // studyId -> { protocolUrl, expiresAt }
    this.radiantInFlight = new Set();
    this.listeners = new Set();
    this.autoEnabled = true;
    this.lastNotification = null; // { type: 'success'|'error'|'info', message, ts }
    this.cacheHydrated = false;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  notify(type, message) {
    this.lastNotification = { type, message, ts: Date.now() };
    this.emit();
  }

  clearNotification() {
    this.lastNotification = null;
    this.emit();
  }

  getSnapshot() {
    const byStudyId = {};
    let activeCount = 0;
    let queuedCount = 0;
    let readyCount = 0;
    let totalCachedBytes = 0;

    for (const [id, st] of this.states.entries()) {
      byStudyId[id] = { ...st, willAutoSave: this.autoSavePending.has(id) };
      if (st.status === 'fetching' || st.status === 'downloading') activeCount += 1;
      if (st.status === 'queued') queuedCount += 1;
      if (st.status === 'ready') {
        readyCount += 1;
        totalCachedBytes += Number(st.totalBytes || 0);
      }
    }

    return {
      byStudyId,
      activeCount,
      queuedCount,
      readyCount,
      totalCachedBytes,
      autoEnabled: this.autoEnabled,
      notification: this.lastNotification,
    };
  }

  getCachedRadiantLink(studyId) {
    const entry = this.radiantLinks.get(Number(studyId));
    if (entry && entry.expiresAt > Date.now() && entry.protocolUrl) {
      return entry.protocolUrl;
    }
    return '';
  }

  async prefetchRadiantLinks(studies = []) {
    const targets = studies
      .map((s) => Number(s.studyId))
      .filter((id) => id > 0 && !this.getCachedRadiantLink(id) && !this.radiantInFlight.has(id))
      .slice(0, MAX_AUTO_QUEUE_STUDIES);

    if (targets.length === 0) return;

    // Fetch 2 lightweight signed protocol links at a time so Open in RadiAnt is instant
    let idx = 0;
    const worker = async () => {
      while (idx < targets.length) {
        const studyId = targets[idx];
        idx += 1;
        if (this.radiantInFlight.has(studyId)) continue;
        this.radiantInFlight.add(studyId);
        try {
          const res = await api.post(`/dicom/studies/${studyId}/radiant-link`);
          if (res.data?.protocolUrl) {
            this.radiantLinks.set(studyId, {
              protocolUrl: res.data.protocolUrl,
              expiresAt: Date.now() + RADIANT_LINK_TTL_MS,
            });
          }
        } catch {
          // Ignore background prefetch errors — clicking Open in RadiAnt will retry normally
        } finally {
          this.radiantInFlight.delete(studyId);
        }
      }
    };
    await Promise.all([worker(), worker()]);
  }

  async hydrateFromIndexedDb() {
    await idbPruneOldRecords(MAX_CACHED_STUDIES);
    const records = await idbGetAllRecords();
    for (const rec of records) {
      if (!rec?.studyId || !rec?.blob) continue;
      const existing = this.states.get(rec.studyId);
      if (existing && (existing.status === 'fetching' || existing.status === 'downloading')) continue;
      this.states.set(rec.studyId, {
        studyId: rec.studyId,
        status: 'ready',
        completed: rec.fileCount || 0,
        total: rec.fileCount || 0,
        bytes: rec.totalBytes || rec.blob.size || 0,
        totalBytes: rec.totalBytes || rec.blob.size || 0,
        zipFileName: rec.zipFileName || `Study_${rec.studyId}_DICOM.zip`,
        patientLabel: rec.patientLabel || `Study #${rec.studyId}`,
        cachedAt: rec.cachedAt || Date.now(),
        error: '',
      });
    }
    this.cacheHydrated = true;
    this.emit();
  }

  async syncAssignedStudies(studies = [], { autoEnabled = true } = {}) {
    this.autoEnabled = Boolean(autoEnabled);
    if (!this.cacheHydrated) {
      await this.hydrateFromIndexedDb();
    }

    // Always pre-warm lightweight RadiAnt links in background
    this.prefetchRadiantLinks(studies);

    if (!this.autoEnabled) {
      this.pauseBackgroundQueue();
      this.emit();
      return;
    }

    const uniqueTargets = [];
    const seen = new Set();
    for (const s of studies) {
      const id = Number(s.studyId);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      uniqueTargets.push({ studyId: id, patientLabel: s.patientLabel || `Study #${id}` });
    }

    for (const item of uniqueTargets.slice(0, MAX_AUTO_QUEUE_STUDIES)) {
      const st = this.states.get(item.studyId);
      if (
        st &&
        (st.status === 'ready' ||
          st.status === 'fetching' ||
          st.status === 'downloading' ||
          st.status === 'large')
      ) {
        continue;
      }
      if (!this.queue.some((q) => q.studyId === item.studyId)) {
        this.queue.push({ studyId: item.studyId, patientLabel: item.patientLabel, priority: false });
        this.states.set(item.studyId, {
          studyId: item.studyId,
          status: 'queued',
          completed: 0,
          total: 0,
          bytes: 0,
          totalBytes: 0,
          patientLabel: item.patientLabel,
          zipFileName: '',
          error: '',
        });
      }
    }

    this.emit();
    this.drainQueue();
  }

  pauseBackgroundQueue() {
    this.autoEnabled = false;
    // Clear non-priority queued items
    const keptQueue = [];
    for (const item of this.queue) {
      if (item.priority || this.autoSavePending.has(item.studyId)) {
        keptQueue.push(item);
      } else {
        const st = this.states.get(item.studyId);
        if (st && st.status === 'queued') {
          this.states.delete(item.studyId);
        }
      }
    }
    this.queue = keptQueue;

    // Abort non-priority background downloads (keep any download the user explicitly clicked)
    for (const [studyId, controller] of this.activeControllers.entries()) {
      if (!this.autoSavePending.has(studyId)) {
        controller.abort();
        this.activeControllers.delete(studyId);
        const st = this.states.get(studyId);
        if (st && (st.status === 'fetching' || st.status === 'downloading')) {
          this.states.delete(studyId);
        }
      }
    }
    this.emit();
  }

  cancelStudy(studyId) {
    const id = Number(studyId);
    this.autoSavePending.delete(id);
    this.queue = this.queue.filter((q) => q.studyId !== id);
    const ctrl = this.activeControllers.get(id);
    if (ctrl) {
      ctrl.abort();
      this.activeControllers.delete(id);
    }
    const st = this.states.get(id);
    if (st && st.status !== 'ready') {
      this.states.delete(id);
    }
    this.emit();
    this.drainQueue();
  }

  async clearAllCache() {
    this.pauseBackgroundQueue();
    await idbClearAll();
    for (const [id, st] of Array.from(this.states.entries())) {
      if (st.status === 'ready') {
        this.states.delete(id);
      }
    }
    this.notify('info', 'Cleared local DICOM browser cache.');
  }

  async downloadOrSaveStudy(studyId, patientLabel = '') {
    const id = Number(studyId);
    if (!id) return;

    // 1. Instant save from IndexedDB cache (< 0.5s!)
    const cached = await idbGetStudy(id);
    if (cached?.blob) {
      const fileName = cached.zipFileName || `Study_${id}_DICOM.zip`;
      triggerBlobDownload(cached.blob, fileName);
      this.notify(
        'success',
        `Instant ZIP saved: ${fileName} (${cached.fileCount || 0} slices · loaded from local cache).`
      );
      return;
    }

    // 2. If already downloading in parallel right now, attach auto-save so it saves immediately on 100%!
    const current = this.states.get(id);
    if (current && (current.status === 'fetching' || current.status === 'downloading')) {
      this.autoSavePending.add(id);
      this.emit();
      this.notify(
        'info',
        `${patientLabel || current.patientLabel} is already downloading in background — ZIP will save automatically at 100%.`
      );
      return;
    }

    // 3. Prioritize to the very front of the queue & run immediately!
    this.autoSavePending.add(id);
    this.queue = this.queue.filter((q) => q.studyId !== id);
    this.queue.unshift({
      studyId: id,
      patientLabel: patientLabel || `Study #${id}`,
      priority: true,
    });
    this.states.set(id, {
      studyId: id,
      status: 'queued',
      completed: 0,
      total: 0,
      bytes: 0,
      totalBytes: 0,
      patientLabel: patientLabel || `Study #${id}`,
      zipFileName: '',
      error: '',
    });
    this.emit();
    this.drainQueue(true);
  }

  drainQueue(allowPrioritySlot = false) {
    const maxSlots = allowPrioritySlot ? MAX_PARALLEL_STUDIES + 1 : MAX_PARALLEL_STUDIES;
    while (this.activeControllers.size < maxSlots && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) break;
      if (!this.autoEnabled && !next.priority && !this.autoSavePending.has(next.studyId)) {
        continue;
      }
      if (this.activeControllers.has(next.studyId)) continue;
      this.runStudyDownload(next);
    }
  }

  async runStudyDownload({ studyId, patientLabel, priority }) {
    const controller = new AbortController();
    this.activeControllers.set(studyId, controller);

    const updateState = (patch) => {
      const prev = this.states.get(studyId) || { studyId, patientLabel };
      this.states.set(studyId, { ...prev, ...patch });
      this.emit();
    };

    updateState({
      status: 'fetching',
      patientLabel,
      completed: 0,
      total: 0,
      bytes: 0,
      totalBytes: 0,
      error: '',
    });

    try {
      const res = await api.get(`/dicom/studies/${studyId}`, { timeout: 90000 });
      if (controller.signal.aborted) return;

      const study = res.data?.study || null;
      const allFiles = res.data?.files || [];
      if (study?.storage_status === 'Purged') {
        const msg = 'DICOM files for this study have been purged after the retention period.';
        updateState({ status: 'error', error: msg });
        if (this.autoSavePending.has(studyId)) this.notify('error', msg);
        return;
      }

      const { zipFileName, items, estimatedBytes } = prepareStudyZipItems(
        study,
        allFiles,
        (f) => getAuthFileUrl(`/dicom/files/${f.id}`),
        patientLabel
      );

      if (items.length === 0) {
        const msg = 'No DICOM slices available to download for this study.';
        updateState({ status: 'error', error: msg });
        if (this.autoSavePending.has(studyId)) this.notify('error', msg);
        return;
      }

      // If study exceeds browser cache safety limit (750 MB):
      // - In background auto mode, mark as 'large' instead of buffering >750 MB in RAM
      // - If user explicitly clicked Download ZIP, stream directly to disk via showSaveFilePicker!
      if (estimatedBytes > MAX_AUTO_CACHE_BYTES) {
        if (!priority && !this.autoSavePending.has(studyId)) {
          updateState({
            status: 'large',
            zipFileName,
            total: items.length,
            totalBytes: estimatedBytes,
            error: '',
          });
          return;
        }
        updateState({
          status: 'downloading',
          zipFileName,
          completed: 0,
          total: items.length,
          bytes: 0,
          totalBytes: estimatedBytes,
        });
        let lastUi = 0;
        const streamed = await downloadStudyAsClientZip({
          zipFileName,
          items,
          concurrency: PRIORITY_SLICES_PER_STUDY,
          signal: controller.signal,
          onProgress: (p) => {
            const now = Date.now();
            if (p.completed < p.total && now - lastUi < 180) return;
            lastUi = now;
            updateState({
              status: 'downloading',
              completed: p.completed,
              total: p.total,
              bytes: p.bytes,
              totalBytes: p.totalBytes,
            });
          },
        });
        if (!streamed?.cancelled) {
          updateState({
            status: 'large',
            completed: streamed.completed,
            total: items.length,
            bytes: streamed.totalBytes,
            totalBytes: streamed.totalBytes,
          });
          this.notify('success', `Downloaded ${zipFileName} (${streamed.completed} slices).`);
        }
        return;
      }

      // Normal size (<= 750 MB): parallel build ZIP Blob -> persist in IndexedDB -> instant future opens!
      updateState({
        status: 'downloading',
        zipFileName,
        completed: 0,
        total: items.length,
        bytes: 0,
        totalBytes: estimatedBytes,
      });

      const sliceConcurrency =
        priority || this.autoSavePending.has(studyId) ? PRIORITY_SLICES_PER_STUDY : AUTO_SLICES_PER_STUDY;

      let lastUi = 0;
      const out = await buildStudyZipBlob({
        items,
        concurrency: sliceConcurrency,
        signal: controller.signal,
        onProgress: (p) => {
          const now = Date.now();
          if (p.completed < p.total && now - lastUi < 180) return;
          lastUi = now;
          updateState({
            status: 'downloading',
            completed: p.completed,
            total: p.total,
            bytes: p.bytes,
            totalBytes: p.totalBytes,
          });
        },
      });

      if (out?.cancelled || controller.signal.aborted) return;

      const record = {
        studyId,
        zipFileName,
        patientLabel,
        fileCount: out.completed,
        totalBytes: out.blob.size || out.totalBytes,
        blob: out.blob,
        cachedAt: Date.now(),
      };
      await idbPutStudy(record);

      updateState({
        status: 'ready',
        zipFileName,
        completed: out.completed,
        total: items.length,
        bytes: record.totalBytes,
        totalBytes: record.totalBytes,
        cachedAt: record.cachedAt,
        error: out.failed > 0 ? `${out.failed} slice(s) skipped` : '',
      });

      if (this.autoSavePending.has(studyId)) {
        triggerBlobDownload(out.blob, zipFileName);
        this.notify(
          out.failed > 0 ? 'error' : 'success',
          out.failed > 0
            ? `Saved ${zipFileName} (${out.completed} of ${items.length} slices; ${out.failed} slice(s) could not be fetched).`
            : `Downloaded ${zipFileName} (${out.completed} DICOM slices · cached for instant reopen).`
        );
      }
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller.signal.aborted) {
        const msg = err?.response?.data?.message || err?.message || 'Failed to pre-download DICOM study.';
        updateState({ status: 'error', error: msg });
        if (this.autoSavePending.has(studyId)) {
          this.notify('error', msg);
        }
      }
    } finally {
      this.activeControllers.delete(studyId);
      this.autoSavePending.delete(studyId);
      this.emit();
      this.drainQueue();
    }
  }
}

export const studyPrefetchManager = new StudyPrefetchManager();
