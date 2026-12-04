import pool from '@/lib/database/pool';

let retentionMigrationPromise = null;

async function columnExists(tableName, colName) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [colName]);
  return rows.length > 0;
}

/**
 * Ensures 15-day sliding-window storage retention & Hostinger storage columns exist
 * on dicom_config, dicom_studies, and zip_archives (idempotent, runs once per process).
 */
export async function ensureStorageRetentionSchema() {
  if (!retentionMigrationPromise) {
    retentionMigrationPromise = (async () => {
      try {
        // 1. dicom_config retention policy columns
        if (!(await columnExists('dicom_config', 'retention_days'))) {
          await pool.query(
            `ALTER TABLE \`dicom_config\`
             ADD COLUMN \`retention_days\` INT UNSIGNED NOT NULL DEFAULT 15 AFTER \`conformance_notes\`,
             ADD COLUMN \`max_storage_gb\` DECIMAL(6,2) NOT NULL DEFAULT 40.00 AFTER \`retention_days\`,
             ADD COLUMN \`auto_cleanup_enabled\` TINYINT(1) NOT NULL DEFAULT 1 AFTER \`max_storage_gb\`,
             ADD COLUMN \`last_cleanup_date\` DATE NULL DEFAULT NULL AFTER \`auto_cleanup_enabled\`,
             ADD COLUMN \`last_cleanup_at\` DATETIME NULL DEFAULT NULL AFTER \`last_cleanup_date\`,
             ADD COLUMN \`last_cleanup_summary\` VARCHAR(500) NULL DEFAULT NULL AFTER \`last_cleanup_at\``
          );
        }

        // 2. dicom_studies date-partition & storage status columns
        if (!(await columnExists('dicom_studies', 'storage_date'))) {
          await pool.query(
            `ALTER TABLE \`dicom_studies\`
             ADD COLUMN \`storage_date\` DATE NULL AFTER \`storage_path\`,
             ADD COLUMN \`storage_provider\` ENUM('local', 'hostinger') NOT NULL DEFAULT 'local' AFTER \`storage_date\`,
             ADD COLUMN \`storage_status\` ENUM('Active', 'Purged') NOT NULL DEFAULT 'Active' AFTER \`storage_provider\`,
             ADD COLUMN \`purged_at\` DATETIME NULL DEFAULT NULL AFTER \`storage_status\`,
             ADD KEY \`idx_dicom_storage_date_status\` (\`storage_date\`, \`storage_status\`)`
          );
          await pool.query(
            `UPDATE \`dicom_studies\`
             SET \`storage_date\` = DATE(\`received_at\`)
             WHERE \`storage_date\` IS NULL`
          );
        }

        // 3. zip_archives date-partition & storage status columns
        if (!(await columnExists('zip_archives', 'storage_date'))) {
          await pool.query(
            `ALTER TABLE \`zip_archives\`
             ADD COLUMN \`storage_date\` DATE NULL AFTER \`file_path\`,
             ADD COLUMN \`storage_provider\` ENUM('local', 'hostinger') NOT NULL DEFAULT 'local' AFTER \`storage_date\`,
             ADD COLUMN \`storage_status\` ENUM('Active', 'Purged') NOT NULL DEFAULT 'Active' AFTER \`storage_provider\`,
             ADD COLUMN \`purged_at\` DATETIME NULL DEFAULT NULL AFTER \`storage_status\`,
             ADD KEY \`idx_zip_storage_date_status\` (\`storage_date\`, \`storage_status\`)`
          );
          await pool.query(
            `UPDATE \`zip_archives\`
             SET \`storage_date\` = DATE(\`created_at\`)
             WHERE \`storage_date\` IS NULL`
          );
        }
      } catch (err) {
        retentionMigrationPromise = null;
        console.error('[StorageRetentionSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return retentionMigrationPromise;
}
