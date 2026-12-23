import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { generateReportId } from '@/lib/utils/idGenerator';
import { attachOrderTests } from '@/lib/database/ensureMultiTestSchema';
import { ensurePatientGuardianSchema } from '@/lib/database/ensurePatientGuardianSchema';
import { ensureReportTemplatesSchema } from '@/lib/database/ensureReportTemplatesSchema';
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

  // GET /api/reports/templates — Admin & Radiologist custom CT report templates
  if (slug.length === 1 && slug[0] === 'templates') {
    const auth = await requireAuth(request, ['Admin', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureReportTemplatesSchema();
      const [templates] = await pool.query(
        `SELECT rt.*, u.full_name AS created_by_name
         FROM report_templates rt
         LEFT JOIN users u ON u.id = rt.created_by
         WHERE rt.is_shared = 1 OR rt.created_by = ?
         ORDER BY rt.category ASC, rt.title ASC`,
        [auth.user.id]
      );
      return NextResponse.json({ templates });
    } catch (err) {
      console.error('[Reports] List templates error:', err);
      return NextResponse.json({ message: 'Failed to load custom report templates.' }, { status: 500 });
    }
  }

  // GET /api/reports/by-order/:orderId
  if (slug.length === 2 && slug[0] === 'by-order') {
    const auth = await requireAuth(request, ['Admin', 'Radiologist', 'Receptionist', 'Technician']);
    if (auth.error) return auth.error;
    try {
      await ensurePatientGuardianSchema();
      const orderId = Number(slug[1]);
      const [[report]] = await pool.query(
        `SELECT rr.*,
                po.order_id, po.accession_number, po.test_id_snapshot, po.test_title_snapshot, po.scan_status,
                po.scan_completed_at, po.created_at AS order_created_at,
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
      if (['Receptionist', 'Technician'].includes(auth.user.role) && report.status !== 'Finalized') {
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
    const auth = await requireAuth(request, ['Admin', 'Radiologist', 'Receptionist', 'Technician']);
    if (auth.error) return auth.error;
    try {
      await ensurePatientGuardianSchema();
      const status = searchParams.get('status');
      const mineOnly = searchParams.get('mineOnly');
      const search = searchParams.get('search');
      const role = auth.user.role;
      const where = [];
      const params = [];

      if (role === 'Receptionist' || role === 'Technician') {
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
                COALESCE(rr.study_db_id, ds.id) AS study_db_id,
                po.order_id, po.accession_number, po.test_id_snapshot, po.test_title_snapshot,
                po.scan_status, po.scan_completed_at, po.report_collected_at, po.report_collected_by_name, po.created_at AS order_created_at,
                p.patient_id, p.full_name AS patient_name, p.guardian_relation, p.guardian_name, p.age, p.gender, p.phone, p.cnic_or_id, p.address, p.referred_by, p.clinical_history,
                rad.full_name AS radiologist_name, rad.user_id AS radiologist_user_id,
                ds.study_uid, ds.verification_status AS study_verification_status, ds.storage_status AS study_storage_status
         FROM radiology_reports rr
         JOIN patient_orders po ON po.id = rr.order_db_id
         JOIN patients p ON p.id = po.patient_db_id
         LEFT JOIN users rad ON rad.id = rr.radiologist_id
         LEFT JOIN (
           SELECT order_db_id, MAX(id) AS latest_study_id
           FROM dicom_studies
           WHERE order_db_id IS NOT NULL
           GROUP BY order_db_id
         ) ds_latest ON ds_latest.order_db_id = po.id
         LEFT JOIN dicom_studies ds ON ds.id = COALESCE(rr.study_db_id, ds_latest.latest_study_id)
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

  // POST /api/reports/templates — Create custom saved CT report template
  if (slug.length === 1 && slug[0] === 'templates') {
    const auth = await requireAuth(request, ['Admin', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureReportTemplatesSchema();
      const body = await request.json().catch(() => ({}));
      const title = String(body.title || '').trim().slice(0, 160);
      const category = String(body.category || 'General CT').trim().slice(0, 80) || 'General CT';
      const technique = cleanReportField(body.technique || '');
      const findingsHtml = cleanReportField(body.findings_html || body.findings || '');
      const impressionHtml = cleanReportField(body.impression_html || body.impression || '');
      const recommendationsHtml = cleanReportField(body.recommendations_html || body.recommendations || '');
      const isShared = body.is_shared === false ? 0 : 1;

      if (!title || !stripHtmlToText(findingsHtml)) {
        return NextResponse.json(
          { message: 'Template title and findings content are required.' },
          { status: 400 }
        );
      }

      const [res] = await pool.query(
        `INSERT INTO report_templates
          (title, category, technique, findings_html, impression_html, recommendations_html, is_shared, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [title, category, technique || null, findingsHtml, impressionHtml || null, recommendationsHtml || null, isShared, auth.user.id]
      );

      const [[created]] = await pool.query(
        `SELECT rt.*, u.full_name AS created_by_name
         FROM report_templates rt LEFT JOIN users u ON u.id = rt.created_by
         WHERE rt.id = ?`,
        [res.insertId]
      );

      await logActivity({
        request,
        user: auth.user,
        action: 'REPORT_TEMPLATE_CREATED',
        module: 'Radiology Reporting',
        entityType: 'ReportTemplate',
        entityId: String(res.insertId),
        newValues: { title, category, is_shared: Boolean(isShared) },
      });

      return NextResponse.json({ message: `Template "${title}" saved.`, template: created }, { status: 201 });
    } catch (err) {
      console.error('[Reports] Create template error:', err);
      return NextResponse.json({ message: 'Failed to save report template.' }, { status: 500 });
    }
  }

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
      const wasFinalized = existing?.status === 'Finalized';
      let reportDbId;
      let reportCode;

      if (existing) {
        await pool.query(
          `UPDATE radiology_reports
           SET study_db_id = ?, radiologist_id = ?, clinical_indication = ?, technique = ?,
               findings = ?, impression = ?, recommendations = ?, status = ?,
               finalized_at = CASE WHEN ? = 'Finalized' THEN COALESCE(finalized_at, NOW()) ELSE finalized_at END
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
      } else if (wasFinalized) {
        await pool.query(
          `UPDATE patient_orders
           SET scan_status = CASE WHEN scan_status = 'Reported' THEN 'Ready for Reporting' ELSE scan_status END
           WHERE id = ?`,
          [order.id]
        );
      } else if (!order.assigned_radiologist_id) {
        await pool.query('UPDATE patient_orders SET assigned_radiologist_id = ? WHERE id = ?', [auth.user.id, order.id]);
      }

      const auditAction = wasFinalized
        ? status === 'Finalized'
          ? 'RADIOLOGY_REPORT_AMENDED'
          : 'RADIOLOGY_REPORT_REOPENED_DRAFT'
        : status === 'Finalized'
          ? 'RADIOLOGY_REPORT_FINALIZED'
          : 'RADIOLOGY_REPORT_DRAFT_SAVED';

      await logActivity({
        request,
        user: auth.user,
        action: auditAction,
        module: 'Radiology Reporting',
        entityType: 'RadiologyReport',
        entityId: reportCode,
        oldValues: existing ? { status: existing.status } : null,
        newValues: { order_id: order.order_id, status },
      });

      const [[saved]] = await pool.query('SELECT * FROM radiology_reports WHERE id = ?', [reportDbId]);
      const responseMsg = wasFinalized
        ? status === 'Finalized'
          ? `Finalized report ${reportCode} updated and saved successfully.`
          : `Report ${reportCode} reopened and saved as Draft.`
        : status === 'Finalized'
          ? `Report ${reportCode} finalized and released to Reception.`
          : `Draft report ${reportCode} saved.`;

      return NextResponse.json({
        message: responseMsg,
        report: saved,
      });
    } catch (err) {
      console.error('[Reports] Save error:', err);
      return NextResponse.json({ message: 'Failed to save radiology report.' }, { status: 500 });
    }
  }

  // POST /api/reports/:id/print
  if (slug.length === 2 && slug[1] === 'print') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist', 'Radiologist', 'Technician']);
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

export async function PATCH(request, context) {
  const { slug = [] } = await context.params;

  // PATCH /api/reports/templates/:id
  if (slug.length === 2 && slug[0] === 'templates') {
    const auth = await requireAuth(request, ['Admin', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureReportTemplatesSchema();
      const id = Number(slug[1]);
      const [[existing]] = await pool.query('SELECT * FROM report_templates WHERE id = ?', [id]);
      if (!existing) return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
      if (auth.user.role !== 'Admin' && existing.created_by !== auth.user.id) {
        return NextResponse.json({ message: 'You can only edit templates you created.' }, { status: 403 });
      }

      const body = await request.json().catch(() => ({}));
      const title = String(body.title ?? existing.title).trim().slice(0, 160);
      const category = String(body.category ?? existing.category).trim().slice(0, 80) || 'General CT';
      const technique = body.technique !== undefined ? cleanReportField(body.technique) : existing.technique;
      const findingsHtml =
        body.findings_html !== undefined || body.findings !== undefined
          ? cleanReportField(body.findings_html ?? body.findings)
          : existing.findings_html;
      const impressionHtml =
        body.impression_html !== undefined || body.impression !== undefined
          ? cleanReportField(body.impression_html ?? body.impression)
          : existing.impression_html;
      const recommendationsHtml =
        body.recommendations_html !== undefined || body.recommendations !== undefined
          ? cleanReportField(body.recommendations_html ?? body.recommendations)
          : existing.recommendations_html;
      const isShared = body.is_shared !== undefined ? (body.is_shared ? 1 : 0) : existing.is_shared;

      if (!title || !stripHtmlToText(findingsHtml)) {
        return NextResponse.json({ message: 'Template title and findings content are required.' }, { status: 400 });
      }

      await pool.query(
        `UPDATE report_templates
         SET title = ?, category = ?, technique = ?, findings_html = ?, impression_html = ?, recommendations_html = ?, is_shared = ?
         WHERE id = ?`,
        [title, category, technique || null, findingsHtml, impressionHtml || null, recommendationsHtml || null, isShared, id]
      );

      const [[updated]] = await pool.query(
        `SELECT rt.*, u.full_name AS created_by_name
         FROM report_templates rt LEFT JOIN users u ON u.id = rt.created_by
         WHERE rt.id = ?`,
        [id]
      );

      return NextResponse.json({ message: `Template "${title}" updated.`, template: updated });
    } catch (err) {
      console.error('[Reports] Update template error:', err);
      return NextResponse.json({ message: 'Failed to update report template.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function DELETE(request, context) {
  const { slug = [] } = await context.params;

  // DELETE /api/reports/templates/:id
  if (slug.length === 2 && slug[0] === 'templates') {
    const auth = await requireAuth(request, ['Admin', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      await ensureReportTemplatesSchema();
      const id = Number(slug[1]);
      const [[existing]] = await pool.query('SELECT * FROM report_templates WHERE id = ?', [id]);
      if (!existing) return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
      if (auth.user.role !== 'Admin' && existing.created_by !== auth.user.id) {
        return NextResponse.json({ message: 'You can only delete templates you created.' }, { status: 403 });
      }

      await pool.query('DELETE FROM report_templates WHERE id = ?', [id]);
      return NextResponse.json({ message: `Template "${existing.title}" deleted.` });
    } catch (err) {
      console.error('[Reports] Delete template error:', err);
      return NextResponse.json({ message: 'Failed to delete report template.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}
