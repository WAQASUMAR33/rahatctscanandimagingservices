import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { generatePatientId, generateOrderIds } from '@/lib/utils/idGenerator';
import { ensureDoctorSchema } from '@/lib/database/ensureDoctorSchema';
import { ensureMultiTestSchema, attachOrderTests } from '@/lib/database/ensureMultiTestSchema';
import { ensurePatientGuardianSchema } from '@/lib/database/ensurePatientGuardianSchema';
import { ensureOrderStatusSchema } from '@/lib/database/ensureOrderStatusSchema';
import { logActivity } from '@/lib/utils/auditLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { slug = [] } = await context.params;
  const { searchParams } = new URL(request.url);

  // GET /api/patients/orders/:id/receipt
  if (slug.length === 3 && slug[0] === 'orders' && slug[2] === 'receipt') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist']);
    if (auth.error) return auth.error;
    try {
      await ensurePatientGuardianSchema();
      const id = Number(slug[1]);
      const [[order]] = await pool.query(
        `SELECT po.*, p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name,
                p.age, p.gender, p.phone,
                p.cnic_or_id, p.address, p.referred_by, p.clinical_history,
                reg.full_name AS registered_by_name, reg.user_id AS registered_by_code, reg.role AS registered_by_role,
                authU.full_name AS discount_authorized_by_name
         FROM patient_orders po
         JOIN patients p ON p.id = po.patient_db_id
         LEFT JOIN users reg ON reg.id = po.registered_by
         LEFT JOIN users authU ON authU.id = po.discount_authorized_by
         WHERE po.id = ?`,
        [id]
      );
      if (!order) return NextResponse.json({ message: 'Order receipt not found.' }, { status: 404 });
      await attachOrderTests([order], 'id');
      return NextResponse.json({ receipt: order });
    } catch (err) {
      console.error('[Patients] Receipt error:', err);
      return NextResponse.json({ message: 'Failed to load receipt.' }, { status: 500 });
    }
  }

  // GET /api/patients/orders
  if (slug.length === 1 && slug[0] === 'orders') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensurePatientGuardianSchema();
      await ensureOrderStatusSchema();
      const status = searchParams.get('status');
      const search = searchParams.get('search');
      const assignedToMe = searchParams.get('assignedToMe');
      const reportStatus = searchParams.get('reportStatus');
      const role = auth.user.role;

      const where = [];
      const params = [];

      if (status && status !== 'All') {
        if (status.includes(',')) {
          const list = status.split(',').map((s) => s.trim()).filter(Boolean);
          where.push(`po.scan_status IN (${list.map(() => '?').join(',')})`);
          params.push(...list);
        } else {
          where.push('po.scan_status = ?');
          params.push(status);
        }
      }
      if (assignedToMe === 'true') {
        if (role === 'Technician') {
          where.push('po.assigned_technician_id = ?');
          params.push(auth.user.id);
        } else if (role === 'Radiologist') {
          where.push('po.assigned_radiologist_id = ?');
          params.push(auth.user.id);
        }
      }
      if (reportStatus === 'Pending') {
        where.push("(rr.id IS NULL OR rr.status <> 'Finalized') AND po.scan_status NOT IN ('Reported', 'Collected', 'Deleted', 'Roll Back')");
      } else if (reportStatus === 'Ready') {
        where.push("rr.status = 'Finalized' AND po.scan_status = 'Reported'");
      } else if (reportStatus === 'Collected') {
        where.push("po.scan_status = 'Collected'");
      }
      if (search && search.trim()) {
        const s = `%${search.trim()}%`;
        where.push(
          '(po.order_id LIKE ? OR po.accession_number LIKE ? OR po.receipt_number LIKE ? OR p.patient_id LIKE ? OR p.full_name LIKE ? OR p.guardian_name LIKE ? OR po.test_title_snapshot LIKE ?)'
        );
        params.push(s, s, s, s, s, s, s);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const includeBilling = role === 'Admin' || role === 'Receptionist';
      const billingCols = includeBilling
        ? 'po.receipt_number, po.test_fee_snapshot, po.discount_amount, po.discount_reason, po.net_fee, po.amount_paid, po.payment_status, po.payment_method,'
        : '';

      const [orders] = await pool.query(
        `SELECT po.id, po.order_id, po.accession_number, po.patient_db_id, po.test_db_id,
                po.test_id_snapshot, po.test_title_snapshot,
                ${billingCols}
                po.priority, po.scan_status, po.technician_notes,
                po.dicom_resend_comment, po.dicom_resend_requested_by, po.dicom_resend_requested_at,
                po.assigned_technician_id, po.assigned_radiologist_id,
                po.patient_verified_at, po.scan_started_at, po.scan_completed_at,
                po.report_collected_at, po.report_collected_by_name, po.created_at, po.updated_at,
                p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name, p.age, p.gender, p.phone, p.referred_by, p.clinical_history,
                tech.full_name AS technician_name,
                rad.full_name AS radiologist_name,
                rreq.full_name AS dicom_resend_requested_by_name,
                reg.full_name AS registered_by_name,
                ds.id AS study_db_id, ds.study_uid, ds.verification_status AS study_verification_status,
                ds.instance_count, ds.source_type AS study_source_type,
                za.id AS archive_db_id, za.archive_id,
                du.upload_status AS drive_upload_status, du.drive_web_link,
                rr.id AS report_db_id, rr.report_id, rr.status AS report_status, rr.finalized_at, rr.printed_count
         FROM patient_orders po
         JOIN patients p ON p.id = po.patient_db_id
         LEFT JOIN users tech ON tech.id = po.assigned_technician_id
         LEFT JOIN users rad ON rad.id = po.assigned_radiologist_id
         LEFT JOIN users rreq ON rreq.id = po.dicom_resend_requested_by
         LEFT JOIN users reg ON reg.id = po.registered_by
         LEFT JOIN dicom_studies ds ON ds.order_db_id = po.id
         LEFT JOIN zip_archives za ON za.order_db_id = po.id
         LEFT JOIN drive_uploads du ON du.order_db_id = po.id
         LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
         ${whereSql}
         ORDER BY CASE WHEN po.scan_status = 'Resend DICOM' THEN 0 ELSE 1 END ASC, po.id DESC LIMIT 100`,
        params
      );

      await attachOrderTests(orders, 'id');
      if (!includeBilling) {
        for (const o of orders) {
          o.ordered_tests = (o.ordered_tests || []).map((t) => ({
            id: t.id,
            test_db_id: t.test_db_id,
            test_id_snapshot: t.test_id_snapshot,
            test_title_snapshot: t.test_title_snapshot,
          }));
        }
      }

      return NextResponse.json({ orders });
    } catch (err) {
      console.error('[Patients] Orders list error:', err);
      return NextResponse.json({ message: 'Failed to load patient orders.' }, { status: 500 });
    }
  }

  // GET /api/patients
  if (slug.length === 0) {
    const auth = await requireAuth(request, ['Admin', 'Receptionist']);
    if (auth.error) return auth.error;
    try {
      await ensurePatientGuardianSchema();
      const search = String(searchParams.get('search') || '').trim();
      const statusFilter = String(searchParams.get('status') || 'All').trim();
      const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
      const limit = Math.min(100, Math.max(5, parseInt(searchParams.get('limit') || '15', 10)));
      const offset = (page - 1) * limit;

      const baseJoins = `
        FROM patients p
        LEFT JOIN users reg_u ON reg_u.id = p.registered_by
        LEFT JOIN (
          SELECT patient_db_id, MAX(id) AS latest_order_id
          FROM patient_orders
          GROUP BY patient_db_id
        ) latest_po ON latest_po.patient_db_id = p.id
        LEFT JOIN patient_orders po ON po.id = latest_po.latest_order_id
        LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
        LEFT JOIN users ord_rad ON ord_rad.id = po.assigned_radiologist_id
        LEFT JOIN users rep_rad ON rep_rad.id = rr.radiologist_id
        LEFT JOIN users tech_u ON tech_u.id = po.assigned_technician_id
      `;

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

      const where = [];
      const params = [];
      if (search) {
        where.push(
          `(p.patient_id LIKE ? OR p.full_name LIKE ? OR p.guardian_name LIKE ? OR p.phone LIKE ? OR p.referred_by LIKE ?
            OR po.order_id LIKE ? OR po.test_title_snapshot LIKE ?
            OR COALESCE(rep_rad.full_name, ord_rad.full_name) LIKE ?)`
        );
        const s = `%${search}%`;
        params.push(s, s, s, s, s, s, s, s);
      }
      if (['Pending', 'DICOM Done', 'Report Prepared', 'Received', 'Roll Back', 'Deleted'].includes(statusFilter)) {
        where.push(`(${statusExpr}) = ?`);
        params.push(statusFilter);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [[[countRow]], [patients], [[statsRow]]] = await Promise.all([
        pool.query(`SELECT COUNT(*) AS total ${baseJoins} ${whereSql}`, params),
        pool.query(
          `SELECT p.id, p.patient_id, p.full_name, p.guardian_relation, p.guardian_name, p.age, p.gender, p.phone, p.cnic_or_id, p.address,
                  p.referred_by, p.clinical_history, p.created_at, p.updated_at,
                  reg_u.full_name AS registered_by_name,
                  (SELECT COUNT(*) FROM patient_orders po_cnt WHERE po_cnt.patient_db_id = p.id) AS total_orders,
                  po.id AS latest_order_db_id,
                  po.order_id,
                  po.accession_number,
                  po.receipt_number,
                  po.test_id_snapshot,
                  po.test_title_snapshot,
                  po.test_fee_snapshot,
                  po.discount_amount,
                  po.net_fee,
                  po.amount_paid,
                  po.payment_status,
                  po.payment_method,
                  po.priority,
                  po.scan_status,
                  po.created_at AS waiting_since,
                  rr.report_id,
                  rr.status AS report_status,
                  rr.finalized_at AS report_prepared_at,
                  po.report_collected_at AS report_received_at,
                  po.report_collected_by_name,
                  COALESCE(rep_rad.full_name, ord_rad.full_name) AS radiologist_name,
                  tech_u.full_name AS technician_name,
                  (${statusExpr}) AS patient_report_status
           ${baseJoins}
           ${whereSql}
           ORDER BY p.id DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset]
        ),
        pool.query(
          `SELECT COUNT(*) AS totalPatients,
                  SUM(CASE WHEN (${statusExpr}) = 'Pending' THEN 1 ELSE 0 END) AS pendingCount,
                  SUM(CASE WHEN (${statusExpr}) = 'Pending' THEN 1 ELSE 0 END) AS waitingCount,
                  SUM(CASE WHEN (${statusExpr}) = 'DICOM Done' THEN 1 ELSE 0 END) AS dicomDoneCount,
                  SUM(CASE WHEN (${statusExpr}) = 'Report Prepared' THEN 1 ELSE 0 END) AS preparedCount,
                  SUM(CASE WHEN (${statusExpr}) = 'Received' THEN 1 ELSE 0 END) AS receivedCount
           ${baseJoins}`
        ),
      ]);
      await attachOrderTests(patients, 'latest_order_db_id');
      return NextResponse.json({
        patients,
        stats: statsRow,
        pagination: { total: countRow.total, page, limit, totalPages: Math.ceil(countRow.total / limit) || 1 },
      });
    } catch (err) {
      console.error('[Patients] List error:', err);
      return NextResponse.json({ message: 'Failed to load patients.' }, { status: 500 });
    }
  }

  // GET /api/patients/:id — ADMIN ONLY: full patient + orders + dropdown options for complete editing
  if (slug.length === 1 && /^\d+$/.test(slug[0])) {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      await Promise.all([ensureDoctorSchema(), ensureMultiTestSchema(), ensurePatientGuardianSchema(), ensureOrderStatusSchema()]);
      const patientDbId = Number(slug[0]);
      const [[patient]] = await pool.query('SELECT * FROM patients WHERE id = ?', [patientDbId]);
      if (!patient) {
        return NextResponse.json({ message: 'Patient record not found.' }, { status: 404 });
      }
      const [[orders], [tests], [doctors], [staff]] = await Promise.all([
        pool.query('SELECT * FROM patient_orders WHERE patient_db_id = ? ORDER BY id DESC', [patientDbId]),
        pool.query('SELECT id, test_id, title, description, fee, status FROM tests ORDER BY title ASC'),
        pool.query("SELECT id, doctor_id, full_name, specialization, clinic_or_hospital FROM referred_doctors WHERE status = 'Active' ORDER BY full_name ASC"),
        pool.query("SELECT id, user_id, full_name, role, status FROM users WHERE status = 'Active' AND role IN ('Admin', 'Technician', 'Radiologist') ORDER BY full_name ASC"),
      ]);
      await attachOrderTests(orders, 'id');
      return NextResponse.json({
        patient,
        orders,
        tests,
        doctors,
        technicians: staff.filter((u) => u.role === 'Technician'),
        radiologists: staff.filter((u) => u.role === 'Radiologist'),
        authorizers: staff.filter((u) => u.role === 'Admin'),
      });
    } catch (err) {
      console.error('[Patients] Admin detail error:', err);
      return NextResponse.json({ message: 'Failed to load full patient record.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function POST(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length !== 1 || slug[0] !== 'register') {
    return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  }

  const auth = await requireAuth(request, ['Admin', 'Receptionist']);
  if (auth.error) return auth.error;

  await Promise.all([ensureDoctorSchema(), ensureMultiTestSchema(), ensurePatientGuardianSchema(), ensureOrderStatusSchema()]);
  const connection = await pool.getConnection();
  try {
    const body = await request.json().catch(() => ({}));
    const {
      existing_patient_db_id,
      full_name,
      guardian_relation = '',
      guardian_name = '',
      age,
      gender,
      phone,
      cnic_or_id = '',
      address = '',
      referred_by = '',
      referred_doctor_id = null,
      clinical_history = '',
      test_db_id,
      test_db_ids,
      discount_amount = 0,
      discount_reason = '',
      discount_authorized_by = null,
      amount_paid,
      payment_method = 'Cash',
      priority = 'Routine',
      assigned_technician_id = null,
      assigned_radiologist_id = null,
    } = body;

    const rawIds = Array.isArray(test_db_ids) && test_db_ids.length > 0 ? test_db_ids : test_db_id ? [test_db_id] : [];
    const selectedTestIds = [...new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];

    if (selectedTestIds.length === 0) {
      return NextResponse.json({ message: 'Please select at least one active diagnostic test.' }, { status: 400 });
    }

    await connection.beginTransaction();

    const placeholders = selectedTestIds.map(() => '?').join(',');
    const [testRows] = await connection.query(
      `SELECT id, test_id, title, fee, status FROM tests WHERE id IN (${placeholders})`,
      selectedTestIds
    );
    if (testRows.length !== selectedTestIds.length) {
      await connection.rollback();
      return NextResponse.json({ message: 'One or more selected diagnostic tests do not exist.' }, { status: 404 });
    }

    // Preserve user selection order & block any Inactive test
    const testById = new Map(testRows.map((r) => [r.id, r]));
    const orderedTests = selectedTestIds.map((tid) => testById.get(tid));
    const inactiveTest = orderedTests.find((t) => t.status !== 'Active');
    if (inactiveTest) {
      await connection.rollback();
      return NextResponse.json(
        {
          message: `Test "${inactiveTest.title}" (${inactiveTest.test_id}) is currently Inactive and cannot be used for new patient registrations.`,
          code: 'INACTIVE_TEST_BLOCKED',
        },
        { status: 400 }
      );
    }

    const testFee = Number(orderedTests.reduce((sum, t) => sum + Number(t.fee || 0), 0).toFixed(2));
    const discountNum = Number(discount_amount || 0);
    if (Number.isNaN(discountNum) || discountNum < 0 || discountNum > testFee) {
      await connection.rollback();
      return NextResponse.json({ message: 'Discount amount must be between 0 and the total standard fee.' }, { status: 400 });
    }

    if (discountNum > 0 && !String(discount_reason || '').trim()) {
      await connection.rollback();
      return NextResponse.json({ message: 'Please provide an authorization reason when applying a discount.' }, { status: 400 });
    }

    const primaryTest = orderedTests[0];
    const combinedTestIds = orderedTests.map((t) => t.test_id).join(', ');
    const combinedTestTitles = orderedTests.map((t) => t.title).join(' + ');

    const netFee = Number((testFee - discountNum).toFixed(2));
    const paidNum = amount_paid === undefined || amount_paid === '' || amount_paid === null ? netFee : Number(amount_paid);
    if (Number.isNaN(paidNum) || paidNum < 0 || paidNum > netFee) {
      await connection.rollback();
      return NextResponse.json({ message: 'Amount paid must be between 0 and the net payable fee.' }, { status: 400 });
    }
    const paymentStatus = paidNum >= netFee ? 'Paid' : paidNum > 0 ? 'Partial' : 'Unpaid';

    let patientDbId = existing_patient_db_id ? Number(existing_patient_db_id) : null;
    let patientRecord;

    if (patientDbId) {
      const [[found]] = await connection.query('SELECT * FROM patients WHERE id = ?', [patientDbId]);
      if (!found) {
        await connection.rollback();
        return NextResponse.json({ message: 'Selected existing patient was not found.' }, { status: 404 });
      }
      patientRecord = found;
    } else {
      if (!full_name || !age || !gender || !phone) {
        await connection.rollback();
        return NextResponse.json({ message: 'Patient Full Name, Age, Gender, and Phone are required.' }, { status: 400 });
      }
      const patientId = await generatePatientId(connection);
      let resolvedRefDoctorId = referred_doctor_id ? Number(referred_doctor_id) : null;
      let resolvedRefByName = String(referred_by || '').trim() || null;

      if (resolvedRefDoctorId) {
        const [[docRow]] = await connection.query(
          'SELECT id, full_name FROM referred_doctors WHERE id = ? LIMIT 1',
          [resolvedRefDoctorId]
        );
        if (docRow) {
          resolvedRefByName = docRow.full_name;
        } else {
          resolvedRefDoctorId = null;
        }
      }

      const cleanGuardianName = String(guardian_name || '').trim() || null;
      const allowedRelations = ['S/O', 'D/O', 'W/O', 'C/O'];
      const cleanGuardianRelation = cleanGuardianName && allowedRelations.includes(String(guardian_relation || '').trim())
        ? String(guardian_relation).trim()
        : null;

      const [patRes] = await connection.query(
        `INSERT INTO patients
          (patient_id, full_name, guardian_relation, guardian_name, age, gender, phone, cnic_or_id, address, referred_by, referred_doctor_id, clinical_history, registered_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          patientId,
          String(full_name).trim(),
          cleanGuardianRelation,
          cleanGuardianName,
          Number(age),
          gender,
          String(phone).trim(),
          String(cnic_or_id || '').trim() || null,
          String(address || '').trim() || null,
          resolvedRefByName,
          resolvedRefDoctorId,
          String(clinical_history || '').trim() || null,
          auth.user.id,
        ]
      );
      patientDbId = patRes.insertId;
      const [[createdPatient]] = await connection.query('SELECT * FROM patients WHERE id = ?', [patientDbId]);
      patientRecord = createdPatient;
    }

    const { orderId, accessionNumber, receiptNumber } = await generateOrderIds(connection);
    const authBy = discountNum > 0 ? (discount_authorized_by ? Number(discount_authorized_by) : auth.user.id) : null;

    const [orderRes] = await connection.query(
      `INSERT INTO patient_orders
        (order_id, accession_number, receipt_number, patient_db_id, test_db_id,
         test_id_snapshot, test_title_snapshot, test_fee_snapshot,
         discount_amount, discount_reason, discount_authorized_by, net_fee, amount_paid,
         payment_status, payment_method, priority, scan_status,
         registered_by, assigned_technician_id, assigned_radiologist_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`,
      [
        orderId,
        accessionNumber,
        receiptNumber,
        patientDbId,
        primaryTest.id,
        combinedTestIds,
        combinedTestTitles,
        testFee.toFixed(2),
        discountNum.toFixed(2),
        discountNum > 0 ? String(discount_reason).trim() : null,
        authBy,
        netFee.toFixed(2),
        paidNum.toFixed(2),
        paymentStatus,
        payment_method,
        ['Routine', 'Urgent', 'STAT'].includes(priority) ? priority : 'Routine',
        auth.user.id,
        assigned_technician_id ? Number(assigned_technician_id) : null,
        assigned_radiologist_id ? Number(assigned_radiologist_id) : null,
      ]
    );

    const newOrderDbId = orderRes.insertId;
    for (const t of orderedTests) {
      await connection.query(
        `INSERT INTO patient_order_tests (order_db_id, test_db_id, test_id_snapshot, test_title_snapshot, test_fee_snapshot)
         VALUES (?, ?, ?, ?, ?)`,
        [newOrderDbId, t.id, t.test_id, t.title, Number(t.fee).toFixed(2)]
      );
    }

    await connection.commit();

    const [[orderDetail]] = await pool.query(
      `SELECT po.*, p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name, p.age, p.gender, p.phone,
              p.cnic_or_id, p.address, p.referred_by, p.clinical_history,
              u.full_name AS registered_by_name, u.user_id AS registered_by_code, u.role AS registered_by_role,
              t.full_name AS technician_name, r.full_name AS radiologist_name
       FROM patient_orders po
       JOIN patients p ON p.id = po.patient_db_id
       LEFT JOIN users u ON u.id = po.registered_by
       LEFT JOIN users t ON t.id = po.assigned_technician_id
       LEFT JOIN users r ON r.id = po.assigned_radiologist_id
       WHERE po.id = ?`,
      [newOrderDbId]
    );
    await attachOrderTests([orderDetail], 'id');

    await logActivity({
      request,
      user: auth.user,
      action: 'PATIENT_ORDER_REGISTERED',
      module: 'Reception',
      entityType: 'Order',
      entityId: orderId,
      newValues: {
        patient_id: patientRecord.patient_id,
        order_id: orderId,
        test_ids: combinedTestIds,
        test_count: orderedTests.length,
        test_fee_snapshot: testFee,
        discount_amount: discountNum,
        net_fee: netFee,
      },
    });

    return NextResponse.json(
      { message: 'Patient registered and scan order created successfully.', patient: patientRecord, order: orderDetail },
      { status: 201 }
    );
  } catch (err) {
    await connection.rollback();
    console.error('[Patients] Register error:', err);
    return NextResponse.json({ message: 'Failed to register patient order.' }, { status: 500 });
  } finally {
    connection.release();
  }
}

export async function PATCH(request, context) {
  const { slug = [] } = await context.params;

  // PATCH /api/patients/:id — ADMIN ONLY: full edit of patient demographics, guardian, referral, order tests, billing, status & assignments
  if (slug.length === 1 && /^\d+$/.test(slug[0])) {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;

    await Promise.all([ensureDoctorSchema(), ensureMultiTestSchema(), ensurePatientGuardianSchema(), ensureOrderStatusSchema()]);
    const patientDbId = Number(slug[0]);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [[existing]] = await connection.query('SELECT * FROM patients WHERE id = ?', [patientDbId]);
      if (!existing) {
        await connection.rollback();
        return NextResponse.json({ message: 'Patient not found.' }, { status: 404 });
      }

      const body = await request.json().catch(() => ({}));
      const fullName = String(body.full_name ?? existing.full_name ?? '').trim();
      if (!fullName) {
        await connection.rollback();
        return NextResponse.json({ message: 'Patient full name is required.' }, { status: 400 });
      }
      const ageNum = body.age !== undefined && body.age !== '' ? Number(body.age) : Number(existing.age);
      if (Number.isNaN(ageNum) || ageNum < 0 || ageNum > 130) {
        await connection.rollback();
        return NextResponse.json({ message: 'Valid patient age is required.' }, { status: 400 });
      }
      const gender = ['Male', 'Female', 'Other'].includes(body.gender) ? body.gender : existing.gender;
      const phone = String(body.phone ?? existing.phone ?? '').trim();
      if (!phone) {
        await connection.rollback();
        return NextResponse.json({ message: 'Patient phone number is required.' }, { status: 400 });
      }

      const cleanGuardianName =
        body.guardian_name !== undefined ? String(body.guardian_name || '').trim() || null : existing.guardian_name;
      const allowedRelations = ['S/O', 'D/O', 'W/O', 'C/O'];
      const requestedRel =
        body.guardian_relation !== undefined ? String(body.guardian_relation || '').trim() : existing.guardian_relation;
      const cleanGuardianRel = cleanGuardianName && allowedRelations.includes(requestedRel) ? requestedRel : null;
      const cnicOrId = body.cnic_or_id !== undefined ? String(body.cnic_or_id || '').trim() || null : existing.cnic_or_id;
      const address = body.address !== undefined ? String(body.address || '').trim() || null : existing.address;
      const clinicalHistory =
        body.clinical_history !== undefined ? String(body.clinical_history || '').trim() || null : existing.clinical_history;

      let referredDoctorId = existing.referred_doctor_id || null;
      let referredBy = body.referred_by !== undefined ? String(body.referred_by || '').trim() || null : existing.referred_by;
      if (body.referred_doctor_id !== undefined) {
        const docIdNum = body.referred_doctor_id ? Number(body.referred_doctor_id) : null;
        if (docIdNum && Number.isInteger(docIdNum) && docIdNum > 0) {
          const [[docRow]] = await connection.query('SELECT id, full_name FROM referred_doctors WHERE id = ?', [docIdNum]);
          if (docRow) {
            referredDoctorId = docRow.id;
            referredBy = docRow.full_name;
          }
        } else {
          referredDoctorId = null;
        }
      }

      await connection.query(
        `UPDATE patients
         SET full_name = ?, guardian_relation = ?, guardian_name = ?, age = ?, gender = ?,
             phone = ?, cnic_or_id = ?, address = ?, referred_doctor_id = ?, referred_by = ?, clinical_history = ?
         WHERE id = ?`,
        [
          fullName,
          cleanGuardianRel,
          cleanGuardianName,
          ageNum,
          gender,
          phone,
          cnicOrId,
          address,
          referredDoctorId,
          referredBy,
          clinicalHistory,
          patientDbId,
        ]
      );

      let updatedOrder = null;
      let oldOrderSnapshot = null;

      if (body.order && body.order.id) {
        const orderId = Number(body.order.id);
        const [[existingOrder]] = await connection.query(
          'SELECT * FROM patient_orders WHERE id = ? AND patient_db_id = ?',
          [orderId, patientDbId]
        );
        if (!existingOrder) {
          await connection.rollback();
          return NextResponse.json({ message: 'Selected patient order not found.' }, { status: 404 });
        }

        oldOrderSnapshot = {
          order_id: existingOrder.order_id,
          test_title_snapshot: existingOrder.test_title_snapshot,
          test_fee_snapshot: existingOrder.test_fee_snapshot,
          discount_amount: existingOrder.discount_amount,
          net_fee: existingOrder.net_fee,
          amount_paid: existingOrder.amount_paid,
          payment_status: existingOrder.payment_status,
          scan_status: existingOrder.scan_status,
          priority: existingOrder.priority,
        };

        const ord = body.order;
        let testDbId = existingOrder.test_db_id;
        let testIdSnapshot = existingOrder.test_id_snapshot;
        let testTitleSnapshot = existingOrder.test_title_snapshot;
        let grossFee = Number(existingOrder.test_fee_snapshot || 0);

        if (Array.isArray(ord.test_db_ids) && ord.test_db_ids.length > 0) {
          const cleanIds = [...new Set(ord.test_db_ids.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];
          if (cleanIds.length === 0) {
            await connection.rollback();
            return NextResponse.json({ message: 'At least one diagnostic test must be selected.' }, { status: 400 });
          }
          const placeholders = cleanIds.map(() => '?').join(', ');
          const [foundTests] = await connection.query(
            `SELECT id, test_id, title, fee FROM tests WHERE id IN (${placeholders})`,
            cleanIds
          );
          if (foundTests.length !== cleanIds.length) {
            await connection.rollback();
            return NextResponse.json({ message: 'One or more selected diagnostic tests were not found.' }, { status: 400 });
          }
          const byId = new Map(foundTests.map((t) => [Number(t.id), t]));
          const orderedTests = cleanIds.map((tid) => byId.get(tid)).filter(Boolean);
          testDbId = orderedTests[0].id;
          testIdSnapshot = orderedTests.map((t) => t.test_id).join(', ');
          testTitleSnapshot = orderedTests.map((t) => t.title).join(' + ');
          grossFee = Number(orderedTests.reduce((sum, t) => sum + Number(t.fee || 0), 0).toFixed(2));

          await connection.query('DELETE FROM patient_order_tests WHERE order_db_id = ?', [orderId]);
          for (const t of orderedTests) {
            await connection.query(
              `INSERT INTO patient_order_tests (order_db_id, test_db_id, test_id_snapshot, test_title_snapshot, test_fee_snapshot)
               VALUES (?, ?, ?, ?, ?)`,
              [orderId, t.id, t.test_id, t.title, Number(t.fee || 0)]
            );
          }
        }

        const rawDiscount = ord.discount_amount !== undefined ? Number(ord.discount_amount || 0) : Number(existingOrder.discount_amount || 0);
        if (Number.isNaN(rawDiscount) || rawDiscount < 0 || rawDiscount > grossFee) {
          await connection.rollback();
          return NextResponse.json({ message: `Discount must be between 0 and ${grossFee}.` }, { status: 400 });
        }
        const safeDiscount = Number(rawDiscount.toFixed(2));
        const netFee = Number(Math.max(0, grossFee - safeDiscount).toFixed(2));
        const rawPaid = ord.amount_paid !== undefined && ord.amount_paid !== '' ? Number(ord.amount_paid) : Number(existingOrder.amount_paid || 0);
        if (Number.isNaN(rawPaid) || rawPaid < 0) {
          await connection.rollback();
          return NextResponse.json({ message: 'Amount paid must be 0 or greater.' }, { status: 400 });
        }
        const safePaid = Number(Math.min(netFee, rawPaid).toFixed(2));
        const paymentStatus = safePaid >= netFee ? 'Paid' : safePaid > 0 ? 'Partial' : 'Unpaid';

        const allowedMethods = ['Cash', 'Card', 'Bank Transfer', 'Online'];
        const paymentMethod = allowedMethods.includes(ord.payment_method) ? ord.payment_method : existingOrder.payment_method;
        const allowedPriorities = ['Routine', 'Urgent', 'STAT'];
        const priority = allowedPriorities.includes(ord.priority) ? ord.priority : existingOrder.priority;
        const allowedScanStatuses = [
          'Pending',
          'Registered',
          'Verified',
          'In Progress',
          'Scan Completed',
          'DICOM Done',
          'Images Verified',
          'Ready for Reporting',
          'Reported',
          'Collected',
          'Roll Back',
          'Deleted',
        ];
        const scanStatus = allowedScanStatuses.includes(ord.scan_status) ? ord.scan_status : existingOrder.scan_status;

        const discountReason =
          ord.discount_reason !== undefined ? String(ord.discount_reason || '').trim() || null : existingOrder.discount_reason;
        const discountAuthorizedBy =
          ord.discount_authorized_by !== undefined
            ? ord.discount_authorized_by
              ? Number(ord.discount_authorized_by)
              : null
            : existingOrder.discount_authorized_by;
        const assignedTechId =
          ord.assigned_technician_id !== undefined
            ? ord.assigned_technician_id
              ? Number(ord.assigned_technician_id)
              : null
            : existingOrder.assigned_technician_id;
        const assignedRadId =
          ord.assigned_radiologist_id !== undefined
            ? ord.assigned_radiologist_id
              ? Number(ord.assigned_radiologist_id)
              : null
            : existingOrder.assigned_radiologist_id;
        const techNotes =
          ord.technician_notes !== undefined ? String(ord.technician_notes || '').trim() || null : existingOrder.technician_notes;
        const collectedByName =
          ord.report_collected_by_name !== undefined
            ? String(ord.report_collected_by_name || '').trim() || null
            : existingOrder.report_collected_by_name;

        await connection.query(
          `UPDATE patient_orders
           SET test_db_id = ?, test_id_snapshot = ?, test_title_snapshot = ?, test_fee_snapshot = ?,
               discount_amount = ?, discount_reason = ?, discount_authorized_by = ?,
               net_fee = ?, amount_paid = ?, payment_status = ?, payment_method = ?,
               priority = ?, scan_status = ?,
               assigned_technician_id = ?, assigned_radiologist_id = ?,
               technician_notes = ?, report_collected_by_name = ?
           WHERE id = ? AND patient_db_id = ?`,
          [
            testDbId,
            testIdSnapshot,
            testTitleSnapshot,
            grossFee,
            safeDiscount,
            discountReason,
            discountAuthorizedBy,
            netFee,
            safePaid,
            paymentStatus,
            paymentMethod,
            priority,
            scanStatus,
            assignedTechId,
            assignedRadId,
            techNotes,
            collectedByName,
            orderId,
            patientDbId,
          ]
        );

        const [[refreshedOrd]] = await connection.query(
          `SELECT po.*, p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name,
                  p.age, p.gender, p.phone, p.cnic_or_id, p.address, p.referred_by, p.clinical_history,
                  u.full_name AS registered_by_name, u.user_id AS registered_by_code, u.role AS registered_by_role
           FROM patient_orders po
           JOIN patients p ON p.id = po.patient_db_id
           LEFT JOIN users u ON u.id = po.registered_by
           WHERE po.id = ?`,
          [orderId]
        );
        if (refreshedOrd) {
          await attachOrderTests([refreshedOrd], 'id');
        }
        updatedOrder = refreshedOrd;
      }

      await connection.commit();

      await logActivity({
        request,
        user: auth.user,
        action: 'PATIENT_RECORD_UPDATED',
        module: 'Patient Management',
        entityType: 'Patient',
        entityId: existing.patient_id,
        oldValues: {
          full_name: existing.full_name,
          guardian_relation: existing.guardian_relation,
          guardian_name: existing.guardian_name,
          phone: existing.phone,
          referred_by: existing.referred_by,
          order: oldOrderSnapshot,
        },
        newValues: {
          full_name: fullName,
          guardian_relation: cleanGuardianRel,
          guardian_name: cleanGuardianName,
          phone,
          referred_by: referredBy,
          order: updatedOrder
            ? {
                order_id: updatedOrder.order_id,
                test_title_snapshot: updatedOrder.test_title_snapshot,
                test_fee_snapshot: updatedOrder.test_fee_snapshot,
                discount_amount: updatedOrder.discount_amount,
                net_fee: updatedOrder.net_fee,
                amount_paid: updatedOrder.amount_paid,
                payment_status: updatedOrder.payment_status,
                scan_status: updatedOrder.scan_status,
                priority: updatedOrder.priority,
              }
            : null,
        },
      });

      const [[updated]] = await pool.query('SELECT * FROM patients WHERE id = ?', [patientDbId]);
      return NextResponse.json({
        message: 'Patient record updated successfully.',
        patient: updated,
        order: updatedOrder,
      });
    } catch (err) {
      await connection.rollback();
      console.error('[Patients] Update error:', err);
      return NextResponse.json({ message: 'Failed to update patient record.' }, { status: 500 });
    } finally {
      connection.release();
    }
  }

  if (slug.length !== 3 || slug[0] !== 'orders') {
    return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  }

  const id = Number(slug[1]);
  const sub = slug[2];

  // PATCH /api/patients/orders/:id/scan-workflow
  if (sub === 'scan-workflow') {
    const auth = await requireAuth(request, ['Admin', 'Technician']);
    if (auth.error) return auth.error;
    try {
      await ensureOrderStatusSchema();
      const { action, technician_notes, assigned_technician_id, assigned_radiologist_id } =
        await request.json().catch(() => ({}));
      const [[order]] = await pool.query('SELECT * FROM patient_orders WHERE id = ?', [id]);
      if (!order) return NextResponse.json({ message: 'Patient order not found.' }, { status: 404 });

      let nextStatus = order.scan_status;
      const updates = [];
      const params = [];

      if (action === 'dicom_done') {
        nextStatus = 'DICOM Done';
        updates.push(
          'scan_status = ?',
          'scan_completed_at = NOW()',
          'dicom_resend_comment = NULL',
          'dicom_resend_requested_by = NULL',
          'dicom_resend_requested_at = NULL'
        );
        params.push(nextStatus);
        if (!order.assigned_technician_id && auth.user.role === 'Technician') {
          updates.push('assigned_technician_id = ?');
          params.push(auth.user.id);
        }
      } else if (action === 'roll_back') {
        nextStatus = 'Roll Back';
        updates.push('scan_status = ?');
        params.push(nextStatus);
        if (!order.assigned_technician_id && auth.user.role === 'Technician') {
          updates.push('assigned_technician_id = ?');
          params.push(auth.user.id);
        }
      } else if (action === 'delete_order') {
        nextStatus = 'Deleted';
        updates.push('scan_status = ?');
        params.push(nextStatus);
        if (!order.assigned_technician_id && auth.user.role === 'Technician') {
          updates.push('assigned_technician_id = ?');
          params.push(auth.user.id);
        }
      } else if (action === 'restore_pending') {
        nextStatus = 'Pending';
        updates.push('scan_status = ?');
        params.push(nextStatus);
      } else if (action === 'verify_patient') {
        nextStatus = 'Verified';
        updates.push('scan_status = ?', 'patient_verified_at = NOW()');
        params.push(nextStatus);
        if (!order.assigned_technician_id && auth.user.role === 'Technician') {
          updates.push('assigned_technician_id = ?');
          params.push(auth.user.id);
        }
      } else if (action === 'start_scan') {
        nextStatus = 'In Progress';
        updates.push('scan_status = ?', 'scan_started_at = NOW()');
        params.push(nextStatus);
        if (!order.assigned_technician_id && auth.user.role === 'Technician') {
          updates.push('assigned_technician_id = ?');
          params.push(auth.user.id);
        }
      } else if (action === 'complete_scan') {
        nextStatus = 'Scan Completed';
        updates.push('scan_status = ?', 'scan_completed_at = NOW()');
        params.push(nextStatus);
      } else if (action === 'ready_for_reporting') {
        nextStatus = 'Ready for Reporting';
        updates.push('scan_status = ?');
        params.push(nextStatus);
      } else if (action !== 'assign') {
        return NextResponse.json({ message: 'Invalid scan workflow action.' }, { status: 400 });
      }

      if (technician_notes !== undefined) {
        updates.push('technician_notes = ?');
        params.push(String(technician_notes));
      }
      if (assigned_technician_id !== undefined) {
        updates.push('assigned_technician_id = ?');
        params.push(assigned_technician_id ? Number(assigned_technician_id) : null);
      }
      if (assigned_radiologist_id !== undefined) {
        updates.push('assigned_radiologist_id = ?');
        params.push(assigned_radiologist_id ? Number(assigned_radiologist_id) : null);
      }

      if (updates.length > 0) {
        params.push(id);
        await pool.query(`UPDATE patient_orders SET ${updates.join(', ')} WHERE id = ?`, params);
      }

      await logActivity({
        request,
        user: auth.user,
        action: `SCAN_WORKFLOW_${String(action).toUpperCase()}`,
        module: 'Technician Workflow',
        entityType: 'Order',
        entityId: order.order_id,
        oldValues: { scan_status: order.scan_status },
        newValues: { scan_status: nextStatus },
      });

      const [[updated]] = await pool.query('SELECT * FROM patient_orders WHERE id = ?', [id]);
      return NextResponse.json({ message: 'Scan workflow updated successfully.', order: updated });
    } catch (err) {
      console.error('[Patients] Scan workflow error:', err);
      return NextResponse.json({ message: 'Failed to update scan workflow.' }, { status: 500 });
    }
  }

  // PATCH /api/patients/orders/:id/request-resend-dicom — Radiologist/Admin asks Technologist to resend DICOM with comment
  if (sub === 'request-resend-dicom') {
    const auth = await requireAuth(request, ['Admin', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureOrderStatusSchema();
      const { comment = '' } = await request.json().catch(() => ({}));
      const trimmedComment = String(comment || '').trim().slice(0, 1000);
      if (!trimmedComment) {
        return NextResponse.json(
          { message: 'Please enter a comment explaining what is missing or needs to be resent.' },
          { status: 400 }
        );
      }

      const [[order]] = await pool.query('SELECT * FROM patient_orders WHERE id = ?', [id]);
      if (!order) return NextResponse.json({ message: 'Patient order not found.' }, { status: 404 });

      await pool.query(
        `UPDATE patient_orders
         SET scan_status = 'Resend DICOM',
             dicom_resend_comment = ?,
             dicom_resend_requested_by = ?,
             dicom_resend_requested_at = NOW()
         WHERE id = ?`,
        [trimmedComment, auth.user.id, id]
      );

      await logActivity({
        request,
        user: auth.user,
        action: 'DICOM_RESEND_REQUESTED',
        module: 'Radiology Workflow',
        entityType: 'Order',
        entityId: order.order_id,
        oldValues: { scan_status: order.scan_status },
        newValues: { scan_status: 'Resend DICOM', dicom_resend_comment: trimmedComment },
      });

      const [[updated]] = await pool.query('SELECT * FROM patient_orders WHERE id = ?', [id]);
      return NextResponse.json({
        message: 'Resend DICOM request sent to Technologist.',
        order: updated,
      });
    } catch (err) {
      console.error('[Patients] Request resend DICOM error:', err);
      return NextResponse.json({ message: 'Failed to send DICOM resend request.' }, { status: 500 });
    }
  }

  // PATCH /api/patients/orders/:id/collect-report
  if (sub === 'collect-report') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist']);
    if (auth.error) return auth.error;
    try {
      const { collected_by_name } = await request.json().catch(() => ({}));
      if (!collected_by_name || !String(collected_by_name).trim()) {
        return NextResponse.json({ message: 'Recipient name (collected_by_name) is required.' }, { status: 400 });
      }
      const [[order]] = await pool.query(
        `SELECT po.*, rr.status AS report_status
         FROM patient_orders po
         LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
         WHERE po.id = ?`,
        [id]
      );
      if (!order) return NextResponse.json({ message: 'Order not found.' }, { status: 404 });
      if (order.report_status !== 'Finalized') {
        return NextResponse.json(
          { message: 'Cannot mark as collected before the radiologist finalizes the report.' },
          { status: 400 }
        );
      }

      await pool.query(
        `UPDATE patient_orders
         SET scan_status = 'Collected', report_collected_at = NOW(), report_collected_by_name = ?, report_handed_by = ?
         WHERE id = ?`,
        [String(collected_by_name).trim(), auth.user.id, id]
      );

      await logActivity({
        request,
        user: auth.user,
        action: 'REPORT_COLLECTED',
        module: 'Reception',
        entityType: 'Order',
        entityId: order.order_id,
        newValues: { collected_by_name: String(collected_by_name).trim() },
      });

      return NextResponse.json({ message: 'Report collection recorded successfully.' });
    } catch (err) {
      console.error('[Patients] Collection error:', err);
      return NextResponse.json({ message: 'Failed to record report collection.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function DELETE(request, context) {
  const { slug = [] } = await context.params;

  // DELETE /api/patients/:id — ADMIN ONLY: permanently delete patient record & linked orders/reports
  if (slug.length === 1 && /^\d+$/.test(slug[0])) {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;

    const patientDbId = Number(slug[0]);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [[patient]] = await connection.query('SELECT * FROM patients WHERE id = ?', [patientDbId]);
      if (!patient) {
        await connection.rollback();
        return NextResponse.json({ message: 'Patient record not found.' }, { status: 404 });
      }

      const [orders] = await connection.query(
        'SELECT id, order_id, receipt_number FROM patient_orders WHERE patient_db_id = ?',
        [patientDbId]
      );
      const orderIds = orders.map((o) => o.id);

      let reportsDeleted = 0;
      let studiesUnlinked = 0;

      // Unlink any attached DICOM studies cleanly (reverts them to Unmatched without corrupting CT image storage)
      if (orderIds.length > 0) {
        const orderPlaceholders = orderIds.map(() => '?').join(', ');
        const [unlinkRes] = await connection.query(
          `UPDATE dicom_studies
           SET patient_db_id = NULL, order_db_id = NULL, match_status = 'Unmatched'
           WHERE patient_db_id = ? OR order_db_id IN (${orderPlaceholders})`,
          [patientDbId, ...orderIds]
        );
        studiesUnlinked = unlinkRes.affectedRows || 0;

        await connection.query(
          `UPDATE zip_archives SET order_db_id = NULL WHERE order_db_id IN (${orderPlaceholders})`,
          orderIds
        );
        await connection.query(
          `UPDATE drive_uploads SET order_db_id = NULL WHERE order_db_id IN (${orderPlaceholders})`,
          orderIds
        );

        const [repDel] = await connection.query(
          `DELETE FROM radiology_reports WHERE order_db_id IN (${orderPlaceholders})`,
          orderIds
        );
        reportsDeleted = repDel.affectedRows || 0;

        await connection.query(
          `DELETE FROM patient_order_tests WHERE order_db_id IN (${orderPlaceholders})`,
          orderIds
        );
        await connection.query(
          `DELETE FROM patient_orders WHERE id IN (${orderPlaceholders})`,
          orderIds
        );
      } else {
        const [unlinkRes] = await connection.query(
          `UPDATE dicom_studies
           SET patient_db_id = NULL, order_db_id = NULL, match_status = 'Unmatched'
           WHERE patient_db_id = ?`,
          [patientDbId]
        );
        studiesUnlinked = unlinkRes.affectedRows || 0;
      }

      await connection.query('DELETE FROM patients WHERE id = ?', [patientDbId]);
      await connection.commit();

      await logActivity({
        request,
        user: auth.user,
        action: 'PATIENT_RECORD_DELETED',
        module: 'Patient Management',
        entityType: 'Patient',
        entityId: patient.patient_id,
        oldValues: {
          id: patient.id,
          patient_id: patient.patient_id,
          full_name: patient.full_name,
          phone: patient.phone,
          orders_deleted: orderIds.length,
          reports_deleted: reportsDeleted,
          studies_unlinked: studiesUnlinked,
        },
      });

      return NextResponse.json({
        message: `Patient ${patient.full_name} (${patient.patient_id}) deleted permanently (${orderIds.length} order(s), ${reportsDeleted} report(s) removed).`,
        deleted: {
          id: patient.id,
          patient_id: patient.patient_id,
          full_name: patient.full_name,
          orders_deleted: orderIds.length,
          reports_deleted: reportsDeleted,
          studies_unlinked: studiesUnlinked,
        },
      });
    } catch (err) {
      await connection.rollback();
      console.error('[Patients] Delete error:', err);
      return NextResponse.json({ message: 'Failed to delete patient record.' }, { status: 500 });
    } finally {
      connection.release();
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}
