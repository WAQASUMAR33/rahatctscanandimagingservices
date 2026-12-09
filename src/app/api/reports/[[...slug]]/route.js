import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { generateReportId } from '@/lib/utils/idGenerator';
import { attachOrderTests } from '@/lib/database/ensureMultiTestSchema';
import { ensurePatientGuardianSchema } from '@/lib/database/ensurePatientGuardianSchema';
import { logActivity } from '@/lib/utils/auditLogger';
import { isRichHtml, sanitizeRichHtml, stripHtmlToText } from '@/lib/utils/richText';

function cleanReportField(value = '') {
  const str = String(value ?? '').trim();
  if (!str) return '';
  if (!isRichHtml(str)) return str;
  return stripHtmlToText(str) ? sanitizeRichHtml(str) : '';
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { slug = [] } = await context.params;
  const { searchParams } = new URL(request.url);

  // GET /api/reports/by-order/:orderId
  if (slug.length === 2 && slug[0] === 'by-order') {
    const auth = await requireAuth(request, ['Admin', 'Radiologist', 'Receptionist']);
    if (auth.error) return auth.error;
    try {
      await ensurePatientGuardianSchema();
      const orderId = Number(slug[1]);
      const [[report]] = await pool.query(
        `SELECT rr.*,
                po.order_id, po.accession_number, po.test_id_snapshot, po.test_title_snapshot, po.scan_status,
                p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name, p.age, p.gender, p.phone, p.cnic_or_id, p.address, p.referred_by, p.clinical_history,
                rad.full_name AS radiologist_name,
                ds.id AS study_db_id, ds.study_uid
         FROM radiology_reports rr
         JOIN patient_orders po ON po.id = rr.order_db_id
         JOIN patients p ON p.id = po.patient_db_id
         LEFT JOIN users rad ON rad.id = rr.radiologist_id
         LEFT JOIN dicom_studies ds ON ds.id = rr.study_db_id
         WHERE rr.order_db_id = ?`,
        [orderId]
      );
      if (!report) return NextResponse.json({ report: null });
      if (auth.user.role === 'Receptionist' && report.status !== 'Finalized') {
        return NextResponse.json({ message: 'Draft reports are restricted to Radiologists.' }, { status: 403 });
      }
      await attachOrderTests([report], 'order_db_id', {
        includeFees: ['Admin', 'Receptionist'].includes(auth.user.role),
      });
      return NextResponse.json({ report });
    } catch (err) {
      console.error('[Reports] By order error:', err);
      return NextResponse.json({ message: 'Failed to load report.' }, { status: 500 });
    }
  }

  // GET /api/reports
  if (slug.length === 0) {
    const auth = await requireAuth(request, ['Admin', 'Radiologist', 'Receptionist']);
    if (auth.error) return auth.error;
    try {
      await ensurePatientGuardianSchema();
      const status = searchParams.get('status');
      const mineOnly = searchParams.get('mineOnly');
      const search = searchParams.get('search');
      const role = auth.user.role;
      const where = [];
      const params = [];

      if (role === 'Receptionist') {
        where.push("rr.status = 'Finalized'");
      } else if (status && ['Draft', 'Finalized'].includes(status)) {
        where.push('rr.status = ?');
        params.push(status);
      }
      if (mineOnly === 'true' && role === 'Radiologist') {
        where.push('rr.radiologist_id = ?');
        params.push(auth.user.id);
      }
      if (search && search.trim()) {
        const s = `%${search.trim()}%`;
        where.push('(rr.report_id LIKE ? OR po.order_id LIKE ? OR p.patient_id LIKE ? OR p.full_name LIKE ? OR p.guardian_name LIKE ? OR po.test_title_snapshot LIKE ?)');
        params.push(s, s, s, s, s, s);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [reports] = await pool.query(
        `SELECT rr.*,
                po.order_id, po.accession_number, po.test_id_snapshot, po.test_title_snapshot,
                po.scan_status, po.report_collected_at, po.report_collected_by_name, po.created_at AS order_created_at,
                p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name, p.age, p.gender, p.phone, p.cnic_or_id, p.address, p.referred_by, p.clinical_history,
                rad.full_name AS radiologist_name, rad.user_id AS radiologist_user_id,
                ds.study_uid
         FROM radiology_reports rr
         JOIN patient_orders po ON po.id = rr.order_db_id
         JOIN patients p ON p.id = po.patient_db_id
         LEFT JOIN users rad ON rad.id = rr.radiologist_id
         LEFT JOIN dicom_studies ds ON ds.id = rr.study_db_id
         ${whereSql}
         ORDER BY rr.updated_at DESC LIMIT 100`,
        params
      );
      await attachOrderTests(reports, 'order_db_id', {
        includeFees: ['Admin', 'Receptionist'].includes(auth.user.role),
      });
      return NextResponse.json({ reports });
    } catch (err) {
      console.error('[Reports] List error:', err);
      return NextResponse.json({ message: 'Failed to load radiology reports.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function POST(request, context) {
  const { slug = [] } = await context.params;

  // POST /api/reports/save — RADIOLOGIST ONLY
  if (slug.length === 1 && slug[0] === 'save') {
    const auth = await requireAuth(request, ['Radiologist']);
    if (auth.error) return auth.error;
    try {
      const {
        order_db_id,
        study_db_id = null,
        clinical_indication = '',
        technique = '',
        findings = '',
        impression = '',
        recommendations = '',
        status = 'Draft',
      } = await request.json().catch(() => ({}));

      if (!order_db_id) return NextResponse.json({ message: 'Patient order ID is required.' }, { status: 400 });
      if (!['Draft', 'Finalized'].includes(status)) {
        return NextResponse.json({ message: 'Report status must be Draft or Finalized.' }, { status: 400 });
      }
      const cleanIndication = cleanReportField(clinical_indication);
      const cleanTechnique = cleanReportField(technique);
      const cleanFindings = cleanReportField(findings);
      const cleanImpression = cleanReportField(impression);
      const cleanRecommendations = cleanReportField(recommendations);

      if (status === 'Finalized' && (!stripHtmlToText(cleanFindings) || !stripHtmlToText(cleanImpression))) {
        return NextResponse.json(
          { message: 'Findings and Impression are required before finalizing a medical report.' },
          { status: 400 }
        );
      }

      const [[order]] = await pool.query('SELECT * FROM patient_orders WHERE id = ?', [Number(order_db_id)]);
      if (!order) return NextResponse.json({ message: 'Patient order not found.' }, { status: 404 });

      let resolvedStudyId = study_db_id ? Number(study_db_id) : null;
      if (!resolvedStudyId) {
        const [[studyRow]] = await pool.query('SELECT id FROM dicom_studies WHERE order_db_id = ? ORDER BY id DESC LIMIT 1', [order.id]);
        resolvedStudyId = studyRow?.id || null;
      }

      const [[existing]] = await pool.query('SELECT * FROM radiology_reports WHERE order_db_id = ?', [order.id]);
      let reportDbId;
      let reportCode;

      if (existing) {
        if (existing.status === 'Finalized') {
          return NextResponse.json(
            { message: 'Finalized radiology reports are locked and cannot be overwritten.' },
            { status: 400 }
          );
        }
        await pool.query(
          `UPDATE radiology_reports
           SET study_db_id = ?, radiologist_id = ?, clinical_indication = ?, technique = ?,
               findings = ?, impression = ?, recommendations = ?, status = ?,
               finalized_at = CASE WHEN ? = 'Finalized' THEN NOW() ELSE finalized_at END
           WHERE id = ?`,
          [
            resolvedStudyId,
            auth.user.id,
            cleanIndication,
            cleanTechnique,
            cleanFindings,
            cleanImpression,
            cleanRecommendations,
            status,
            status,
            existing.id,
          ]
        );
        reportDbId = existing.id;
        reportCode = existing.report_id;
      } else {
        reportCode = await generateReportId();
        const [ins] = await pool.query(
          `INSERT INTO radiology_reports
            (report_id, order_db_id, study_db_id, radiologist_id, clinical_indication, technique,
             findings, impression, recommendations, status, finalized_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            reportCode,
            order.id,
            resolvedStudyId,
            auth.user.id,
            cleanIndication,
            cleanTechnique,
            cleanFindings,
            cleanImpression,
            cleanRecommendations,
            status,
            status === 'Finalized' ? new Date() : null,
          ]
        );
        reportDbId = ins.insertId;
      }

      if (status === 'Finalized') {
        await pool.query(
          `UPDATE patient_orders
           SET assigned_radiologist_id = ?,
               scan_status = CASE WHEN scan_status <> 'Collected' THEN 'Reported' ELSE scan_status END
           WHERE id = ?`,
          [auth.user.id, order.id]
        );
      } else if (!order.assigned_radiologist_id) {
        await pool.query('UPDATE patient_orders SET assigned_radiologist_id = ? WHERE id = ?', [auth.user.id, order.id]);
      }

      await logActivity({
        request,
        user: auth.user,
        action: status === 'Finalized' ? 'RADIOLOGY_REPORT_FINALIZED' : 'RADIOLOGY_REPORT_DRAFT_SAVED',
        module: 'Radiology Reporting',
        entityType: 'RadiologyReport',
        entityId: reportCode,
        newValues: { order_id: order.order_id, status },
      });

      const [[saved]] = await pool.query('SELECT * FROM radiology_reports WHERE id = ?', [reportDbId]);
      return NextResponse.json({
        message: status === 'Finalized' ? `Report ${reportCode} finalized and released to Reception.` : `Draft report ${reportCode} saved.`,
        report: saved,
      });
    } catch (err) {
      console.error('[Reports] Save error:', err);
      return NextResponse.json({ message: 'Failed to save radiology report.' }, { status: 500 });
    }
  }

  // POST /api/reports/:id/print
  if (slug.length === 2 && slug[1] === 'print') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      const id = Number(slug[0]);
      const [[report]] = await pool.query('SELECT * FROM radiology_reports WHERE id = ?', [id]);
      if (!report) return NextResponse.json({ message: 'Report not found.' }, { status: 404 });
      if (report.status !== 'Finalized') {
        return NextResponse.json({ message: 'Only finalized reports can be printed.' }, { status: 400 });
      }
      await pool.query('UPDATE radiology_reports SET printed_count = printed_count + 1, last_printed_at = NOW() WHERE id = ?', [id]);
      await logActivity({
        request,
        user: auth.user,
        action: 'REPORT_PRINTED',
        module: 'Reports',
        entityType: 'RadiologyReport',
        entityId: report.report_id,
      });
      return NextResponse.json({ message: 'Print count recorded.', printed_count: (report.printed_count || 0) + 1 });
    } catch (err) {
      console.error('[Reports] Print error:', err);
      return NextResponse.json({ message: 'Failed to record report print.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}
