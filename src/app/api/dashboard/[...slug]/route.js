import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { ensureMultiTestSchema, attachOrderTests } from '@/lib/database/ensureMultiTestSchema';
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
                  SUM(CASE WHEN scan_status IN ('Registered', 'Verified', 'In Progress') THEN 1 ELSE 0 END) AS pendingScans,
                  SUM(CASE WHEN scan_status IN ('Scan Completed', 'Images Verified') THEN 1 ELSE 0 END) AS pendingVerificationOrUpload,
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
        });
      }

      if (role === 'Radiologist') {
        const [[myAssigned]] = await pool.query(
          `SELECT COUNT(*) AS total FROM patient_orders WHERE assigned_radiologist_id = ? AND scan_status = 'Ready for Reporting'`,
          [auth.user.id]
        );
        const [[myReports]] = await pool.query(
          `SELECT SUM(CASE WHEN status='Draft' THEN 1 ELSE 0 END) AS myDrafts,
                  SUM(CASE WHEN status='Finalized' THEN 1 ELSE 0 END) AS myFinalized
           FROM radiology_reports WHERE radiologist_id = ?`,
          [auth.user.id]
        );
        return NextResponse.json({
          role,
          assignedToMe: myAssigned.total || 0,
          imagesReady: ordersAll.readyForReporting || 0,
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
    await ensureMultiTestSchema();
    const [[[totals]], [byTest], [byPaymentMethod], [recentTransactions]] = await Promise.all([
      pool.query(
        `SELECT COUNT(*) AS totalOrders,
                COALESCE(SUM(test_fee_snapshot), 0) AS grossFees,
                COALESCE(SUM(discount_amount), 0) AS totalDiscounts,
                COALESCE(SUM(net_fee), 0) AS netRevenue,
                COALESCE(SUM(amount_paid), 0) AS totalPaid,
                COALESCE(SUM(net_fee - amount_paid), 0) AS totalDue
         FROM patient_orders`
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
         GROUP BY pot.test_id_snapshot, pot.test_title_snapshot
         ORDER BY netAmount DESC`
      ),
      pool.query(
        `SELECT payment_method, COUNT(*) AS count, COALESCE(SUM(amount_paid), 0) AS totalPaid FROM patient_orders GROUP BY payment_method`
      ),
      pool.query(
        `SELECT po.id, po.order_id, po.receipt_number, p.patient_id, p.full_name AS patient_name,
                po.test_title_snapshot, po.test_fee_snapshot, po.discount_amount, po.discount_reason,
                po.net_fee, po.amount_paid, po.payment_status, po.payment_method,
                u.full_name AS registered_by_name, po.created_at
         FROM patient_orders po
         JOIN patients p ON p.id = po.patient_db_id
         LEFT JOIN users u ON u.id = po.registered_by
         ORDER BY po.id DESC LIMIT 50`
      ),
    ]);
    await attachOrderTests(recentTransactions, 'id');
    return NextResponse.json({ totals, byTest, byPaymentMethod, recentTransactions });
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
