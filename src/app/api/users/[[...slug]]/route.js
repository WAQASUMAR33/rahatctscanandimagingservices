import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { previewNextUserId, generateSequentialId } from '@/lib/utils/idGenerator';
import { ensureDoctorSchema } from '@/lib/database/ensureDoctorSchema';
import { logActivity } from '@/lib/utils/auditLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ROLES = ['Admin', 'Receptionist', 'Technician', 'Radiologist', 'Doctor'];

export async function GET(request, context) {
  const { slug = [] } = await context.params;
  const { searchParams } = new URL(request.url);

  // GET /api/users/staff-directory
  if (slug[0] === 'staff-directory') {
    const auth = await requireAuth(request, ['Admin', 'Receptionist', 'Technician', 'Radiologist']);
    if (auth.error) return auth.error;
    try {
      const roleFilter = searchParams.get('role');
      const where = ["status = 'Active'"];
      const params = [];
      if (roleFilter && VALID_ROLES.includes(roleFilter)) {
        where.push('role = ?');
        params.push(roleFilter);
      }
      const [staff] = await pool.query(
        `SELECT id, user_id, full_name, role FROM users WHERE ${where.join(' AND ')} ORDER BY role, full_name`,
        params
      );
      return NextResponse.json({ staff });
    } catch (err) {
      console.error('[Users] Staff directory error:', err);
      return NextResponse.json({ message: 'Failed to load staff directory.' }, { status: 500 });
    }
  }

  // GET /api/users/next-id
  if (slug[0] === 'next-id') {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    const user_id = await previewNextUserId();
    return NextResponse.json({ user_id });
  }

  // GET /api/users/:id
  if (slug.length === 1 && /^\d+$/.test(slug[0])) {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const id = Number(slug[0]);
      const [[user]] = await pool.query(
        `SELECT id, user_id, full_name, username, email, phone, role, status, last_login, created_at, updated_at
         FROM users WHERE id = ?`,
        [id]
      );
      if (!user) return NextResponse.json({ message: 'User not found.' }, { status: 404 });

      const [activities] = await pool.query(
        `SELECT id, action, module, entity_type, entity_id, old_values, new_values, ip_address, created_at
         FROM activity_logs
         WHERE user_db_id = ? OR (entity_type = 'User' AND entity_id = ?)
         ORDER BY id DESC LIMIT 30`,
        [id, user.user_id]
      );
      return NextResponse.json({ user, activities });
    } catch (err) {
      console.error('[Users] Detail error:', err);
      return NextResponse.json({ message: 'Failed to load user details.' }, { status: 500 });
    }
  }

  // GET /api/users — Admin ONLY
  if (slug.length === 0) {
    const auth = await requireAuth(request, ['Admin']);
    if (auth.error) return auth.error;
    try {
      const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
      const limit = Math.min(100, Math.max(5, parseInt(searchParams.get('limit') || '10', 10)));
      const offset = (page - 1) * limit;
      const search = String(searchParams.get('search') || '').trim();
      const role = String(searchParams.get('role') || 'All');
      const status = String(searchParams.get('status') || 'All');

      const where = [];
      const params = [];
      if (search) {
        where.push('(user_id LIKE ? OR full_name LIKE ? OR username LIKE ? OR email LIKE ? OR phone LIKE ?)');
        const s = `%${search}%`;
        params.push(s, s, s, s, s);
      }
      if (VALID_ROLES.includes(role)) {
        where.push('role = ?');
        params.push(role);
      }
      if (status === 'Active' || status === 'Inactive') {
        where.push('status = ?');
        params.push(status);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [[[countRow]], [users], [[stats]]] = await Promise.all([
        pool.query(`SELECT COUNT(*) AS total FROM users ${whereSql}`, params),
        pool.query(
          `SELECT id, user_id, full_name, username, email, phone, role, status, last_login, created_at, updated_at
           FROM users ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset]
        ),
        pool.query(
          `SELECT COUNT(*) AS totalUsers,
                  SUM(CASE WHEN status='Active' THEN 1 ELSE 0 END) AS activeUsers,
                  SUM(CASE WHEN status='Inactive' THEN 1 ELSE 0 END) AS inactiveUsers,
                  SUM(CASE WHEN role='Admin' THEN 1 ELSE 0 END) AS adminCount,
                  SUM(CASE WHEN role='Receptionist' THEN 1 ELSE 0 END) AS receptionistCount,
                  SUM(CASE WHEN role='Technician' THEN 1 ELSE 0 END) AS technicianCount,
                  SUM(CASE WHEN role='Radiologist' THEN 1 ELSE 0 END) AS radiologistCount
           FROM users`
        ),
      ]);

      return NextResponse.json({
        users,
        stats,
        pagination: { total: countRow.total, page, limit, totalPages: Math.ceil(countRow.total / limit) || 1 },
      });
    } catch (err) {
      console.error('[Users] List error:', err);
      return NextResponse.json({ message: 'Failed to fetch users.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'User endpoint not found.' }, { status: 404 });
}

export async function POST(request, context) {
  await ensureDoctorSchema();
  const { slug = [] } = await context.params;
  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  // POST /api/users/:id/reset-password
  if (slug.length === 2 && slug[1] === 'reset-password') {
    try {
      const id = Number(slug[0]);
      const { new_password, confirm_password } = await request.json().catch(() => ({}));
      if (!new_password || String(new_password).length < 6) {
        return NextResponse.json({ message: 'New password must be at least 6 characters long.' }, { status: 400 });
      }
      if (confirm_password !== undefined && new_password !== confirm_password) {
        return NextResponse.json({ message: 'Passwords do not match.' }, { status: 400 });
      }
      const [[existing]] = await pool.query('SELECT id, user_id, username FROM users WHERE id = ?', [id]);
      if (!existing) return NextResponse.json({ message: 'User not found.' }, { status: 404 });

      const hash = await bcrypt.hash(String(new_password), 12);
      await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);

      await logActivity({
        request,
        user: auth.user,
        action: 'USER_PASSWORD_RESET',
        module: 'User Management',
        entityType: 'User',
        entityId: existing.user_id,
        newValues: { resetBy: auth.user.username },
      });

      return NextResponse.json({ message: `Password reset successfully for ${existing.username}.` });
    } catch (err) {
      console.error('[Users] Reset password error:', err);
      return NextResponse.json({ message: 'Failed to reset password.' }, { status: 500 });
    }
  }

  // POST /api/users — Create user
  if (slug.length === 0) {
    try {
      const { full_name, username, email, phone, password, confirm_password, role, status = 'Active' } =
        await request.json().catch(() => ({}));

      if (!full_name || !username || !email || !phone || !password || !role) {
        return NextResponse.json({ message: 'All required fields must be filled.' }, { status: 400 });
      }
      if (confirm_password !== undefined && password !== confirm_password) {
        return NextResponse.json({ message: 'Password and Confirm Password do not match.' }, { status: 400 });
      }
      if (String(password).length < 6) {
        return NextResponse.json({ message: 'Password must be at least 6 characters long.' }, { status: 400 });
      }
      if (!VALID_ROLES.includes(role)) {
        return NextResponse.json({ message: 'Invalid role selected.' }, { status: 400 });
      }
      if (!['Active', 'Inactive'].includes(status)) {
        return NextResponse.json({ message: 'Invalid status selected.' }, { status: 400 });
      }

      const cleanUsername = String(username).trim().toLowerCase();
      const cleanEmail = String(email).trim().toLowerCase();
      const [duplicates] = await pool.query(
        'SELECT username, email FROM users WHERE username = ? OR email = ? LIMIT 1',
        [cleanUsername, cleanEmail]
      );
      if (duplicates.length > 0) {
        return NextResponse.json(
          {
            message:
              duplicates[0].username.toLowerCase() === cleanUsername
                ? 'Username is already taken.'
                : 'Email address is already registered.',
          },
          { status: 409 }
        );
      }

      const userId = await generateSequentialId('users', 'user_id', 'USR', 4);
      const passwordHash = await bcrypt.hash(String(password), 12);
      const [result] = await pool.query(
        `INSERT INTO users (user_id, full_name, username, email, phone, password_hash, role, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, String(full_name).trim(), cleanUsername, cleanEmail, String(phone).trim(), passwordHash, role, status]
      );

      const [[created]] = await pool.query(
        'SELECT id, user_id, full_name, username, email, phone, role, status, last_login, created_at, updated_at FROM users WHERE id = ?',
        [result.insertId]
      );

      await logActivity({
        request,
        user: auth.user,
        action: 'USER_CREATED',
        module: 'User Management',
        entityType: 'User',
        entityId: created.user_id,
        newValues: { user_id: created.user_id, full_name: created.full_name, role: created.role, status: created.status },
      });

      return NextResponse.json({ message: 'User created successfully.', user: created }, { status: 201 });
    } catch (err) {
      console.error('[Users] Create error:', err);
      return NextResponse.json({ message: 'Failed to create user.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function PUT(request, context) {
  await ensureDoctorSchema();
  const { slug = [] } = await context.params;
  if (slug.length !== 1) return NextResponse.json({ message: 'Not found.' }, { status: 404 });

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const id = Number(slug[0]);
    const [[existing]] = await pool.query(
      'SELECT id, user_id, full_name, username, email, phone, role, status FROM users WHERE id = ?',
      [id]
    );
    if (!existing) return NextResponse.json({ message: 'User not found.' }, { status: 404 });

    const { full_name, username, email, phone, role, status } = await request.json().catch(() => ({}));
    if (!full_name || !username || !email || !phone || !role || !status) {
      return NextResponse.json({ message: 'All required fields must be filled.' }, { status: 400 });
    }
    if (!VALID_ROLES.includes(role) || !['Active', 'Inactive'].includes(status)) {
      return NextResponse.json({ message: 'Invalid role or status.' }, { status: 400 });
    }
    if (id === auth.user.id) {
      if (status !== 'Active') {
        return NextResponse.json({ message: 'You cannot deactivate your own active Admin account.' }, { status: 400 });
      }
      if (role !== 'Admin') {
        return NextResponse.json({ message: 'You cannot remove Admin privileges from your own account.' }, { status: 400 });
      }
    }
    if (existing.role === 'Admin' && (role !== 'Admin' || status !== 'Active')) {
      const [[adminCount]] = await pool.query(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND status = 'Active' AND id <> ?",
        [id]
      );
      if (adminCount.cnt === 0) {
        return NextResponse.json({ message: 'At least one active Admin account must remain.' }, { status: 400 });
      }
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const cleanEmail = String(email).trim().toLowerCase();
    const [dups] = await pool.query(
      'SELECT id FROM users WHERE (username = ? OR email = ?) AND id <> ? LIMIT 1',
      [cleanUsername, cleanEmail, id]
    );
    if (dups.length > 0) {
      return NextResponse.json({ message: 'Username or email is already used by another account.' }, { status: 409 });
    }

    await pool.query(
      'UPDATE users SET full_name = ?, username = ?, email = ?, phone = ?, role = ?, status = ? WHERE id = ?',
      [String(full_name).trim(), cleanUsername, cleanEmail, String(phone).trim(), role, status, id]
    );

    const [[updated]] = await pool.query(
      'SELECT id, user_id, full_name, username, email, phone, role, status, last_login, created_at, updated_at FROM users WHERE id = ?',
      [id]
    );

    if (existing.role !== updated.role) {
      await logActivity({
        request,
        user: auth.user,
        action: 'USER_ROLE_CHANGED',
        module: 'User Management',
        entityType: 'User',
        entityId: existing.user_id,
        oldValues: { role: existing.role },
        newValues: { role: updated.role },
      });
    }
    if (existing.status !== updated.status) {
      await logActivity({
        request,
        user: auth.user,
        action: updated.status === 'Active' ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        module: 'User Management',
        entityType: 'User',
        entityId: existing.user_id,
        oldValues: { status: existing.status },
        newValues: { status: updated.status },
      });
    }

    return NextResponse.json({ message: 'User updated successfully.', user: updated });
  } catch (err) {
    console.error('[Users] Update error:', err);
    return NextResponse.json({ message: 'Failed to update user.' }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  await ensureDoctorSchema();
  const { slug = [] } = await context.params;
  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  const id = Number(slug[0]);
  const action = slug[1];

  if (action === 'status') {
    try {
      const { status } = await request.json().catch(() => ({}));
      if (!['Active', 'Inactive'].includes(status)) {
        return NextResponse.json({ message: 'Status must be Active or Inactive.' }, { status: 400 });
      }
      if (id === auth.user.id && status === 'Inactive') {
        return NextResponse.json({ message: 'You cannot deactivate your own Admin account.' }, { status: 400 });
      }
      const [[existing]] = await pool.query('SELECT id, user_id, role, status FROM users WHERE id = ?', [id]);
      if (!existing) return NextResponse.json({ message: 'User not found.' }, { status: 404 });

      if (existing.role === 'Admin' && status === 'Inactive') {
        const [[adminCount]] = await pool.query(
          "SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND status = 'Active' AND id <> ?",
          [id]
        );
        if (adminCount.cnt === 0) {
          return NextResponse.json({ message: 'Cannot deactivate the last active Admin.' }, { status: 400 });
        }
      }

      await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, id]);
      const [[updated]] = await pool.query(
        'SELECT id, user_id, full_name, username, email, phone, role, status, last_login, created_at, updated_at FROM users WHERE id = ?',
        [id]
      );

      await logActivity({
        request,
        user: auth.user,
        action: status === 'Active' ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        module: 'User Management',
        entityType: 'User',
        entityId: existing.user_id,
        oldValues: { status: existing.status },
        newValues: { status: updated.status },
      });

      return NextResponse.json({ message: `User ${updated.user_id} is now ${status}.`, user: updated });
    } catch (err) {
      console.error('[Users] Status error:', err);
      return NextResponse.json({ message: 'Failed to update user status.' }, { status: 500 });
    }
  }

  if (action === 'role') {
    try {
      const { role } = await request.json().catch(() => ({}));
      if (!VALID_ROLES.includes(role)) {
        return NextResponse.json({ message: 'Invalid role selected.' }, { status: 400 });
      }
      if (id === auth.user.id && role !== 'Admin') {
        return NextResponse.json({ message: 'You cannot change your own Admin role.' }, { status: 400 });
      }
      const [[existing]] = await pool.query('SELECT id, user_id, role FROM users WHERE id = ?', [id]);
      if (!existing) return NextResponse.json({ message: 'User not found.' }, { status: 404 });

      if (existing.role === 'Admin' && role !== 'Admin') {
        const [[adminCount]] = await pool.query(
          "SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND status = 'Active' AND id <> ?",
          [id]
        );
        if (adminCount.cnt === 0) {
          return NextResponse.json({ message: 'Cannot change role of the last active Admin.' }, { status: 400 });
        }
      }

      await pool.query('UPDATE users SET role = ? WHERE id = ?', [role, id]);
      const [[updated]] = await pool.query(
        'SELECT id, user_id, full_name, username, email, phone, role, status, last_login, created_at, updated_at FROM users WHERE id = ?',
        [id]
      );

      await logActivity({
        request,
        user: auth.user,
        action: 'USER_ROLE_CHANGED',
        module: 'User Management',
        entityType: 'User',
        entityId: existing.user_id,
        oldValues: { role: existing.role },
        newValues: { role: updated.role },
      });

      return NextResponse.json({ message: `Role changed to ${role} for ${updated.full_name}.`, user: updated });
    } catch (err) {
      console.error('[Users] Role change error:', err);
      return NextResponse.json({ message: 'Failed to change user role.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}
