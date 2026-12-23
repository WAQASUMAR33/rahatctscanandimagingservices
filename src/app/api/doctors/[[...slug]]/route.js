import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import {
  ensureDoctorSchema,
  getDoctorProfileForUser,
  buildDoctorPatientScope,
} from '@/lib/database/ensureDoctorSchema';
import { generateSequentialId, previewNextDoctorId } from '@/lib/utils/idGenerator';
import { attachOrderTests } from '@/lib/database/ensureMultiTestSchema';
import { ensurePatientGuardianSchema } from '@/lib/database/ensurePatientGuardianSchema';
import { ensureStorageRetentionSchema } from '@/lib/database/ensureStorageRetentionSchema';
import { buildHostingerSignedUrl } from '@/lib/storage/dicomStorage';
import { logActivity } from '@/lib/utils/auditLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  await ensureDoctorSchema();
  const { slug = [] } = await context.params;
  const { searchParams } = new URL(request.url);

  // ==========================================================
  // DOCTOR PORTAL ENDPOINTS (STRICTLY SCOPED TO LOGGED-IN DOCTOR)
  // ==========================================================
  if (slug[0] === 'portal') {
    const auth = await requireAuth(request, ['Doctor']);
    if (auth.error) return auth.error;

    const doctorProfile = await getDoctorProfileForUser(auth.user);
    const scope = buildDoctorPatientScope(doctorProfile, auth.user);
    const sub = slug[1];

    // GET /api/doctors/portal/summary
    if (sub === 'summary') {
      try {
        const statusExpr = `
          CASE
            WHEN po.scan_status = 'Deleted' THEN 'Deleted'
            WHEN po.scan_status = 'Roll Back' THEN 'Roll Back'
            WHEN po.scan_status = 'Collected' THEN 'Received'
            WHEN po.scan_status = 'Reported' OR rr.status = 'Finalized' THEN 'Report Prepared'
            WHEN po.scan_status = 'DICOM Done' THEN 'DICOM Done'
            ELSE 'Pending'
          END
        `;

        const basePatientJoin = `
          FROM patients p
          LEFT JOIN (
            SELECT patient_db_id, MAX(id) AS latest_order_id
            FROM patient_orders
            GROUP BY patient_db_id
          ) latest_po ON latest_po.patient_db_id = p.id
          LEFT JOIN patient_orders po ON po.id = latest_po.latest_order_id
          LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
          WHERE ${scope.clause}
        `;

        const [[[kpi]], [[studiesKpi]], [recentPatients]] = await Promise.all([
          pool.query(
            `SELECT COUNT(*) AS totalPatients,
                    SUM(CASE WHEN (${statusExpr}) = 'Pending' THEN 1 ELSE 0 END) AS waitingCount,
                    SUM(CASE WHEN (${statusExpr}) = 'DICOM Done' THEN 1 ELSE 0 END) AS dicomDoneCount,
                    SUM(CASE WHEN (${statusExpr}) = 'Report Prepared' THEN 1 ELSE 0 END) AS preparedCount,
                    SUM(CASE WHEN (${statusExpr}) = 'Received' THEN 1 ELSE 0 END) AS receivedCount
             ${basePatientJoin}`,
            scope.params
          ),
          pool.query(
            `SELECT COUNT(DISTINCT ds.id) AS totalStudies,
                    SUM(CASE WHEN ds.verification_status = 'Verified' THEN 1 ELSE 0 END) AS verifiedStudies
             FROM dicom_studies ds
             JOIN patients p ON p.id = ds.patient_db_id
             WHERE ${scope.clause}`,
            scope.params
          ),
          pool.query(
            `SELECT p.id, p.patient_id, p.full_name, p.age, p.gender, p.phone, p.created_at,
                    po.id AS order_db_id, po.order_id, po.test_title_snapshot, po.scan_status, po.created_at AS waiting_since,
                    ds.id AS study_db_id, ds.verification_status AS study_verification_status,
                    rr.id AS report_db_id, rr.report_id, rr.status AS report_status, rr.finalized_at AS report_prepared_at,
                    po.report_collected_at AS report_received_at,
                    COALESCE(rep_rad.full_name, ord_rad.full_name) AS radiologist_name,
                    (${statusExpr}) AS patient_report_status
             FROM patients p
             LEFT JOIN (
               SELECT patient_db_id, MAX(id) AS latest_order_id
               FROM patient_orders
               GROUP BY patient_db_id
             ) latest_po ON latest_po.patient_db_id = p.id
             LEFT JOIN patient_orders po ON po.id = latest_po.latest_order_id
             LEFT JOIN dicom_studies ds ON ds.order_db_id = po.id
             LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
             LEFT JOIN users ord_rad ON ord_rad.id = po.assigned_radiologist_id
             LEFT JOIN users rep_rad ON rep_rad.id = rr.radiologist_id
             WHERE ${scope.clause}
             ORDER BY p.id DESC LIMIT 10`,
            scope.params
          ),
        ]);

        await attachOrderTests(recentPatients, 'order_db_id', { includeFees: false });

        return NextResponse.json({
          doctor: doctorProfile || {
            full_name: auth.user.full_name,
            email: auth.user.email,
            phone: auth.user.phone,
            specialization: 'Referring Physician',
          },
          stats: {
            totalPatients: Number(kpi?.totalPatients || 0),
            waitingCount: Number(kpi?.waitingCount || 0),
            preparedCount: Number(kpi?.preparedCount || 0),
            receivedCount: Number(kpi?.receivedCount || 0),
            totalStudies: Number(studiesKpi?.totalStudies || 0),
            verifiedStudies: Number(studiesKpi?.verifiedStudies || 0),
            finalizedReports: Number(kpi?.preparedCount || 0) + Number(kpi?.receivedCount || 0),
          },
          recentPatients,
        });
      } catch (err) {
        console.error('[Doctors Portal] Summary error:', err);
        return NextResponse.json({ message: 'Failed to load doctor dashboard summary.' }, { status: 500 });
      }
    }

    // GET /api/doctors/portal/patients
    if (sub === 'patients') {
      try {
        const search = String(searchParams.get('search') || '').trim();
        const statusFilter = String(searchParams.get('status') || 'All').trim();
        const statusExpr = `
          CASE
            WHEN po.scan_status = 'Deleted' THEN 'Deleted'
            WHEN po.scan_status = 'Roll Back' THEN 'Roll Back'
            WHEN po.scan_status = 'Collected' THEN 'Received'
            WHEN po.scan_status = 'Reported' OR rr.status = 'Finalized' THEN 'Report Prepared'
            WHEN po.scan_status = 'DICOM Done' THEN 'DICOM Done'
            ELSE 'Pending'
          END
        `;

        const where = [scope.clause];
        const params = [...scope.params];

        if (search) {
          where.push('(p.patient_id LIKE ? OR p.full_name LIKE ? OR p.phone LIKE ? OR po.order_id LIKE ? OR po.test_title_snapshot LIKE ?)');
          const s = `%${search}%`;
          params.push(s, s, s, s, s);
        }
        if (['Pending', 'DICOM Done', 'Report Prepared', 'Received', 'Roll Back', 'Deleted'].includes(statusFilter)) {
          where.push(`(${statusExpr}) = ?`);
          params.push(statusFilter);
        }

        const [patients] = await pool.query(
          `SELECT p.id, p.patient_id, p.full_name, p.age, p.gender, p.phone, p.clinical_history, p.created_at,
                  po.id AS order_db_id, po.order_id, po.accession_number, po.test_id_snapshot, po.test_title_snapshot,
                  po.priority, po.scan_status, po.created_at AS waiting_since,
                  ds.id AS study_db_id, ds.study_uid, ds.instance_count, ds.verification_status AS study_verification_status,
                  za.id AS archive_db_id, za.archive_id,
                  rr.id AS report_db_id, rr.report_id,
                  CASE WHEN rr.status = 'Finalized' THEN 'Finalized' ELSE NULL END AS report_status,
                  rr.finalized_at AS report_prepared_at,
                  po.report_collected_at AS report_received_at,
                  COALESCE(rep_rad.full_name, ord_rad.full_name) AS radiologist_name,
                  (${statusExpr}) AS patient_report_status
           FROM patients p
           LEFT JOIN patient_orders po ON po.patient_db_id = p.id
           LEFT JOIN dicom_studies ds ON ds.order_db_id = po.id
           LEFT JOIN zip_archives za ON za.order_db_id = po.id
           LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
           LEFT JOIN users ord_rad ON ord_rad.id = po.assigned_radiologist_id
           LEFT JOIN users rep_rad ON rep_rad.id = rr.radiologist_id
           WHERE ${where.join(' AND ')}
           ORDER BY COALESCE(po.id, p.id) DESC LIMIT 100`,
          params
        );

        await attachOrderTests(patients, 'order_db_id', { includeFees: false });
        return NextResponse.json({ patients });
      } catch (err) {
        console.error('[Doctors Portal] Patients error:', err);
        return NextResponse.json({ message: 'Failed to load referred patients.' }, { status: 500 });
      }
    }

    // GET /api/doctors/portal/studies
    if (sub === 'studies' && slug.length === 2) {
      try {
        await ensureStorageRetentionSchema();
        const search = String(searchParams.get('search') || '').trim();
        const where = [scope.clause];
        const params = [...scope.params];

        if (search) {
          where.push('(p.patient_id LIKE ? OR p.full_name LIKE ? OR po.order_id LIKE ? OR po.test_title_snapshot LIKE ?)');
          const s = `%${search}%`;
          params.push(s, s, s, s);
        }

        const [studies] = await pool.query(
          `SELECT ds.id, ds.study_uid, ds.accession_number, ds.study_description, ds.modality,
                  ds.manufacturer, ds.machine_model, ds.series_count, ds.instance_count,
                  ds.verification_status, ds.received_at,
                  ds.storage_date, ds.storage_status, ds.purged_at,
                  p.patient_id, p.full_name AS patient_name, p.age, p.gender,
                  po.id AS order_db_id, po.order_id, po.test_id_snapshot, po.test_title_snapshot,
                  za.id AS archive_db_id, za.archive_id, za.file_size AS archive_size, za.storage_status AS archive_storage_status,
                  rr.id AS report_db_id, rr.report_id,
                  CASE WHEN rr.status = 'Finalized' THEN 'Finalized' ELSE NULL END AS report_status
           FROM dicom_studies ds
           JOIN patients p ON p.id = ds.patient_db_id
           LEFT JOIN patient_orders po ON po.id = ds.order_db_id
           LEFT JOIN zip_archives za ON za.study_db_id = ds.id
           LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
           WHERE ${where.join(' AND ')}
           ORDER BY ds.id DESC LIMIT 100`,
          params
        );

        await attachOrderTests(studies, 'order_db_id', { includeFees: false });
        return NextResponse.json({ studies });
      } catch (err) {
        console.error('[Doctors Portal] Studies error:', err);
        return NextResponse.json({ message: 'Failed to load patient DICOM studies.' }, { status: 500 });
      }
    }

    // GET /api/doctors/portal/studies/:id
    if (sub === 'studies' && slug.length === 3) {
      try {
        await ensureStorageRetentionSchema();
        const studyId = Number(slug[2]);
        const [[study]] = await pool.query(
          `SELECT ds.*,
                  p.patient_id, p.full_name AS patient_name, p.age, p.gender, p.clinical_history,
                  po.id AS order_db_id, po.order_id, po.test_id_snapshot, po.test_title_snapshot, po.scan_status
           FROM dicom_studies ds
           JOIN patients p ON p.id = ds.patient_db_id
           LEFT JOIN patient_orders po ON po.id = ds.order_db_id
           WHERE ds.id = ? AND ${scope.clause}
           LIMIT 1`,
          [studyId, ...scope.params]
        );

        if (!study) {
          return NextResponse.json(
            { message: 'Study not found or you are not authorized to view this patient.' },
            { status: 403 }
          );
        }

        const [[files], [archives]] = await Promise.all([
          pool.query('SELECT * FROM dicom_study_files WHERE study_db_id = ? ORDER BY slice_number ASC, id ASC', [studyId]),
          pool.query('SELECT * FROM zip_archives WHERE study_db_id = ? ORDER BY id DESC', [studyId]),
        ]);

        const enrichedFiles = files.map((f) => {
          if (study.storage_provider === 'hostinger' && study.storage_status !== 'Purged') {
            const isImage = (f.mime_type || '').startsWith('image/');
            try {
              return {
                ...f,
                signed_url: buildHostingerSignedUrl(
                  'download.php',
                  {
                    action: 'download',
                    path: f.file_path,
                    mime: f.mime_type || 'application/octet-stream',
                    filename: f.original_name || f.file_name,
                    inline: isImage ? '1' : '0',
                  },
                  900
                ),
              };
            } catch {
              return f;
            }
          }
          return f;
        });

        await attachOrderTests([study], 'order_db_id', { includeFees: false });
        return NextResponse.json({ study, files: enrichedFiles, archives });
      } catch (err) {
        console.error('[Doctors Portal] Study detail error:', err);
        return NextResponse.json({ message: 'Failed to load DICOM study details.' }, { status: 500 });
      }
    }

    // GET /api/doctors/portal/reports — Finalized test reports ONLY for this doctor's referred patients
    if (sub === 'reports') {
      try {
        await ensurePatientGuardianSchema();
        const search = String(searchParams.get('search') || '').trim();
        const where = [scope.clause, "rr.status = 'Finalized'"];
        const params = [...scope.params];

        if (search) {
          where.push('(rr.report_id LIKE ? OR p.patient_id LIKE ? OR p.full_name LIKE ? OR p.guardian_name LIKE ? OR po.order_id LIKE ? OR po.test_title_snapshot LIKE ?)');
          const s = `%${search}%`;
          params.push(s, s, s, s, s, s);
        }

        const [reports] = await pool.query(
          `SELECT rr.id, rr.report_id, rr.order_db_id, rr.study_db_id,
                  rr.clinical_indication, rr.technique, rr.findings, rr.impression, rr.recommendations,
                  rr.status, rr.finalized_at, rr.printed_count,
                  po.order_id, po.accession_number, po.test_id_snapshot, po.test_title_snapshot,
                  po.scan_status, po.scan_completed_at, po.created_at AS registered_at, po.created_at AS order_created_at, po.report_collected_at,
                  p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name, p.age, p.gender, p.phone, p.cnic_or_id, p.address, p.referred_by, p.clinical_history,
                  rad.full_name AS radiologist_name,
                  ds.id AS dicom_study_id, ds.study_uid
           FROM radiology_reports rr
           JOIN patient_orders po ON po.id = rr.order_db_id
           JOIN patients p ON p.id = po.patient_db_id
           LEFT JOIN users rad ON rad.id = rr.radiologist_id
           LEFT JOIN dicom_studies ds ON ds.id = rr.study_db_id
           WHERE ${where.join(' AND ')}
           ORDER BY rr.finalized_at DESC LIMIT 100`,
          params
        );

        await attachOrderTests(reports, 'order_db_id', { includeFees: false });
        return NextResponse.json({ reports });
      } catch (err) {
        console.error('[Doctors Portal] Reports error:', err);
        return NextResponse.json({ message: 'Failed to load patient test reports.' }, { status: 500 });
      }
    }

    return NextResponse.json({ message: 'Doctor portal endpoint not found.' }, { status: 404 });
  }

  // ==========================================================
  // ACTIVE REFERRED DOCTORS DIRECTORY (For Reception Registration)
  // ==========================================================
  if (slug.length === 1 && slug[0] === 'active') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    const [doctors] = await pool.query(
      `SELECT id, doctor_id, full_name, specialization, clinic_or_hospital, phone
       FROM referred_doctors
       WHERE status = 'Active'
       ORDER BY full_name ASC`
    );
    return NextResponse.json({ doctors });
  }

  // GET /api/doctors/next-id — Admin ONLY
  if (slug.length === 1 && slug[0] === 'next-id') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    const doctor_id = await previewNextDoctorId();
    return NextResponse.json({ doctor_id });
  }

  // GET /api/doctors — Admin ONLY (Referred Doctor Management table)
  if (slug.length === 0) {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
      const limit = Math.min(100, Math.max(5, parseInt(searchParams.get('limit') || '10', 10)));
      const offset = (page - 1) * limit;
      const search = String(searchParams.get('search') || '').trim();
      const status = String(searchParams.get('status') || 'All');

      const where = [];
      const params = [];
      if (search) {
        where.push('(d.doctor_id LIKE ? OR d.full_name LIKE ? OR d.specialization LIKE ? OR d.clinic_or_hospital LIKE ? OR d.phone LIKE ? OR d.email LIKE ?)');
        const s = `%${search}%`;
        params.push(s, s, s, s, s, s);
      }
      if (status === 'Active' || status === 'Inactive') {
        where.push('d.status = ?');
        params.push(status);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [[[countRow]], [doctors], [[stats]], [unlinkedDoctorUsers]] = await Promise.all([
        pool.query(`SELECT COUNT(*) AS total FROM referred_doctors d ${whereSql}`, params),
        pool.query(
          `SELECT d.*,
                  u.user_id AS portal_user_id, u.username AS portal_username,
                  u.status AS portal_user_status, u.last_login AS portal_last_login,
                  (SELECT COUNT(*) FROM patients p
                   WHERE p.referred_doctor_id = d.id
                      OR LOWER(TRIM(COALESCE(p.referred_by, ''))) = LOWER(TRIM(d.full_name))) AS referred_patients_count,
                  (SELECT COUNT(*) FROM radiology_reports rr
                   JOIN patient_orders po ON po.id = rr.order_db_id
                   JOIN patients p ON p.id = po.patient_db_id
                   WHERE rr.status = 'Finalized'
                     AND (p.referred_doctor_id = d.id
                          OR LOWER(TRIM(COALESCE(p.referred_by, ''))) = LOWER(TRIM(d.full_name)))) AS ready_reports_count
           FROM referred_doctors d
           LEFT JOIN users u ON u.id = d.user_db_id
           ${whereSql}
           ORDER BY d.id DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset]
        ),
        pool.query(
          `SELECT COUNT(*) AS totalDoctors,
                  SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS activeDoctors,
                  SUM(CASE WHEN user_db_id IS NOT NULL THEN 1 ELSE 0 END) AS withPortalAccess
           FROM referred_doctors`
        ),
        pool.query(
          `SELECT u.id, u.user_id, u.full_name, u.username, u.email
           FROM users u
           WHERE u.role = 'Doctor'
             AND u.id NOT IN (SELECT user_db_id FROM referred_doctors WHERE user_db_id IS NOT NULL)
           ORDER BY u.full_name ASC`
        ),
      ]);

      return NextResponse.json({
        doctors,
        stats,
        unlinkedDoctorUsers,
        pagination: { total: countRow.total, page, limit, totalPages: Math.ceil(countRow.total / limit) || 1 },
      });
    } catch (err) {
      console.error('[Doctors] List error:', err);
      return NextResponse.json({ message: 'Failed to load referred doctors.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function POST(request, context) {
  await ensureDoctorSchema();
  const { slug = [] } = await context.params;
  if (slug.length !== 0) return NextResponse.json({ message: 'Not found.' }, { status: 404 });

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  const connection = await pool.getConnection();
  try {
    const body = await request.json().catch(() => ({}));
    const {
      full_name,
      specialization = '',
      qualification = '',
      clinic_or_hospital = '',
      phone,
      email = '',
      address = '',
      status = 'Active',
      notes = '',
      create_portal_account = false,
      portal_username = '',
      portal_password = '',
      user_db_id = null,
    } = body;

    if (!full_name || !String(full_name).trim() || !phone || !String(phone).trim()) {
      return NextResponse.json({ message: 'Doctor Full Name and Phone Number are required.' }, { status: 400 });
    }
    if (!['Active', 'Inactive'].includes(status)) {
      return NextResponse.json({ message: 'Invalid status.' }, { status: 400 });
    }

    await connection.beginTransaction();

    let linkedUserId = user_db_id ? Number(user_db_id) : null;

    if (create_portal_account) {
      const cleanUsername = String(portal_username || '').trim().toLowerCase();
      const cleanEmail = String(email || '').trim().toLowerCase() || `${cleanUsername}@rahatscan.com`;
      if (!cleanUsername || !portal_password || String(portal_password).length < 6) {
        await connection.rollback();
        return NextResponse.json(
          { message: 'Portal Username and Password (min 6 characters) are required to create a Doctor login.' },
          { status: 400 }
        );
      }

      const [dups] = await connection.query(
        'SELECT username, email FROM users WHERE username = ? OR email = ? LIMIT 1',
        [cleanUsername, cleanEmail]
      );
      if (dups.length > 0) {
        await connection.rollback();
        return NextResponse.json(
          { message: 'Username or email is already in use by another system user.' },
          { status: 409 }
        );
      }

      const nextUserId = await generateSequentialId('users', 'user_id', 'USR', 4, connection);
      const passwordHash = await bcrypt.hash(String(portal_password), 12);
      const [uRes] = await connection.query(
        `INSERT INTO users (user_id, full_name, username, email, phone, password_hash, role, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Doctor', ?)`,
        [nextUserId, String(full_name).trim(), cleanUsername, cleanEmail, String(phone).trim(), passwordHash, status]
      );
      linkedUserId = uRes.insertId;
    }

    const doctorId = await generateSequentialId('referred_doctors', 'doctor_id', 'DOC', 4, connection);
    const [dRes] = await connection.query(
      `INSERT INTO referred_doctors
        (doctor_id, user_db_id, full_name, specialization, qualification, clinic_or_hospital, phone, email, address, status, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        doctorId,
        linkedUserId,
        String(full_name).trim(),
        String(specialization || '').trim() || null,
        String(qualification || '').trim() || null,
        String(clinic_or_hospital || '').trim() || null,
        String(phone).trim(),
        String(email || '').trim().toLowerCase() || null,
        String(address || '').trim() || null,
        status,
        String(notes || '').trim() || null,
        auth.user.id,
      ]
    );

    await connection.commit();

    const [[created]] = await pool.query('SELECT * FROM referred_doctors WHERE id = ?', [dRes.insertId]);
    await logActivity({
      request,
      user: auth.user,
      action: 'REFERRED_DOCTOR_CREATED',
      module: 'Referred Doctor Management',
      entityType: 'ReferredDoctor',
      entityId: doctorId,
      newValues: { doctor_id: doctorId, full_name: created.full_name, portalLinked: Boolean(linkedUserId) },
    });

    return NextResponse.json(
      {
        message: create_portal_account
          ? `Referred doctor ${created.full_name} (${doctorId}) and Doctor Portal login created.`
          : `Referred doctor ${created.full_name} (${doctorId}) added successfully.`,
        doctor: created,
      },
      { status: 201 }
    );
  } catch (err) {
    await connection.rollback();
    console.error('[Doctors] Create error:', err);
    return NextResponse.json({ message: 'Failed to create referred doctor.' }, { status: 500 });
  } finally {
    connection.release();
  }
}

export async function PUT(request, context) {
  await ensureDoctorSchema();
  const { slug = [] } = await context.params;
  if (slug.length !== 1) return NextResponse.json({ message: 'Not found.' }, { status: 404 });

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  const connection = await pool.getConnection();
  try {
    const id = Number(slug[0]);
    const [[existing]] = await connection.query('SELECT * FROM referred_doctors WHERE id = ?', [id]);
    if (!existing) return NextResponse.json({ message: 'Referred doctor not found.' }, { status: 404 });

    const body = await request.json().catch(() => ({}));
    const {
      full_name,
      specialization = '',
      qualification = '',
      clinic_or_hospital = '',
      phone,
      email = '',
      address = '',
      status = 'Active',
      notes = '',
      create_portal_account = false,
      portal_username = '',
      portal_password = '',
      user_db_id,
    } = body;

    if (!full_name || !phone) {
      return NextResponse.json({ message: 'Full Name and Phone are required.' }, { status: 400 });
    }

    await connection.beginTransaction();

    let linkedUserId = user_db_id !== undefined ? (user_db_id ? Number(user_db_id) : null) : existing.user_db_id;

    if (create_portal_account && !existing.user_db_id) {
      const cleanUsername = String(portal_username || '').trim().toLowerCase();
      const cleanEmail = String(email || '').trim().toLowerCase() || `${cleanUsername}@rahatscan.com`;
      if (!cleanUsername || !portal_password || String(portal_password).length < 6) {
        await connection.rollback();
        return NextResponse.json({ message: 'Portal Username and Password (min 6 chars) are required.' }, { status: 400 });
      }
      const [dups] = await connection.query(
        'SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1',
        [cleanUsername, cleanEmail]
      );
      if (dups.length > 0) {
        await connection.rollback();
        return NextResponse.json({ message: 'Username or email is already used by another account.' }, { status: 409 });
      }
      const nextUserId = await generateSequentialId('users', 'user_id', 'USR', 4, connection);
      const passwordHash = await bcrypt.hash(String(portal_password), 12);
      const [uRes] = await connection.query(
        `INSERT INTO users (user_id, full_name, username, email, phone, password_hash, role, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Doctor', ?)`,
        [nextUserId, String(full_name).trim(), cleanUsername, cleanEmail, String(phone).trim(), passwordHash, status]
      );
      linkedUserId = uRes.insertId;
    }

    await connection.query(
      `UPDATE referred_doctors
       SET user_db_id = ?, full_name = ?, specialization = ?, qualification = ?,
           clinic_or_hospital = ?, phone = ?, email = ?, address = ?, status = ?, notes = ?
       WHERE id = ?`,
      [
        linkedUserId,
        String(full_name).trim(),
        String(specialization || '').trim() || null,
        String(qualification || '').trim() || null,
        String(clinic_or_hospital || '').trim() || null,
        String(phone).trim(),
        String(email || '').trim().toLowerCase() || null,
        String(address || '').trim() || null,
        status,
        String(notes || '').trim() || null,
        id,
      ]
    );

    if (linkedUserId) {
      await connection.query('UPDATE users SET status = ? WHERE id = ? AND role = "Doctor"', [status, linkedUserId]);
    }

    await connection.commit();
    const [[updated]] = await pool.query('SELECT * FROM referred_doctors WHERE id = ?', [id]);

    await logActivity({
      request,
      user: auth.user,
      action: 'REFERRED_DOCTOR_UPDATED',
      module: 'Referred Doctor Management',
      entityType: 'ReferredDoctor',
      entityId: existing.doctor_id,
      newValues: { full_name: updated.full_name, status: updated.status },
    });

    return NextResponse.json({ message: 'Referred doctor updated successfully.', doctor: updated });
  } catch (err) {
    await connection.rollback();
    console.error('[Doctors] Update error:', err);
    return NextResponse.json({ message: 'Failed to update referred doctor.' }, { status: 500 });
  } finally {
    connection.release();
  }
}

export async function PATCH(request, context) {
  await ensureDoctorSchema();
  const { slug = [] } = await context.params;
  if (slug.length !== 2 || slug[1] !== 'status') {
    return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  }

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const id = Number(slug[0]);
    const { status } = await request.json().catch(() => ({}));
    if (!['Active', 'Inactive'].includes(status)) {
      return NextResponse.json({ message: 'Status must be Active or Inactive.' }, { status: 400 });
    }
    const [[existing]] = await pool.query('SELECT * FROM referred_doctors WHERE id = ?', [id]);
    if (!existing) return NextResponse.json({ message: 'Referred doctor not found.' }, { status: 404 });

    await pool.query('UPDATE referred_doctors SET status = ? WHERE id = ?', [status, id]);
    if (existing.user_db_id) {
      await pool.query('UPDATE users SET status = ? WHERE id = ? AND role = "Doctor"', [status, existing.user_db_id]);
    }

    await logActivity({
      request,
      user: auth.user,
      action: status === 'Active' ? 'REFERRED_DOCTOR_ACTIVATED' : 'REFERRED_DOCTOR_DEACTIVATED',
      module: 'Referred Doctor Management',
      entityType: 'ReferredDoctor',
      entityId: existing.doctor_id,
      oldValues: { status: existing.status },
      newValues: { status },
    });

    return NextResponse.json({ message: `Referred doctor ${existing.full_name} is now ${status}.` });
  } catch (err) {
    console.error('[Doctors] Status toggle error:', err);
    return NextResponse.json({ message: 'Failed to update doctor status.' }, { status: 500 });
  }
}
