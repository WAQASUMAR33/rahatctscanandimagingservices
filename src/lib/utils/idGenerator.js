import pool from '@/lib/database/pool';

export async function generateSequentialId(table, column, prefix, padLength = 4, connection = null) {
  const db = connection || pool;
  const likePattern = `${prefix}-%`;
  const [rows] = await db.query(
    `SELECT \`${column}\` AS code FROM \`${table}\` WHERE \`${column}\` LIKE ? ORDER BY id DESC LIMIT 1`,
    [likePattern]
  );

  let nextNum = 1;
  if (rows.length > 0 && rows[0].code) {
    const parts = String(rows[0].code).split('-');
    const lastPart = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(lastPart)) {
      nextNum = lastPart + 1;
    }
  }

  return `${prefix}-${String(nextNum).padStart(padLength, '0')}`;
}

export async function previewNextTestId() {
  return generateSequentialId('tests', 'test_id', 'TST', 4);
}

export async function previewNextUserId() {
  return generateSequentialId('users', 'user_id', 'USR', 4);
}

export async function previewNextDoctorId() {
  return generateSequentialId('referred_doctors', 'doctor_id', 'DOC', 4);
}

export async function generatePatientId(connection = null) {
  const year = new Date().getFullYear();
  return generateSequentialId('patients', 'patient_id', `RCSC-${year}`, 4, connection);
}

export async function generateOrderIds(connection = null) {
  const year = new Date().getFullYear();
  const orderId = await generateSequentialId('patient_orders', 'order_id', `ORD-${year}`, 4, connection);
  const accessionNumber = await generateSequentialId('patient_orders', 'accession_number', `ACC-${year}`, 4, connection);
  const receiptNumber = await generateSequentialId('patient_orders', 'receipt_number', `RCP-${year}`, 4, connection);
  return { orderId, accessionNumber, receiptNumber };
}

export async function generateArchiveId(connection = null) {
  const year = new Date().getFullYear();
  return generateSequentialId('zip_archives', 'archive_id', `ZIP-${year}`, 4, connection);
}

export async function generateUploadId(connection = null) {
  const year = new Date().getFullYear();
  return generateSequentialId('drive_uploads', 'upload_id', `GDU-${year}`, 4, connection);
}

export async function generateReportId(connection = null) {
  const year = new Date().getFullYear();
  return generateSequentialId('radiology_reports', 'report_id', `RPT-${year}`, 4, connection);
}
