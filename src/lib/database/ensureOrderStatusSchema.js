import pool from '@/lib/database/pool';

let orderStatusSchemaPromise = null;

/**
 * Ensures patient_orders.scan_status supports 'Pending' (default for newly registered patients),
 * 'DICOM Done', 'Roll Back', and 'Deleted' alongside legacy workflow statuses.
 */
export function ensureOrderStatusSchema() {
  if (!orderStatusSchemaPromise) {
    orderStatusSchemaPromise = (async () => {
      try {
        const [cols] = await pool.query("SHOW COLUMNS FROM `patient_orders` LIKE 'scan_status'");
        const colType = String(cols[0]?.Type || '');
        const colDefault = String(cols[0]?.Default || '');
        const hasAll =
          colType.includes("'Pending'") &&
          colType.includes("'DICOM Done'") &&
          colType.includes("'Resend DICOM'") &&
          colType.includes("'Roll Back'") &&
          colType.includes("'Deleted'") &&
          colDefault === 'Pending';

        if (!hasAll) {
          await pool.query(
            `ALTER TABLE \`patient_orders\`
             MODIFY COLUMN \`scan_status\` ENUM(
               'Pending',
               'Registered',
               'Verified',
               'In Progress',
               'Scan Completed',
               'DICOM Done',
               'Resend DICOM',
               'Images Verified',
               'Ready for Reporting',
               'Reported',
               'Collected',
               'Roll Back',
               'Deleted'
             ) NOT NULL DEFAULT 'Pending'`
          );
        }

        // Ensure Radiologist -> Technologist DICOM resend comment tracking columns exist
        const [allCols] = await pool.query('SHOW COLUMNS FROM `patient_orders`');
        const colNames = new Set((allCols || []).map((c) => c.Field));
        if (!colNames.has('dicom_resend_comment')) {
          await pool.query('ALTER TABLE `patient_orders` ADD COLUMN `dicom_resend_comment` TEXT NULL AFTER `technician_notes`');
        }
        if (!colNames.has('dicom_resend_requested_by')) {
          await pool.query('ALTER TABLE `patient_orders` ADD COLUMN `dicom_resend_requested_by` INT NULL AFTER `dicom_resend_comment`');
        }
        if (!colNames.has('dicom_resend_requested_at')) {
          await pool.query('ALTER TABLE `patient_orders` ADD COLUMN `dicom_resend_requested_at` DATETIME NULL AFTER `dicom_resend_requested_by`');
        }
      } catch (err) {
        orderStatusSchemaPromise = null;
        console.error('[OrderStatusSchema] Auto-migration error:', err.message);
        throw err;
      }
    })();
  }
  return orderStatusSchemaPromise;
}
