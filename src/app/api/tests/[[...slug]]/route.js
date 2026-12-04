import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { previewNextTestId, generateSequentialId } from '@/lib/utils/idGenerator';
import { ensureMultiTestSchema } from '@/lib/database/ensureMultiTestSchema';
import { logActivity } from '@/lib/utils/auditLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { slug = [] } = await context.params;
  const { searchParams } = new URL(request.url);

  // GET /api/tests/active
  if (slug[0] === 'active') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      const search = String(searchParams.get('search') || '').trim();
      const where = ["status = 'Active'"];
      const params = [];
      if (search) {
        where.push('(test_id LIKE ? OR title LIKE ?)');
        params.push(`%${search}%`, `%${search}%`);
      }
      const [tests] = await pool.query(
        `SELECT id, test_id, title, fee, description, status, created_at, updated_at
         FROM tests WHERE ${where.join(' AND ')} ORDER BY title ASC`,
        params
      );
      return NextResponse.json({ tests });
    } catch (err) {
      console.error('[Tests] Fetch active error:', err);
      return NextResponse.json({ message: 'Failed to load active diagnostic tests.' }, { status: 500 });
    }
  }

  // GET /api/tests/next-id
  if (slug[0] === 'next-id') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const test_id = await previewNextTestId();
      return NextResponse.json({ test_id });
    } catch (err) {
      console.error('[Tests] Next ID error:', err);
      return NextResponse.json({ message: 'Failed to generate next Test ID.' }, { status: 500 });
    }
  }

  // GET /api/tests — Admin ONLY
  if (slug.length === 0) {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
      const limit = Math.min(100, Math.max(5, parseInt(searchParams.get('limit') || '10', 10)));
      const offset = (page - 1) * limit;
      const search = String(searchParams.get('search') || '').trim();
      const status = String(searchParams.get('status') || 'All');
      const sortBy = String(searchParams.get('sortBy') || 'created_at');
      const sortOrder = String(searchParams.get('sortOrder') || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

      const allowedSortCols = {
        test_id: 't.test_id',
        title: 't.title',
        fee: 't.fee',
        status: 't.status',
        created_at: 't.created_at',
        updated_at: 't.updated_at',
      };
      const orderCol = allowedSortCols[sortBy] || 't.created_at';

      const where = [];
      const params = [];
      if (search) {
        where.push('(t.test_id LIKE ? OR t.title LIKE ? OR t.description LIKE ?)');
        const s = `%${search}%`;
        params.push(s, s, s);
      }
      if (status === 'Active' || status === 'Inactive') {
        where.push('t.status = ?');
        params.push(status);
      }

      await ensureMultiTestSchema();
      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [[[countRow]], [tests], [[stats]]] = await Promise.all([
        pool.query(`SELECT COUNT(*) AS total FROM tests t ${whereSql}`, params),
        pool.query(
          `SELECT t.*, (
             SELECT COUNT(DISTINCT pot.order_db_id) FROM patient_order_tests pot WHERE pot.test_db_id = t.id
           ) AS usage_count
           FROM tests t ${whereSql} ORDER BY ${orderCol} ${sortOrder} LIMIT ? OFFSET ?`,
          [...params, limit, offset]
        ),
        pool.query(
          `SELECT COUNT(*) AS totalTests,
                  SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS activeTests,
                  SUM(CASE WHEN status = 'Inactive' THEN 1 ELSE 0 END) AS inactiveTests,
                  COALESCE(AVG(CASE WHEN status = 'Active' THEN fee END), 0) AS averageFee
           FROM tests`
        ),
      ]);

      return NextResponse.json({
        tests,
        stats,
        pagination: { total: countRow.total, page, limit, totalPages: Math.ceil(countRow.total / limit) || 1 },
      });
    } catch (err) {
      console.error('[Tests] List error:', err);
      return NextResponse.json({ message: 'Failed to load diagnostic tests.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Test endpoint not found.' }, { status: 404 });
}

export async function POST(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length !== 0) {
    return NextResponse.json({ message: 'Test endpoint not found.' }, { status: 404 });
  }

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const { title, fee, description = '', status = 'Active' } = await request.json().catch(() => ({}));
    if (!title || !String(title).trim()) {
      return NextResponse.json({ message: 'Test title is required.' }, { status: 400 });
    }
    const numericFee = Number(fee);
    if (fee === undefined || fee === null || fee === '' || Number.isNaN(numericFee) || numericFee < 0) {
      return NextResponse.json({ message: 'Valid non-negative numeric test fee is required.' }, { status: 400 });
    }
    if (!['Active', 'Inactive'].includes(status)) {
      return NextResponse.json({ message: 'Status must be Active or Inactive.' }, { status: 400 });
    }

    const testId = await generateSequentialId('tests', 'test_id', 'TST', 4);
    const [result] = await pool.query(
      `INSERT INTO tests (test_id, title, fee, description, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [testId, String(title).trim(), numericFee.toFixed(2), String(description || '').trim(), status, auth.user.id, auth.user.id]
    );
    const [[created]] = await pool.query('SELECT * FROM tests WHERE id = ?', [result.insertId]);

    await logActivity({
      request,
      user: auth.user,
      action: 'TEST_CREATED',
      module: 'Test Management',
      entityType: 'Test',
      entityId: created.test_id,
      newValues: { test_id: created.test_id, title: created.title, fee: created.fee, status: created.status },
    });

    return NextResponse.json({ message: 'Diagnostic test created successfully.', test: created }, { status: 201 });
  } catch (err) {
    console.error('[Tests] Create error:', err);
    return NextResponse.json({ message: 'Failed to create diagnostic test.' }, { status: 500 });
  }
}

export async function PUT(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length !== 1) return NextResponse.json({ message: 'Not found.' }, { status: 404 });

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const id = Number(slug[0]);
    const [[existing]] = await pool.query('SELECT * FROM tests WHERE id = ?', [id]);
    if (!existing) return NextResponse.json({ message: 'Diagnostic test not found.' }, { status: 404 });

    const { title, fee, description, status } = await request.json().catch(() => ({}));
    if (!title || !String(title).trim()) {
      return NextResponse.json({ message: 'Test title is required.' }, { status: 400 });
    }
    const numericFee = Number(fee);
    if (fee === undefined || fee === null || fee === '' || Number.isNaN(numericFee) || numericFee < 0) {
      return NextResponse.json({ message: 'Valid non-negative numeric test fee is required.' }, { status: 400 });
    }
    if (!['Active', 'Inactive'].includes(status)) {
      return NextResponse.json({ message: 'Status must be Active or Inactive.' }, { status: 400 });
    }

    await pool.query(
      'UPDATE tests SET title = ?, fee = ?, description = ?, status = ?, updated_by = ? WHERE id = ?',
      [String(title).trim(), numericFee.toFixed(2), String(description || '').trim(), status, auth.user.id, id]
    );
    const [[updated]] = await pool.query('SELECT * FROM tests WHERE id = ?', [id]);

    await logActivity({
      request,
      user: auth.user,
      action: Number(existing.fee) !== Number(updated.fee) ? 'TEST_FEE_AND_DETAILS_UPDATED' : 'TEST_UPDATED',
      module: 'Test Management',
      entityType: 'Test',
      entityId: existing.test_id,
      oldValues: { title: existing.title, fee: existing.fee, status: existing.status },
      newValues: { title: updated.title, fee: updated.fee, status: updated.status },
    });

    return NextResponse.json({ message: 'Diagnostic test updated successfully.', test: updated });
  } catch (err) {
    console.error('[Tests] Update error:', err);
    return NextResponse.json({ message: 'Failed to update diagnostic test.' }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length === 2 && slug[1] === 'status') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const id = Number(slug[0]);
      const { status } = await request.json().catch(() => ({}));
      if (!['Active', 'Inactive'].includes(status)) {
        return NextResponse.json({ message: 'Status must be Active or Inactive.' }, { status: 400 });
      }
      const [[existing]] = await pool.query('SELECT * FROM tests WHERE id = ?', [id]);
      if (!existing) return NextResponse.json({ message: 'Diagnostic test not found.' }, { status: 404 });

      await pool.query('UPDATE tests SET status = ?, updated_by = ? WHERE id = ?', [status, auth.user.id, id]);
      const [[updated]] = await pool.query('SELECT * FROM tests WHERE id = ?', [id]);

      await logActivity({
        request,
        user: auth.user,
        action: status === 'Inactive' ? 'TEST_DEACTIVATED' : 'TEST_ACTIVATED',
        module: 'Test Management',
        entityType: 'Test',
        entityId: existing.test_id,
        oldValues: { status: existing.status },
        newValues: { status: updated.status },
      });

      return NextResponse.json({ message: `Test ${updated.test_id} is now ${status}.`, test: updated });
    } catch (err) {
      console.error('[Tests] Status error:', err);
      return NextResponse.json({ message: 'Failed to update test status.' }, { status: 500 });
    }
  }
  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function DELETE(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length !== 1) return NextResponse.json({ message: 'Not found.' }, { status: 404 });

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const id = Number(slug[0]);
    const [[existing]] = await pool.query('SELECT * FROM tests WHERE id = ?', [id]);
    if (!existing) return NextResponse.json({ message: 'Diagnostic test not found.' }, { status: 404 });

    await ensureMultiTestSchema();
    const [[usage]] = await pool.query(
      `SELECT (
         (SELECT COUNT(*) FROM patient_orders WHERE test_db_id = ?) +
         (SELECT COUNT(*) FROM patient_order_tests WHERE test_db_id = ?)
       ) AS cnt`,
      [id, id]
    );
    if (usage.cnt > 0) {
      return NextResponse.json(
        {
          message: `Cannot permanently delete "${existing.title}" because ${usage.cnt} patient record(s) reference it. Please deactivate it instead to preserve historical billing records.`,
          code: 'TEST_IN_USE',
          usageCount: usage.cnt,
        },
        { status: 409 }
      );
    }

    await pool.query('DELETE FROM tests WHERE id = ?', [id]);

    await logActivity({
      request,
      user: auth.user,
      action: 'TEST_DELETED',
      module: 'Test Management',
      entityType: 'Test',
      entityId: existing.test_id,
      oldValues: { test_id: existing.test_id, title: existing.title, fee: existing.fee },
    });

    return NextResponse.json({ message: `Diagnostic test ${existing.test_id} permanently deleted.` });
  } catch (err) {
    console.error('[Tests] Delete error:', err);
    return NextResponse.json({ message: 'Failed to delete diagnostic test.' }, { status: 500 });
  }
}
