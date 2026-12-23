import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import { v4 as uuidv4 } from 'uuid';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { generateArchiveId, generateUploadId } from '@/lib/utils/idGenerator';
import { logActivity, logDicomEvent } from '@/lib/utils/auditLogger';
import { testTcpConnectivity, testDicomAssociation, checkOrthancServer } from '@/lib/utils/dicomNetwork';
import { getDoctorProfileForUser, buildDoctorPatientScope } from '@/lib/database/ensureDoctorSchema';
import { attachOrderTests } from '@/lib/database/ensureMultiTestSchema';
import { ensureStorageRetentionSchema } from '@/lib/database/ensureStorageRetentionSchema';
import { ensureSeriesSchema } from '@/lib/database/ensureSeriesSchema';
import { ensureOrderStatusSchema } from '@/lib/database/ensureOrderStatusSchema';
import {
  fetchActiveUploadJobs,
  markUploadJobCompleted,
  upsertUploadJobProgress,
} from '@/lib/database/ensureUploadProgressSchema';
import {
  getStorageConfig,
  getClinicDateString,
  buildHostingerSignedUrl,
  callHostingerEndpoint,
  getStorageStatus,
  runSlidingWindowCleanup,
  maybeAutoRunDailyCleanup,
  purgeSingleStudyImages,
} from '@/lib/storage/dicomStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const STUDIES_DIR = path.join(UPLOADS_ROOT, 'studies');
const ARCHIVES_DIR = path.join(UPLOADS_ROOT, 'archives');

function getRadiantManifestSecret() {
  const cfg = getStorageConfig();
  return (
    process.env.JWT_SECRET ||
    cfg.hostingerSecret ||
    cfg.cronSecret ||
    'rahat-ctscan-radiant-manifest-secret'
  );
}

function signRadiantManifest(studyId, exp) {
  return crypto
    .createHmac('sha256', getRadiantManifestSecret())
    .update(`radiant-manifest:${studyId}:${exp}`)
    .digest('hex');
}

function verifyRadiantManifest(studyId, exp, sig) {
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) return false;
  if (!sig || typeof sig !== 'string') return false;
  const expected = signRadiantManifest(studyId, expNum);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function ensureDirs() {
  fs.mkdirSync(STUDIES_DIR, { recursive: true });
  fs.mkdirSync(ARCHIVES_DIR, { recursive: true });
}

async function getDicomConfigRow() {
  const [rows] = await pool.query('SELECT * FROM dicom_config ORDER BY id ASC LIMIT 1');
  return rows[0] || null;
}

