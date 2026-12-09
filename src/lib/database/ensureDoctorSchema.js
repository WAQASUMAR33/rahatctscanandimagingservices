import pool from '@/lib/database/pool';

let migrationPromise = null;

/**
 * Safely ensures existing MySQL databases have the Doctor role enum,
 * referred_doctors table, and patients.referred_doctor_id column
 * without losing any existing records. Runs once per server lifecycle.
 */
export function ensureDoctorSchema() {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      try {
        // 1. Ensure 'Doctor' is in users.role ENUM
        const [roleCol] = await pool.query("SHOW COLUMNS FROM `users` LIKE 'role'");
        if (roleCol[0] && !String(roleCol[0].Type).includes("'Doctor'")) {
          await pool.query(
            "ALTER TABLE `users` MODIFY COLUMN `role` ENUM('Admin', 'Receptionist', 'Technician', 'Radiologist', 'Doctor') NOT NULL"
          );
        }

        // 2. Ensure referred_doctors table exists
        await pool.query(`
          CREATE TABLE IF NOT EXISTS \`referred_doctors\` (
            \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            \`doctor_id\` VARCHAR(32) NOT NULL,
            \`user_db_id\` INT UNSIGNED NULL,
            \`full_name\` VARCHAR(150) NOT NULL,
            \`specialization\` VARCHAR(150) NULL,
            \`qualification\` VARCHAR(150) NULL,
            \`clinic_or_hospital\` VARCHAR(200) NULL,
            \`phone\` VARCHAR(30) NOT NULL,
            \`email\` VARCHAR(150) NULL,
            \`address\` VARCHAR(255) NULL,
            \`status\` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
            \`notes\` TEXT NULL,
            \`created_by\` INT UNSIGNED NULL,
            \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            UNIQUE KEY \`uq_referred_doctors_doctor_id\` (\`doctor_id\`),
            UNIQUE KEY \`uq_referred_doctors_user\` (\`user_db_id\`),
            KEY \`idx_referred_doctors_status\` (\`status\`),
            KEY \`idx_referred_doctors_name\` (\`full_name\`),
            CONSTRAINT \`fk_ref_doc_user\` FOREIGN KEY (\`user_db_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL,
            CONSTRAINT \`fk_ref_doc_created_by\` FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);

        // 3. Ensure patients.referred_doctor_id column exists
        const [patCol] = await pool.query("SHOW COLUMNS FROM `patients` LIKE 'referred_doctor_id'");
        if (patCol.length === 0) {
          await pool.query(
            'ALTER TABLE `patients` ADD COLUMN `referred_doctor_id` INT UNSIGNED NULL AFTER `referred_by`, ADD KEY `idx_patients_referred_doctor` (`referred_doctor_id`), ADD CONSTRAINT `fk_patients_referred_doctor` FOREIGN KEY (`referred_doctor_id`) REFERENCES `referred_doctors`(`id`) ON DELETE SET NULL'
          );
        }
      } catch (err) {
        migrationPromise = null;
        console.error('[DoctorSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return migrationPromise;
}

/**
 * Resolves the referred_doctors profile linked to a logged-in Doctor user.
 */
export async function getDoctorProfileForUser(user) {
  await ensureDoctorSchema();
  const [[byUser]] = await pool.query(
    'SELECT * FROM referred_doctors WHERE user_db_id = ? LIMIT 1',
    [user.id]
  );
  if (byUser) return byUser;

  // Fallback match by email or full name if admin created the Doctor user separately
  const [[byMatch]] = await pool.query(
    'SELECT * FROM referred_doctors WHERE (email IS NOT NULL AND LOWER(email) = LOWER(?)) OR LOWER(TRIM(full_name)) = LOWER(TRIM(?)) LIMIT 1',
    [user.email || '', user.full_name || '']
  );
  return byMatch || null;
}

/**
 * Builds the SQL WHERE snippet & params scoping a `patients p` query strictly
 * to the logged-in Doctor's own referred patients.
 */
export function buildDoctorPatientScope(doctorProfile, user) {
  if (doctorProfile) {
    return {
      clause: "(p.referred_doctor_id = ? OR LOWER(TRIM(COALESCE(p.referred_by, ''))) = LOWER(TRIM(?)))",
      params: [doctorProfile.id, doctorProfile.full_name],
    };
  }
  return {
    clause: "LOWER(TRIM(COALESCE(p.referred_by, ''))) = LOWER(TRIM(?))",
    params: [user.full_name || ''],
  };
}
