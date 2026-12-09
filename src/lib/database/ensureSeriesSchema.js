import pool from '@/lib/database/pool';

let seriesMigrationPromise = null;

async function columnExists(tableName, colName) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [colName]);
  return rows.length > 0;
}

/**
 * Ensures series metadata columns (series_uid, series_number, series_description) exist on
 * dicom_study_files so multi-series CT studies can be grouped into clean Series Tabs in the viewer.
 */
export async function ensureSeriesSchema() {
  if (!seriesMigrationPromise) {
    seriesMigrationPromise = (async () => {
      try {
        if (!(await columnExists('dicom_study_files', 'series_uid'))) {
          await pool.query(
            `ALTER TABLE \`dicom_study_files\`
             ADD COLUMN \`series_uid\` VARCHAR(128) NULL DEFAULT NULL AFTER \`sop_instance_uid\`,
             ADD COLUMN \`series_number\` INT UNSIGNED NULL DEFAULT NULL AFTER \`series_uid\`,
             ADD COLUMN \`series_description\` VARCHAR(150) NULL DEFAULT NULL AFTER \`series_number\`,
             ADD KEY \`idx_dicom_files_series\` (\`study_db_id\`, \`series_number\`, \`slice_number\`)`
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
