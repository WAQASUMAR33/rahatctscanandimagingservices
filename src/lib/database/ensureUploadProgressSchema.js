import pool from '@/lib/database/pool';

let uploadProgressPromise = null;

/**
 * Safely ensures the `dicom_upload_jobs` table exists to track live CT slice upload progress
 * from the Clinic Orthanc Auto-Bridge and browser uploads to cloud storage.
 */
export function ensureUploadProgressSchema() {
  if (!uploadProgressPromise) {
    uploadProgressPromise = (async () => {
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS \`dicom_upload_jobs\` (
            \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            \`study_uid\` VARCHAR(128) NOT NULL,
            \`orthanc_study_id\` VARCHAR(128) NULL,
            \`patient_name_dicom\` VARCHAR(150) NULL,
            \`patient_id_dicom\` VARCHAR(64) NULL,
            \`accession_number\` VARCHAR(64) NULL,
            \`study_description\` VARCHAR(255) NULL,
            \`modality\` VARCHAR(20) NOT NULL DEFAULT 'CT',
            \`source_type\` VARCHAR(40) NOT NULL DEFAULT 'Orthanc DICOM',
            \`total_slices\` INT UNSIGNED NOT NULL DEFAULT 0,
            \`total_files\` INT UNSIGNED NOT NULL DEFAULT 0,
            \`uploaded_files\` INT UNSIGNED NOT NULL DEFAULT 0,
            \`uploaded_bytes\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
            \`status\` ENUM('Uploading', 'Registering', 'Completed', 'Failed') NOT NULL DEFAULT 'Uploading',
            \`error_message\` TEXT NULL,
            \`started_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            UNIQUE KEY \`uq_upload_jobs_study_uid\` (\`study_uid\`),
            KEY \`idx_upload_jobs_status\` (\`status\`, \`updated_at\`)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      } catch (err) {
        uploadProgressPromise = null;
        console.error('[UploadProgressSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return uploadProgressPromise;
}

export async function upsertUploadJobProgress(payload = {}) {
  await ensureUploadProgressSchema();
  const studyUid = String(payload.study_uid || '').trim().slice(0, 128);
  if (!studyUid) return null;

  const allowedStatuses = ['Uploading', 'Registering', 'Completed', 'Failed'];
  const status = allowedStatuses.includes(payload.status) ? payload.status : 'Uploading';
  const totalSlices = Math.max(0, Number(payload.total_slices || 0));
  const totalFiles = Math.max(0, Number(payload.total_files || 0));
  const uploadedFiles = Math.max(0, Number(payload.uploaded_files || 0));
  const uploadedBytes = Math.max(0, Number(payload.uploaded_bytes || 0));

  await pool.query(
    `INSERT INTO dicom_upload_jobs
      (study_uid, orthanc_study_id, patient_name_dicom, patient_id_dicom, accession_number,
       study_description, modality, source_type, total_slices, total_files, uploaded_files,
       uploaded_bytes, status, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       orthanc_study_id = COALESCE(VALUES(orthanc_study_id), orthanc_study_id),
       patient_name_dicom = COALESCE(VALUES(patient_name_dicom), patient_name_dicom),
       patient_id_dicom = COALESCE(VALUES(patient_id_dicom), patient_id_dicom),
       accession_number = COALESCE(VALUES(accession_number), accession_number),
       study_description = COALESCE(VALUES(study_description), study_description),
       total_slices = GREATEST(VALUES(total_slices), total_slices),
       total_files = GREATEST(VALUES(total_files), total_files),
       uploaded_files = VALUES(uploaded_files),
       uploaded_bytes = VALUES(uploaded_bytes),
       status = VALUES(status),
       error_message = VALUES(error_message),
       updated_at = CURRENT_TIMESTAMP`,
    [
      studyUid,
      String(payload.orthanc_study_id || '').trim().slice(0, 128) || null,
      String(payload.patient_name_dicom || '').replace(/\^+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || null,
      String(payload.patient_id_dicom || '').trim().slice(0, 64) || null,
      String(payload.accession_number || '').trim().slice(0, 64) || null,
      String(payload.study_description || 'Hitachi CT Scan Study').trim().slice(0, 255),
      String(payload.modality || 'CT').trim().slice(0, 20),
      String(payload.source_type || 'Orthanc DICOM').trim().slice(0, 40),
      totalSlices,
      totalFiles,
      uploadedFiles,
      uploadedBytes,
      status,
      payload.error_message ? String(payload.error_message).slice(0, 1000) : null,
    ]
  );

  return { study_uid: studyUid, status, uploaded_files: uploadedFiles, total_files: totalFiles };
}

export async function markUploadJobCompleted(studyUid, totalFiles = 0) {
  if (!studyUid) return;
  await ensureUploadProgressSchema();
  await pool.query(
    `UPDATE dicom_upload_jobs
     SET status = 'Completed',
         uploaded_files = GREATEST(uploaded_files, ?),
         total_files = GREATEST(total_files, ?),
         error_message = NULL,
         updated_at = CURRENT_TIMESTAMP
     WHERE study_uid = ?`,
    [Number(totalFiles || 0), Number(totalFiles || 0), String(studyUid).trim()]
  );
}

export async function fetchActiveUploadJobs() {
  await ensureUploadProgressSchema();
  const [rows] = await pool.query(
    `SELECT *
     FROM dicom_upload_jobs
     WHERE (status IN ('Uploading', 'Registering') AND updated_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE))
        OR (status = 'Failed' AND updated_at >= DATE_SUB(NOW(), INTERVAL 5 MINUTE))
     ORDER BY FIELD(status, 'Uploading', 'Registering', 'Failed'), updated_at DESC
     LIMIT 20`
  );
  return rows;
}