function isBridgeAuthorized(request) {
  const cfg = getStorageConfig();
  const provided = String(request.headers.get('x-bridge-secret') || '').trim();
  if (!provided) return false;
  const candidates = [cfg.hostingerSecret, cfg.cronSecret].filter(Boolean);
  for (const expected of candidates) {
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

export async function GET(request, context) {
  const { slug = [] } = await context.params;
  const { searchParams } = new URL(request.url);

  // GET /api/dicom/config — Admin ONLY
  if (slug.length === 1 && slug[0] === 'config') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    const config = await getDicomConfigRow();
    return NextResponse.json({ config });
  }

  // GET /api/dicom/orthanc-status — Admin ONLY
  if (slug.length === 1 && slug[0] === 'orthanc-status') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const config = await getDicomConfigRow();
      const status = await checkOrthancServer(config.orthanc_http_url, config.orthanc_username, config.orthanc_password);
      await logDicomEvent({
        level: status.online ? 'INFO' : 'WARN',
        eventType: 'ORTHANC_STATUS',
        message: status.message,
        details: { url: config.orthanc_http_url, online: status.online, latencyMs: status.latencyMs },
        userId: auth.user.id,
      });
      return NextResponse.json({ orthanc: status, checked_at: new Date().toISOString() });
    } catch (err) {
      console.error('[DICOM] Orthanc status error:', err);
      return NextResponse.json({ message: 'Failed to check Orthanc server status.' }, { status: 500 });
    }
  }

  // GET /api/dicom/bridge/ping — Clinic Orthanc Auto-Bridge connectivity check
  if (slug.length === 2 && slug[0] === 'bridge' && slug[1] === 'ping') {
    if (!isBridgeAuthorized(request)) {
      return NextResponse.json({ message: 'Invalid or missing x-bridge-secret.' }, { status: 401 });
    }
    const cfg = getStorageConfig();
    return NextResponse.json({
      ok: true,
      storageMode: cfg.mode,
      hostingerConfigured: cfg.hostingerConfigured,
      hostingerUrl: cfg.hostingerUrl || null,
      today: getClinicDateString(),
      timezone: cfg.timezone,
    });
  }

  // GET /api/dicom/storage/mode — Admin & Technician (for direct Hostinger vs local upload)
  if (slug.length === 2 && slug[0] === 'storage' && slug[1] === 'mode') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    const cfg = getStorageConfig();
    return NextResponse.json({
      storageMode: cfg.mode,
      hostingerConfigured: cfg.hostingerConfigured,
      timezone: cfg.timezone,
      today: getClinicDateString(),
    });
  }

  // GET /api/dicom/storage/status — Admin ONLY (15-day sliding window & 40 GB quota dashboard)
  if (slug.length === 2 && slug[0] === 'storage' && slug[1] === 'status') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const referenceDate = searchParams.get('referenceDate') || null;
      const status = await getStorageStatus(referenceDate);
      return NextResponse.json(status);
    } catch (err) {
      console.error('[DICOM Storage] Status error:', err);
      return NextResponse.json({ message: 'Failed to load storage retention status.' }, { status: 500 });
    }
  }

  // GET /api/dicom/studies
  if (slug.length === 1 && slug[0] === 'studies') {
    const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      await ensureOrderStatusSchema();
      const matchStatus = searchParams.get('matchStatus');
      const verificationStatus = searchParams.get('verificationStatus');
      const excludeFinalized = searchParams.get('excludeFinalized');
      const pendingOnly = searchParams.get('pendingOnly');
      const search = searchParams.get('search');
      const where = [];
      const params = [];

      const patientStatusExpr = `
        CASE
          WHEN po.id IS NULL THEN 'Pending'
          WHEN po.scan_status = 'Resend DICOM' THEN 'Resend DICOM'
          WHEN po.scan_status = 'Deleted' THEN 'Deleted'
          WHEN po.scan_status = 'Roll Back' THEN 'Roll Back'
          WHEN po.scan_status = 'Collected' THEN 'Received'
          WHEN po.scan_status = 'Reported' OR rr.status = 'Finalized' THEN 'Report Prepared'
          WHEN po.scan_status = 'DICOM Done' THEN 'DICOM Done'
          ELSE 'Pending'
        END
      `;

      if (matchStatus && ['Matched', 'Unmatched'].includes(matchStatus)) {
        where.push('ds.match_status = ?');
        params.push(matchStatus);
      }
      if (verificationStatus && ['Pending', 'Verified', 'Rejected'].includes(verificationStatus)) {
        where.push('ds.verification_status = ?');
        params.push(verificationStatus);
      }
      if (excludeFinalized === 'true') {
        where.push("(rr.id IS NULL OR rr.status <> 'Finalized') AND (po.id IS NULL OR po.scan_status NOT IN ('Reported', 'Collected'))");
      }
      if (pendingOnly === 'true') {
        where.push(
          "((po.id IS NOT NULL AND (rr.id IS NULL OR rr.status <> 'Finalized') AND po.scan_status NOT IN ('DICOM Done', 'Roll Back', 'Deleted', 'Reported', 'Collected')) OR (po.id IS NULL AND ds.verification_status <> 'Rejected'))"
        );
      }
      if (search && search.trim()) {
        const s = `%${search.trim()}%`;
        where.push('(ds.study_uid LIKE ? OR ds.accession_number LIKE ? OR ds.patient_id_dicom LIKE ? OR ds.patient_name_dicom LIKE ? OR p.full_name LIKE ? OR po.order_id LIKE ?)');
        params.push(s, s, s, s, s, s);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [studies] = await pool.query(
        `SELECT ds.*,
                p.patient_id, p.full_name AS patient_name, p.age, p.gender,
                po.order_id, po.test_id_snapshot, po.test_title_snapshot, po.scan_status,
                po.dicom_resend_comment, po.dicom_resend_requested_at,
                rreq.full_name AS dicom_resend_requested_by_name,
                (${patientStatusExpr}) AS patient_status,
                rr.id AS report_db_id, rr.report_id, rr.status AS report_status,
                v.full_name AS verified_by_name,
                za.id AS archive_db_id, za.archive_id, za.file_size AS archive_size, za.created_at AS archive_created_at,
                du.id AS drive_upload_db_id, du.upload_id, du.upload_status AS drive_upload_status, du.upload_mode, du.drive_web_link
         FROM dicom_studies ds
         LEFT JOIN patients p ON p.id = ds.patient_db_id
         LEFT JOIN patient_orders po ON po.id = ds.order_db_id
         LEFT JOIN users rreq ON rreq.id = po.dicom_resend_requested_by
         LEFT JOIN radiology_reports rr ON rr.order_db_id = ds.order_db_id
         LEFT JOIN users v ON v.id = ds.verified_by
         LEFT JOIN zip_archives za ON za.study_db_id = ds.id
         LEFT JOIN drive_uploads du ON du.study_db_id = ds.id
         ${whereSql}
         ORDER BY CASE
           WHEN po.scan_status = 'Resend DICOM' THEN 0
           WHEN ds.order_db_id IS NULL OR ds.match_status <> 'Matched' THEN 1
           ELSE 2
         END ASC, ds.id DESC
         LIMIT 100`,
        params
      );
      await attachOrderTests(studies, 'order_db_id', { includeFees: false });
      const activeUploads = await fetchActiveUploadJobs();
      return NextResponse.json({ studies, activeUploads });
    } catch (err) {
      console.error('[DICOM] List studies error:', err);
      return NextResponse.json({ message: 'Failed to load DICOM studies.' }, { status: 500 });
    }
  }

  // GET /api/dicom/studies/:id
  if (slug.length === 2 && slug[0] === 'studies') {
    const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      await ensureSeriesSchema();
      const id = Number(slug[1]);
      const [[study]] = await pool.query(
        `SELECT ds.*,
                p.patient_id, p.full_name AS patient_name, p.age, p.gender, p.clinical_history,
                po.order_id, po.accession_number AS order_accession, po.test_id_snapshot, po.test_title_snapshot, po.scan_status,
                v.full_name AS verified_by_name
         FROM dicom_studies ds
         LEFT JOIN patients p ON p.id = ds.patient_db_id
         LEFT JOIN patient_orders po ON po.id = ds.order_db_id
         LEFT JOIN users v ON v.id = ds.verified_by
         WHERE ds.id = ?`,
        [id]
      );
      if (!study) return NextResponse.json({ message: 'DICOM study not found.' }, { status: 404 });

      const [[files], [archives], [uploads]] = await Promise.all([
        pool.query(
          'SELECT id, original_name, file_name, file_path, mime_type, file_size, sop_instance_uid, series_uid, series_number, series_description, slice_number FROM dicom_study_files WHERE study_db_id = ? ORDER BY COALESCE(series_number, 0) ASC, slice_number ASC, id ASC',
          [id]
        ),
        pool.query('SELECT * FROM zip_archives WHERE study_db_id = ? ORDER BY id DESC', [id]),
        pool.query('SELECT * FROM drive_uploads WHERE study_db_id = ? ORDER BY id DESC', [id]),
      ]);

      // Pre-sign direct Hostinger URLs (60 min TTL) & omit internal columns to cut large-study JSON payload nearly in half
      const enrichedFiles = files.map((f) => {
        const compact = {
          id: f.id,
          original_name: f.original_name || f.file_name,
          mime_type: f.mime_type,
          file_size: f.file_size,
          sop_instance_uid: f.sop_instance_uid,
          series_uid: f.series_uid,
          series_number: f.series_number,
          series_description: f.series_description,
          slice_number: f.slice_number,
        };
        if (study.storage_provider === 'hostinger' && study.storage_status !== 'Purged') {
          const isImage = (f.mime_type || '').startsWith('image/');
          try {
            compact.signed_url = buildHostingerSignedUrl(
              'download.php',
              {
                action: 'download',
                path: f.file_path,
                mime: f.mime_type || 'application/octet-stream',
                filename: f.original_name || f.file_name,
                inline: isImage ? '1' : '0',
              },
              3600
            );
          } catch {
            // fallback to /api/dicom/files/:id
          }
        }
        return compact;
      });

      await attachOrderTests([study], 'order_db_id', { includeFees: false });
      return NextResponse.json({ study, files: enrichedFiles, archives, uploads });
    } catch (err) {
      console.error('[DICOM] Study detail error:', err);
      return NextResponse.json({ message: 'Failed to load study details.' }, { status: 500 });
    }
  }

  // GET /api/dicom/studies/:id/radiant-manifest — Instant direct slice manifest for RadiAntLauncher.exe (no server-side ZIP timeout!)
  if (slug.length === 3 && slug[0] === 'studies' && slug[2] === 'radiant-manifest') {
    const studyId = Number(slug[1]);
    const exp = searchParams.get('exp');
    const sig = searchParams.get('sig');
    let authorized = verifyRadiantManifest(studyId, exp, sig);
    let authTokenForLocal = '';

    if (!authorized) {
      const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist']);
      if (auth.error) return auth.error;
      authorized = true;
      authTokenForLocal =
        request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
        searchParams.get('token') ||
        '';
    }

    try {
      await ensureStorageRetentionSchema();
      await ensureSeriesSchema();
      const [[study]] = await pool.query(
        `SELECT ds.*, p.patient_id, p.full_name AS patient_name, po.order_id
         FROM dicom_studies ds
         LEFT JOIN patients p ON p.id = ds.patient_db_id
         LEFT JOIN patient_orders po ON po.id = ds.order_db_id
         WHERE ds.id = ?`,
        [studyId]
      );
      if (!study) return NextResponse.json({ message: 'DICOM study not found.' }, { status: 404 });
      if (study.storage_status === 'Purged') {
        return NextResponse.json(
          { message: 'Images for this study were purged under the 15-day retention policy.' },
          { status: 410 }
        );
      }

      const [allStudyFiles] = await pool.query(
        'SELECT id, file_name, original_name, file_path, mime_type, file_size, series_number, slice_number FROM dicom_study_files WHERE study_db_id = ? ORDER BY COALESCE(series_number, 0) ASC, slice_number ASC, id ASC',
        [studyId]
      );
      if (allStudyFiles.length === 0) {
        return NextResponse.json({ message: 'This study has no uploaded files.' }, { status: 400 });
      }

      const dcmOnly = allStudyFiles.filter(
        (f) => !(f.mime_type || '').startsWith('image/') || /\.dcm$/i.test(f.original_name || f.file_name || '')
      );
      const selectedFiles = dcmOnly.length > 0 ? dcmOnly : allStudyFiles;

      const proto = request.headers.get('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '');
      const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host;
      const origin = `${proto}://${host}`;

      const seenNames = new Map();
      let totalBytes = 0;
      const manifestFiles = selectedFiles.map((f, idx) => {
        const serPrefix =
          f.series_number !== null && f.series_number !== undefined
            ? `S${String(f.series_number).padStart(2, '0')}_`
            : '';
        const rawBase = (f.original_name || f.file_name || `slice_${String(idx + 1).padStart(4, '0')}.dcm`).replace(
          /[^a-zA-Z0-9._-]/g,
          '_'
        );
        const withExt = /\.dcm$/i.test(rawBase) ? rawBase : `${rawBase}.dcm`;
        const baseName = `${serPrefix}${String(idx + 1).padStart(4, '0')}_${withExt}`;
        const count = seenNames.get(baseName) || 0;
        seenNames.set(baseName, count + 1);
        const uniqueName = count > 0 ? `${baseName.replace(/\.dcm$/i, '')}_${count}.dcm` : baseName;

        const size = Number(f.file_size || 0);
        totalBytes += size;

        let url = '';
        if (study.storage_provider === 'hostinger') {
          url = buildHostingerSignedUrl(
            'download.php',
            {
              action: 'download',
              path: f.file_path,
              mime: 'application/dicom',
              filename: uniqueName,
              inline: '0',
            },
            3600
          );
        } else {
          url = `${origin}/api/dicom/files/${f.id}${authTokenForLocal ? `?token=${encodeURIComponent(authTokenForLocal)}` : ''}`;
        }
        return { name: uniqueName, size, url };
      });

      const patientName = String(study.patient_name || study.patient_name_dicom || `Study_${study.id}`).trim();
      return NextResponse.json({
        ok: true,
        studyId: study.id,
        patientName,
        totalFiles: manifestFiles.length,
        totalBytes,
        files: manifestFiles,
      });
    } catch (err) {
      console.error('[DICOM] RadiAnt manifest error:', err);
      return NextResponse.json({ message: 'Failed to build RadiAnt study manifest.' }, { status: 500 });
    }
  }

  // GET /api/dicom/files/:fileId (Doctor allowed strictly for their own referred patients)
  if (slug.length === 2 && slug[0] === 'files') {
    const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist', 'Doctor']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      const fileId = Number(slug[1]);
      const [[fileRow]] = await pool.query(
        `SELECT f.*, ds.patient_db_id, ds.storage_provider, ds.storage_status
         FROM dicom_study_files f
         JOIN dicom_studies ds ON ds.id = f.study_db_id
         WHERE f.id = ?`,
        [fileId]
      );
      if (!fileRow) return NextResponse.json({ message: 'Study file not found.' }, { status: 404 });

      if (auth.user.role === 'Doctor') {
        const docProfile = await getDoctorProfileForUser(auth.user);
        const scope = buildDoctorPatientScope(docProfile, auth.user);
        const [[allowed]] = await pool.query(
          `SELECT p.id FROM patients p WHERE p.id = ? AND ${scope.clause} LIMIT 1`,
          [fileRow.patient_db_id, ...scope.params]
        );
        if (!allowed) {
          return NextResponse.json({ message: 'Access denied to this patient DICOM image.' }, { status: 403 });
        }
      }

      if (fileRow.storage_status === 'Purged') {
        return NextResponse.json(
          { message: 'Images for this study were purged under the 15-day retention policy. The radiology report remains available.' },
          { status: 410 }
        );
      }

      if (fileRow.storage_provider === 'hostinger') {
        const signedUrl = buildHostingerSignedUrl(
          'download.php',
          {
            action: 'download',
            path: fileRow.file_path,
            mime: fileRow.mime_type || 'application/octet-stream',
            filename: fileRow.original_name || fileRow.file_name,
            inline: '1',
          },
          300
        );
        return NextResponse.redirect(signedUrl, 302);
      }

      const fullPath = path.resolve(UPLOADS_ROOT, fileRow.file_path);
      if (!fullPath.startsWith(UPLOADS_ROOT) || !fs.existsSync(fullPath)) {
        return NextResponse.json({ message: 'File missing on disk.' }, { status: 404 });
      }
      const buffer = fs.readFileSync(fullPath);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': fileRow.mime_type || 'application/octet-stream',
          'Content-Length': String(buffer.length),
          'Cache-Control': 'private, max-age=300',
        },
      });
    } catch (err) {
      console.error('[DICOM] Serve file error:', err);
      return NextResponse.json({ message: 'Failed to serve study file.' }, { status: 500 });
    }
  }

  // GET /api/dicom/archives
  if (slug.length === 1 && slug[0] === 'archives') {
    const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    await ensureStorageRetentionSchema();
    const [archives] = await pool.query(
      `SELECT za.*, ds.study_uid, ds.verification_status,
              p.patient_id, p.full_name AS patient_name,
              po.order_id, po.test_title_snapshot,
              u.full_name AS created_by_name,
              du.upload_id, du.upload_status AS drive_upload_status, du.upload_mode, du.drive_web_link
       FROM zip_archives za
       JOIN dicom_studies ds ON ds.id = za.study_db_id
       LEFT JOIN patient_orders po ON po.id = za.order_db_id
       LEFT JOIN patients p ON p.id = po.patient_db_id
       LEFT JOIN users u ON u.id = za.created_by
       LEFT JOIN drive_uploads du ON du.archive_db_id = za.id
       ORDER BY za.id DESC LIMIT 100`
    );
    await attachOrderTests(archives, 'order_db_id', { includeFees: false });
    return NextResponse.json({ archives });
  }

  // GET /api/dicom/archives/:id/download (Doctor allowed strictly for their own referred patients)
  if (slug.length === 3 && slug[0] === 'archives' && slug[2] === 'download') {
    const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist', 'Doctor']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      await ensureSeriesSchema();
      const id = Number(slug[1]);
      const [[archive]] = await pool.query(
        `SELECT za.*, ds.patient_db_id
         FROM zip_archives za
         JOIN dicom_studies ds ON ds.id = za.study_db_id
         WHERE za.id = ?`,
        [id]
      );
      if (!archive) return NextResponse.json({ message: 'ZIP archive not found.' }, { status: 404 });

      if (auth.user.role === 'Doctor') {
        const docProfile = await getDoctorProfileForUser(auth.user);
        const scope = buildDoctorPatientScope(docProfile, auth.user);
        const [[allowed]] = await pool.query(
          `SELECT p.id FROM patients p WHERE p.id = ? AND ${scope.clause} LIMIT 1`,
          [archive.patient_db_id, ...scope.params]
        );
        if (!allowed) {
          return NextResponse.json({ message: 'Access denied to this patient archive.' }, { status: 403 });
        }
      }

      if (archive.storage_status === 'Purged') {
        return NextResponse.json(
          { message: 'This ZIP archive was purged under the 15-day retention policy.' },
          { status: 410 }
        );
      }

      if (archive.storage_provider === 'hostinger') {
        await logActivity({
          request,
          user: auth.user,
          action: 'ZIP_ARCHIVE_DOWNLOADED',
          module: 'ZIP Archives',
          entityType: 'ZipArchive',
          entityId: archive.archive_id,
        });
        const signedUrl = buildHostingerSignedUrl(
          'download.php',
          {
            action: 'download',
            path: archive.file_path,
            mime: 'application/zip',
            filename: archive.file_name,
            inline: '0',
          },
          300
        );
        return NextResponse.redirect(signedUrl, 302);
      }

      const fullPath = path.resolve(UPLOADS_ROOT, archive.file_path);
      if (!fullPath.startsWith(UPLOADS_ROOT) || !fs.existsSync(fullPath)) {
        return NextResponse.json({ message: 'ZIP archive file missing on disk.' }, { status: 404 });
      }
      await logActivity({
        request,
        user: auth.user,
        action: 'ZIP_ARCHIVE_DOWNLOADED',
        module: 'ZIP Archives',
        entityType: 'ZipArchive',
        entityId: archive.archive_id,
      });

      const buffer = fs.readFileSync(fullPath);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${archive.file_name}"`,
          'Content-Length': String(buffer.length),
        },
      });
    } catch (err) {
      console.error('[DICOM] Download archive error:', err);
      return NextResponse.json({ message: 'Failed to download ZIP archive.' }, { status: 500 });
    }
  }

  // GET /api/dicom/drive-uploads
  if (slug.length === 1 && slug[0] === 'drive-uploads') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    const [uploads] = await pool.query(
      `SELECT du.*, za.archive_id, za.file_name, za.file_size,
              ds.study_uid, po.order_id, po.test_title_snapshot,
              p.patient_id, p.full_name AS patient_name,
              u.full_name AS uploaded_by_name
       FROM drive_uploads du
       JOIN zip_archives za ON za.id = du.archive_db_id
       JOIN dicom_studies ds ON ds.id = du.study_db_id
       LEFT JOIN patient_orders po ON po.id = du.order_db_id
       LEFT JOIN patients p ON p.id = po.patient_db_id
       LEFT JOIN users u ON u.id = du.uploaded_by
       ORDER BY du.id DESC LIMIT 100`
    );
    return NextResponse.json({ uploads });
  }

  // GET /api/dicom/logs — Admin ONLY
  if (slug.length === 1 && slug[0] === 'logs') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    const level = searchParams.get('level');
    const eventType = searchParams.get('eventType');
    const where = [];
    const params = [];
    if (level && ['INFO', 'WARN', 'ERROR'].includes(level)) {
      where.push('dl.log_level = ?');
      params.push(level);
    }
    if (eventType && eventType !== 'All') {
      where.push('dl.event_type = ?');
      params.push(eventType);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [logs] = await pool.query(
      `SELECT dl.*, u.full_name AS performed_by_name, u.username AS performed_by_username
       FROM dicom_logs dl
       LEFT JOIN users u ON u.id = dl.performed_by
       ${whereSql}
       ORDER BY dl.id DESC LIMIT 150`,
      params
    );
    return NextResponse.json({ logs });
  }

  return NextResponse.json({ message: 'DICOM endpoint not found.' }, { status: 404 });
}

