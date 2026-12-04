import pool from '@/lib/database/pool';

let multiTestMigrationPromise = null;

/**
 * Safely ensures existing MySQL databases have the patient_order_tests table
 * and widened snapshot columns on patient_orders to store multi-test registrations
 * cleanly without losing any existing records.
 */
export function ensureMultiTestSchema() {
  if (!multiTestMigrationPromise) {
    multiTestMigrationPromise = (async () => {
      try {
        // 1. Ensure patient_order_tests table exists
        await pool.query(`
          CREATE TABLE IF NOT EXISTS \`patient_order_tests\` (
            \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            \`order_db_id\` INT UNSIGNED NOT NULL,
            \`test_db_id\` INT UNSIGNED NOT NULL,
            \`test_id_snapshot\` VARCHAR(32) NOT NULL,
            \`test_title_snapshot\` VARCHAR(200) NOT NULL,
            \`test_fee_snapshot\` DECIMAL(10, 2) NOT NULL,
            \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            KEY \`idx_pot_order\` (\`order_db_id\`),
            KEY \`idx_pot_test\` (\`test_db_id\`),
            CONSTRAINT \`fk_pot_order\` FOREIGN KEY (\`order_db_id\`) REFERENCES \`patient_orders\`(\`id\`) ON DELETE CASCADE,
            CONSTRAINT \`fk_pot_test\` FOREIGN KEY (\`test_db_id\`) REFERENCES \`tests\`(\`id\`) ON DELETE RESTRICT
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);

        // 2. Widen snapshot columns on patient_orders so multi-test summaries never truncate
        const [titleCol] = await pool.query("SHOW COLUMNS FROM `patient_orders` LIKE 'test_title_snapshot'");
        if (titleCol[0] && String(titleCol[0].Type).toLowerCase() === 'varchar(200)') {
          await pool.query(
            'ALTER TABLE `patient_orders` MODIFY COLUMN `test_id_snapshot` VARCHAR(255) NOT NULL, MODIFY COLUMN `test_title_snapshot` TEXT NOT NULL'
          );
        }

        // 3. Backfill any existing historical single-test orders into patient_order_tests
        await pool.query(`
          INSERT INTO patient_order_tests (order_db_id, test_db_id, test_id_snapshot, test_title_snapshot, test_fee_snapshot, created_at)
          SELECT po.id, po.test_db_id, po.test_id_snapshot, po.test_title_snapshot, po.test_fee_snapshot, po.created_at
          FROM patient_orders po
          WHERE NOT EXISTS (
            SELECT 1 FROM patient_order_tests pot WHERE pot.order_db_id = po.id
          )
        `);
      } catch (err) {
        multiTestMigrationPromise = null;
        console.error('[MultiTestSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return multiTestMigrationPromise;
}

/**
 * Attaches itemized `ordered_tests` array to an array of order/patient/report rows
 * keyed by `orderIdField` (e.g. 'id', 'order_db_id', 'latest_order_db_id').
 */
export async function attachOrderTests(rows, orderIdField = 'id', { includeFees = true } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  await ensureMultiTestSchema();

  const orderIds = [...new Set(rows.map((r) => r[orderIdField]).filter(Boolean))];
  if (orderIds.length === 0) return rows;

  const placeholders = orderIds.map(() => '?').join(',');
  const feeCol = includeFees ? ', test_fee_snapshot' : '';
  const [items] = await pool.query(
    `SELECT id, order_db_id, test_db_id, test_id_snapshot, test_title_snapshot${feeCol}
     FROM patient_order_tests
     WHERE order_db_id IN (${placeholders})
     ORDER BY id ASC`,
    orderIds
  );

  const map = new Map();
  for (const item of items) {
    if (!map.has(item.order_db_id)) map.set(item.order_db_id, []);
    map.get(item.order_db_id).push(item);
  }

  for (const row of rows) {
    const oid = row[orderIdField];
    row.ordered_tests = map.get(oid) || [];
  }
  return rows;
}
