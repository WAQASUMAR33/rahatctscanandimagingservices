#!/usr/bin/env node
/**
 * Rahat City Scan Center — Automatic Hitachi CT / Orthanc -> Hostinger -> Live Vercel Bridge
 *
 * Runs on the Clinic PC on the same LAN as the Hitachi CT Scanner & local Orthanc server.
 * Zero external npm packages required (uses Node.js 18+ built-in fetch, FormData, and Blob).
 *
 * Flow:
 *   Hitachi CT (C-STORE :4242)
 *     -> Local Orthanc (:8042)
 *       -> bridge.mjs detects completed (stable) study
 *         -> Requests signed upload URL from live Vercel App (/api/dicom/bridge/upload-token)
 *         -> Uploads slices directly to Hostinger upload.php (bypasses Vercel 4.5 MB limit)
 *         -> Registers study & DICOM tags on live Vercel App (/api/dicom/bridge/register-study)
 *            which auto-matches the Patient Order in Hostinger MySQL & enforces 15-day retention.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(__dirname, 'bridge.env');
const STATE_FILE = path.join(__dirname, 'synced_studies.json');

function loadEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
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

const fileEnv = loadEnvFile(ENV_FILE);
const cfg = (key, fallback = '') => String(process.env[key] ?? fileEnv[key] ?? fallback).trim();

const VERCEL_APP_URL = cfg('VERCEL_APP_URL', 'https://rahatctscanandimagingservices.vercel.app').replace(/\/+$/, '');
const BRIDGE_SECRET = cfg('BRIDGE_SECRET', '');
const ORTHANC_URL = cfg('ORTHANC_URL', 'http://127.0.0.1:8042').replace(/\/+$/, '');
const ORTHANC_USERNAME = cfg('ORTHANC_USERNAME', 'orthanc');
const ORTHANC_PASSWORD = cfg('ORTHANC_PASSWORD', 'orthanc');
const POLL_INTERVAL_MS = Math.max(5, Number(cfg('POLL_INTERVAL_SECONDS', '10'))) * 1000;
const BATCH_SIZE = Math.max(1, Math.min(15, Number(cfg('UPLOAD_BATCH_SIZE', '10'))));
const MAX_BATCH_BYTES = 4 * 1024 * 1024; // 4 MB cap per HTTP POST so Hostinger PHP post_max_size never returns HTTP 400
const INCLUDE_PNG_PREVIEW = cfg('INCLUDE_PNG_PREVIEW', 'true').toLowerCase() !== 'false';
const INCLUDE_RAW_DICOM = cfg('INCLUDE_RAW_DICOM', 'true').toLowerCase() !== 'false';

if (!BRIDGE_SECRET || BRIDGE_SECRET === 'CHANGE_ME_MATCHING_HOSTINGER_STORAGE_SECRET') {
  console.error('[Bridge] ERROR: Please set BRIDGE_SECRET in clinic-orthanc-bridge/bridge.env (must match HOSTINGER_STORAGE_SECRET in Vercel).');
  process.exit(1);
}

const orthancAuthHeader =
  ORTHANC_USERNAME || ORTHANC_PASSWORD
    ? `Basic ${Buffer.from(`${ORTHANC_USERNAME}:${ORTHANC_PASSWORD}`).toString('base64')}`
    : null;

function loadSyncedSet() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return new Set(Array.isArray(parsed) ? parsed : []);
    }
  } catch {
    // ignore corrupt cache
  }
  return new Set();
}

function saveSyncedSet(set) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify([...set], null, 2));
  } catch (err) {
    console.warn('[Bridge] Could not save synced_studies.json:', err.message);
  }
}

async function orthancFetch(urlPath, { responseType = 'json' } = {}) {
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
      // Do not retry 4xx client errors
      if (err.status && err.status >= 400 && err.status < 500) throw err;
      if (attempt < maxRetries) {
        const delayMs = attempt * 2500;
        console.warn(`[Bridge] API retry ${attempt}/${maxRetries - 1} for ${apiPath} in ${delayMs / 1000}s: ${err.message}`);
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
        console.warn(`[Bridge] Batch upload retry ${attempt}/${maxRetries - 1} in ${delayMs / 1000}s: ${err.message}`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

async function syncSingleStudy(orthancStudyId, syncedSet) {
  const study = await orthancFetch(`/studies/${orthancStudyId}`);
  // Wait until Orthanc marks the study stable (all slices received from Hitachi CT)
  if (study.IsStable === false) {
    console.log(`[Bridge] Study ${orthancStudyId} is still receiving slices from CT scanner — waiting...`);
    return;
  }

  const mainTags = study.MainDicomTags || {};
  const patientTags = study.PatientMainDicomTags || {};
  const studyUid = mainTags.StudyInstanceUID || `ORTHANC.${orthancStudyId}`;

  // 1. Ask live Vercel app for a signed Hostinger upload token (and deduplicate)
  const tokenRes = await vercelApi('/dicom/bridge/upload-token', {
    method: 'POST',
    body: {
      study_uid: studyUid,
      orthanc_study_id: orthancStudyId,
    },
  });

  if (tokenRes.alreadySynced) {
    syncedSet.add(orthancStudyId);
    saveSyncedSet(syncedSet);
    return;
  }

  const { uploadUrl, storageDate, folderRel } = tokenRes;
  const seriesIds = Array.isArray(study.Series) ? study.Series : [];
  let modality = 'CT';
  let manufacturer = 'Hitachi';
  let machineModel = 'Hitachi CT';

  // Collect ordered instances across all series in the study
  const orderedInstances = [];
  for (let sIdx = 0; sIdx < seriesIds.length; sIdx += 1) {
    const series = await orthancFetch(`/series/${seriesIds[sIdx]}`);
    const sTags = series.MainDicomTags || {};
    if (sTags.Modality) modality = sTags.Modality;
    if (sTags.Manufacturer) manufacturer = sTags.Manufacturer;
    if (sTags.ManufacturerModelName) machineModel = sTags.ManufacturerModelName;

    const instIds = Array.isArray(series.Instances) ? series.Instances : [];
    const instMeta = [];
    for (const instId of instIds) {
      const info = await orthancFetch(`/instances/${instId}`);
      const iTags = info.MainDicomTags || {};
      instMeta.push({
        instId,
        instanceNumber: Number(iTags.InstanceNumber || 0),
        sopUid: iTags.SOPInstanceUID || `${studyUid}.${instId}`,
      });
    }
    instMeta.sort((a, b) => a.instanceNumber - b.instanceNumber);
    orderedInstances.push(...instMeta);
  }

  if (orderedInstances.length === 0) {
    console.warn(`[Bridge] Study ${orthancStudyId} has 0 instances — skipping.`);
    return;
  }

  console.log(
    `[Bridge] Uploading Study ${studyUid} (${orderedInstances.length} CT slice(s), Patient: ${patientTags.PatientName || 'Unknown'}, Acc: ${mainTags.AccessionNumber || '—'}) directly to Hostinger...`
  );

  const filesPerSlice = (INCLUDE_PNG_PREVIEW ? 1 : 0) + (INCLUDE_RAW_DICOM ? 1 : 0);
  const expectedTotalFiles = orderedInstances.length * Math.max(1, filesPerSlice);
  let uploadedBytesTotal = 0;

  const reportProgress = async (status, uploadedCount, errorMessage = null) => {
    try {
      await vercelApi('/dicom/bridge/progress', {
        method: 'POST',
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
      // Never abort a real CT upload because of a transient progress notification error
      console.warn(`[Bridge] Progress update skipped (${status}): ${progErr.message}`);
    }
  };

  await reportProgress('Uploading', 0);

  // 2. Download PNG preview + raw .dcm from Orthanc and upload directly to Hostinger in safe <4 MB batches
  const uploadedFiles = [];
  let sliceCounter = 0;
  let pendingBatch = [];
  let pendingBytes = 0;

  const flushBatch = async () => {
    if (pendingBatch.length === 0) return;
    const batchToSend = pendingBatch;
    const batchBytes = pendingBytes;
    const saved = await uploadBatchToHostinger(uploadUrl, batchToSend);
    for (let i = 0; i < saved.length; i += 1) {
      uploadedFiles.push({
        ...saved[i],
        sop_instance_uid: batchToSend[i].sopUid,
        slice_number: batchToSend[i].sliceNumber,
      });
    }
    uploadedBytesTotal += batchBytes;
    pendingBatch = [];
    pendingBytes = 0;
    const pct = expectedTotalFiles > 0 ? Math.min(100, Math.round((uploadedFiles.length / expectedTotalFiles) * 100)) : 0;
    const mb = (uploadedBytesTotal / (1024 * 1024)).toFixed(1);
    console.log(
      `[Bridge] Progress (${patientTags.PatientName || 'Study'}): ${uploadedFiles.length} / ${expectedTotalFiles} files (${pct}%) — ${mb} MB uploaded`
    );
    await reportProgress('Uploading', uploadedFiles.length);
  };

  const queueFileForUpload = async (item) => {
    const itemBytes = item.buffer?.length || 0;
    if (pendingBatch.length > 0 && (pendingBatch.length >= BATCH_SIZE || pendingBytes + itemBytes > MAX_BATCH_BYTES)) {
      await flushBatch();
    }
    pendingBatch.push(item);
    pendingBytes += itemBytes;
    if (pendingBatch.length >= BATCH_SIZE || pendingBytes >= MAX_BATCH_BYTES) {
      await flushBatch();
    }
  };

  try {
    for (let idx = 0; idx < orderedInstances.length; idx += 1) {
      const inst = orderedInstances[idx];
      const numStr = String(idx + 1).padStart(4, '0');

      // Rendered PNG preview for instant browser viewing by Radiologist / Doctor / Technician
      if (INCLUDE_PNG_PREVIEW) {
        let pngBuf = null;
        try {
          pngBuf = await orthancFetch(`/instances/${inst.instId}/preview`, { responseType: 'buffer' });
        } catch (err) {
          console.warn(`[Bridge] Preview PNG skipped for instance ${inst.instId}: ${err.message}`);
        }
        if (pngBuf) {
          sliceCounter += 1;
          await queueFileForUpload({
            buffer: pngBuf,
            mimeType: 'image/png',
            fileName: `slice_${numStr}.png`,
            sopUid: inst.sopUid,
            sliceNumber: sliceCounter,
          });
        }
      }

      // Raw DICOM (.dcm) for diagnostic workstation download & ZIP packaging
      if (INCLUDE_RAW_DICOM) {
        const dcmBuf = await orthancFetch(`/instances/${inst.instId}/file`, { responseType: 'buffer' });
        sliceCounter += 1;
        await queueFileForUpload({
          buffer: dcmBuf,
          mimeType: 'application/dicom',
          fileName: `slice_${numStr}.dcm`,
          sopUid: inst.sopUid,
          sliceNumber: sliceCounter,
        });
      }
    }
    await flushBatch();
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

    syncedSet.add(orthancStudyId);
    saveSyncedSet(syncedSet);

    console.log(
      `[Bridge] SUCCESS: Study ${studyUid} uploaded to Hostinger (${uploadedFiles.length} file(s), bucket ${storageDate}) -> ${regRes.matchStatus}${regRes.matchedOrderId ? ` (${regRes.matchedOrderId})` : ''}.`
    );
  } catch (uploadErr) {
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
        console.error(`[Bridge] Failed to sync study ${sid} (will retry next cycle):`, err.message);
      }
    }
  } catch (err) {
    console.error(`[Bridge] Orthanc poll error (${ORTHANC_URL}):`, err.message);
  } finally {
    polling = false;
  }
}

async function start() {
  console.log('==============================================================');
  console.log(' Rahat City Scan Center — Direct DICOM -> Hostinger Auto-Bridge');
  console.log('==============================================================');
  console.log(` Live Vercel App : ${VERCEL_APP_URL}`);
  console.log(` Local Orthanc   : ${ORTHANC_URL}`);
  console.log(` Upload Mode     : PNG Preview=${INCLUDE_PNG_PREVIEW}, Raw .dcm=${INCLUDE_RAW_DICOM}`);
  console.log(` Poll Interval   : ${POLL_INTERVAL_MS / 1000}s`);

  try {
    const ping = await vercelApi('/dicom/bridge/ping');
    console.log(
      `[Bridge] Connected to live Vercel app! Storage Mode=${ping.storageMode}, Hostinger=${ping.hostingerUrl || 'not configured'}, Date=${ping.today}`
    );
    if (ping.storageMode !== 'hostinger') {
      console.warn('[Bridge] WARNING: Live server is not in STORAGE_MODE=hostinger yet.');
    }
  } catch (err) {
    console.error('[Bridge] Initial Vercel ping failed (will keep retrying):', err.message);
  }

  await pollLoop();
  setInterval(pollLoop, POLL_INTERVAL_MS);
}

start();