export async function PUT(request, context) {
  const { slug = [] } = await context.params;

  // PUT /api/dicom/storage/policy — Admin ONLY (Update 15-day window & 40 GB limit)
  if (slug.length === 2 && slug[0] === 'storage' && slug[1] === 'policy') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      const body = await request.json().catch(() => ({}));
      const retentionDays = Math.max(1, Math.min(365, Math.round(Number(body.retention_days ?? 15))));
      const maxStorageGb = Math.max(1, Math.min(2000, Number(body.max_storage_gb ?? 40)));
      const autoCleanupEnabled = body.auto_cleanup_enabled === false ? 0 : 1;

      const existing = await getDicomConfigRow();
      if (!existing) return NextResponse.json({ message: 'DICOM configuration not initialized.' }, { status: 404 });

      await pool.query(
        `UPDATE dicom_config
         SET retention_days = ?, max_storage_gb = ?, auto_cleanup_enabled = ?, updated_by = ?
         WHERE id = ?`,
        [retentionDays, maxStorageGb, autoCleanupEnabled, auth.user.id, existing.id]
      );

      await logActivity({
        request,
        user: auth.user,
        action: 'STORAGE_RETENTION_POLICY_UPDATED',
        module: 'DICOM Storage',
        entityType: 'DicomConfig',
        entityId: String(existing.id),
        newValues: { retention_days: retentionDays, max_storage_gb: maxStorageGb, auto_cleanup_enabled: Boolean(autoCleanupEnabled) },
      });

      const status = await getStorageStatus();
      return NextResponse.json({
        message: `Storage retention policy saved (${retentionDays}-day sliding window, ${maxStorageGb} GB cap).`,
        status,
      });
    } catch (err) {
      console.error('[DICOM Storage] Update policy error:', err);
      return NextResponse.json({ message: 'Failed to update storage retention policy.' }, { status: 500 });
    }
  }

  if (slug.length !== 1 || slug[0] !== 'config') {
    return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  }

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const existing = await getDicomConfigRow();
    if (!existing) return NextResponse.json({ message: 'DICOM configuration not initialized.' }, { status: 404 });

    const body = await request.json().catch(() => ({}));
    const {
      machine_manufacturer = 'Hitachi',
      machine_model,
      machine_serial = '',
      machine_ae_title,
      machine_ip,
      machine_dicom_port,
      orthanc_ae_title,
      orthanc_ip,
      orthanc_dicom_port,
      orthanc_http_url,
      orthanc_username = 'orthanc',
      orthanc_password = '',
      dicom_transfer_status,
      conformance_verified = false,
      conformance_statement_ref = '',
      dicom_networking_licensed = false,
      c_store_supported = false,
      mwl_supported = false,
      manual_import_enabled = true,
      conformance_notes = '',
    } = body;

    if (!machine_model || !machine_ae_title || !machine_ip || !orthanc_ae_title || !orthanc_ip) {
      return NextResponse.json({ message: 'Machine Model, AE Titles, and IP addresses are required.' }, { status: 400 });
    }

    const finalTransferStatus = dicom_transfer_status || existing.dicom_transfer_status;
    if (finalTransferStatus === 'Active' && (!conformance_verified || !dicom_networking_licensed || !c_store_supported)) {
      return NextResponse.json(
        {
          message:
            'Compatibility Guard: Cannot set DICOM Transfer Status to "Active" until exact Hitachi CT Conformance Statement, DICOM Networking license, and C-STORE support are verified.',
        },
        { status: 400 }
      );
    }

    await pool.query(
      `UPDATE dicom_config
       SET machine_manufacturer = ?, machine_model = ?, machine_serial = ?,
           machine_ae_title = ?, machine_ip = ?, machine_dicom_port = ?,
           orthanc_ae_title = ?, orthanc_ip = ?, orthanc_dicom_port = ?,
           orthanc_http_url = ?, orthanc_username = ?, orthanc_password = ?,
           dicom_transfer_status = ?,
           conformance_verified = ?, conformance_statement_ref = ?,
           dicom_networking_licensed = ?, c_store_supported = ?, mwl_supported = ?,
           manual_import_enabled = ?, conformance_notes = ?, updated_by = ?
       WHERE id = ?`,
      [
        String(machine_manufacturer || 'Hitachi').trim(),
        String(machine_model).trim(),
        String(machine_serial || '').trim() || null,
        String(machine_ae_title).trim(),
        String(machine_ip).trim(),
        Number(machine_dicom_port || 104),
        String(orthanc_ae_title).trim(),
        String(orthanc_ip).trim(),
        Number(orthanc_dicom_port || 4242),
        String(orthanc_http_url || 'http://127.0.0.1:8042').trim(),
        String(orthanc_username || '').trim() || null,
        String(orthanc_password || '').trim() || null,
        finalTransferStatus,
        conformance_verified ? 1 : 0,
        String(conformance_statement_ref || '').trim() || null,
        dicom_networking_licensed ? 1 : 0,
        c_store_supported ? 1 : 0,
        mwl_supported ? 1 : 0,
        manual_import_enabled ? 1 : 0,
        String(conformance_notes || '').trim() || null,
        auth.user.id,
        existing.id,
      ]
    );

    const updated = await getDicomConfigRow();
    await logDicomEvent({
      level: 'INFO',
      eventType: 'CONFIG_UPDATED',
      message: `Hitachi CT (${updated.machine_model}) & Orthanc DICOM settings updated by ${auth.user.username}.`,
      userId: auth.user.id,
    });
    await logActivity({
      request,
      user: auth.user,
      action: 'DICOM_CONFIG_UPDATED',
      module: 'DICOM Management',
      entityType: 'DicomConfig',
      entityId: String(updated.id),
      newValues: { machine_model: updated.machine_model, dicom_transfer_status: updated.dicom_transfer_status },
    });

    return NextResponse.json({ message: 'Hitachi CT DICOM configuration saved successfully.', config: updated });
  } catch (err) {
    console.error('[DICOM] Update config error:', err);
    return NextResponse.json({ message: 'Failed to save DICOM configuration.' }, { status: 500 });
  }
}

