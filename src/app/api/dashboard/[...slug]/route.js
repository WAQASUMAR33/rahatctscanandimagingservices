import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { ensureMultiTestSchema, attachOrderTests } from '@/lib/database/ensureMultiTestSchema';
import { ensureDoctorSchema } from '@/lib/database/ensureDoctorSchema';
import { logActivity } from '@/lib/utils/auditLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { slug = [] } = await context.params;
  const { searchParams } = new URL(request.url);
  const section = slug[0];

  if (section === 'summary') {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    try {
      const role = auth.user.role;

      // Parallelize all independent aggregate queries for minimal latency
      const [
        [[patientsCount]],
        [[ordersToday]],
        [[ordersAll]],
        [[testsCount]],
        [[studiesCount]],
        [[reportsCount]],
        [[archivesCount]],
        [[uploadsCount]],
      ] = await Promise.all([
        pool.query('SELECT COUNT(*) AS total FROM patients'),
        pool.query(
          'SELECT COUNT(*) AS total, COALESCE(SUM(net_fee), 0) AS revenue, COALESCE(SUM(discount_amount), 0) AS discounts FROM patient_orders WHERE created_at >= CURDATE()'
        ),
        pool.query(
          `SELECT COUNT(*) AS totalOrders,
                  COALESCE(SUM(net_fee), 0) AS totalRevenue,
                  COALESCE(SUM(amount_paid), 0) AS totalCollected,
                  COALESCE(SUM(discount_amount), 0) AS totalDiscounts,
                  SUM(CASE WHEN scan_status IN ('Pending', 'Registered', 'Verified', 'In Progress') THEN 1 ELSE 0 END) AS pendingScans,
                  SUM(CASE WHEN scan_status IN ('Scan Completed', 'DICOM Done', 'Images Verified') THEN 1 ELSE 0 END) AS pendingVerificationOrUpload,
                  SUM(CASE WHEN scan_status = 'Ready for Reporting' THEN 1 ELSE 0 END) AS readyForReporting,
                  SUM(CASE WHEN scan_status = 'Reported' THEN 1 ELSE 0 END) AS readyReports,
                  SUM(CASE WHEN scan_status = 'Collected' THEN 1 ELSE 0 END) AS collectedReports
           FROM patient_orders`
        ),
        pool.query(`SELECT COUNT(*) AS total, SUM(CASE WHEN status='Active' THEN 1 ELSE 0 END) AS activeCount FROM tests`),
        pool.query(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN match_status='Unmatched' THEN 1 ELSE 0 END) AS unmatchedCount,
                  SUM(CASE WHEN verification_status='Pending' THEN 1 ELSE 0 END) AS pendingVerification,
                  SUM(CASE WHEN verification_status='Verified' THEN 1 ELSE 0 END) AS verifiedCount
           FROM dicom_studies`
        ),
        pool.query(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN status='Draft' THEN 1 ELSE 0 END) AS draftCount,
                  SUM(CASE WHEN status='Finalized' THEN 1 ELSE 0 END) AS finalizedCount
           FROM radiology_reports`
        ),
        pool.query('SELECT COUNT(*) AS total FROM zip_archives'),
        pool.query(
          `SELECT COUNT(*) AS total, SUM(CASE WHEN upload_status IN ('Uploaded','Staged') THEN 1 ELSE 0 END) AS completed FROM drive_uploads`
        ),
      ]);

      if (role === 'Admin') {
        const [[[usersCount]], [[dicomCfg]], [recentActivity]] = await Promise.all([
          pool.query(
            `SELECT COUNT(*) AS total,
                    SUM(CASE WHEN status='Active' THEN 1 ELSE 0 END) AS activeUsers,
                    SUM(CASE WHEN role='Admin' THEN 1 ELSE 0 END) AS admins,
                    SUM(CASE WHEN role='Receptionist' THEN 1 ELSE 0 END) AS receptionists,
                    SUM(CASE WHEN role='Technician' THEN 1 ELSE 0 END) AS technicians,
                    SUM(CASE WHEN role='Radiologist' THEN 1 ELSE 0 END) AS radiologists
             FROM users`
          ),
          pool.query(
            'SELECT machine_manufacturer, machine_model, connection_status, dicom_transfer_status, last_successful_study_reception, conformance_verified FROM dicom_config ORDER BY id ASC LIMIT 1'
          ),
          pool.query(
            'SELECT id, username_snapshot, role_snapshot, action, module, entity_id, created_at FROM activity_logs ORDER BY id DESC LIMIT 10'
          ),
        ]);
        return NextResponse.json({
          role,
          patients: patientsCount.total,
          today: ordersToday,
          orders: ordersAll,
          tests: testsCount,
          users: usersCount,
          studies: studiesCount,
          reports: reportsCount,
          archives: archivesCount.total,
          uploads: uploadsCount,
          dicom: dicomCfg || null,
          recentActivity,
        });
      }

      if (role === 'Receptionist') {
        const [recentOrders] = await pool.query(
          `SELECT po.order_id, po.receipt_number, p.patient_id, p.full_name, po.test_title_snapshot, po.net_fee, po.scan_status, po.created_at
           FROM patient_orders po JOIN patients p ON p.id = po.patient_db_id ORDER BY po.id DESC LIMIT 8`
        );
        return NextResponse.json({
          role,
          patients: patientsCount.total,
          todayOrders: ordersToday.total,
          todayRevenue: ordersToday.revenue,
          activeTests: testsCount.activeCount,
          pendingReports: (ordersAll.totalOrders || 0) - (ordersAll.readyReports || 0) - (ordersAll.collectedReports || 0),
          readyReports: ordersAll.readyReports || 0,
          collectedReports: ordersAll.collectedReports || 0,
          recentOrders,
        });
      }

      if (role === 'Technician') {
        const [[myAssigned]] = await pool.query(
          `SELECT COUNT(*) AS total FROM patient_orders WHERE assigned_technician_id = ? AND scan_status NOT IN ('Reported', 'Collected')`,
          [auth.user.id]
        );
        return NextResponse.json({
          role,
          newPatients: ordersAll.pendingScans || 0,
          myAssigned: myAssigned.total || 0,
          pendingScans: ordersAll.pendingScans || 0,
          studiesTotal: studiesCount.total || 0,
          pendingVerification: studiesCount.pendingVerification || 0,
          zipArchives: archivesCount.total || 0,
          driveUploads: uploadsCount.completed || 0,
          completedReports: reportsCount.finalizedCount || 0,
        });
      }

      if (role === 'Radiologist') {
        const [[[myAssigned]], [[dicomDoneReady]], [[myReports]]] = await Promise.all([
          pool.query(
            `SELECT COUNT(*) AS total
             FROM patient_orders po
             LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
             WHERE po.assigned_radiologist_id = ?
               AND (rr.id IS NULL OR rr.status <> 'Finalized')
               AND po.scan_status NOT IN ('Reported', 'Collected', 'Deleted', 'Roll Back')`,
            [auth.user.id]
          ),
          pool.query(
            `SELECT COUNT(*) AS total
             FROM patient_orders po
             LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
             WHERE po.scan_status = 'DICOM Done'
               AND (rr.id IS NULL OR rr.status <> 'Finalized')`
          ),
          pool.query(
            `SELECT SUM(CASE WHEN status='Draft' THEN 1 ELSE 0 END) AS myDrafts,
                    SUM(CASE WHEN status='Finalized' THEN 1 ELSE 0 END) AS myFinalized
             FROM radiology_reports WHERE radiologist_id = ?`,
            [auth.user.id]
          ),
        ]);
        return NextResponse.json({
          role,
          assignedToMe: myAssigned.total || 0,
          imagesReady: dicomDoneReady.total || 0,
          verifiedStudies: studiesCount.verifiedCount || 0,
          draftReports: myReports.myDrafts || 0,
          finalizedReports: myReports.myFinalized || 0,
          totalFinalized: reportsCount.finalizedCount || 0,
        });
      }

      return NextResponse.json({ message: 'Unknown role.' }, { status: 403 });
    } catch (err) {
      console.error('[Dashboard] Summary error:', err);
      return NextResponse.json({ message: 'Failed to load dashboard summary.' }, { status: 500 });
    }
  }

  if (section === 'financials') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    await Promise.all([ensureMultiTestSchema(), ensureDoctorSchema()]);

    const receptionistId = String(searchParams.get('receptionistId') || '').trim();
    const technicianId = String(searchParams.get('technicianId') || '').trim();
    const radiologistId = String(searchParams.get('radiologistId') || '').trim();
    const referredDoctor = String(searchParams.get('referredDoctor') || '').trim();
    const paymentStatus = String(searchParams.get('paymentStatus') || '').trim();
    const dateFrom = String(searchParams.get('dateFrom') || '').trim();
    const dateTo = String(searchParams.get('dateTo') || '').trim();
    const search = String(searchParams.get('search') || '').trim();

    const baseJoins = `
      JOIN patients p ON p.id = po.patient_db_id
      LEFT JOIN users rec_u ON rec_u.id = po.registered_by
      LEFT JOIN (
        SELECT order_db_id, MAX(verified_by) AS verified_by
        FROM dicom_studies
        WHERE order_db_id IS NOT NULL
        GROUP BY order_db_id
      ) ds_v ON ds_v.order_db_id = po.id
      LEFT JOIN users tech_u ON tech_u.id = COALESCE(po.assigned_technician_id, ds_v.verified_by)
      LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
      LEFT JOIN users rad_u ON rad_u.id = COALESCE(rr.radiologist_id, po.assigned_radiologist_id)
      LEFT JOIN referred_doctors rd ON rd.id = p.referred_doctor_id
    `;

    const where = [];
    const params = [];

    if (receptionistId && receptionistId !== 'All' && Number.isInteger(Number(receptionistId))) {
      where.push('po.registered_by = ?');
      params.push(Number(receptionistId));
    }
    if (technicianId && technicianId !== 'All' && Number.isInteger(Number(technicianId))) {
      where.push('COALESCE(po.assigned_technician_id, ds_v.verified_by) = ?');
      params.push(Number(technicianId));
    }
    if (radiologistId && radiologistId !== 'All' && Number.isInteger(Number(radiologistId))) {
      where.push('COALESCE(rr.radiologist_id, po.assigned_radiologist_id) = ?');
      params.push(Number(radiologistId));
    }
    if (referredDoctor && referredDoctor !== 'All') {
      if (referredDoctor === '__SELF__') {
        where.push("(p.referred_doctor_id IS NULL AND (p.referred_by IS NULL OR TRIM(p.referred_by) = '' OR LOWER(TRIM(p.referred_by)) IN ('self', 'self / walk-in', 'walk-in')))");
      } else if (referredDoctor.startsWith('id:')) {
        const docId = Number(referredDoctor.slice(3));
        const [[docRow]] = await pool.query('SELECT id, full_name FROM referred_doctors WHERE id = ? LIMIT 1', [docId]);
        if (docRow) {
          where.push('(p.referred_doctor_id = ? OR LOWER(TRIM(p.referred_by)) = LOWER(?))');
          params.push(docRow.id, docRow.full_name.trim());
        } else if (Number.isInteger(docId) && docId > 0) {
          where.push('p.referred_doctor_id = ?');
          params.push(docId);
        }
      } else {
        where.push('LOWER(TRIM(COALESCE(rd.full_name, p.referred_by, ""))) = LOWER(?)');
        params.push(referredDoctor);
      }
    }
    if (paymentStatus && ['Paid', 'Partial', 'Unpaid'].includes(paymentStatus)) {
      where.push('po.payment_status = ?');
      params.push(paymentStatus);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where.push('DATE(po.created_at) >= ?');
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where.push('DATE(po.created_at) <= ?');
      params.push(dateTo);
    }
    if (search) {
      const s = `%${search}%`;
      where.push(
        `(po.receipt_number LIKE ? OR po.order_id LIKE ? OR p.patient_id LIKE ? OR p.full_name LIKE ?
          OR po.test_title_snapshot LIKE ? OR COALESCE(rd.full_name, p.referred_by, '') LIKE ?
          OR COALESCE(rec_u.full_name, '') LIKE ? OR COALESCE(tech_u.full_name, '') LIKE ?
          OR COALESCE(rad_u.full_name, '') LIKE ?)`
      );
      params.push(s, s, s, s, s, s, s, s, s);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [
      [[totals]],
      [byTest],
      [byPaymentMethod],
      [recentTransactions],
      [staffUsers],
      [doctorsList],
      [distinctRefNames],
    ] = await Promise.all([
      pool.query(
        `SELECT COUNT(*) AS totalOrders,
                COALESCE(SUM(po.test_fee_snapshot), 0) AS grossFees,
                COALESCE(SUM(po.discount_amount), 0) AS totalDiscounts,
                COALESCE(SUM(po.net_fee), 0) AS netRevenue,
                COALESCE(SUM(po.amount_paid), 0) AS totalPaid,
                COALESCE(SUM(po.net_fee - po.amount_paid), 0) AS totalDue
         FROM patient_orders po
         ${baseJoins}
         ${whereSql}`,
        params
      ),
      pool.query(
        `SELECT pot.test_id_snapshot,
                pot.test_title_snapshot,
                COUNT(*) AS orderCount,
                COALESCE(SUM(pot.test_fee_snapshot), 0) AS grossAmount,
                COALESCE(SUM(
                  CASE WHEN po.test_fee_snapshot > 0
                    THEN ROUND(po.discount_amount * (pot.test_fee_snapshot / po.test_fee_snapshot), 2)
                    ELSE 0
                  END
                ), 0) AS discountAmount,
                COALESCE(SUM(
                  pot.test_fee_snapshot -
                  CASE WHEN po.test_fee_snapshot > 0
                    THEN ROUND(po.discount_amount * (pot.test_fee_snapshot / po.test_fee_snapshot), 2)
                    ELSE 0
                  END
                ), 0) AS netAmount
         FROM patient_order_tests pot
         JOIN patient_orders po ON po.id = pot.order_db_id
         ${baseJoins}
         ${whereSql}
         GROUP BY pot.test_id_snapshot, pot.test_title_snapshot
         ORDER BY netAmount DESC`,
        params
      ),
      pool.query(
        `SELECT po.payment_method, COUNT(*) AS count, COALESCE(SUM(po.amount_paid), 0) AS totalPaid
         FROM patient_orders po
         ${baseJoins}
         ${whereSql}
         GROUP BY po.payment_method`,
        params
      ),
      pool.query(
        `SELECT po.id, po.order_id, po.receipt_number, p.patient_id, p.full_name AS patient_name,
                po.test_title_snapshot, po.test_fee_snapshot, po.discount_amount, po.discount_reason,
                po.net_fee, po.amount_paid, po.payment_status, po.payment_method,
                po.registered_by, rec_u.full_name AS registered_by_name,
                COALESCE(po.assigned_technician_id, ds_v.verified_by) AS technician_id,
                tech_u.full_name AS technician_name,
                COALESCE(rr.radiologist_id, po.assigned_radiologist_id) AS radiologist_id,
                rad_u.full_name AS radiologist_name,
                p.referred_doctor_id,
                COALESCE(rd.full_name, NULLIF(TRIM(p.referred_by), ''), 'Self / Walk-in') AS referred_doctor_name,
                po.created_at
         FROM patient_orders po
         ${baseJoins}
         ${whereSql}
         ORDER BY po.id DESC LIMIT 1000`,
        params
      ),
      pool.query(
        `SELECT id, user_id, full_name, role, status
         FROM users
         WHERE role IN ('Admin', 'Receptionist', 'Technician', 'Radiologist')
         ORDER BY full_name ASC`
      ),
      pool.query(
        `SELECT id, doctor_id, full_name, specialization, status
         FROM referred_doctors
         ORDER BY full_name ASC`
      ),
      pool.query(
        `SELECT DISTINCT TRIM(referred_by) AS ref_name
         FROM patients
         WHERE referred_by IS NOT NULL AND TRIM(referred_by) <> ''
         ORDER BY ref_name ASC`
      ),
    ]);

    await attachOrderTests(recentTransactions, 'id');

    const receptionists = staffUsers.filter((u) => u.role === 'Receptionist' || u.role === 'Admin');
    const technicians = staffUsers.filter((u) => u.role === 'Technician');
    const radiologists = staffUsers.filter((u) => u.role === 'Radiologist');

    const doctorNameSet = new Set(doctorsList.map((d) => d.full_name.trim().toLowerCase()));
    const extraRefNames = distinctRefNames
      .map((r) => r.ref_name)
      .filter((name) => name && !doctorNameSet.has(name.toLowerCase()) && !['self', 'self / walk-in', 'walk-in'].includes(name.toLowerCase()));

    return NextResponse.json({
      totals,
      byTest,
      byPaymentMethod,
      recentTransactions,
      filterOptions: {
        receptionists,
        technicians,
        radiologists,
        referredDoctors: doctorsList,
        extraReferredNames: extraRefNames,
      },
    });
  }

  if (section === 'analytics') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    await ensureMultiTestSchema();
    const [[statusBreakdown], [topTests], [staffWorkload]] = await Promise.all([
      pool.query('SELECT scan_status, COUNT(*) AS count FROM patient_orders GROUP BY scan_status'),
      pool.query(
        `SELECT pot.test_title_snapshot AS title,
                COUNT(*) AS count,
                COALESCE(SUM(pot.test_fee_snapshot), 0) AS revenue
         FROM patient_order_tests pot
         GROUP BY pot.test_title_snapshot
         ORDER BY count DESC LIMIT 10`
      ),
      pool.query(
        `SELECT u.user_id, u.full_name, u.role, u.status,
                (SELECT COUNT(*) FROM patient_orders WHERE registered_by = u.id) AS registeredCount,
                (SELECT COUNT(*) FROM patient_orders WHERE assigned_technician_id = u.id) AS techAssignedCount,
                (SELECT COUNT(*) FROM radiology_reports WHERE radiologist_id = u.id AND status = 'Finalized') AS finalizedReportsCount
         FROM users u ORDER BY u.role, u.full_name`
      ),
    ]);
    return NextResponse.json({ statusBreakdown, topTests, staffWorkload });
  }

  if (section === 'activity-logs') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(5, parseInt(searchParams.get('limit') || '25', 10)));
    const offset = (page - 1) * limit;
    const role = searchParams.get('role');
    const search = searchParams.get('search');
    const where = [];
    const params = [];
    if (role && role !== 'All') {
      where.push('role_snapshot = ?');
      params.push(role);
    }
    if (search && search.trim()) {
      const s = `%${search.trim()}%`;
      where.push('(action LIKE ? OR username_snapshot LIKE ? OR entity_id LIKE ? OR module LIKE ?)');
      params.push(s, s, s, s);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [[[countRow]], [logs]] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total FROM activity_logs ${whereSql}`, params),
      pool.query(`SELECT * FROM activity_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
    ]);
    return NextResponse.json({
      logs,
      pagination: { total: countRow.total, page, limit, totalPages: Math.ceil(countRow.total / limit) || 1 },
    });
  }

  if (section === 'settings') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    const [rows] = await pool.query('SELECT * FROM system_settings ORDER BY category, setting_key');
    return NextResponse.json({ settings: rows });
  }

  if (section === 'center-info') {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const [rows] = await pool.query(
      `SELECT setting_key, setting_value FROM system_settings
       WHERE setting_key IN ('center_name', 'center_address', 'center_phone', 'center_email', 'currency_symbol', 'max_reception_discount_percent')`
    );
    const info = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));
    return NextResponse.json({ info });
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function PUT(request, context) {
  const { slug = [] } = await context.params;
  if (slug[0] !== 'settings') return NextResponse.json({ message: 'Not found.' }, { status: 404 });

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const { settings } = await request.json().catch(() => ({}));
    if (!Array.isArray(settings)) {
      return NextResponse.json({ message: 'settings array is required.' }, { status: 400 });
    }
    const updates = [];
    for (const item of settings) {
      if (!item.setting_key) continue;
      await pool.query('UPDATE system_settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?', [
        String(item.setting_value ?? ''),
        auth.user.id,
        item.setting_key,
      ]);
      updates.push({ key: item.setting_key, value: item.setting_value });
    }
    await logActivity({
      request,
      user: auth.user,
      action: 'SETTINGS_UPDATED',
      module: 'Settings',
      entityType: 'SystemSettings',
      entityId: 'system_settings',
      newValues: updates,
    });
    const [rows] = await pool.query('SELECT * FROM system_settings ORDER BY category, setting_key');
    return NextResponse.json({ message: 'System settings saved successfully.', settings: rows });
  } catch (err) {
    console.error('[Dashboard] Settings update error:', err);
    return NextResponse.json({ message: 'Failed to update settings.' }, { status: 500 });
  }
}
