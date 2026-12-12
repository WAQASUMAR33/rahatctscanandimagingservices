import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pool from '@/lib/database/pool';
import { ensureStorageRetentionSchema } from '@/lib/database/ensureStorageRetentionSchema';
import { logActivity, logDicomEvent } from '@/lib/utils/auditLogger';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const STUDIES_DIR = path.join(UPLOADS_ROOT, 'studies');
const ARCHIVES_DIR = path.join(UPLOADS_ROOT, 'archives');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getStorageConfig() {
  const mode = (process.env.STORAGE_MODE || 'local').trim().toLowerCase() === 'hostinger' ? 'hostinger' : 'local';
  const hostingerUrl = (process.env.HOSTINGER_STORAGE_URL || '').trim().replace(/\/+$/, '');
  const hostingerSecret = (process.env.HOSTINGER_STORAGE_SECRET || '').trim();
  const cronSecret = (process.env.CRON_SECRET || hostingerSecret || process.env.JWT_SECRET || '').trim();
  const timezone = (process.env.APP_TIMEZONE || 'Asia/Karachi').trim();

  return {
    mode: mode === 'hostinger' && hostingerUrl && hostingerSecret ? 'hostinger' : 'local',
    configuredMode: mode,
    hostingerConfigured: Boolean(hostingerUrl && hostingerSecret),
    hostingerUrl,
    hostingerSecret,
    cronSecret,
    timezone,
  };
}

/**
 * Formats a Date into YYYY-MM-DD in the clinic's local timezone (default Asia/Karachi).
 */
export function getClinicDateString(date = new Date(), timezone = getStorageConfig().timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC ISO date
  }
  return date.toISOString().slice(0, 10);
}

/**
 * Pure calendar arithmetic on YYYY-MM-DD strings (immune to DST / local timezone drift).
 */
export function shiftDateString(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffDaysBetween(olderDateStr, newerDateStr) {
  const [y1, m1, d1] = olderDateStr.split('-').map(Number);
  const [y2, m2, d2] = newerDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

/**
 * 15-Day Sliding Window Calculation (Inclusive):
 * - Day 15 (2026-12-15, retention=15): keeps 2026-12-01 .. 2026-12-15 (purges < 2026-12-01)
 * - Day 16 (2026-12-16, retention=15): keeps 2026-12-02 .. 2026-12-16 (purges 2026-12-01)
 * - Day 17 (2026-12-17, retention=15): keeps 2026-12-03 .. 2026-12-17 (purges 2026-12-02)
 */
export function computeSlidingWindow(referenceDateStr, retentionDays = 365) {
  const days = Math.max(1, Math.min(365, Number(retentionDays) || 365));
  const today = DATE_RE.test(String(referenceDateStr || ''))
    ? String(referenceDateStr)
    : getClinicDateString();
  const keepFrom = shiftDateString(today, -(days - 1));
  const nextExpiryDate = keepFrom;
  const nextRolloverDate = shiftDateString(today, 1);

  return {
    today,
    retentionDays: days,
    keepFrom,
    keepTo: today,
    purgeBefore: keepFrom,
    nextExpiryDate,
    nextRolloverDate,
  };
}

export function normalizeMysqlDate(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

// =========================================================================
// Hostinger HMAC-SHA256 Token Signing & Bridge HTTP Helpers
// =========================================================================

export function createHostingerSignature(payloadStr, secret = getStorageConfig().hostingerSecret) {
  return crypto.createHmac('sha256', secret).update(payloadStr).digest('hex');
}

export function createHostingerSignedParams(params, ttlSeconds = 300) {
  const cfg = getStorageConfig();
  if (!cfg.hostingerUrl || !cfg.hostingerSecret) {
    throw new Error('Hostinger storage is not configured (HOSTINGER_STORAGE_URL / HOSTINGER_STORAGE_SECRET missing).');
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const full = { ...params, exp: String(exp) };
  const keys = Object.keys(full).sort();
  const canonical = keys.map((k) => `${k}=${full[k]}`).join('&');
  const sig = createHostingerSignature(canonical, cfg.hostingerSecret);
  return { ...full, sig };
}

export function buildHostingerSignedUrl(endpoint, params, ttlSeconds = 300) {
  const cfg = getStorageConfig();
  const signed = createHostingerSignedParams(params, ttlSeconds);
  const qs = new URLSearchParams(signed).toString();
  return `${cfg.hostingerUrl}/${endpoint}?${qs}`;
}

export async function callHostingerEndpoint(endpoint, params, { method = 'POST', body = null, ttlSeconds = 120 } = {}) {
  const url = buildHostingerSignedUrl(endpoint, params, ttlSeconds);
  const headers = {};
  let payload = undefined;
  if (body !== null && method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers, body: payload, cache: 'no-store' });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { ok: false, raw: text.slice(0, 300) };
  }
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.message || `Hostinger storage request failed (${res.status}).`);
  }
  return json;
}

