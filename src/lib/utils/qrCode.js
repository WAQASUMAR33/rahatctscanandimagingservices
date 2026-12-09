'use client';

const FALLBACK_APP_ORIGIN = 'https://rahatctscanandimagingservices.vercel.app';

/**
 * Resolves the canonical public report verification URL encoded inside QR codes on
 * Patient Registration Slips (receipts) and Official Radiology Reports.
 */
export function buildPublicReportUrl(record = {}) {
  const code = String(
    record.receipt_number || record.order_id || record.report_id || record.accession_number || ''
  ).trim();
  if (!code) return '';

  let origin = FALLBACK_APP_ORIGIN;
  if (typeof window !== 'undefined' && window.location?.origin) {
    const currentOrigin = window.location.origin;
    // Prefer real deployed origin when not running on localhost
    if (!currentOrigin.includes('localhost') && !currentOrigin.includes('127.0.0.1')) {
      origin = currentOrigin;
    } else if (process.env.NEXT_PUBLIC_APP_URL) {
      origin = String(process.env.NEXT_PUBLIC_APP_URL).replace(/\/+$/, '');
    } else {
      origin = currentOrigin;
    }
  } else if (process.env.NEXT_PUBLIC_APP_URL) {
    origin = String(process.env.NEXT_PUBLIC_APP_URL).replace(/\/+$/, '');
  }

  return `${origin}/report/${encodeURIComponent(code)}`;
}

/**
 * Generates a razor-sharp scannable PNG data URL for a given URL string using `qrcode`.
 */
export async function generateQrDataUrl(text, size = 240) {
  if (!text) return null;
  try {
    const QRCode = (await import('qrcode')).default || (await import('qrcode'));
    return await QRCode.toDataURL(text, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#07364a',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.warn('[QRCode] Failed to generate QR image:', err?.message || err);
    return null;
  }
}
