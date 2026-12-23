import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';
import { ensurePatientGuardianSchema } from '@/lib/database/ensurePatientGuardianSchema';
import { attachOrderTests } from '@/lib/database/ensureMultiTestSchema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Public QR Code Report Verification & Retrieval Endpoint (No Login Required).
 * Accepts receipt_number (RCP-...), order_id (ORD-...), accession_number (ACC-...), or report_id (RPT-...).
 * - If the report is Finalized -> returns the verified official radiology report.
 * - If NOT Finalized yet -> returns a safe "In Progress" status without exposing any draft text or financial details.
 */
export async function GET(_request, context) {
  try {
    const { code: rawCode = '' } = await context.params;
    const code = decodeURIComponent(String(rawCode || '')).trim();
    if (!code || code.length > 80) {
      return NextResponse.json({ found: false, message: 'Invalid receipt or report QR code.' }, { status: 400 });
    }

    await ensurePatientGuardianSchema();

    const [[row]] = await pool.query(
      `SELECT
         po.id AS order_db_id,
         po.order_id,
         po.receipt_number,
         po.accession_number,
         po.test_id_snapshot,
         po.test_title_snapshot,
         po.scan_status,
         po.scan_completed_at,
         po.priority,
         po.created_at AS order_created_at,
         p.patient_id,
         p.full_name AS patient_name,
         p.guardian_relation,
         p.guardian_name,
         p.age,
         p.gender,
         p.phone,
         p.cnic_or_id,
         p.address,
         p.referred_by,
         p.clinical_history,
         rr.id AS report_db_id,
         rr.report_id,
         rr.status AS report_status,
         rr.clinical_indication,
         rr.technique,
         rr.findings,
         rr.impression,
         rr.recommendations,
         rr.finalized_at,
         rr.updated_at AS report_updated_at,
         rr.created_at AS report_created_at,
         rad.full_name AS radiologist_name
       FROM patient_orders po
       JOIN patients p ON p.id = po.patient_db_id
       LEFT JOIN radiology_reports rr ON rr.order_db_id = po.id
       LEFT JOIN users rad ON rad.id = rr.radiologist_id
       WHERE po.receipt_number = ?
          OR po.order_id = ?
          OR po.accession_number = ?
          OR rr.report_id = ?
       ORDER BY po.id DESC
       LIMIT 1`,
      [code, code, code, code]
    );

    if (!row) {
      return NextResponse.json(
        {
          found: false,
          message: `No scan order or report was found for code "${code}". Please verify the QR code on your official slip.`,
        },
        { status: 404 }
      );
    }

    await attachOrderTests([row], 'order_db_id', { includeFees: false });

    const isFinalized = row.report_status === 'Finalized';

    const orderSummary = {
      order_id: row.order_id,
      receipt_number: row.receipt_number,
      accession_number: row.accession_number,
      patient_id: row.patient_id,
      patient_name: row.patient_name,
      guardian_relation: row.guardian_relation,
      guardian_name: row.guardian_name,
      age: row.age,
      gender: row.gender,
      referred_by: row.referred_by,
      test_id_snapshot: row.test_id_snapshot,
      test_title_snapshot: row.test_title_snapshot,
      ordered_tests: row.ordered_tests || [],
      scan_status: row.scan_status,
      created_at: row.order_created_at,
    };

    if (!isFinalized) {
      return NextResponse.json({
        found: true,
        ready: false,
        status: 'In Progress',
        scan_status: row.scan_status || 'Registered',
        report_status: row.report_status || 'Pending',
        order: orderSummary,
        report: null,
      });
    }

    return NextResponse.json({
      found: true,
      ready: true,
      status: 'Finalized',
      scan_status: row.scan_status,
      report_status: 'Finalized',
      order: orderSummary,
      report: {
        id: row.report_db_id,
        report_id: row.report_id,
        order_id: row.order_id,
        receipt_number: row.receipt_number,
        accession_number: row.accession_number,
        patient_id: row.patient_id,
        patient_name: row.patient_name,
        guardian_relation: row.guardian_relation,
        guardian_name: row.guardian_name,
        age: row.age,
        gender: row.gender,
        phone: row.phone,
        cnic_or_id: row.cnic_or_id,
        address: row.address,
        referred_by: row.referred_by,
        clinical_history: row.clinical_history,
        test_id_snapshot: row.test_id_snapshot,
        test_title_snapshot: row.test_title_snapshot,
        ordered_tests: row.ordered_tests || [],
        clinical_indication: row.clinical_indication,
        technique: row.technique,
        findings: row.findings,
        impression: row.impression,
        recommendations: row.recommendations,
        radiologist_name: row.radiologist_name,
        status: 'Finalized',
        scan_completed_at: row.scan_completed_at,
        order_created_at: row.order_created_at,
        finalized_at: row.finalized_at,
        updated_at: row.report_updated_at,
        created_at: row.report_created_at,
      },
    });
  } catch (err) {
    console.error('[Public QR Report] Lookup error:', err);
    return NextResponse.json(
      { found: false, message: 'Unable to check report status right now. Please try again in a moment.' },
      { status: 500 }
    );
  }
}