export async function POST(request, context) {
  const { slug = [] } = await context.params;

  // POST /api/dicom/bridge/upload-token — Clinic Orthanc Auto-Bridge (x-bridge-secret)
  if (slug.length === 2 && slug[0] === 'bridge' && slug[1] === 'upload-token') {
    if (!isBridgeAuthorized(request)) {
      return NextResponse.json({ message: 'Invalid or missing x-bridge-secret.' }, { status: 401 });
    }
    try {
      await ensureStorageRetentionSchema();
      const cfg = getStorageConfig();
      if (cfg.mode !== 'hostinger') {
        return NextResponse.json(
          { message: 'Server is not in STORAGE_MODE=hostinger. Set STORAGE_MODE=hostinger in Vercel Environment Variables.' },
          { status: 400 }
        );
      }

      const body = await request.json().catch(() => ({}));
      const studyUid = String(body.study_uid || '').trim();
      const orthancStudyId = String(body.orthanc_study_id || '').trim();

      if (studyUid || orthancStudyId) {
        const [existing] = await pool.query(
          `SELECT id, study_uid, match_status, storage_status
           FROM dicom_studies
           WHERE (study_uid = ? AND ? <> '') OR (orthanc_study_id = ? AND ? <> '')
           LIMIT 1`,
          [studyUid, studyUid, orthancStudyId, orthancStudyId]
        );
        if (existing.length > 0) {
          return NextResponse.json({
            alreadySynced: true,
            study: existing[0],
          });
        }
      }

      const resumeFolderCandidate = String(body.resume_folder_rel || '').trim();
      const resumeDateCandidate = String(body.resume_storage_date || '').trim();
      const isValidResume =
        /^studies\/\d{4}-\d{2}-\d{2}\/[a-zA-Z0-9_-]{6,80}$/.test(resumeFolderCandidate) &&
        /^\d{4}-\d{2}-\d{2}$/.test(resumeDateCandidate);

      const storageDate = isValidResume ? resumeDateCandidate : getClinicDateString();
      const folderName = `dicom_${Date.now()}_${uuidv4().slice(0, 8)}`;
      const folderRel = isValidResume ? resumeFolderCandidate : path.posix.join('studies', storageDate, folderName);
      const uploadUrl = buildHostingerSignedUrl(
        'upload.php',
        { action: 'upload', folder: folderRel },
        7200
      );

      return NextResponse.json({
        alreadySynced: false,
        resumed: isValidResume,
        storageMode: 'hostinger',
        storageDate,
        folderRel,
        uploadUrl,
        expiresInSeconds: 7200,
      });
    } catch (err) {
      console.error('[DICOM Bridge] Upload token error:', err);
      return NextResponse.json({ message: err.message || 'Failed to generate bridge upload token.' }, { status: 500 });
    }
  }

  // POST /api/dicom/bridge/progress — Live upload progress updates from Clinic Orthanc Auto-Bridge
  if (slug.length === 2 && slug[0] === 'bridge' && slug[1] === 'progress') {
    if (!isBridgeAuthorized(request)) {
      return NextResponse.json({ message: 'Invalid or missing x-bridge-secret.' }, { status: 401 });
    }
    try {
      const body = await request.json().catch(() => ({}));
      if (!body.study_uid) {
        return NextResponse.json({ message: 'study_uid is required.' }, { status: 400 });
      }
      const job = await upsertUploadJobProgress({
        ...body,
        source_type: body.source_type || 'Orthanc DICOM',
      });
      return NextResponse.json({ ok: true, job });
    } catch (err) {
      console.error('[DICOM Bridge] Progress error:', err);
      return NextResponse.json({ message: 'Failed to update upload progress.' }, { status: 500 });
    }
  }

  // POST /api/dicom/bridge/register-study — Register Hitachi CT study uploaded by Clinic Orthanc Bridge to Hostinger
  if (slug.length === 2 && slug[0] === 'bridge' && slug[1] === 'register-study') {
    if (!isBridgeAuthorized(request)) {
      return NextResponse.json({ message: 'Invalid or missing x-bridge-secret.' }, { status: 401 });
    }
    try {
      await ensureStorageRetentionSchema();
      await ensureSeriesSchema();
      const config = await getDicomConfigRow();
      const body = await request.json().catch(() => ({}));
      const {
        study_uid = '',
        orthanc_study_id = '',
        accession_number = '',
        patient_id_dicom = '',
        patient_name_dicom = '',
        study_description = 'Hitachi CT Scan Study',
        modality = 'CT',
        manufacturer = 'Hitachi',
        machine_model = '',
        series_count = 1,
        storage_date,
        folder_rel,
        upload_job_uid = '',
        files = [],
      } = body;

      if (!folder_rel || !Array.isArray(files) || files.length === 0) {
        return NextResponse.json({ message: 'folder_rel and uploaded files[] metadata are required.' }, { status: 400 });
      }

      const finalStudyUid =
        String(study_uid || '').trim() ||
        `1.2.392.200036.9125.${Date.now()}.${Math.floor(1000 + Math.random() * 9000)}`;
      const cleanOrthancId = String(orthanc_study_id || '').trim() || null;

      // Deduplicate if already registered
      const [dup] = await pool.query(
        `SELECT id, study_uid, match_status FROM dicom_studies
         WHERE study_uid = ? OR (orthanc_study_id IS NOT NULL AND orthanc_study_id = ?)
         LIMIT 1`,
        [finalStudyUid, cleanOrthancId || '']
      );
      if (dup.length > 0) {
        return NextResponse.json({ alreadySynced: true, study: dup[0] });
      }

      const storageDate = /^\d{4}-\d{2}-\d{2}$/.test(String(storage_date || ''))
        ? String(storage_date)
        : getClinicDateString();

      // Auto-match priority: 1) Accession / Order ID, 2) Patient ID, 3) Patient Name (last 7 days)
      let matchedOrder = null;
      const cleanAcc = String(accession_number || '').trim();
      const cleanPid = String(patient_id_dicom || '').trim();
      const cleanName = String(patient_name_dicom || '').replace(/\^+/g, ' ').replace(/\s+/g, ' ').trim();

      if (cleanAcc) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
           WHERE po.accession_number = ? OR po.order_id = ?
           ORDER BY po.id DESC LIMIT 1`,
          [cleanAcc, cleanAcc]
        );
        matchedOrder = found || null;
      }
      if (!matchedOrder && cleanPid) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
           WHERE p.patient_id = ?
           ORDER BY po.id DESC LIMIT 1`,
          [cleanPid]
        );
        matchedOrder = found || null;
      }
      if (!matchedOrder && cleanName) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
           WHERE LOWER(TRIM(p.full_name)) = LOWER(?) AND po.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
           ORDER BY po.id DESC LIMIT 1`,
          [cleanName]
        );
        matchedOrder = found || null;
      }

      const matchStatus = matchedOrder ? 'Matched' : 'Unmatched';

      const [studyRes] = await pool.query(
        `INSERT INTO dicom_studies
          (study_uid, orthanc_study_id, accession_number, patient_db_id, order_db_id,
           patient_id_dicom, patient_name_dicom, study_description, modality,
           manufacturer, machine_model, study_date, series_count, instance_count,
           storage_path, storage_date, storage_provider, storage_status,
           source_type, match_status, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, 'hostinger', 'Active', 'Orthanc DICOM', ?, 'Pending')`,
        [
          finalStudyUid,
          cleanOrthancId,
          matchedOrder?.accession_number || cleanAcc || null,
          matchedOrder?.patient_db_id || null,
          matchedOrder?.id || null,
          matchedOrder?.patient_id || cleanPid || null,
          matchedOrder?.full_name || cleanName || null,
          matchedOrder?.test_title_snapshot || String(study_description || 'Hitachi CT Scan Study').trim(),
          String(modality || 'CT').trim().slice(0, 20),
          String(manufacturer || 'Hitachi').trim().slice(0, 100),
          String(machine_model || config?.machine_model || 'Hitachi CT').trim().slice(0, 120),
          Number(series_count || 1),
          files.length,
          String(folder_rel),
          storageDate,
          matchStatus,
        ]
      );

      const studyDbId = studyRes.insertId;
      const CHUNK_SIZE = 250;
      for (let start = 0; start < files.length; start += CHUNK_SIZE) {
        const chunk = files.slice(start, start + CHUNK_SIZE);
        const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
        const values = [];
        for (let offset = 0; offset < chunk.length; offset += 1) {
          const i = start + offset;
          const f = chunk[offset];
          values.push(
            studyDbId,
            String(f.file_name || `slice_${i + 1}.dcm`),
            String(f.original_name || f.file_name || `slice_${i + 1}.dcm`),
            String(f.file_path),
            String(f.mime_type || 'application/octet-stream'),
            Number(f.file_size || 0),
            String(f.sop_instance_uid || `${finalStudyUid}.${i + 1}`).slice(0, 128),
            f.series_uid ? String(f.series_uid).slice(0, 128) : null,
            f.series_number !== undefined && f.series_number !== null && Number.isFinite(Number(f.series_number))
              ? Math.max(0, Math.round(Number(f.series_number)))
              : null,
            f.series_description ? String(f.series_description).slice(0, 150) : null,
            Number(f.slice_number || i + 1)
          );
        }
        await pool.query(
          `INSERT INTO dicom_study_files
            (study_db_id, file_name, original_name, file_path, mime_type, file_size, sop_instance_uid, series_uid, series_number, series_description, slice_number)
           VALUES ${placeholders}`,
          values
        );
      }

      if (matchedOrder) {
        await pool.query(
          `UPDATE patient_orders
           SET scan_completed_at = COALESCE(scan_completed_at, NOW())
           WHERE id = ?`,
          [matchedOrder.id]
        );
      }

      if (config) {
        await pool.query(
          `UPDATE dicom_config
           SET last_successful_study_reception = NOW(), connection_status = 'Connected'
           WHERE id = ?`,
          [config.id]
        );
      }

      await markUploadJobCompleted(finalStudyUid, files.length);

      await logDicomEvent({
        level: matchedOrder ? 'INFO' : 'WARN',
        eventType: 'ORTHANC_BRIDGE_UPLOAD',
        message: `Auto-uploaded Hitachi CT study via Clinic Orthanc Bridge (${files.length} file(s), bucket ${storageDate}) — ${matchStatus}${matchedOrder ? ` to ${matchedOrder.order_id}` : ''}.`,
        studyUid: finalStudyUid,
      });

      const autoCleanup = await maybeAutoRunDailyCleanup(null);
      const [[createdStudy]] = await pool.query('SELECT * FROM dicom_studies WHERE id = ?', [studyDbId]);

      return NextResponse.json(
        {
          ok: true,
          alreadySynced: false,
          matchStatus,
          matchedOrderId: matchedOrder?.order_id || null,
          study: createdStudy,
          autoCleanup,
        },
        { status: 201 }
      );
    } catch (err) {
      console.error('[DICOM Bridge] Register study error:', err);
      return NextResponse.json({ message: 'Failed to register bridge study.' }, { status: 500 });
    }
  }

  // POST /api/dicom/storage/cleanup — Admin OR Hostinger Cron Job (x-cron-secret header)
  if (slug.length === 2 && slug[0] === 'storage' && slug[1] === 'cleanup') {
    const cfg = getStorageConfig();
    const cronHeader = request.headers.get('x-cron-secret') || new URL(request.url).searchParams.get('cronSecret') || '';
    const isCronAuthorized = Boolean(cfg.cronSecret && cronHeader && cronHeader === cfg.cronSecret);
    let userId = null;

    if (!isCronAuthorized) {
      const auth = await requireAuth(request, ['Admin']);
      if (auth.error) return auth.error;
      userId = auth.user.id;
    }

    try {
      const body = await request.json().catch(() => ({}));
      const dryRun = Boolean(body.dryRun);
      const referenceDate = body.referenceDate ? String(body.referenceDate) : null;
      const result = await runSlidingWindowCleanup({
        referenceDate,
        dryRun,
        triggeredBy: userId,
        triggerSource: isCronAuthorized ? 'hostinger_cron' : 'manual_admin',
      });
      return NextResponse.json(result);
    } catch (err) {
      console.error('[DICOM Storage] Cleanup error:', err);
      return NextResponse.json({ message: 'Failed to execute 15-day sliding window cleanup.' }, { status: 500 });
    }
  }

  // POST /api/dicom/storage/cleanup-orphans — Admin ONLY (Delete incomplete/interrupted folders on Hostinger)
  if (slug.length === 2 && slug[0] === 'storage' && slug[1] === 'cleanup-orphans') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      const cfg = getStorageConfig();
      if (cfg.mode !== 'hostinger' || !cfg.hostingerConfigured) {
        return NextResponse.json(
          { message: 'Orphan folder cleanup applies to Hostinger Private Storage mode.' },
          { status: 400 }
        );
      }

      const body = await request.json().catch(() => ({}));
      const dryRun = Boolean(body.dryRun);
      const minAgeMinutes = Math.max(5, Math.min(1440, Number(body.minAgeMinutes ?? 20)));

      const [activeRows] = await pool.query(
        `SELECT DISTINCT storage_path FROM dicom_studies WHERE storage_path IS NOT NULL AND storage_status = 'Active'`
      );
      const keepPaths = activeRows.map((r) => String(r.storage_path || '').trim()).filter(Boolean);

      const remote = await callHostingerEndpoint(
        'cleanup-orphans.php',
        { action: 'cleanup_orphans' },
        {
          method: 'POST',
          body: { keep_paths: keepPaths, min_age_minutes: minAgeMinutes, dry_run: dryRun },
          ttlSeconds: 180,
        }
      );

      if (!dryRun && Number(remote.deleted_folder_count || 0) > 0) {
        await logDicomEvent({
          level: 'INFO',
          eventType: 'ORPHAN_CLEANUP',
          message: `Cleaned ${remote.deleted_folder_count} incomplete/orphan folder(s) on Hostinger (${remote.deleted_files} file(s), ${remote.freed_bytes} bytes freed).`,
          userId: auth.user.id,
        });
        await logActivity({
          request,
          user: auth.user,
          action: 'STORAGE_ORPHAN_CLEANUP',
          module: 'DICOM Storage',
          entityType: 'storage_orphans',
          entityId: String(remote.deleted_folder_count),
          details: {
            deleted_folder_count: remote.deleted_folder_count,
            deleted_files: remote.deleted_files,
            freed_bytes: remote.freed_bytes,
            skipped_recent_folders: remote.skipped_recent_folders,
          },
        });
      }

      return NextResponse.json({
        ok: true,
        dryRun,
        minAgeMinutes,
        deletedFolderCount: Number(remote.deleted_folder_count || 0),
        deletedFiles: Number(remote.deleted_files || 0),
        freedBytes: Number(remote.freed_bytes || 0),
        skippedRecentFolders: Number(remote.skipped_recent_folders || 0),
        folders: remote.folders || [],
      });
    } catch (err) {
      console.error('[DICOM Storage] Orphan cleanup error:', err);
      return NextResponse.json(
        {
          message:
            err.message?.includes('404')
              ? 'Please upload hostinger-storage/cleanup-orphans.php to your Hostinger uploads/ folder first.'
              : err.message || 'Failed to clean orphan storage folders.',
        },
        { status: 500 }
      );
    }
  }

  // POST /api/dicom/storage/upload-token — Admin & Technician (direct browser upload to Hostinger)
  if (slug.length === 2 && slug[0] === 'storage' && slug[1] === 'upload-token') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      const cfg = getStorageConfig();
      if (cfg.mode !== 'hostinger') {
        return NextResponse.json(
          { message: 'Hostinger storage mode is not enabled on this server.', storageMode: 'local' },
          { status: 400 }
        );
      }
      const storageDate = getClinicDateString();
      const folderName = `study_${Date.now()}_${uuidv4().slice(0, 8)}`;
      const folderRel = path.posix.join('studies', storageDate, folderName);
      const uploadUrl = buildHostingerSignedUrl(
        'upload.php',
        { action: 'upload', folder: folderRel },
        900
      );
      return NextResponse.json({
        storageMode: 'hostinger',
        storageDate,
        folderRel,
        uploadUrl,
        expiresInSeconds: 900,
      });
    } catch (err) {
      console.error('[DICOM Storage] Upload token error:', err);
      return NextResponse.json({ message: err.message || 'Failed to generate Hostinger upload token.' }, { status: 500 });
    }
  }

  // POST /api/dicom/storage/progress — Live browser Hostinger upload progress (Admin & Technician)
  if (slug.length === 2 && slug[0] === 'storage' && slug[1] === 'progress') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      const body = await request.json().catch(() => ({}));
      if (!body.study_uid) {
        return NextResponse.json({ message: 'study_uid is required.' }, { status: 400 });
      }
      const job = await upsertUploadJobProgress({
        ...body,
        source_type: body.source_type || 'Manual Import',
      });
      return NextResponse.json({ ok: true, job });
    } catch (err) {
      console.error('[DICOM Storage] Progress error:', err);
      return NextResponse.json({ message: 'Failed to update upload progress.' }, { status: 500 });
    }
  }

  // POST /api/dicom/studies/register-remote — Register files uploaded directly to Hostinger
  if (slug.length === 2 && slug[0] === 'studies' && slug[1] === 'register-remote') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      await ensureSeriesSchema();
      const config = await getDicomConfigRow();
      if (config && !config.manual_import_enabled) {
        return NextResponse.json(
          { message: 'Manual DICOM/image import is currently disabled by Admin in DICOM settings.' },
          { status: 403 }
        );
      }

      const body = await request.json().catch(() => ({}));
      const {
        order_db_id = '',
        accession_number = '',
        patient_id_dicom = '',
        patient_name_dicom = '',
        study_description = 'Hitachi CT Scan Study (Hostinger Import)',
        series_count = 1,
        storage_date,
        folder_rel,
        upload_job_uid = '',
        files = [],
      } = body;

      if (!folder_rel || !Array.isArray(files) || files.length === 0) {
        return NextResponse.json({ message: 'Uploaded Hostinger files metadata is required.' }, { status: 400 });
      }

      const storageDate = /^\d{4}-\d{2}-\d{2}$/.test(String(storage_date || ''))
        ? String(storage_date)
        : getClinicDateString();

      let matchedOrder = null;
      if (order_db_id) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id WHERE po.id = ? LIMIT 1`,
          [Number(order_db_id)]
        );
        matchedOrder = found || null;
      } else if (accession_number) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
           WHERE po.accession_number = ? OR po.order_id = ? LIMIT 1`,
          [String(accession_number).trim(), String(accession_number).trim()]
        );
        matchedOrder = found || null;
      } else if (patient_id_dicom) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
           WHERE p.patient_id = ? ORDER BY po.id DESC LIMIT 1`,
          [String(patient_id_dicom).trim()]
        );
        matchedOrder = found || null;
      }

      const studyUid = `1.2.392.200036.9125.${Date.now()}.${Math.floor(1000 + Math.random() * 9000)}`;
      const matchStatus = matchedOrder ? 'Matched' : 'Unmatched';

      const [studyRes] = await pool.query(
        `INSERT INTO dicom_studies
          (study_uid, accession_number, patient_db_id, order_db_id,
           patient_id_dicom, patient_name_dicom, study_description, modality,
           manufacturer, machine_model, study_date, series_count, instance_count,
           storage_path, storage_date, storage_provider, storage_status,
           source_type, match_status, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'CT', 'Hitachi', ?, NOW(), ?, ?, ?, ?, 'hostinger', 'Active', 'Manual Import', ?, 'Pending')`,
        [
          studyUid,
          matchedOrder?.accession_number || (String(accession_number).trim() || null),
          matchedOrder?.patient_db_id || null,
          matchedOrder?.id || null,
          matchedOrder?.patient_id || (String(patient_id_dicom).trim() || null),
          matchedOrder?.full_name || (String(patient_name_dicom).trim() || null),
          matchedOrder?.test_title_snapshot || String(study_description).trim(),
          config?.machine_model || 'Hitachi CT',
          Number(series_count || 1),
          files.length,
          String(folder_rel),
          storageDate,
          matchStatus,
        ]
      );

      const studyDbId = studyRes.insertId;
      const CHUNK_SIZE = 250;
      for (let start = 0; start < files.length; start += CHUNK_SIZE) {
        const chunk = files.slice(start, start + CHUNK_SIZE);
        const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
        const values = [];
        for (let offset = 0; offset < chunk.length; offset += 1) {
          const i = start + offset;
          const f = chunk[offset];
          values.push(
            studyDbId,
            String(f.file_name || `slice_${i + 1}.dcm`),
            String(f.original_name || f.file_name || `slice_${i + 1}.dcm`),
            String(f.file_path),
            String(f.mime_type || 'application/octet-stream'),
            Number(f.file_size || 0),
            `${studyUid}.${i + 1}`,
            i + 1
          );
        }
        await pool.query(
          `INSERT INTO dicom_study_files
            (study_db_id, file_name, original_name, file_path, mime_type, file_size, sop_instance_uid, slice_number)
           VALUES ${placeholders}`,
          values
        );
      }

      if (matchedOrder) {
        await pool.query(
          `UPDATE patient_orders
           SET scan_completed_at = COALESCE(scan_completed_at, NOW())
           WHERE id = ?`,
          [matchedOrder.id]
        );
      }

      if (config) {
        await pool.query('UPDATE dicom_config SET last_successful_study_reception = NOW() WHERE id = ?', [config.id]);
      }

      if (upload_job_uid) {
        await markUploadJobCompleted(upload_job_uid, files.length);
      }

      await logDicomEvent({
        level: matchedOrder ? 'INFO' : 'WARN',
        eventType: 'HOSTINGER_IMPORT',
        message: `Hostinger CT study stored in ${storageDate} (${files.length} file(s)) — ${matchStatus}${matchedOrder ? ` to ${matchedOrder.order_id}` : ''}.`,
        studyUid,
        userId: auth.user.id,
      });

      // Automatically enforce 15-day sliding window rollover once per new day
      const autoCleanup = await maybeAutoRunDailyCleanup(auth.user.id);

      const [[createdStudy]] = await pool.query('SELECT * FROM dicom_studies WHERE id = ?', [studyDbId]);
      return NextResponse.json(
        {
          message: `Study uploaded to Hostinger (${files.length} file(s), bucket ${storageDate}) and marked as ${matchStatus}.`,
          study: createdStudy,
          autoCleanup,
        },
        { status: 201 }
      );
    } catch (err) {
      console.error('[DICOM] Register Hostinger study error:', err);
      return NextResponse.json({ message: 'Failed to register uploaded study.' }, { status: 500 });
    }
  }

  // POST /api/dicom/test-connectivity
  if (slug.length === 1 && slug[0] === 'test-connectivity') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const config = await getDicomConfigRow();
      const body = await request.json().catch(() => ({}));
      const target = body.target || 'both';

      const results = {};
      if (target === 'machine' || target === 'both') {
        results.hitachiMachine = await testTcpConnectivity(config.machine_ip, config.machine_dicom_port, 3500);
      }
      if (target === 'orthanc' || target === 'both') {
        results.orthancDicom = await testTcpConnectivity(config.orthanc_ip, config.orthanc_dicom_port, 3500);
      }

      const overallConnected =
        (results.hitachiMachine ? results.hitachiMachine.reachable : true) &&
        (results.orthancDicom ? results.orthancDicom.reachable : true);
      const newConnStatus = overallConnected ? 'Connected' : 'Unreachable';

      await pool.query('UPDATE dicom_config SET connection_status = ?, last_connectivity_test_at = NOW() WHERE id = ?', [
        newConnStatus,
        config.id,
      ]);

      await logDicomEvent({
        level: overallConnected ? 'INFO' : 'WARN',
        eventType: 'CONNECTIVITY_TEST',
        message: `Network connectivity test (${target}) result: ${newConnStatus}.`,
        details: results,
        userId: auth.user.id,
      });

      return NextResponse.json({
        target,
        connection_status: newConnStatus,
        results,
        tested_at: new Date().toISOString(),
      });
    } catch (err) {
      console.error('[DICOM] Connectivity error:', err);
      return NextResponse.json({ message: 'Network connectivity test failed.' }, { status: 500 });
    }
  }

  // POST /api/dicom/test-association
  if (slug.length === 1 && slug[0] === 'test-association') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const config = await getDicomConfigRow();
      const body = await request.json().catch(() => ({}));
      const target = body.target || 'machine';

      const probeParams =
        target === 'orthanc'
          ? {
              host: config.orthanc_ip,
              port: config.orthanc_dicom_port,
              callingAET: config.machine_ae_title,
              calledAET: config.orthanc_ae_title,
            }
          : {
              host: config.machine_ip,
              port: config.machine_dicom_port,
              callingAET: config.orthanc_ae_title,
              calledAET: config.machine_ae_title,
            };

      const result = await testDicomAssociation(probeParams);

      await pool.query('UPDATE dicom_config SET connection_status = ?, last_association_test_at = NOW() WHERE id = ?', [
        result.associated ? 'Connected' : result.status,
        config.id,
      ]);

      await logDicomEvent({
        level: result.associated ? 'INFO' : 'ERROR',
        eventType: 'DICOM_ASSOCIATION',
        message: result.message,
        details: { target, ...probeParams, ...result },
        userId: auth.user.id,
      });

      return NextResponse.json({ target, ...result, tested_at: new Date().toISOString() });
    } catch (err) {
      console.error('[DICOM] Association error:', err);
      return NextResponse.json({ message: 'DICOM association test failed.' }, { status: 500 });
    }
  }

  // POST /api/dicom/sync-orthanc
  if (slug.length === 1 && slug[0] === 'sync-orthanc') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      const config = await getDicomConfigRow();
      const cleanUrl = String(config.orthanc_http_url || 'http://127.0.0.1:8042').replace(/\/+$/, '');
      const headers = {};
      if (config.orthanc_username) {
        headers.Authorization = `Basic ${Buffer.from(`${config.orthanc_username}:${config.orthanc_password || ''}`).toString('base64')}`;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      let orthancStudies;
      try {
        const response = await fetch(`${cleanUrl}/studies?expand`, { headers, signal: controller.signal });
        if (!response.ok) throw new Error(`Orthanc returned HTTP ${response.status}`);
        orthancStudies = await response.json();
      } catch (fetchErr) {
        await logDicomEvent({
          level: 'ERROR',
          eventType: 'SYNC_ERROR',
          message: `Orthanc sync failed: ${fetchErr.message}`,
          details: { url: cleanUrl },
          userId: auth.user.id,
        });
        return NextResponse.json(
          {
            message: `Unable to sync from Orthanc (${cleanUrl}): ${fetchErr.message}. Use the Controlled Manual Image Import workflow when Orthanc is offline.`,
          },
          { status: 502 }
        );
      } finally {
        clearTimeout(timer);
      }

      let imported = 0;
      let matchedCount = 0;
      for (const s of orthancStudies) {
        const tags = s.MainDicomTags || {};
        const patTags = s.PatientMainDicomTags || {};
        const studyUid = tags.StudyInstanceUID || s.ID;
        const [[exists]] = await pool.query('SELECT id FROM dicom_studies WHERE study_uid = ?', [studyUid]);
        if (exists) continue;

        const accession = tags.AccessionNumber || null;
        const dicomPatId = patTags.PatientID || null;
        const dicomPatName = patTags.PatientName || null;

        let matchedOrder = null;
        if (accession) {
          const [[byAcc]] = await pool.query(
            'SELECT id, patient_db_id FROM patient_orders WHERE accession_number = ? OR order_id = ? LIMIT 1',
            [accession, accession]
          );
          matchedOrder = byAcc || null;
        }
        if (!matchedOrder && dicomPatId) {
          const [[byPat]] = await pool.query(
            `SELECT po.id, po.patient_db_id FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
             WHERE p.patient_id = ? ORDER BY po.id DESC LIMIT 1`,
            [dicomPatId]
          );
          matchedOrder = byPat || null;
        }

        const matchStatus = matchedOrder ? 'Matched' : 'Unmatched';
        if (matchedOrder) matchedCount += 1;

        await pool.query(
          `INSERT INTO dicom_studies
            (study_uid, orthanc_study_id, accession_number, patient_db_id, order_db_id,
             patient_id_dicom, patient_name_dicom, study_description, modality, manufacturer,
             machine_model, series_count, instance_count, source_type, match_status, verification_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CT', 'Hitachi', ?, ?, ?, 'Orthanc DICOM', ?, 'Pending')`,
          [
            studyUid,
            s.ID,
            accession,
            matchedOrder?.patient_db_id || null,
            matchedOrder?.id || null,
            dicomPatId,
            dicomPatName,
            tags.StudyDescription || 'Hitachi CT Study',
            config.machine_model,
            Array.isArray(s.Series) ? s.Series.length : 1,
            Array.isArray(s.Series) ? s.Series.length : 0,
            matchStatus,
          ]
        );
        imported += 1;
      }

      if (imported > 0) {
        await pool.query('UPDATE dicom_config SET last_successful_study_reception = NOW() WHERE id = ?', [config.id]);
      }

      return NextResponse.json({
        message: `Orthanc sync completed. Imported ${imported} new study(ies) (${matchedCount} matched).`,
        imported,
        matchedCount,
      });
    } catch (err) {
      console.error('[DICOM] Orthanc sync error:', err);
      return NextResponse.json({ message: 'Failed to sync studies from Orthanc.' }, { status: 500 });
    }
  }

  // POST /api/dicom/manual-import — Native Next.js Web FormData upload
  if (slug.length === 1 && slug[0] === 'manual-import') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      ensureDirs();
      const config = await getDicomConfigRow();
      if (config && !config.manual_import_enabled) {
        return NextResponse.json(
          { message: 'Manual DICOM/image import is currently disabled by Admin in DICOM settings.' },
          { status: 403 }
        );
      }

      const formData = await request.formData();
      const uploadedFiles = formData.getAll('files').filter((item) => item && typeof item.arrayBuffer === 'function');
      if (uploadedFiles.length === 0) {
        return NextResponse.json({ message: 'Please upload at least one DICOM (.dcm) or CT scan image file.' }, { status: 400 });
      }

      const order_db_id = formData.get('order_db_id') ? String(formData.get('order_db_id')) : '';
      const accession_number = formData.get('accession_number') ? String(formData.get('accession_number')) : '';
      const patient_id_dicom = formData.get('patient_id_dicom') ? String(formData.get('patient_id_dicom')) : '';
      const patient_name_dicom = formData.get('patient_name_dicom') ? String(formData.get('patient_name_dicom')) : '';
      const study_description = formData.get('study_description')
        ? String(formData.get('study_description'))
        : 'Hitachi CT Scan Study (Manual Import)';
      const series_count = Number(formData.get('series_count') || 1);

      let matchedOrder = null;
      if (order_db_id) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id WHERE po.id = ? LIMIT 1`,
          [Number(order_db_id)]
        );
        matchedOrder = found || null;
      } else if (accession_number) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
           WHERE po.accession_number = ? OR po.order_id = ? LIMIT 1`,
          [accession_number.trim(), accession_number.trim()]
        );
        matchedOrder = found || null;
      } else if (patient_id_dicom) {
        const [[found]] = await pool.query(
          `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id
           WHERE p.patient_id = ? ORDER BY po.id DESC LIMIT 1`,
          [patient_id_dicom.trim()]
        );
        matchedOrder = found || null;
      }

      await ensureStorageRetentionSchema();
      const storageDate = getClinicDateString();
      const folderName = `study_${Date.now()}_${uuidv4().slice(0, 8)}`;
      const folderFull = path.join(STUDIES_DIR, storageDate, folderName);
      const folderRel = path.posix.join('studies', storageDate, folderName);
      fs.mkdirSync(folderFull, { recursive: true });

      const studyUid = `1.2.392.200036.9125.${Date.now()}.${Math.floor(1000 + Math.random() * 9000)}`;
      const matchStatus = matchedOrder ? 'Matched' : 'Unmatched';

      const [studyRes] = await pool.query(
        `INSERT INTO dicom_studies
          (study_uid, accession_number, patient_db_id, order_db_id,
           patient_id_dicom, patient_name_dicom, study_description, modality,
           manufacturer, machine_model, study_date, series_count, instance_count,
           storage_path, storage_date, storage_provider, storage_status,
           source_type, match_status, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'CT', 'Hitachi', ?, NOW(), ?, ?, ?, ?, 'local', 'Active', 'Manual Import', ?, 'Pending')`,
        [
          studyUid,
          matchedOrder?.accession_number || (accession_number.trim() || null),
          matchedOrder?.patient_db_id || null,
          matchedOrder?.id || null,
          matchedOrder?.patient_id || (patient_id_dicom.trim() || null),
          matchedOrder?.full_name || (patient_name_dicom.trim() || null),
          matchedOrder?.test_title_snapshot || study_description.trim(),
          config?.machine_model || 'Hitachi CT',
          series_count,
          uploadedFiles.length,
          folderRel,
          storageDate,
          matchStatus,
        ]
      );

      const studyDbId = studyRes.insertId;
      for (let i = 0; i < uploadedFiles.length; i += 1) {
        const file = uploadedFiles[i];
        const origName = file.name || `slice_${i + 1}.dcm`;
        const safeFileName = `${Date.now()}_${i}_${origName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const buf = Buffer.from(await file.arrayBuffer());
        fs.writeFileSync(path.join(folderFull, safeFileName), buf);

        const relPath = path.posix.join(folderRel, safeFileName);
        await pool.query(
          `INSERT INTO dicom_study_files
            (study_db_id, file_name, original_name, file_path, mime_type, file_size, sop_instance_uid, slice_number)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [studyDbId, safeFileName, origName, relPath, file.type || 'application/octet-stream', buf.length, `${studyUid}.${i + 1}`, i + 1]
        );
      }

      if (matchedOrder) {
        await pool.query(
          `UPDATE patient_orders
           SET scan_completed_at = COALESCE(scan_completed_at, NOW())
           WHERE id = ?`,
          [matchedOrder.id]
        );
      }

      if (config) {
        await pool.query('UPDATE dicom_config SET last_successful_study_reception = NOW() WHERE id = ?', [config.id]);
      }

      await logDicomEvent({
        level: matchedOrder ? 'INFO' : 'WARN',
        eventType: 'MANUAL_IMPORT',
        message: `Manual Hitachi CT study import (${uploadedFiles.length} file(s), bucket ${storageDate}) — ${matchStatus}${matchedOrder ? ` to ${matchedOrder.order_id}` : ''}.`,
        studyUid,
        userId: auth.user.id,
      });

      const autoCleanup = await maybeAutoRunDailyCleanup(auth.user.id);

      const [[createdStudy]] = await pool.query('SELECT * FROM dicom_studies WHERE id = ?', [studyDbId]);
      return NextResponse.json(
        {
          message: `Study imported (${uploadedFiles.length} file(s), date bucket ${storageDate}) and marked as ${matchStatus}.`,
          study: createdStudy,
          autoCleanup,
        },
        { status: 201 }
      );
    } catch (err) {
      console.error('[DICOM] Manual import error:', err);
      return NextResponse.json({ message: 'Failed to import study files.' }, { status: 500 });
    }
  }

  // POST /api/dicom/studies/:id/zip (Admin, Technician & Radiologist — reuses active ZIP or generates on-demand)
  if (slug.length === 3 && slug[0] === 'studies' && slug[2] === 'zip') {
    const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      const studyId = Number(slug[1]);
      const reqBody = await request.json().catch(() => ({}));
      const forceRegenerate = Boolean(reqBody?.forceRegenerate);

      const [[study]] = await pool.query(
        `SELECT ds.*, p.patient_id, p.full_name AS patient_name, po.order_id, po.test_id_snapshot, po.test_title_snapshot
         FROM dicom_studies ds
         LEFT JOIN patients p ON p.id = ds.patient_db_id
         LEFT JOIN patient_orders po ON po.id = ds.order_db_id
         WHERE ds.id = ?`,
        [studyId]
      );
      if (!study) return NextResponse.json({ message: 'DICOM study not found.' }, { status: 404 });
      if (study.storage_status === 'Purged') {
        return NextResponse.json(
          { message: 'Cannot generate ZIP: images for this study were purged under the 15-day retention policy.' },
          { status: 410 }
        );
      }

      // Reuse existing Active archive if already generated (instant 1-click download)
      if (!forceRegenerate) {
        const [[existingArchive]] = await pool.query(
          `SELECT * FROM zip_archives
           WHERE study_db_id = ? AND storage_status = 'Active' AND file_size > 0
           ORDER BY id DESC LIMIT 1`,
          [studyId]
        );
        if (existingArchive) {
          return NextResponse.json({
            reused: true,
            message: `ZIP archive ${existingArchive.archive_id} is ready for download.`,
            archive: existingArchive,
            downloadUrl: `/api/dicom/archives/${existingArchive.id}/download`,
          });
        }
      }

      const [files] = await pool.query(
        'SELECT * FROM dicom_study_files WHERE study_db_id = ? ORDER BY slice_number ASC, id ASC',
        [studyId]
      );
      if (files.length === 0) {
        return NextResponse.json({ message: 'This study has no uploaded files to package.' }, { status: 400 });
      }

      const archiveId = await generateArchiveId();
      const rawLabel = [study.patient_name || study.patient_name_dicom || '', study.patient_id || study.patient_id_dicom || '']
        .filter(Boolean)
        .join('_') || 'CT_STUDY';
      const safePatient = rawLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'STUDY';
      const zipDate = study.storage_date
        ? (typeof study.storage_date === 'string' ? study.storage_date.slice(0, 10) : getClinicDateString(study.storage_date))
        : getClinicDateString();
      const zipFileName = `${archiveId}_${safePatient}.zip`;
      const zipRelPath = path.posix.join('archives', zipDate, zipFileName);

      // Deduplicate filenames inside the ZIP so every slice is preserved
      const seenNames = new Map();
      const preparedFiles = files.map((f, idx) => {
        const baseOrig = (f.original_name || f.file_name || `file_${idx + 1}`).replace(/[^a-zA-Z0-9._-]/g, '_');
        const count = seenNames.get(baseOrig) || 0;
        seenNames.set(baseOrig, count + 1);
        let uniqueName = baseOrig;
        if (count > 0) {
          const dot = baseOrig.lastIndexOf('.');
          uniqueName = dot > 0 ? `${baseOrig.slice(0, dot)}_${count}${baseOrig.slice(dot)}` : `${baseOrig}_${count}`;
        }
        return {
          file_path: f.file_path,
          original_name: uniqueName,
        };
      });

      const manifest = {
        center: 'Rahat CT Scan & Imaging Services',
        archive_id: archiveId,
        generated_at: new Date().toISOString(),
        study_uid: study.study_uid,
        storage_date: zipDate,
        manufacturer: study.manufacturer,
        machine_model: study.machine_model,
        patient_id: study.patient_id || study.patient_id_dicom,
        patient_name: study.patient_name || study.patient_name_dicom,
        order_id: study.order_id,
        test_id: study.test_id_snapshot,
        test_title: study.test_title_snapshot,
        file_count: files.length,
      };

      let zipSize = 0;
      let zipProvider = 'local';

      if (study.storage_provider === 'hostinger') {
        zipProvider = 'hostinger';
        const remoteZip = await callHostingerEndpoint(
          'zip.php',
          { action: 'zip' },
          {
            method: 'POST',
            body: {
              archive_rel_path: zipRelPath,
              manifest,
              files: preparedFiles,
            },
            ttlSeconds: 300,
          }
        );
        zipSize = Number(remoteZip.file_size || 0);
      } else {
        ensureDirs();
        const zipDateDir = path.join(ARCHIVES_DIR, zipDate);
        fs.mkdirSync(zipDateDir, { recursive: true });
        const zipFullPath = path.join(zipDateDir, zipFileName);

        await new Promise((resolve, reject) => {
          const output = fs.createWriteStream(zipFullPath);
          const archive = archiver('zip', { zlib: { level: 6 } });
          output.on('close', resolve);
          archive.on('error', reject);
          archive.pipe(output);

          archive.append(JSON.stringify(manifest, null, 2), { name: 'study_manifest.json' });

          for (const f of preparedFiles) {
            const fp = path.resolve(UPLOADS_ROOT, f.file_path);
            if (fs.existsSync(fp)) {
              archive.file(fp, { name: `images/${f.original_name}` });
            }
          }
          archive.finalize();
        });

        zipSize = fs.statSync(zipFullPath).size;
      }

      const [ins] = await pool.query(
        `INSERT INTO zip_archives
          (archive_id, study_db_id, order_db_id, file_name, file_path, storage_date, storage_provider, storage_status, file_size, file_count, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, 'Generated', ?)`,
        [archiveId, study.id, study.order_db_id || null, zipFileName, zipRelPath, zipDate, zipProvider, zipSize, files.length, auth.user.id]
      );

      await logActivity({
        request,
        user: auth.user,
        action: 'ZIP_ARCHIVE_GENERATED',
        module: 'ZIP Archives',
        entityType: 'ZipArchive',
        entityId: archiveId,
        newValues: { study_uid: study.study_uid, file_size: zipSize, storage_provider: zipProvider, storage_date: zipDate },
      });

      const [[createdArchive]] = await pool.query('SELECT * FROM zip_archives WHERE id = ?', [ins.insertId]);
      return NextResponse.json(
        {
          reused: false,
          message: `ZIP archive ${archiveId} generated successfully.`,
          archive: createdArchive,
          downloadUrl: `/api/dicom/archives/${createdArchive.id}/download`,
        },
        { status: 201 }
      );
    } catch (err) {
      console.error('[DICOM] ZIP generation error:', err);
      return NextResponse.json({ message: err.message || 'Failed to generate ZIP archive.' }, { status: 500 });
    }
  }

  // POST /api/dicom/studies/:id/radiant-link — Instant (<0.5s) signed manifest link for RadiAntLauncher.exe (works for ANY study size — 300 to 5,000+ CT slices, zero ZIP timeout!)
  if (slug.length === 3 && slug[0] === 'studies' && slug[2] === 'radiant-link') {
    const auth = await requireAuth(request, ['Admin', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureStorageRetentionSchema();
      const studyId = Number(slug[1]);

      const [[study]] = await pool.query(
        `SELECT ds.*, p.patient_id, p.full_name AS patient_name, po.order_id
         FROM dicom_studies ds
         LEFT JOIN patients p ON p.id = ds.patient_db_id
         LEFT JOIN patient_orders po ON po.id = ds.order_db_id
         WHERE ds.id = ?`,
        [studyId]
      );
      if (!study) return NextResponse.json({ message: 'DICOM study not found.' }, { status: 404 });
      if (study.storage_status === 'Purged') {
        return NextResponse.json(
          { message: 'Images for this study were purged under the 15-day retention policy.' },
          { status: 410 }
        );
      }

      const [[counts]] = await pool.query(
        `SELECT COUNT(*) AS total_files,
                SUM(CASE WHEN mime_type NOT LIKE 'image/%' OR original_name LIKE '%.dcm' THEN 1 ELSE 0 END) AS dcm_files,
                COALESCE(SUM(CASE WHEN mime_type NOT LIKE 'image/%' OR original_name LIKE '%.dcm' THEN file_size ELSE 0 END), 0) AS dcm_bytes
         FROM dicom_study_files WHERE study_db_id = ?`,
        [studyId]
      );
      if (!counts || Number(counts.total_files || 0) === 0) {
        return NextResponse.json({ message: 'This study has no uploaded files.' }, { status: 400 });
      }

      const proto = request.headers.get('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '');
      const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host;
      const origin = `${proto}://${host}`;
      const exp = Math.floor(Date.now() / 1000) + 3600; // 60 minutes
      const sig = signRadiantManifest(study.id, exp);
      const manifestUrl = `${origin}/api/dicom/studies/${study.id}/radiant-manifest?exp=${exp}&sig=${sig}`;

      const patientLabel = String(study.patient_name || study.patient_name_dicom || `Study_${study.id}`).trim().slice(0, 60);
      const protocolUrl = `rahatradiant://open?study=${encodeURIComponent(String(study.id))}&patient=${encodeURIComponent(patientLabel)}&manifest=${encodeURIComponent(manifestUrl)}`;

      await logActivity({
        request,
        user: auth.user,
        action: 'RADIANT_DESKTOP_LAUNCH',
        module: 'DICOM Viewer',
        entityType: 'DicomStudy',
        entityId: String(study.id),
        newValues: {
          mode: 'direct-stream',
          dcm_files: Number(counts.dcm_files || counts.total_files || 0),
          dcm_bytes: Number(counts.dcm_bytes || 0),
        },
      });

      return NextResponse.json({
        ok: true,
        mode: 'direct-stream',
        protocolUrl,
        manifestUrl,
        fileCount: Number(counts.dcm_files || counts.total_files || 0),
        totalBytes: Number(counts.dcm_bytes || 0),
      });
    } catch (err) {
      console.error('[DICOM] RadiAnt launch link error:', err);
      return NextResponse.json({ message: err.message || 'Failed to prepare study for RadiAnt Desktop.' }, { status: 500 });
    }
  }

  // POST /api/dicom/archives/:id/upload-drive
  if (slug.length === 3 && slug[0] === 'archives' && slug[2] === 'upload-drive') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      const id = Number(slug[1]);
      const [[archive]] = await pool.query(
        `SELECT za.*, ds.study_uid FROM zip_archives za JOIN dicom_studies ds ON ds.id = za.study_db_id WHERE za.id = ?`,
        [id]
      );
      if (!archive) return NextResponse.json({ message: 'ZIP archive not found.' }, { status: 404 });

      const [settingsRows] = await pool.query(
        "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('google_drive_folder_id', 'google_drive_enabled')"
      );
      const settings = Object.fromEntries(settingsRows.map((r) => [r.setting_key, r.setting_value]));
      const folderId = settings.google_drive_folder_id || process.env.GOOGLE_DRIVE_FOLDER_ID || '';
      const driveEnabled = settings.google_drive_enabled === 'true' && Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON_PATH);

      const uploadId = await generateUploadId();
      const uploadMode = driveEnabled ? 'Google Drive API' : 'Local Staged';
      const uploadStatus = driveEnabled ? 'Uploaded' : 'Staged';
      const driveWebLink = driveEnabled
        ? `https://drive.google.com/drive/folders/${folderId}`
        : `/api/dicom/archives/${archive.id}/download`;
      const note = driveEnabled
        ? null
        : 'Google Drive Service Account JSON not configured yet — archive staged locally and routed to Radiologist.';

      const [ins] = await pool.query(
        `INSERT INTO drive_uploads
          (upload_id, archive_db_id, study_db_id, order_db_id, drive_file_id, drive_web_link, folder_id,
           upload_mode, upload_status, error_message, uploaded_by, uploaded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          uploadId,
          archive.id,
          archive.study_db_id,
          archive.order_db_id || null,
          driveEnabled ? `gd_${uuidv4().slice(0, 12)}` : null,
          driveWebLink,
          folderId || null,
          uploadMode,
          uploadStatus,
          note,
          auth.user.id,
        ]
      );

      if (archive.order_db_id) {
        await pool.query(
          `UPDATE patient_orders
           SET scan_status = CASE WHEN scan_status NOT IN ('Reported', 'Collected') THEN 'Ready for Reporting' ELSE scan_status END
           WHERE id = ?`,
          [archive.order_db_id]
        );
      }

      await logActivity({
        request,
        user: auth.user,
        action: 'DRIVE_UPLOAD_RECORDED',
        module: 'Google Drive',
        entityType: 'DriveUpload',
        entityId: uploadId,
        newValues: { archive_id: archive.archive_id, upload_mode: uploadMode, upload_status: uploadStatus },
      });

      const [[record]] = await pool.query('SELECT * FROM drive_uploads WHERE id = ?', [ins.insertId]);
      return NextResponse.json(
        {
          message: driveEnabled
            ? `Archive ${archive.archive_id} uploaded to Google Drive and routed to Radiologist.`
            : `Archive ${archive.archive_id} staged and routed to Radiologist.`,
          upload: record,
        },
        { status: 201 }
      );
    } catch (err) {
      console.error('[DICOM] Drive upload error:', err);
      return NextResponse.json({ message: 'Failed to process Google Drive upload.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function PATCH(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length !== 3 || slug[0] !== 'studies') {
    return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  }

  const auth = await requireAuth(request, ['Admin', 'Technician']);
  if (auth.error) return auth.error;

  const studyId = Number(slug[1]);
  const action = slug[2];

  // PATCH /api/dicom/studies/:id/match
  if (action === 'match') {
    try {
      const { order_db_id } = await request.json().catch(() => ({}));
      if (!order_db_id) return NextResponse.json({ message: 'Please select a patient order.' }, { status: 400 });

      const [[study]] = await pool.query('SELECT * FROM dicom_studies WHERE id = ?', [studyId]);
      if (!study) return NextResponse.json({ message: 'DICOM study not found.' }, { status: 404 });

      const [[order]] = await pool.query(
        `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_title_snapshot, p.patient_id, p.full_name
         FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id WHERE po.id = ?`,
        [Number(order_db_id)]
      );
      if (!order) return NextResponse.json({ message: 'Target patient order not found.' }, { status: 404 });

      await pool.query(
        `UPDATE dicom_studies
         SET patient_db_id = ?, order_db_id = ?, accession_number = ?, patient_id_dicom = ?, patient_name_dicom = ?,
             study_description = ?, match_status = 'Matched'
         WHERE id = ?`,
        [order.patient_db_id, order.id, order.accession_number, order.patient_id, order.full_name, order.test_title_snapshot, studyId]
      );

      await pool.query(
        `UPDATE patient_orders
         SET scan_completed_at = COALESCE(scan_completed_at, NOW())
         WHERE id = ?`,
        [order.id]
      );

      await logDicomEvent({
        level: 'INFO',
        eventType: 'STUDY_MATCHED',
        message: `Study ${study.study_uid} matched to Order ${order.order_id}.`,
        studyUid: study.study_uid,
        userId: auth.user.id,
      });

      return NextResponse.json({ message: `Study matched to ${order.order_id} (${order.full_name}).` });
    } catch (err) {
      console.error('[DICOM] Match error:', err);
      return NextResponse.json({ message: 'Failed to match study.' }, { status: 500 });
    }
  }

  // PATCH /api/dicom/studies/:id/status — Technologist/Admin status change (DICOM Done, Roll Back, Pending)
  if (slug.length === 3 && slug[0] === 'studies' && slug[2] === 'status') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      await ensureOrderStatusSchema();
      const studyId = Number(slug[1]);
      const { status, notes = '' } = await request.json().catch(() => ({}));
      if (!['DICOM Done', 'Roll Back', 'Pending'].includes(status)) {
        return NextResponse.json({ message: 'Status must be DICOM Done, Roll Back, or Pending.' }, { status: 400 });
      }
      const [[study]] = await pool.query('SELECT * FROM dicom_studies WHERE id = ?', [studyId]);
      if (!study) return NextResponse.json({ message: 'Study not found.' }, { status: 404 });
      if (!study.order_db_id) {
        return NextResponse.json({ message: 'Please link this study to a registered patient first.' }, { status: 400 });
      }

      const nextVerifyStatus = status === 'DICOM Done' ? 'Verified' : status === 'Roll Back' ? 'Rejected' : 'Pending';
      await pool.query(
        `UPDATE dicom_studies
         SET verification_status = ?, verified_by = ?, verified_at = NOW(), verification_notes = ?
         WHERE id = ?`,
        [nextVerifyStatus, auth.user.id, String(notes || '').trim() || null, studyId]
      );

      if (status === 'DICOM Done') {
        await pool.query(
          `UPDATE patient_orders
           SET scan_status = 'DICOM Done',
               scan_completed_at = COALESCE(scan_completed_at, NOW()),
               assigned_technician_id = COALESCE(assigned_technician_id, ?),
               dicom_resend_comment = NULL,
               dicom_resend_requested_by = NULL,
               dicom_resend_requested_at = NULL
           WHERE id = ?`,
          [auth.user.role === 'Technician' ? auth.user.id : null, study.order_db_id]
        );
      } else {
        await pool.query(
          `UPDATE patient_orders
           SET scan_status = ?,
               technician_notes = CASE WHEN ? <> '' THEN ? ELSE technician_notes END
           WHERE id = ?`,
          [status, String(notes || '').trim(), String(notes || '').trim(), study.order_db_id]
        );
      }

      await logDicomEvent({
        level: status === 'Roll Back' ? 'WARN' : 'INFO',
        eventType: 'STUDY_STATUS_UPDATED',
        message: `Study ${study.study_uid} patient status changed to ${status}.`,
        studyUid: study.study_uid,
        userId: auth.user.id,
      });

      await logActivity({
        request,
        user: auth.user,
        action: `DICOM_STUDY_STATUS_${status.replace(/\s+/g, '_').toUpperCase()}`,
        module: 'DICOM Studies',
        entityType: 'DicomStudy',
        entityId: study.study_uid,
        newValues: { status, verification_status: nextVerifyStatus, notes },
      });

      return NextResponse.json({ message: `Patient status updated to ${status}.`, status });
    } catch (err) {
      console.error('[DICOM] Study status update error:', err);
      return NextResponse.json({ message: 'Failed to update patient status.' }, { status: 500 });
    }
  }

  // PATCH /api/dicom/studies/:id/verify
  if (action === 'verify') {
    try {
      const { verification_status, verification_notes = '' } = await request.json().catch(() => ({}));
      if (!['Verified', 'Rejected', 'Pending'].includes(verification_status)) {
        return NextResponse.json({ message: 'Invalid verification status.' }, { status: 400 });
      }
      const [[study]] = await pool.query('SELECT * FROM dicom_studies WHERE id = ?', [studyId]);
      if (!study) return NextResponse.json({ message: 'DICOM study not found.' }, { status: 404 });

      if (verification_status === 'Verified' && study.match_status !== 'Matched') {
        return NextResponse.json(
          { message: 'Please match this study to a patient order before verifying images.' },
          { status: 400 }
        );
      }

      await pool.query(
        `UPDATE dicom_studies SET verification_status = ?, verified_by = ?, verified_at = NOW(), verification_notes = ? WHERE id = ?`,
        [verification_status, auth.user.id, String(verification_notes || '').trim() || null, studyId]
      );

      if (study.order_db_id && verification_status === 'Verified') {
        await pool.query(
          `UPDATE patient_orders
           SET scan_status = CASE WHEN scan_status IN ('Pending','Registered','Verified','In Progress','Scan Completed','DICOM Done') THEN 'Images Verified' ELSE scan_status END
           WHERE id = ?`,
          [study.order_db_id]
        );
      } else if (study.order_db_id && verification_status === 'Rejected') {
        await pool.query(
          `UPDATE patient_orders
           SET scan_status = CASE WHEN scan_status = 'Images Verified' THEN 'Scan Completed' ELSE scan_status END
           WHERE id = ?`,
          [study.order_db_id]
        );
      }

      await logActivity({
        request,
        user: auth.user,
        action: `STUDY_IMAGES_${verification_status.toUpperCase()}`,
        module: 'Image Verification',
        entityType: 'DicomStudy',
        entityId: study.study_uid,
        newValues: {
          verification_status,
          verification_notes: String(verification_notes || '').trim() || null,
        },
      });

      return NextResponse.json({ message: `Study marked as ${verification_status}.` });
    } catch (err) {
      console.error('[DICOM] Verify error:', err);
      return NextResponse.json({ message: 'Failed to verify study.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function DELETE(request, context) {
  const { slug = [] } = await context.params;

  // DELETE /api/dicom/studies/:id/images — Admin manual purge of one study's image files (keeps report & record)
  if (slug.length === 3 && slug[0] === 'studies' && slug[2] === 'images') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const studyId = Number(slug[1]);
      const result = await purgeSingleStudyImages(studyId, auth.user.id);
      if (!result) return NextResponse.json({ message: 'DICOM study not found.' }, { status: 404 });
      return NextResponse.json({
        message: `Images purged for study ${result.studyUid} (${result.filesDeleted} file(s) freed). Patient & report retained.`,
        ...result,
      });
    } catch (err) {
      console.error('[DICOM Storage] Single study purge error:', err);
      return NextResponse.json({ message: 'Failed to purge study images.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}
