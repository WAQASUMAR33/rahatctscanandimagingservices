import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pool from '@/lib/database/pool';
import { requireAuth } from '@/lib/auth/serverAuth';
import { logActivity } from '@/lib/utils/auditLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BRANDING_PASSWORD = 'DildilPakistan786@786@waqas';
const BRANDING_DIR = path.resolve(process.cwd(), 'uploads', 'branding');

const DEFAULT_BRANDING = {
  hospital_name: 'Rahat CT Scan & Imaging Services',
  tagline: 'Precision CT Imaging & Diagnostic Excellence',
  phone_primary: '+92-300-5550100',
  phone_secondary: '',
  email: 'info@rahatscan.com',
  website: '',
  address: 'Main Medical Complex, City Road',
  registration_no: '',
  receipt_header_note: 'Hitachi CT Scan & Diagnostic Imaging Services',
  receipt_footer_note: 'Thank you for visiting. Please bring this receipt when collecting your report.',
  logo_file: '',
};

const BRANDING_KEYS = [
  'hospital_name',
  'tagline',
  'phone_primary',
  'phone_secondary',
  'email',
  'website',
  'address',
  'registration_no',
  'receipt_header_note',
  'receipt_footer_note',
  'logo_file',
];

function verifyBrandingPassword(candidate) {
  if (typeof candidate !== 'string') return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(BRANDING_PASSWORD, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

let settingValueWidened = false;
const BRANDING_CACHE_TTL_MS = 5 * 60 * 1000;
const globalForBranding = globalThis;
function clearBrandingCache() {
  globalForBranding.__rcscBrandingCache = null;
}

async function ensureBrandingLogoColumn() {
  if (settingValueWidened) return;
  try {
    const [cols] = await pool.query("SHOW COLUMNS FROM `system_settings` LIKE 'setting_value'");
    const colType = String(cols[0]?.Type || '').toLowerCase();
    if (!colType.includes('mediumtext') && !colType.includes('longtext')) {
      await pool.query('ALTER TABLE `system_settings` MODIFY COLUMN `setting_value` MEDIUMTEXT NULL');
    }
    settingValueWidened = true;
  } catch (err) {
    console.warn('[Branding] Column check warning:', err.message);
  }
}

async function loadBrandingFromDb({ bypassCache = false } = {}) {
  const cached = globalForBranding.__rcscBrandingCache;
  if (!bypassCache && cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const dbKeys = [
    ...BRANDING_KEYS.map((k) => `branding_${k}`),
    'branding_logo_mime',
    'branding_logo_data',
    'center_name',
    'center_address',
    'center_phone',
    'center_email',
  ];
  const placeholders = dbKeys.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN (${placeholders})`,
    dbKeys
  );
  const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));

  const branding = {
    hospital_name: map.branding_hospital_name || map.center_name || DEFAULT_BRANDING.hospital_name,
    tagline: map.branding_tagline ?? DEFAULT_BRANDING.tagline,
    phone_primary: map.branding_phone_primary || map.center_phone || DEFAULT_BRANDING.phone_primary,
    phone_secondary: map.branding_phone_secondary ?? DEFAULT_BRANDING.phone_secondary,
    email: map.branding_email || map.center_email || DEFAULT_BRANDING.email,
    website: map.branding_website ?? DEFAULT_BRANDING.website,
    address: map.branding_address || map.center_address || DEFAULT_BRANDING.address,
    registration_no: map.branding_registration_no ?? DEFAULT_BRANDING.registration_no,
    receipt_header_note: map.branding_receipt_header_note ?? DEFAULT_BRANDING.receipt_header_note,
    receipt_footer_note: map.branding_receipt_footer_note ?? DEFAULT_BRANDING.receipt_footer_note,
    logo_file: map.branding_logo_file || '',
  };

  let logoExists = Boolean(map.branding_logo_data);
  if (!logoExists && branding.logo_file) {
    const full = path.resolve(BRANDING_DIR, path.basename(branding.logo_file));
    logoExists = full.startsWith(BRANDING_DIR) && fs.existsSync(full);
  }

  const result = {
    ...branding,
    logo_url: logoExists ? `/api/branding/logo?v=${encodeURIComponent(branding.logo_file || 'db')}` : '',
  };
  globalForBranding.__rcscBrandingCache = { value: result, expiresAt: Date.now() + BRANDING_CACHE_TTL_MS };
  return result;
}

async function upsertSetting(key, value, description, userId) {
  await pool.query(
    `INSERT INTO system_settings (setting_key, setting_value, category, description, updated_by)
     VALUES (?, ?, 'Branding', ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [key, String(value ?? ''), description, userId]
  );
}

export async function GET(request, context) {
  const { slug = [] } = await context.params;

  // GET /api/branding/logo — serves the uploaded hospital logo image (DB first for Vercel, disk fallback for local)
  if (slug.length === 1 && slug[0] === 'logo') {
    try {
      const [rows] = await pool.query(
        "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('branding_logo_file', 'branding_logo_data', 'branding_logo_mime')"
      );
      const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));

      if (map.branding_logo_data) {
        const buf = Buffer.from(map.branding_logo_data, 'base64');
        return new NextResponse(buf, {
          status: 200,
          headers: {
            'Content-Type': map.branding_logo_mime || 'image/png',
            'Content-Length': String(buf.length),
            'Cache-Control': 'public, max-age=60',
          },
        });
      }

      const fileName = map.branding_logo_file ? path.basename(map.branding_logo_file) : '';
      if (!fileName) {
        return NextResponse.json({ message: 'No logo uploaded.' }, { status: 404 });
      }
      const fullPath = path.resolve(BRANDING_DIR, fileName);
      if (!fullPath.startsWith(BRANDING_DIR) || !fs.existsSync(fullPath)) {
        return NextResponse.json({ message: 'Logo file not found.' }, { status: 404 });
      }
      const ext = path.extname(fileName).toLowerCase();
      const mimeMap = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.svg': 'image/svg+xml',
        '.gif': 'image/gif',
      };
      const buf = fs.readFileSync(fullPath);
      return new NextResponse(buf, {
        status: 200,
        headers: {
          'Content-Type': mimeMap[ext] || 'image/png',
          'Content-Length': String(buf.length),
          'Cache-Control': 'public, max-age=60',
        },
      });
    } catch (err) {
      console.error('[Branding] Logo fetch error:', err);
      return NextResponse.json({ message: 'Failed to load logo.' }, { status: 500 });
    }
  }

  // GET /api/branding — public hospital identity (name, tagline, logo, contact info) for Login, Layout, Receipts & Reports
  if (slug.length === 0) {
    try {
      const branding = await loadBrandingFromDb();
      return NextResponse.json({ branding });
    } catch (err) {
      console.error('[Branding] Fetch error:', err);
      return NextResponse.json({ message: 'Failed to load branding settings.' }, { status: 500 });
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function POST(request, context) {
  const { slug = [] } = await context.params;
  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  // POST /api/branding/verify — unlock Admin Branding page
  if (slug.length === 1 && slug[0] === 'verify') {
    const body = await request.json().catch(() => ({}));
    if (!verifyBrandingPassword(body.branding_password || '')) {
      await logActivity({
        request,
        user: auth.user,
        action: 'BRANDING_UNLOCK_FAILED',
        module: 'Branding',
        entityType: 'Branding',
        entityId: 'branding_gate',
      });
      return NextResponse.json({ message: 'Invalid branding password. Access denied.' }, { status: 403 });
    }

    await logActivity({
      request,
      user: auth.user,
      action: 'BRANDING_UNLOCKED',
      module: 'Branding',
      entityType: 'Branding',
      entityId: 'branding_gate',
    });

    const branding = await loadBrandingFromDb();
    return NextResponse.json({ verified: true, branding });
  }

  // POST /api/branding/logo — upload hospital logo image (supports JSON base64 or multipart FormData; persists in MySQL for Vercel)
  if (slug.length === 1 && slug[0] === 'logo') {
    try {
      const contentType = String(request.headers.get('content-type') || '').toLowerCase();
      let pwd = '';
      let buf = null;
      let origName = 'hospital_logo.png';
      let mimeType = 'image/png';

      if (contentType.includes('application/json')) {
        const body = await request.json().catch(() => ({}));
        pwd = String(body.branding_password || '');
        if (!verifyBrandingPassword(pwd)) {
          return NextResponse.json({ message: 'Invalid branding password.' }, { status: 403 });
        }
        const rawData = String(body.data_base64 || '').trim();
        if (!rawData) {
          return NextResponse.json({ message: 'Please select an image file to upload.' }, { status: 400 });
        }
        const match = rawData.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match) {
          mimeType = match[1];
          buf = Buffer.from(match[2], 'base64');
        } else {
          mimeType = String(body.mime_type || 'image/png');
          buf = Buffer.from(rawData, 'base64');
        }
        origName = String(body.file_name || 'hospital_logo.png');
      } else {
        const formData = await request.formData();
        pwd = String(formData.get('branding_password') || '');
        if (!verifyBrandingPassword(pwd)) {
          return NextResponse.json({ message: 'Invalid branding password.' }, { status: 403 });
        }
        const file = formData.get('logo');
        if (!file || typeof file.arrayBuffer !== 'function') {
          return NextResponse.json({ message: 'Please select an image file to upload.' }, { status: 400 });
        }
        origName = file.name || 'hospital_logo.png';
        mimeType = file.type || 'image/png';
        buf = Buffer.from(await file.arrayBuffer());
      }

      const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml', 'image/gif'];
      if (mimeType && !allowedTypes.includes(mimeType.toLowerCase())) {
        return NextResponse.json(
          { message: 'Unsupported logo format. Please upload PNG, JPG, WEBP, GIF, or SVG.' },
          { status: 400 }
        );
      }

      if (!buf || buf.length === 0) {
        return NextResponse.json({ message: 'Uploaded logo image is empty.' }, { status: 400 });
      }
      if (buf.length > 3 * 1024 * 1024) {
        return NextResponse.json({ message: 'Logo image must be smaller than 3 MB.' }, { status: 400 });
      }

      const extFromMime = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/jpg': '.jpg',
        'image/webp': '.webp',
        'image/svg+xml': '.svg',
        'image/gif': '.gif',
      };
      const origExt = path.extname(origName).toLowerCase() || extFromMime[mimeType.toLowerCase()] || '.png';
      const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(origExt) ? origExt : '.png';
      const fileName = `hospital_logo_${Date.now()}${safeExt}`;

      // Persist logo in MySQL so it works permanently on Vercel serverless & local environments
      await ensureBrandingLogoColumn();
      await upsertSetting('branding_logo_file', fileName, 'Uploaded hospital/center logo filename', auth.user.id);
      await upsertSetting('branding_logo_mime', mimeType, 'Uploaded hospital/center logo MIME type', auth.user.id);
      await upsertSetting('branding_logo_data', buf.toString('base64'), 'Uploaded hospital/center logo image data', auth.user.id);

      // Best-effort local disk copy for local dev (ignored on read-only Vercel filesystem)
      try {
        fs.mkdirSync(BRANDING_DIR, { recursive: true });
        fs.writeFileSync(path.join(BRANDING_DIR, fileName), buf);
      } catch {
        // serverless read-only filesystem — DB copy is authoritative
      }
      await logActivity({
        request,
        user: auth.user,
        action: 'BRANDING_LOGO_UPDATED',
        module: 'Branding',
        entityType: 'Branding',
        entityId: fileName,
      });

      clearBrandingCache();
      const branding = await loadBrandingFromDb({ bypassCache: true });
      return NextResponse.json({ message: 'Hospital logo uploaded successfully.', branding });
    } catch (err) {
      console.error('[Branding] Logo upload error:', err);
      return NextResponse.json(
        { message: `Failed to upload hospital logo: ${err.message || 'Server error'}` },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ message: 'Not found.' }, { status: 404 });
}

export async function PUT(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length !== 0) return NextResponse.json({ message: 'Not found.' }, { status: 404 });

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => ({}));
    if (!verifyBrandingPassword(body.branding_password || '')) {
      return NextResponse.json({ message: 'Invalid branding password. Changes were not saved.' }, { status: 403 });
    }

    const hospitalName = String(body.hospital_name || '').trim();
    if (!hospitalName) {
      return NextResponse.json({ message: 'Hospital / Center Name is required.' }, { status: 400 });
    }

    const fieldsToSave = [
      ['branding_hospital_name', hospitalName, 'Hospital / Scan Center official name'],
      ['branding_tagline', String(body.tagline || '').trim(), 'Hospital / Scan Center tagline'],
      ['branding_phone_primary', String(body.phone_primary || '').trim(), 'Primary phone number'],
      ['branding_phone_secondary', String(body.phone_secondary || '').trim(), 'Secondary / WhatsApp phone number'],
      ['branding_email', String(body.email || '').trim(), 'Official email address'],
      ['branding_website', String(body.website || '').trim(), 'Hospital website URL'],
      ['branding_address', String(body.address || '').trim(), 'Hospital full physical address'],
      ['branding_registration_no', String(body.registration_no || '').trim(), 'Registration / License / NTN number'],
      ['branding_receipt_header_note', String(body.receipt_header_note || '').trim(), 'Receipt header notice'],
      ['branding_receipt_footer_note', String(body.receipt_footer_note || '').trim(), 'Receipt footer notice'],
      // Keep legacy center_* keys synchronized automatically
      ['center_name', hospitalName, 'Diagnostic imaging center official name'],
      ['center_address', String(body.address || '').trim(), 'Center physical address for receipts and reports'],
      ['center_phone', String(body.phone_primary || '').trim(), 'Center reception contact phone'],
      ['center_email', String(body.email || '').trim(), 'Center contact email'],
    ];

    for (const [key, val, desc] of fieldsToSave) {
      await upsertSetting(key, val, desc, auth.user.id);
    }

    await logActivity({
      request,
      user: auth.user,
      action: 'BRANDING_UPDATED',
      module: 'Branding',
      entityType: 'Branding',
      entityId: hospitalName,
      newValues: { hospital_name: hospitalName, tagline: body.tagline, phone_primary: body.phone_primary },
    });

    const branding = await loadBrandingFromDb();
    return NextResponse.json({ message: 'Branding & receipt details saved successfully.', branding });
  } catch (err) {
    console.error('[Branding] Save error:', err);
    return NextResponse.json({ message: 'Failed to save branding settings.' }, { status: 500 });
  }
}

