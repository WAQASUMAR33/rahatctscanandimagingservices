const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

async function initDatabase() {
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const dbName = process.env.DB_NAME || 'rahat_city_scan_center';

  const isLocal = ['127.0.0.1', 'localhost', '::1'].includes(host.toLowerCase());
  const canCreateDb = isLocal || host.includes('tidbcloud.com');
  const useSsl =
    String(process.env.DB_SSL || '').toLowerCase() === 'true' ||
    host.includes('aivencloud.com') ||
    host.includes('tidbcloud.com') ||
    host.includes('psdb.cloud');

  console.log(`[DB Init] Connecting to MySQL at ${host}:${port} as ${user} (db: ${dbName}, ssl: ${useSsl})...`);
  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    ...(canCreateDb ? {} : { database: dbName }),
    ...(useSsl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: false } } : {}),
    connectTimeout: 20000,
    multipleStatements: true,
  });

  try {
    const schemaPath = path.join(__dirname, 'schema.sql');
    let schemaSql = fs.readFileSync(schemaPath, 'utf8');
    if (canCreateDb) {
      if (dbName !== 'rahat_city_scan_center') {
        schemaSql = schemaSql.replaceAll('rahat_city_scan_center', dbName);
      }
    } else {
      // Remote shared MySQL (e.g. Hostinger) forbids CREATE DATABASE — connect directly to dbName
      schemaSql = schemaSql
        .replace(/CREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS[\s\S]*?;/i, '')
        .replace(/USE\s+`?rahat_city_scan_center`?\s*;/i, '');
    }

    await connection.query(schemaSql);
    console.log(`[DB Init] Schema applied successfully for database "${dbName}".`);

    const [existingUsers] = await connection.query(`SELECT COUNT(*) AS cnt FROM \`${dbName}\`.users`);
    if (existingUsers[0].cnt === 0) {
      const adminHash = await bcrypt.hash('Admin@123', 12);
      const staffHash = await bcrypt.hash('Staff@123', 12);

      await connection.query(
        `INSERT INTO \`${dbName}\`.users
          (user_id, full_name, username, email, phone, password_hash, role, status)
         VALUES
          ('USR-0001', 'Dr. Tariq Mehmood', 'admin', 'admin@rahatscan.com', '+92-300-5550101', ?, 'Admin', 'Active'),
          ('USR-0002', 'Ayesha Siddiqui', 'reception', 'reception@rahatscan.com', '+92-300-5550102', ?, 'Receptionist', 'Active'),
          ('USR-0003', 'Bilal Ahmed', 'technician', 'tech@rahatscan.com', '+92-300-5550103', ?, 'Technician', 'Active'),
          ('USR-0004', 'Dr. Sana Farooq', 'radiologist', 'radiologist@rahatscan.com', '+92-300-5550104', ?, 'Radiologist', 'Active'),
          ('USR-0005', 'Dr. Kamran Ali', 'doctor', 'doctor@rahatscan.com', '+92-300-5550105', ?, 'Doctor', 'Active')`,
        [adminHash, staffHash, staffHash, staffHash, staffHash]
      );
      console.log('[DB Init] Seeded default role users (admin / reception / technician / radiologist / doctor).');
    }

    const [existingDoctors] = await connection.query(`SELECT COUNT(*) AS cnt FROM \`${dbName}\`.referred_doctors`);
    if (existingDoctors[0].cnt === 0) {
      const [docUser] = await connection.query(
        `SELECT id FROM \`${dbName}\`.users WHERE role = 'Doctor' ORDER BY id ASC LIMIT 1`
      );
      const [adminRow] = await connection.query(
        `SELECT id FROM \`${dbName}\`.users WHERE role = 'Admin' ORDER BY id ASC LIMIT 1`
      );
      await connection.query(
        `INSERT INTO \`${dbName}\`.referred_doctors
          (doctor_id, user_db_id, full_name, specialization, qualification, clinic_or_hospital, phone, email, address, status, created_by)
         VALUES
          ('DOC-0001', ?, 'Dr. Kamran Ali', 'Neurology & Internal Medicine', 'MBBS, FCPS', 'City Specialist Clinic', '+92-300-5550105', 'doctor@rahatscan.com', 'Main Medical Complex', 'Active', ?),
          ('DOC-0002', NULL, 'Dr. Nadia Qureshi', 'Pulmonology', 'MBBS, FCPS (Pulmonology)', 'Al-Shifa Chest Center', '+92-321-5550208', 'nadia.qureshi@clinic.com', 'Station Road', 'Active', ?)`,
        [docUser[0]?.id || null, adminRow[0]?.id || null, adminRow[0]?.id || null]
      );
      console.log('[DB Init] Seeded initial referred doctors.');
    }

    const [existingTests] = await connection.query(`SELECT COUNT(*) AS cnt FROM \`${dbName}\`.tests`);
    if (existingTests[0].cnt === 0) {
      const [adminRow] = await connection.query(
        `SELECT id FROM \`${dbName}\`.users WHERE role = 'Admin' ORDER BY id ASC LIMIT 1`
      );
      const adminId = adminRow[0]?.id || null;

      await connection.query(
        `INSERT INTO \`${dbName}\`.tests
          (test_id, title, fee, description, status, created_by, updated_by)
         VALUES
          ('TST-0001', 'CT Brain Plain', 6500.00, 'Non-contrast helical CT scan of the brain for trauma, stroke, and headache evaluation on Hitachi CT.', 'Active', ?, ?),
          ('TST-0002', 'CT Brain with Contrast', 9500.00, 'Contrast-enhanced CT brain study with IV contrast protocol for space-occupying lesions and vascular assessment.', 'Active', ?, ?),
          ('TST-0003', 'CT Chest (HRCT)', 11000.00, 'High-resolution thin-slice CT of the thorax for interstitial lung disease, nodules, and pulmonary evaluation.', 'Active', ?, ?),
          ('TST-0004', 'CT Abdomen & Pelvis with Contrast', 16500.00, 'Triphasic / portal venous phase contrast-enhanced CT of abdomen and pelvis.', 'Active', ?, ?),
          ('TST-0005', 'CT KUB Plain', 8500.00, 'Non-contrast CT of kidneys, ureters, and bladder for renal calculi and ureteric obstruction.', 'Active', ?, ?),
          ('TST-0006', 'CT Cervical Spine', 9000.00, 'Multiplanar 3D reconstructed CT imaging of the cervical spine.', 'Active', ?, ?),
          ('TST-0007', 'CT Paranasal Sinuses (PNS)', 7000.00, 'Coronal and axial CT scan of paranasal sinuses for sinusitis and preoperative mapping.', 'Active', ?, ?),
          ('TST-0008', 'CT Angiography Brain (Legacy Protocol)', 18000.00, 'Archived legacy CTA protocol retained for historical records only.', 'Inactive', ?, ?)`,
        [
          adminId, adminId,
          adminId, adminId,
          adminId, adminId,
          adminId, adminId,
          adminId, adminId,
          adminId, adminId,
          adminId, adminId,
          adminId, adminId,
        ]
      );
      console.log('[DB Init] Seeded initial CT diagnostic test catalog.');
    }

    const [existingDicom] = await connection.query(`SELECT COUNT(*) AS cnt FROM \`${dbName}\`.dicom_config`);
    if (existingDicom[0].cnt === 0) {
      await connection.query(
        `INSERT INTO \`${dbName}\`.dicom_config
          (machine_manufacturer, machine_model, machine_ae_title, machine_ip, machine_dicom_port,
           orthanc_ae_title, orthanc_ip, orthanc_dicom_port, orthanc_http_url,
           orthanc_username, orthanc_password, dicom_transfer_status, connection_status,
           conformance_verified, dicom_networking_licensed, c_store_supported, mwl_supported,
           manual_import_enabled, conformance_notes)
         VALUES
          ('Hitachi', 'Hitachi CT (Verify Exact Model e.g. Supria / SCENARIA / ECLOS)', 'HITACHI_CT_RCSC', '192.168.1.50', 104,
           'RAHAT_ORTHANC', '127.0.0.1', 4242, ?, ?, ?, 'Manual Fallback', 'Untested',
           0, 0, 0, 0, 1,
           'Before enabling automatic DICOM C-STORE transmission, confirm the exact Hitachi Japan CT model, review its DICOM Conformance Statement, and verify active DICOM Networking/Storage SCU license with Hitachi field service. Controlled manual image import is enabled as a safe operational workflow.')`,
        [
          process.env.ORTHANC_HTTP_URL || 'http://127.0.0.1:8042',
          process.env.ORTHANC_USERNAME || 'orthanc',
          process.env.ORTHANC_PASSWORD || 'orthanc',
        ]
      );
      console.log('[DB Init] Seeded initial Hitachi CT DICOM configuration.');
    }

    const [existingSettings] = await connection.query(`SELECT COUNT(*) AS cnt FROM \`${dbName}\`.system_settings`);
    if (existingSettings[0].cnt === 0) {
      await connection.query(
        `INSERT INTO \`${dbName}\`.system_settings (setting_key, setting_value, category, description) VALUES
          ('center_name', 'Rahat City Scan Center', 'General', 'Diagnostic imaging center official name'),
          ('center_address', 'Main Medical Complex, City Road', 'General', 'Center physical address for receipts and reports'),
          ('center_phone', '+92-300-5550100', 'General', 'Center reception contact phone'),
          ('center_email', 'info@rahatscan.com', 'General', 'Center contact email'),
          ('currency_symbol', 'PKR', 'Financial', 'Currency code/symbol displayed for test fees'),
          ('max_reception_discount_percent', '25', 'Financial', 'Maximum authorized discount percentage allowed during registration'),
          ('google_drive_folder_id', '', 'Google Drive', 'Target Google Drive folder ID for ZIP archive uploads'),
          ('google_drive_service_account_email', '', 'Google Drive', 'Service account email for automated Drive uploads'),
          ('google_drive_enabled', 'false', 'Google Drive', 'Enable live Google Drive API uploads when service account JSON is configured')`
      );
      console.log('[DB Init] Seeded initial system settings.');
    }

    console.log('[DB Init] Database initialization complete.');
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  initDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[DB Init] Failed:', err.message);
      process.exit(1);
    });
}