// =========================================================================
// Local Filesystem Helpers (Date-Partitioned uploads/studies/YYYY-MM-DD/...)
// =========================================================================

function calcLocalDirStats(dirPath) {
  let bytes = 0;
  let files = 0;
  if (!fs.existsSync(dirPath)) return { bytes, files };
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = calcLocalDirStats(full);
      bytes += sub.bytes;
      files += sub.files;
    } else if (entry.isFile()) {
      try {
        bytes += fs.statSync(full).size;
        files += 1;
      } catch {
        // Ignore transient fs error
      }
    }
  }
  return { bytes, files };
}

function removeLocalPathSafe(relPath) {
  if (!relPath) return { bytes: 0, files: 0 };
  const target = path.resolve(UPLOADS_ROOT, relPath);
  if (!target.startsWith(UPLOADS_ROOT) || target === UPLOADS_ROOT) {
    return { bytes: 0, files: 0 };
  }
  if (!fs.existsSync(target)) return { bytes: 0, files: 0 };
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    const info = calcLocalDirStats(target);
    fs.rmSync(target, { recursive: true, force: true });
    return info;
  }
  fs.rmSync(target, { force: true });
  return { bytes: stat.size, files: 1 };
}

function listLocalDateBuckets() {
  const buckets = new Map();
  for (const [kind, rootDir] of [
    ['studies', STUDIES_DIR],
    ['archives', ARCHIVES_DIR],
  ]) {
    if (!fs.existsSync(rootDir)) continue;
    for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
      if (entry.isDirectory() && DATE_RE.test(entry.name)) {
        const stats = calcLocalDirStats(path.join(rootDir, entry.name));
        const existing = buckets.get(entry.name) || { date: entry.name, bytes: 0, files: 0 };
        existing.bytes += stats.bytes;
        existing.files += stats.files;
        buckets.set(entry.name, existing);
      }
    }
  }
  return buckets;
}

// =========================================================================
// Retention Policy & Live Storage Status
// =========================================================================

export async function getRetentionPolicy() {
  await ensureStorageRetentionSchema();
  const [[cfg]] = await pool.query(
    `SELECT id, retention_days, max_storage_gb, auto_cleanup_enabled,
            last_cleanup_date, last_cleanup_at, last_cleanup_summary
     FROM dicom_config ORDER BY id ASC LIMIT 1`
  );
  return {
    configId: cfg?.id || null,
    retention_days: Number(cfg?.retention_days || 365),
    max_storage_gb: Number(cfg?.max_storage_gb || 40),
    auto_cleanup_enabled: cfg ? Boolean(cfg.auto_cleanup_enabled) : true,
    last_cleanup_date: normalizeMysqlDate(cfg?.last_cleanup_date),
    last_cleanup_at: cfg?.last_cleanup_at || null,
    last_cleanup_summary: cfg?.last_cleanup_summary || null,
  };
}

