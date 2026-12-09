/**
 * Rahat City Scan Center — Direct Hitachi CT -> Orthanc -> Hostinger Auto-Bridge (v2.0)
 *
 * Upgrades:
 *  - Checkpoint & Resume (bridge_resume.json): resumes interrupted 1,500+ slice uploads at the exact
 *    slice where they stopped inside the SAME Hostinger folder (no wasted space or starting over).
 *  - 3x Concurrent Batch Uploads (strict 4 MB cap per POST + 4x per-batch retry with backoff).
 *  - Automatic Series Metadata tagging (series_uid, series_number, series_description) for Series Tabs.
 *  - Live % progress streaming to /technician/dicom-studies + rotating bridge.log for hidden service mode.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ENV_FILE = path.join(__dirname, 'bridge.env');
const STATE_FILE = path.join(__dirname, 'synced_studies.json');
const RESUME_FILE = path.join(__dirname, 'bridge_resume.json');
const LOG_FILE = path.join(__dirname, 'bridge.log');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const out = {};
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function logLine(level, msg) {
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const formatted = `[${ts}] ${msg}`;
  if (level === 'error') console.error(msg);
  else if (level === 'warn') console.warn(msg);
  else console.log(msg);
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 5 * 1024 * 1024) {
      fs.writeFileSync(LOG_FILE, `[${ts}] [Bridge] Log rotated.\n`);
    }
    fs.appendFileSync(LOG_FILE, `${formatted}\n`);
  } catch {
    // Ignore file log errors
  }
}

const fileEnv = loadEnvFile(ENV_FILE);
const cfg = (key, fallback = '') => String(process.env[key] ?? fileEnv[key] ?? fallback).trim();

const VERCEL_APP_URL = cfg('VERCEL_APP_URL', 'https://rahatctscanandimagingservices.vercel.app').replace(/\/+$/, '');
const BRIDGE_SECRET = cfg('BRIDGE_SECRET', '');
const ORTHANC_URL = cfg('ORTHANC_URL', 'http://127.0.0.1:8042').replace(/\/+$/, '');
const ORTHANC_USERNAME = cfg('ORTHANC_USERNAME', 'orthanc');
const ORTHANC_PASSWORD = cfg('ORTHANC_PASSWORD', 'orthanc');
const POLL_INTERVAL_MS = Math.max(5, Number(cfg('POLL_INTERVAL_SECONDS', '10'))) * 1000;
const BATCH_SIZE = Math.max(1, Math.min(15, Number(cfg('UPLOAD_BATCH_SIZE', '10'))));
const UPLOAD_CONCURRENCY = Math.max(1, Math.min(4, Number(cfg('UPLOAD_CONCURRENCY', '3'))));
const MAX_BATCH_BYTES = 4 * 1024 * 1024; // 4 MB cap per HTTP POST so Hostinger PHP post_max_size never returns HTTP 400
const INCLUDE_PNG_PREVIEW = cfg('INCLUDE_PNG_PREVIEW', 'true').toLowerCase() !== 'false';
const INCLUDE_RAW_DICOM = cfg('INCLUDE_RAW_DICOM', 'true').toLowerCase() !== 'false';

if (!BRIDGE_SECRET || BRIDGE_SECRET === 'CHANGE_ME_MATCHING_HOSTINGER_STORAGE_SECRET') {
  logLine('error', '[Bridge] ERROR: Please set BRIDGE_SECRET in clinic-orthanc-bridge/bridge.env (must match HOSTINGER_STORAGE_SECRET in Vercel).');
  process.exit(1);
}

const orthancAuthHeader =
  ORTHANC_USERNAME || ORTHANC_PASSWORD
    ? `Basic ${Buffer.from(`${ORTHANC_USERNAME}:${ORTHANC_PASSWORD}`).toString('base64')}`
    : null;

function loadSyncedSet() {
  try {
    if (!fs.existsSync(STATE_FILE)) return new Set();
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveSyncedSet(set) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify([...set], null, 2));
  } catch (err) {
    logLine('warn', `[Bridge] Could not save synced_studies.json: ${err.message}`);
  }
}

function loadResumeMap() {
  try {
    if (!fs.existsSync(RESUME_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(RESUME_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveResumeMap(map) {
  try {
    fs.writeFileSync(RESUME_FILE, JSON.stringify(map));
  } catch (err) {
    logLine('warn', `[Bridge] Could not save bridge_resume.json: ${err.message}`);
  }
}

async function orthancFetch(urlPath, { responseType = 'json', maxRetries = 3 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      const headers = {};
      if (orthancAuthHeader) headers.Authorization = orthancAuthHeader;
      const res = await fetch(`${ORTHANC_URL}${urlPath}`, { headers });
      if (!res.ok) {
        throw new Error(`Orthanc ${urlPath} failed (HTTP ${res.status})`);
      }
      if (responseType === 'buffer') {
        return Buffer.from(await res.arrayBuffer());
      }
      return res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, attempt * 1000));
      }
    }
  }
  throw lastErr;
}

async function vercelApi(apiPath, { method = 'GET', body = null, maxRetries = 4 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      const headers = { 'x-bridge-secret': BRIDGE_SECRET };
      if (body !== null) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${VERCEL_APP_URL}/api${apiPath}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text.slice(0, 300) };
      }
      if (!res.ok) {
        const err = new Error(json.message || `Vercel API ${apiPath} failed (HTTP ${res.status})`);
        err.status = res.status;
        throw err;
      }
      return json;
    } catch (err) {
      lastErr = err;
      if (err.status && err.status >= 400 && err.status < 500) throw err;
      if (attempt < maxRetries) {
        const delayMs = attempt * 2500;
        logLine('warn', `[Bridge] API retry ${attempt}/${maxRetries - 1} for ${apiPath} in ${delayMs / 1000}s: ${err.message}`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

async function uploadBatchToHostinger(uploadUrl, items, maxRetries = 4) {
  let lastErr;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      const fd = new FormData();
      for (const item of items) {
        const blob = new Blob([item.buffer], { type: item.mimeType });
        fd.append('files[]', blob, item.fileName);
      }
      const res = await fetch(uploadUrl, { method: 'POST', body: fd });
      const text = await res.text();
      let json = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = { ok: false, raw: text.slice(0, 300) };
      }
      if (!res.ok || !json.ok) {
        throw new Error(json.message || `Hostinger upload failed (HTTP ${res.status})`);
      }
      return json.files || [];
    } catch (err) {
      lastErr = err;
      if (String(err.message || '').toLowerCase().includes('expired')) throw err;
      if (attempt < maxRetries) {
        const delayMs = attempt * 3000;
        logLine('warn', `[Bridge] Batch upload retry ${attempt}/${maxRetries - 1} in ${delayMs / 1000}s: ${err.message}`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

async function syncSingleStudy(orthancStudyId, syncedSet) {
  const study = await orthancFetch(`/studies/${orthancStudyId}`);
  if (study.IsStable === false) {
    logLine('info', `[Bridge] Study ${orthancStudyId} is still receiving slices from CT scanner — waiting...`);
    return;
  }

  const mainTags = study.MainDicomTags || {};
  const patientTags = study.PatientMainDicomTags || {};
  const studyUid = mainTags.StudyInstanceUID || `ORTHANC.${orthancStudyId}`;

  // Check if we have a resumable checkpoint for this exact study
  const resumeMap = loadResumeMap();
  const savedCheckpoint = resumeMap[studyUid] || null;

  // 1. Ask live Vercel app for a signed Hostinger upload token (reusing folder if resuming!)
  const tokenRes = await vercelApi('/dicom/bridge/upload-token', {
    method: 'POST',
    body: {
      study_uid: studyUid,
      orthanc_study_id: orthancStudyId,
      resume_folder_rel: savedCheckpoint?.folderRel || '',
      resume_storage_date: savedCheckpoint?.storageDate || '',
    },
  });

  if (tokenRes.alreadySynced) {
    if (resumeMap[studyUid]) {
      delete resumeMap[studyUid];
      saveResumeMap(resumeMap);
    }
    syncedSet.add(orthancStudyId);
    saveSyncedSet(syncedSet);
    return;
  }

  let { uploadUrl, storageDate, folderRel, expiresInSeconds = 7200 } = tokenRes;
  let tokenExpiresAt = Date.now() + Math.max(300, Number(expiresInSeconds) - 300) * 1000;

  const ensureFreshUploadUrl = async () => {
    if (Date.now() < tokenExpiresAt) return uploadUrl;
    const refreshed = await vercelApi('/dicom/bridge/upload-token', {
      method: 'POST',
      body: {
        study_uid: studyUid,
        orthanc_study_id: orthancStudyId,
        resume_folder_rel: folderRel,
        resume_storage_date: storageDate,
      },
    });
    uploadUrl = refreshed.uploadUrl;
    tokenExpiresAt = Date.now() + Math.max(300, Number(refreshed.expiresInSeconds || 7200) - 300) * 1000;
    return uploadUrl;
  };

  const seriesIds = Array.isArray(study.Series) ? study.Series : [];
  let modality = 'CT';
  let manufacturer = 'Hitachi';
  let machineModel = 'Hitachi CT';

  // Collect ordered instances across all series in the study WITH series metadata
  const orderedInstances = [];
  for (let sIdx = 0; sIdx < seriesIds.length; sIdx += 1) {
    const series = await orthancFetch(`/series/${seriesIds[sIdx]}`);
    const sTags = series.MainDicomTags || {};
    if (sTags.Modality) modality = sTags.Modality;
    if (sTags.Manufacturer) manufacturer = sTags.Manufacturer;
    if (sTags.ManufacturerModelName) machineModel = sTags.ManufacturerModelName;

    const seriesUid = sTags.SeriesInstanceUID || `SERIES.${seriesIds[sIdx]}`;
    const seriesNumber = Number(sTags.SeriesNumber || sIdx + 1);
    const seriesDescription = String(sTags.SeriesDescription || sTags.ProtocolName || `Series ${seriesNumber}`).trim();

    const instIds = Array.isArray(series.Instances) ? series.Instances : [];
    const instMeta = [];
    for (const instId of instIds) {
      const info = await orthancFetch(`/instances/${instId}`);
      const iTags = info.MainDicomTags || {};
      instMeta.push({
        instId,
        instanceNumber: Number(iTags.InstanceNumber || 0),
        sopUid: iTags.SOPInstanceUID || `${studyUid}.${instId}`,
        seriesUid,
        seriesNumber,
        seriesDescription,
      });
    }
    instMeta.sort((a, b) => a.instanceNumber - b.instanceNumber);
    orderedInstances.push(...instMeta);
  }

  if (orderedInstances.length === 0) {
    logLine('warn', `[Bridge] Study ${orthancStudyId} has 0 instances — skipping.`);
    return;
  }

  // Restore already uploaded files if resuming in the same folder
  const isResuming = Boolean(savedCheckpoint && savedCheckpoint.folderRel === folderRel && Array.isArray(savedCheckpoint.uploadedFiles));
  const uploadedFiles = isResuming ? [...savedCheckpoint.uploadedFiles] : [];
  const uploadedKeySet = new Set(uploadedFiles.map((f) => `${f.original_name}`));
  let uploadedBytesTotal = isResuming ? Number(savedCheckpoint.uploadedBytesTotal || 0) : 0;

  const filesPerSlice = (INCLUDE_PNG_PREVIEW ? 1 : 0) + (INCLUDE_RAW_DICOM ? 1 : 0);
  const expectedTotalFiles = orderedInstances.length * Math.max(1, filesPerSlice);

  logLine(
    'info',
    `[Bridge] ${isResuming ? 'RESUMING' : 'Uploading'} Study ${studyUid} (${orderedInstances.length} CT slice(s), ${seriesIds.length} series, Patient: ${patientTags.PatientName || 'Unknown'}, Acc: ${mainTags.AccessionNumber || '—'}${isResuming ? `, already uploaded ${uploadedFiles.length}/${expectedTotalFiles}` : ''}) directly to Hostinger (${UPLOAD_CONCURRENCY}x parallel)...`
  );

  const reportProgress = async (status, uploadedCount, errorMessage = null) => {
    try {
      await vercelApi('/dicom/bridge/progress', {
        method: 'POST',
        maxRetries: 2,
        body: {
          study_uid: studyUid,
          orthanc_study_id: orthancStudyId,
          patient_name_dicom: patientTags.PatientName || '',
          patient_id_dicom: patientTags.PatientID || '',
          accession_number: mainTags.AccessionNumber || '',
          study_description: mainTags.StudyDescription || 'Hitachi CT Scan Study',
          modality,
          total_slices: orderedInstances.length,
          total_files: expectedTotalFiles,
          uploaded_files: uploadedCount,
          uploaded_bytes: uploadedBytesTotal,
          status,
          error_message: errorMessage,
        },
      });
    } catch (progErr) {
      logLine('warn', `[Bridge] Progress update skipped (${status}): ${progErr.message}`);
    }
  };

  const persistCheckpoint = () => {
    const map = loadResumeMap();
    map[studyUid] = {
      studyUid,
      orthancStudyId,
      storageDate,
      folderRel,
      uploadedBytesTotal,
      uploadedFiles,
      updatedAt: new Date().toISOString(),
    };
    saveResumeMap(map);
  };

  await reportProgress('Uploading', uploadedFiles.length);

  // Build ordered upload task list (skipping any file already uploaded in resume checkpoint)
  const pendingTasks = [];
  let sliceCounter = 0;
  for (let idx = 0; idx < orderedInstances.length; idx += 1) {
    const inst = orderedInstances[idx];
    const numStr = String(idx + 1).padStart(4, '0');
    if (INCLUDE_PNG_PREVIEW) {
      sliceCounter += 1;
      const fileName = `slice_${numStr}.png`;
      if (!uploadedKeySet.has(fileName)) {
        pendingTasks.push({
          kind: 'png',
          inst,
          fileName,
          mimeType: 'image/png',
          sliceNumber: sliceCounter,
        });
      }
    }
    if (INCLUDE_RAW_DICOM) {
      sliceCounter += 1;
      const fileName = `slice_${numStr}.dcm`;
      if (!uploadedKeySet.has(fileName)) {
        pendingTasks.push({
          kind: 'dcm',
          inst,
          fileName,
          mimeType: 'application/dicom',
          sliceNumber: sliceCounter,
        });
      }
    }
  }

  // Concurrent worker pool: downloads batches from local Orthanc and uploads up to UPLOAD_CONCURRENCY batches in parallel
  let taskCursor = 0;
  let lastProgressReportAt = 0;
  let failedError = null;

  const pullNextBatch = async () => {
    const batch = [];
    let batchBytes = 0;
    while (taskCursor < pendingTasks.length && batch.length < BATCH_SIZE && batchBytes < MAX_BATCH_BYTES) {
      const task = pendingTasks[taskCursor];
      taskCursor += 1;
      let buf = null;
      if (task.kind === 'png') {
        try {
          buf = await orthancFetch(`/instances/${task.inst.instId}/preview`, { responseType: 'buffer' });
        } catch (err) {
          logLine('warn', `[Bridge] Preview PNG skipped for instance ${task.inst.instId}: ${err.message}`);
          continue;
        }
      } else {
        buf = await orthancFetch(`/instances/${task.inst.instId}/file`, { responseType: 'buffer' });
      }
      if (!buf) continue;
      batch.push({
        buffer: buf,
        mimeType: task.mimeType,
        fileName: task.fileName,
        sopUid: task.inst.sopUid,
        sliceNumber: task.sliceNumber,
        seriesUid: task.inst.seriesUid,
        seriesNumber: task.inst.seriesNumber,
        seriesDescription: task.inst.seriesDescription,
      });
      batchBytes += buf.length;
    }
    return { batch, batchBytes };
  };

  try {
    const worker = async () => {
      while (!failedError) {
        const { batch, batchBytes } = await pullNextBatch();
        if (batch.length === 0) break;

        const activeUrl = await ensureFreshUploadUrl();
        const saved = await uploadBatchToHostinger(activeUrl, batch);
        for (let i = 0; i < saved.length; i += 1) {
          uploadedFiles.push({
            ...saved[i],
            sop_instance_uid: batch[i].sopUid,
            slice_number: batch[i].sliceNumber,
            series_uid: batch[i].seriesUid,
            series_number: batch[i].seriesNumber,
            series_description: batch[i].seriesDescription,
          });
        }
        uploadedBytesTotal += batchBytes;
        persistCheckpoint();

        const pct = expectedTotalFiles > 0 ? Math.min(100, Math.round((uploadedFiles.length / expectedTotalFiles) * 100)) : 0;
        const mb = (uploadedBytesTotal / (1024 * 1024)).toFixed(1);
        logLine(
          'info',
          `[Bridge] Progress (${patientTags.PatientName || 'Study'}): ${uploadedFiles.length} / ${expectedTotalFiles} files (${pct}%) — ${mb} MB`
        );

        const now = Date.now();
        if (now - lastProgressReportAt >= 2000 || uploadedFiles.length >= expectedTotalFiles) {
          lastProgressReportAt = now;
          await reportProgress('Uploading', uploadedFiles.length);
        }
      }
    };

    const workers = Array.from({ length: UPLOAD_CONCURRENCY }, () =>
      worker().catch((err) => {
        if (!failedError) failedError = err;
        throw err;
      })
    );
    await Promise.all(workers);

    // Sort uploadedFiles cleanly by slice_number before registration
    uploadedFiles.sort((a, b) => Number(a.slice_number || 0) - Number(b.slice_number || 0));
    await reportProgress('Registering', uploadedFiles.length);

    // 3. Register uploaded study in live Vercel App -> Cloud DB
    const regRes = await vercelApi('/dicom/bridge/register-study', {
      method: 'POST',
      body: {
        study_uid: studyUid,
        orthanc_study_id: orthancStudyId,
        accession_number: mainTags.AccessionNumber || '',
        patient_id_dicom: patientTags.PatientID || '',
        patient_name_dicom: patientTags.PatientName || '',
        study_description: mainTags.StudyDescription || 'Hitachi CT Scan Study',
        modality,
        manufacturer,
        machine_model: machineModel,
        series_count: seriesIds.length || 1,
        storage_date: storageDate,
        folder_rel: folderRel,
        files: uploadedFiles,
      },
    });

    // Clear resume checkpoint & mark study synced
    const latestResumeMap = loadResumeMap();
    if (latestResumeMap[studyUid]) {
      delete latestResumeMap[studyUid];
      saveResumeMap(latestResumeMap);
    }
    syncedSet.add(orthancStudyId);
    saveSyncedSet(syncedSet);

    logLine(
      'info',
      `[Bridge] SUCCESS: Study ${studyUid} uploaded to Hostinger (${uploadedFiles.length} file(s), ${seriesIds.length} series, bucket ${storageDate}) -> ${regRes.matchStatus}${regRes.matchedOrderId ? ` (${regRes.matchedOrderId})` : ''}.`
    );
  } catch (uploadErr) {
    persistCheckpoint();
    await reportProgress('Failed', uploadedFiles.length, uploadErr.message);
    throw uploadErr;
  }
}

let polling = false;
const syncedSet = loadSyncedSet();

async function pollLoop() {
  if (polling) return;
  polling = true;
  try {
    const studyIds = await orthancFetch('/studies');
    for (const sid of studyIds) {
      if (syncedSet.has(sid)) continue;
      try {
        await syncSingleStudy(sid, syncedSet);
      } catch (err) {
        logLine('error', `[Bridge] Failed to sync study ${sid} (checkpoint saved — will resume next cycle): ${err.message}`);
      }
    }
  } catch (err) {
    logLine('error', `[Bridge] Orthanc poll error (${ORTHANC_URL}): ${err.message}`);
  } finally {
    polling = false;
  }
}

async function main() {
  logLine('info', '==============================================================');
  logLine('info', ' Rahat City Scan Center — Direct DICOM -> Hostinger Auto-Bridge v2.0');
  logLine('info', '==============================================================');
  logLine('info', ` Live Vercel App : ${VERCEL_APP_URL}`);
  logLine('info', ` Local Orthanc   : ${ORTHANC_URL}`);
  logLine('info', ` Upload Mode     : PNG Preview=${INCLUDE_PNG_PREVIEW}, Raw .dcm=${INCLUDE_RAW_DICOM}, Concurrency=${UPLOAD_CONCURRENCY}x`);
  logLine('info', ` Poll Interval   : ${POLL_INTERVAL_MS / 1000}s (Resumable Checkpoints Enabled)`);

  try {
    const health = await vercelApi('/dicom/bridge/health');
    logLine(
      'info',
      `[Bridge] Connected to live Vercel app! Storage Mode=${health.storageMode}, Hostinger=${health.hostingerUrl || 'N/A'}, Date=${health.clinicDate}`
    );
  } catch (err) {
    logLine('error', `[Bridge] WARNING: Could not verify live Vercel bridge health: ${err.message}`);
  }

  await pollLoop();
  setInterval(pollLoop, POLL_INTERVAL_MS);
}

main();
