import pool from '@/lib/database/pool';

let guardianMigrationPromise = null;

/**
 * Safely ensures existing databases have `guardian_relation` (S/O, D/O, W/O, C/O)
 * and `guardian_name` columns on the `patients` table without affecting existing data.
 */
export function ensurePatientGuardianSchema() {
  if (!guardianMigrationPromise) {
    guardianMigrationPromise = (async () => {
      try {
        const [relCol] = await pool.query("SHOW COLUMNS FROM `patients` LIKE 'guardian_relation'");
        if (!relCol[0]) {
          await pool.query(
            "ALTER TABLE `patients` ADD COLUMN `guardian_relation` VARCHAR(16) NULL AFTER `full_name`"
          );
        }

        const [nameCol] = await pool.query("SHOW COLUMNS FROM `patients` LIKE 'guardian_name'");
        if (!nameCol[0]) {
          await pool.query(
            "ALTER TABLE `patients` ADD COLUMN `guardian_name` VARCHAR(150) NULL AFTER `guardian_relation`"
          );
        }
      } catch (err) {
        guardianMigrationPromise = null;
        console.error('[PatientGuardianSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return guardianMigrationPromise;
}

/**
 * Formats guardian relation + name cleanly, e.g. "S/O MUHAMMAD ASGHAR".
 */
export function formatGuardianDisplay(relation, name, { uppercase = false } = {}) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return '';
  const cleanRel = String(relation || '').trim();
  const formattedName = uppercase ? cleanName.toUpperCase() : cleanName;
  return cleanRel ? `${cleanRel} ${formattedName}` : formattedName;
}