export async function getStorageStatus(referenceDate = null) {
  await ensureStorageRetentionSchema();
  const storageCfg = getStorageConfig();
  const policy = await getRetentionPolicy();
  const window = computeSlidingWindow(referenceDate, policy.retention_days);

  const [[studyDateRows], [zipDateRows], [summaryRows]] = await Promise.all([
    pool.query(
      `SELECT COALESCE(ds.storage_date, DATE(ds.received_at)) AS bucket_date,
              ds.storage_status,
              COUNT(DISTINCT ds.id) AS study_count,
              COUNT(f.id) AS file_count,
              COALESCE(SUM(f.file_size), 0) AS total_bytes
       FROM dicom_studies ds
       LEFT JOIN dicom_study_files f ON f.study_db_id = ds.id
       GROUP BY bucket_date, ds.storage_status
       ORDER BY bucket_date DESC`
    ),
    pool.query(
      `SELECT COALESCE(za.storage_date, DATE(za.created_at)) AS bucket_date,
              za.storage_status,
              COUNT(za.id) AS zip_count,
              COALESCE(SUM(za.file_size), 0) AS zip_bytes
       FROM zip_archives za
       GROUP BY bucket_date, za.storage_status`
    ),
    pool.query(
      `SELECT
         SUM(CASE WHEN storage_status = 'Active' THEN 1 ELSE 0 END) AS activeStudies,
         SUM(CASE WHEN storage_status = 'Purged' THEN 1 ELSE 0 END) AS purgedStudies
       FROM dicom_studies`
    ),
  ]);

  const bucketMap = new Map();
  const ensureBucket = (d) => {
    if (!bucketMap.has(d)) {
      bucketMap.set(d, {
        date: d,
        activeStudies: 0,
        purgedStudies: 0,
        activeFiles: 0,
        activeZipCount: 0,
        activeBytes: 0,
      });
    }
    return bucketMap.get(d);
  };

  for (const row of studyDateRows) {
    const d = normalizeMysqlDate(row.bucket_date);
    if (!d) continue;
    const b = ensureBucket(d);
    if (row.storage_status === 'Purged') {
      b.purgedStudies += Number(row.study_count || 0);
    } else {
      b.activeStudies += Number(row.study_count || 0);
      b.activeFiles += Number(row.file_count || 0);
      b.activeBytes += Number(row.total_bytes || 0);
    }
  }

  for (const row of zipDateRows) {
    const d = normalizeMysqlDate(row.bucket_date);
    if (!d) continue;
    const b = ensureBucket(d);
    if (row.storage_status !== 'Purged') {
      b.activeZipCount += Number(row.zip_count || 0);
      b.activeBytes += Number(row.zip_bytes || 0);
    }
  }

  // Merge live disk/Hostinger stats if available
  let liveRemoteStats = null;
  let remoteError = null;
  if (storageCfg.mode === 'hostinger') {
    try {
      liveRemoteStats = await callHostingerEndpoint('stats.php', { action: 'stats' }, { method: 'GET', ttlSeconds: 60 });
      for (const rb of liveRemoteStats.buckets || []) {
        if (DATE_RE.test(rb.date)) {
          const b = ensureBucket(rb.date);
          b.diskBytes = Number(rb.bytes || 0);
          b.diskFiles = Number(rb.files || 0);
        }
      }
    } catch (err) {
      remoteError = err.message;
    }
  } else {
    const localBuckets = listLocalDateBuckets();
    for (const [d, info] of localBuckets.entries()) {
      const b = ensureBucket(d);
      b.diskBytes = info.bytes;
      b.diskFiles = info.files;
    }
  }

  const buckets = Array.from(bucketMap.values())
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((b) => {
      const isExpired = b.date < window.keepFrom;
      const ageDays = diffDaysBetween(b.date, window.today);
      const dayNumber = Math.max(1, window.retentionDays - ageDays);
      const expiresOn = shiftDateString(b.date, window.retentionDays);
      const effectiveBytes = Math.max(b.activeBytes, b.diskBytes || 0);
      let status = 'Active';
      if (b.activeStudies === 0 && b.activeZipCount === 0 && (b.diskFiles || 0) === 0 && b.purgedStudies > 0) {
        status = 'Purged';
      } else if (isExpired) {
        status = 'Expired';
      }
      return {
        ...b,
        effectiveBytes,
        ageDays,
        windowDay: isExpired ? 0 : Math.min(window.retentionDays, dayNumber),
        expiresOn,
        status,
      };
    });

  const totalActiveBytes = buckets
    .filter((b) => b.status !== 'Purged')
    .reduce((sum, b) => sum + b.effectiveBytes, 0);
  const maxBytes = Math.round(policy.max_storage_gb * 1024 * 1024 * 1024);
  const usagePercent = maxBytes > 0 ? Math.min(100, Number(((totalActiveBytes / maxBytes) * 100).toFixed(2))) : 0;
  const expiredBuckets = buckets.filter((b) => b.status === 'Expired');

  return {
    storageMode: storageCfg.mode,
    hostingerConfigured: storageCfg.hostingerConfigured,
    hostingerUrl: storageCfg.hostingerUrl || null,
    timezone: storageCfg.timezone,
    remoteError,
    policy,
    window,
    totals: {
      activeStudies: Number(summaryRows?.[0]?.activeStudies || 0),
      purgedStudies: Number(summaryRows?.[0]?.purgedStudies || 0),
      activeBytes: totalActiveBytes,
      maxBytes,
      maxStorageGb: policy.max_storage_gb,
      usagePercent,
      expiredDateCount: expiredBuckets.length,
      expiredStudiesCount: expiredBuckets.reduce((s, b) => s + b.activeStudies, 0),
      expiredBytes: expiredBuckets.reduce((s, b) => s + b.effectiveBytes, 0),
    },
    buckets,
  };
}

