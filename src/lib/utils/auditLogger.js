import pool from '@/lib/database/pool';

export function getClientIp(request) {
  if (!request?.headers) return null;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || null;
}

export async function logActivity({
  request = null,
  user = null,
  action,
  module: mod,
  entityType = null,
  entityId = null,
  oldValues = null,
  newValues = null,
}) {
  try {
    await pool.query(
      `INSERT INTO activity_logs
        (user_db_id, username_snapshot, role_snapshot, action, module, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user?.id || null,
        user?.username || null,
        user?.role || null,
        action,
        mod,
        entityType,
        entityId ? String(entityId) : null,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        getClientIp(request),
        request?.headers?.get('user-agent')?.slice(0, 250) || null,
      ]
    );
  } catch (err) {
    console.error('[AuditLogger] Failed to write activity log:', err.message);
  }
}

export async function logDicomEvent({
  level = 'INFO',
  eventType,
  message,
  details = null,
  studyUid = null,
  userId = null,
}) {
  try {
    await pool.query(
      `INSERT INTO dicom_logs (log_level, event_type, message, details, study_uid, performed_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        level,
        eventType,
        String(message).slice(0, 500),
        details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null,
        studyUid,
        userId,
      ]
    );
  } catch (err) {
    console.error('[AuditLogger] Failed to write DICOM log:', err.message);
  }
}
