import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '@/lib/database/pool';
import { requireAuth, JWT_SECRET } from '@/lib/auth/serverAuth';
import { logActivity } from '@/lib/utils/auditLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { slug = [] } = await context.params;
  if (slug[0] === 'me') {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    return NextResponse.json({ user: auth.user });
  }
  return NextResponse.json({ message: 'Auth endpoint not found.' }, { status: 404 });
}

export async function POST(request, context) {
  const { slug = [] } = await context.params;
  const action = slug[0];

  if (action === 'login') {
    try {
      const body = await request.json().catch(() => ({}));
      const { username, password } = body;

      if (!username || !password) {
        return NextResponse.json({ message: 'Username/email and password are required.' }, { status: 400 });
      }

      const identifier = String(username).trim();
      const [rows] = await pool.query(
        `SELECT id, user_id, full_name, username, email, phone, password_hash, role, status, last_login, created_at, updated_at
         FROM users WHERE username = ? OR email = ? LIMIT 1`,
        [identifier, identifier]
      );

      if (rows.length === 0) {
        await logActivity({
          request,
          action: 'LOGIN_FAILED',
          module: 'Auth',
          entityType: 'User',
          entityId: identifier,
          newValues: { reason: 'User not found' },
        });
        return NextResponse.json({ message: 'Invalid username or password.' }, { status: 401 });
      }

      const user = rows[0];
      const passwordValid = await bcrypt.compare(String(password), user.password_hash);
      if (!passwordValid) {
        await logActivity({
          request,
          user: { id: user.id, username: user.username, role: user.role },
          action: 'LOGIN_FAILED',
          module: 'Auth',
          entityType: 'User',
          entityId: user.user_id,
          newValues: { reason: 'Invalid password' },
        });
        return NextResponse.json({ message: 'Invalid username or password.' }, { status: 401 });
      }

      if (user.status !== 'Active') {
        await logActivity({
          request,
          user: { id: user.id, username: user.username, role: user.role },
          action: 'LOGIN_BLOCKED_INACTIVE',
          module: 'Auth',
          entityType: 'User',
          entityId: user.user_id,
          newValues: { status: user.status },
        });
        return NextResponse.json(
          {
            message: 'Your account is currently Inactive. Please contact the system administrator.',
            code: 'ACCOUNT_INACTIVE',
          },
          { status: 403 }
        );
      }

      await pool.query('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]);

      const token = jwt.sign(
        { id: user.id, user_id: user.user_id, username: user.username, role: user.role },
        JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
      );

      const safeUser = {
        id: user.id,
        user_id: user.user_id,
        full_name: user.full_name,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role,
        status: user.status,
        last_login: new Date().toISOString(),
      };

      await logActivity({
        request,
        user: safeUser,
        action: 'LOGIN_SUCCESS',
        module: 'Auth',
        entityType: 'User',
        entityId: user.user_id,
      });

      return NextResponse.json({ token, user: safeUser });
    } catch (err) {
      console.error('[Auth] Login error:', err);
      return NextResponse.json({ message: 'Unable to complete login right now.' }, { status: 500 });
    }
  }

  if (action === 'logout') {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    await logActivity({
      request,
      user: auth.user,
      action: 'LOGOUT',
      module: 'Auth',
      entityType: 'User',
      entityId: auth.user.user_id,
    });
    return NextResponse.json({ message: 'Logged out successfully.' });
  }

  if (action === 'change-password') {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    try {
      const { currentPassword, newPassword } = await request.json().catch(() => ({}));
      if (!currentPassword || !newPassword || String(newPassword).length < 6) {
        return NextResponse.json(
          { message: 'Current password and a new password (min 6 chars) are required.' },
          { status: 400 }
        );
      }
      const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [auth.user.id]);
      const valid = await bcrypt.compare(String(currentPassword), rows[0].password_hash);
      if (!valid) {
        return NextResponse.json({ message: 'Current password is incorrect.' }, { status: 400 });
      }
      const newHash = await bcrypt.hash(String(newPassword), 12);
      await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, auth.user.id]);
      await logActivity({
        request,
        user: auth.user,
        action: 'PASSWORD_CHANGED_SELF',
        module: 'Auth',
        entityType: 'User',
        entityId: auth.user.user_id,
      });
      return NextResponse.json({ message: 'Password updated successfully.' });
    } catch (err) {
      console.error('[Auth] Change password error:', err);
      return NextResponse.json({ message: 'Failed to change password.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Auth endpoint not found.' }, { status: 404 });
}