// =========================================================================
// Core 15-Day Sliding Window Cleanup Algorithm
// =========================================================================

/**
 * Executes (or previews via dryRun=true) the rolling N-day sliding window cleanup:
 *  - Keeps inclusive dates [today - (retentionDays - 1) .. today]
 *  - Deletes ALL image/DICOM/ZIP data for dates strictly older than keepFrom
 *    (e.g. retention=15: on Day 16, deletes Day 1 and keeps Days 2..16;
 *     on Day 17, deletes Day 2 and keeps Days 3..17)
 *  - Additionally enforces max_storage_gb (default 40 GB) by purging oldest remaining
 *    date buckets (never deleting today) if total active storage still exceeds the cap.
 *  - NEVER deletes patients, orders, receipts, billing, or radiology reports.
 */
export async function runSlidingWindowCleanup({
  referenceDate = null,
  dryRun = false,
  triggeredBy = null,
  triggerSource = 'manual',
} = {}) {
  await ensureStorageRetentionSchema();
  const storageCfg = getStorageConfig();
  const status = await getStorageStatus(referenceDate);
  const { window, policy, buckets } = status;

  // 1. Collect all date buckets strictly before window.keepFrom (expired by 15-day sliding window)
  const datesToPurge = new Map();
  for (const b of buckets) {
    if (b.status === 'Expired') {
      datesToPurge.set(b.date, { date: b.date, reason: `${policy.retention_days}-day sliding window expired`, bytes: b.effectiveBytes, studies: b.activeStudies });
    }
  }

  // 2. Enforce 40 GB safety ceiling if remaining active data still exceeds max_storage_gb
  const maxBytes = Math.round(policy.max_storage_gb * 1024 * 1024 * 1024);
  const remainingActive = buckets
    .filter((b) => b.status === 'Active' && !datesToPurge.has(b.date))
    .sort((a, b) => (a.date > b.date ? 1 : -1)); // oldest first

  let projectedRemainingBytes = remainingActive.reduce((s, b) => s + b.effectiveBytes, 0);
  for (const b of remainingActive) {
    if (projectedRemainingBytes <= maxBytes) break;
    if (b.date === window.today) break; // Never auto-purge today's active scans
    datesToPurge.set(b.date, {
      date: b.date,
      reason: `Exceeded ${policy.max_storage_gb} GB storage cap (oldest bucket purged)`,
      bytes: b.effectiveBytes,
      studies: b.activeStudies,
    });
    projectedRemainingBytes -= b.effectiveBytes;
  }

  const targetDates = Array.from(datesToPurge.values()).sort((a, b) => (a.date > b.date ? 1 : -1));
  const dateList = targetDates.map((t) => t.date);

  if (dryRun) {
    return {
      dryRun: true,
      window,
      policy,
      storageMode: storageCfg.mode,
      purgedDates: targetDates,
      studiesPurged: targetDates.reduce((s, t) => s + t.studies, 0),
      estimatedFreedBytes: targetDates.reduce((s, t) => s + t.bytes, 0),
      keptWindow: `${window.keepFrom} to ${window.keepTo}`,
    };
  }

  let totalFreedBytes = 0;
  let totalFilesDeleted = 0;
  let totalStudiesMarkedPurged = 0;
  let totalZipsMarkedPurged = 0;
  const errors = [];

  for (const dateStr of dateList) {
    // Find studies & zips belonging to this expired date
    const [studies] = await pool.query(
      `SELECT id, study_uid, storage_path, storage_provider
       FROM dicom_studies
       WHERE COALESCE(storage_date, DATE(received_at)) = ? AND storage_status = 'Active'`,
      [dateStr]
    );
    const [zips] = await pool.query(
      `SELECT id, archive_id, file_path, storage_provider
       FROM zip_archives
       WHERE COALESCE(storage_date, DATE(created_at)) = ? AND storage_status = 'Active'`,
      [dateStr]
    );

    // A. Delete date folder on Hostinger if in Hostinger mode or if any record used hostinger
    const usesHostinger =
      storageCfg.mode === 'hostinger' ||
      studies.some((s) => s.storage_provider === 'hostinger') ||
      zips.some((z) => z.storage_provider === 'hostinger');

    if (usesHostinger && storageCfg.hostingerConfigured) {
      try {
        const res = await callHostingerEndpoint(
          'delete.php',
          { action: 'delete_date', date: dateStr },
          { method: 'POST', ttlSeconds: 180 }
        );
        totalFreedBytes += Number(res.freed_bytes || 0);
        totalFilesDeleted += Number(res.deleted_files || 0);
      } catch (err) {
        errors.push(`Hostinger delete failed for ${dateStr}: ${err.message}`);
      }
    }

    // B. Delete local date folders & any legacy non-date-partitioned paths
    const localStudyBucket = removeLocalPathSafe(path.posix.join('studies', dateStr));
    const localZipBucket = removeLocalPathSafe(path.posix.join('archives', dateStr));
    totalFreedBytes += localStudyBucket.bytes + localZipBucket.bytes;
    totalFilesDeleted += localStudyBucket.files + localZipBucket.files;

    for (const s of studies) {
      if (s.storage_path && !s.storage_path.includes(`/${dateStr}/`)) {
        const legacy = removeLocalPathSafe(s.storage_path);
        totalFreedBytes += legacy.bytes;
        totalFilesDeleted += legacy.files;
      }
    }
    for (const z of zips) {
      if (z.file_path && !z.file_path.includes(`/${dateStr}/`)) {
        const legacy = removeLocalPathSafe(z.file_path);
        totalFreedBytes += legacy.bytes;
        totalFilesDeleted += legacy.files;
      }
    }

    // C. Mark DB records as Purged (keep patients, orders, billing, and radiology reports intact!)
    if (studies.length > 0) {
      const ids = studies.map((s) => s.id);
      const ph = ids.map(() => '?').join(',');
      const [uRes] = await pool.query(
        `UPDATE dicom_studies SET storage_status = 'Purged', purged_at = NOW() WHERE id IN (${ph})`,
        ids
      );
      totalStudiesMarkedPurged += uRes.affectedRows || 0;
    }

    if (zips.length > 0) {
      const ids = zips.map((z) => z.id);
      const ph = ids.map(() => '?').join(',');
      const [zRes] = await pool.query(
        `UPDATE zip_archives SET storage_status = 'Purged', purged_at = NOW() WHERE id IN (${ph})`,
        ids
      );
      totalZipsMarkedPurged += zRes.affectedRows || 0;
    }
  }

  const summary =
    dateList.length > 0
      ? `Purged ${dateList.length} expired date(s) [${dateList.join(', ')}]: ${totalStudiesMarkedPurged} study(ies), ${totalFilesDeleted} file(s) freed. Active window: ${window.keepFrom} to ${window.keepTo}.`
      : `No expired dates to purge. Active ${window.retentionDays}-day window: ${window.keepFrom} to ${window.keepTo}.`;

  if (policy.configId) {
    await pool.query(
      `UPDATE dicom_config
       SET last_cleanup_date = ?, last_cleanup_at = NOW(), last_cleanup_summary = ?
       WHERE id = ?`,
      [window.today, summary.slice(0, 495), policy.configId]
    );
  }

  if (dateList.length > 0 || triggerSource === 'manual') {
    await logDicomEvent({
      level: errors.length > 0 ? 'WARN' : 'INFO',
      eventType: 'STORAGE_RETENTION_CLEANUP',
      message: `${summary}${errors.length ? ` Warnings: ${errors.join(' | ')}` : ''}`,
      userId: triggeredBy,
    });
    await logActivity({
      userId: triggeredBy,
      username: triggeredBy ? undefined : 'System Cron',
      role: triggeredBy ? 'Admin' : 'System',
      module: 'DICOM Storage',
      action: 'SLIDING_WINDOW_CLEANUP',
      entityType: 'storage_retention',
      entityId: `${window.keepFrom}..${window.keepTo}`,
      details: {
        triggerSource,
        purgedDates: dateList,
        studiesPurged: totalStudiesMarkedPurged,
        zipsPurged: totalZipsMarkedPurged,
        filesDeleted: totalFilesDeleted,
        freedBytes: totalFreedBytes,
        errors,
      },
    });
  }

  return {
    dryRun: false,
    window,
    policy,
    storageMode: storageCfg.mode,
    purgedDates: targetDates,
    studiesPurged: totalStudiesMarkedPurged,
    zipsPurged: totalZipsMarkedPurged,
    filesDeleted: totalFilesDeleted,
    freedBytes: totalFreedBytes,
    keptWindow: `${window.keepFrom} to ${window.keepTo}`,
    summary,
    errors,
  };
}