export async function DELETE(request, context) {
  const { slug = [] } = await context.params;
  if (slug.length !== 1 || slug[0] !== 'logo') {
    return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  }

  const auth = await requireAuth(request, ['Admin']);
  if (auth.error) return auth.error;

  const pwd = request.headers.get('x-branding-password') || '';
  if (!verifyBrandingPassword(pwd)) {
    return NextResponse.json({ message: 'Invalid branding password.' }, { status: 403 });
  }

  try {
    const [[prev]] = await pool.query(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'branding_logo_file' LIMIT 1"
    );
    try {
      if (prev?.setting_value) {
        const oldPath = path.resolve(BRANDING_DIR, path.basename(prev.setting_value));
        if (oldPath.startsWith(BRANDING_DIR) && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    } catch {
      // ignore on read-only serverless fs
    }
    await upsertSetting('branding_logo_file', '', 'Uploaded hospital/center logo filename', auth.user.id);
    await upsertSetting('branding_logo_mime', '', 'Uploaded hospital/center logo MIME type', auth.user.id);
    await upsertSetting('branding_logo_data', '', 'Uploaded hospital/center logo image data', auth.user.id);
    await logActivity({
      request,
      user: auth.user,
      action: 'BRANDING_LOGO_REMOVED',
      module: 'Branding',
      entityType: 'Branding',
      entityId: 'logo',
    });

    const branding = await loadBrandingFromDb();
    return NextResponse.json({ message: 'Hospital logo removed.', branding });
  } catch (err) {
    console.error('[Branding] Remove logo error:', err);
    return NextResponse.json({ message: 'Failed to remove logo.' }, { status: 500 });
  }
}
