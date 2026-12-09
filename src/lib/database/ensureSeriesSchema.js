import pool from '@/lib/database/pool';

let seriesMigrationPromise = null;

async function columnExists(tableName, colName) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [colName]);
  return rows.length > 0;
}

async function indexExists(tableName, indexName) {
  const [rows] = await pool.query(`SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`, [indexName]);
  return rows.length > 0;
}

/**
 * Ensures series metadata columns (series_uid, series_number, series_description) exist on
 * dicom_study_files using separate TiDB-compatible DDL statements (TiDB does not allow
 * adding a column and indexing that newly-added column in the same ALTER TABLE statement).
 */
export async function ensureSeriesSchema() {
  if (!seriesMigrationPromise) {
    seriesMigrationPromise = (async () => {
      try {
        if (!(await columnExists('dicom_study_files', 'series_uid'))) {
          await pool.query(
            `ALTER TABLE \`dicom_study_files\` ADD COLUMN \`series_uid\` VARCHAR(128) NULL DEFAULT NULL`
          );
        }
        if (!(await columnExists('dicom_study_files', 'series_number'))) {
          await pool.query(
            `ALTER TABLE \`dicom_study_files\` ADD COLUMN \`series_number\` INT UNSIGNED NULL DEFAULT NULL`
          );
        }
        if (!(await columnExists('dicom_study_files', 'series_description'))) {
          await pool.query(
            `ALTER TABLE \`dicom_study_files\` ADD COLUMN \`series_description\` VARCHAR(150) NULL DEFAULT NULL`
          );
        }
        if (!(await indexExists('dicom_study_files', 'idx_dicom_files_series'))) {
          await pool.query(
            `ALTER TABLE \`dicom_study_files\` ADD INDEX \`idx_dicom_files_series\` (\`study_db_id\`, \`series_number\`, \`slice_number\`)`
          );
        }
      } catch (err) {
        seriesMigrationPromise = null;
        console.error('[SeriesSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return seriesMigrationPromise;
}