/**
 * Automatically triggers the 15-day sliding window cleanup once per new clinic calendar day
 * when a new study is uploaded (so Day 1 is removed automatically when Day 16 arrives,
 * even if the Hostinger Cron Job hasn't fired yet).
 */
export async function maybeAutoRunDailyCleanup(userId = null) {
  try {
    const policy = await getRetentionPolicy();
    if (!policy.auto_cleanup_enabled) return null;
    const today = getClinicDateString();
    if (policy.last_cleanup_date === today) return null;
    return await runSlidingWindowCleanup({
      referenceDate: today,
      dryRun: false,
      triggeredBy: userId,
      triggerSource: 'auto_daily_rollover',
    });
  } catch (err) {
    console.error('[StorageRetention] Auto daily cleanup failed:', err.message);
    return null;
  }
}

/**
 * Admin action: manually purge image/ZIP files for a single study while keeping
 * patient, order, billing, and finalized radiology report intact forever.
 */
export async function purgeSingleStudyImages(studyId, userId = null) {
  await ensureStorageRetentionSchema();
  const storageCfg = getStorageConfig();

  const [[study]] = await pool.query('SELECT * FROM dicom_studies WHERE id = ?', [studyId]);
  if (!study) return null;

  const [zips] = await pool.query('SELECT * FROM zip_archives WHERE study_db_id = ?', [studyId]);

  let freedBytes = 0;
  let filesDeleted = 0;

  if (study.storage_provider === 'hostinger' && storageCfg.hostingerConfigured) {
    if (study.storage_path) {
      const res = await callHostingerEndpoint(
        'delete.php',
        { action: 'delete_path', path: study.storage_path },
        { method: 'POST', ttlSeconds: 120 }
      );
      freedBytes += Number(res.freed_bytes || 0);
      filesDeleted += Number(res.deleted_files || 0);
    }
    for (const z of zips) {
      if (z.file_path) {
        const res = await callHostingerEndpoint(
          'delete.php',
          { action: 'delete_path', path: z.file_path },
          { method: 'POST', ttlSeconds: 120 }
        );
        freedBytes += Number(res.freed_bytes || 0);
        filesDeleted += Number(res.deleted_files || 0);
      }
    }
  } else {
    if (study.storage_path) {
      const info = removeLocalPathSafe(study.storage_path);
      freedBytes += info.bytes;
      filesDeleted += info.files;
    }
    for (const z of zips) {
      if (z.file_path) {
        const info = removeLocalPathSafe(z.file_path);
        freedBytes += info.bytes;
        filesDeleted += info.files;
      }
    }
  }

  await pool.query("UPDATE dicom_studies SET storage_status = 'Purged', purged_at = NOW() WHERE id = ?", [studyId]);
  await pool.query("UPDATE zip_archives SET storage_status = 'Purged', purged_at = NOW() WHERE study_db_id = ?", [studyId]);

  await logDicomEvent({
    level: 'INFO',
    eventType: 'STUDY_IMAGES_PURGED',
    message: `Admin purged images for study ${study.study_uid} (${filesDeleted} file(s) freed). Report & patient record retained.`,
    studyUid: study.study_uid,
    userId,
  });

  return { studyUid: study.study_uid, freedBytes, filesDeleted };
}
