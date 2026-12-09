import pool from '@/lib/database/pool';

let templatesMigrationPromise = null;

/**
 * Ensures the `report_templates` table exists for Radiologist custom saved CT report templates.
 */
export function ensureReportTemplatesSchema() {
  if (!templatesMigrationPromise) {
    templatesMigrationPromise = (async () => {
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS \`report_templates\` (
            \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            \`title\` VARCHAR(160) NOT NULL,
            \`category\` VARCHAR(80) NOT NULL DEFAULT 'General CT',
            \`technique\` TEXT NULL,
            \`findings_html\` MEDIUMTEXT NOT NULL,
            \`impression_html\` TEXT NULL,
            \`recommendations_html\` TEXT NULL,
            \`is_shared\` TINYINT(1) NOT NULL DEFAULT 1,
            \`created_by\` INT UNSIGNED NULL,
            \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            KEY \`idx_report_templates_cat\` (\`category\`, \`title\`),
            KEY \`idx_report_templates_creator\` (\`created_by\`)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      } catch (err) {
        templatesMigrationPromise = null;
        console.error('[ReportTemplatesSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return templatesMigrationPromise;
}
