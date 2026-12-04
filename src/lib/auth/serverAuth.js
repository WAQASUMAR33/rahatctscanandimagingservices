import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import pool from '@/lib/database/pool';
import { logActivity } from '@/lib/utils/auditLogger';

export const JWT_SECRET =
  process.env.JWT_SECRET || 'rahat_city_scan_center_super_secure_jwt_secret_2026';

/**
 * Verifies Bearer JWT (or ?token= for file downloads), validates active status & role
 * live against MySQL, and optionally enforces allowedRoles RBAC.
 */
export async function requireAuth(request, allowedRoles = null) {
  try {
    const authHeader = request.headers.get('authorization') || '';
    let token = null;

    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const url = new URL(request.url);
      const qToken = url.searchParams.get('token');
      if (qToken) token = qToken.trim();
    }

    if (!token) {
      return {
        error: NextResponse.json({ message: 'Authentication required. Please log in.' }, { status: 401 }),
      };
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch {
      return {
        error: NextResponse.json(
          { message: 'Session expired or invalid token. Please log in again.' },
          { status: 401 }
        ),
      };
    }

    const [rows] = await pool.query(
      `SELECT id, user_id, full_name, username, email, phone, role, status, last_login, created_at, updated_at
       FROM users WHERE id = ? LIMIT 1`,
      [decoded.id]
    );

    if (rows.length === 0) {
      return {
        error: NextResponse.json({ message: 'User account no longer exists.' }, { status: 401 }),
      };
    }

    const user = rows[0];
    if (user.status !== 'Active') {
      return {
        error: NextResponse.json(
          {
            message: 'Your account has been deactivated by an administrator. Access is denied.',
            code: 'ACCOUNT_INACTIVE',
          },
          { status: 403 }
        ),
      };
    }

    if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
      const url = new URL(request.url);
      await logActivity({
        request,
        user,
        action: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        module: 'Security',
        entityType: 'Route',
        entityId: `${request.method} ${url.pathname}`,
        newValues: { requiredRoles: allowedRoles, userRole: user.role },
      });

      return {
        error: NextResponse.json(
          {
            message: `Access denied. Your role (${user.role}) is not authorized to perform this action.`,
            code: 'ROLE_FORBIDDEN',
          },
          { status: 403 }
        ),
      };
    }

    return { user };
  } catch (err) {
    console.error('[ServerAuth] Error:', err);
    return {
      error: NextResponse.json({ message: 'Internal authentication error.' }, { status: 500 }),
    };
  }
}
