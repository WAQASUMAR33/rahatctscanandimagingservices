'use client';

import React, { useEffect, useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { buildPublicReportUrl, generateQrDataUrl } from '@/lib/utils/qrCode';

function formatSlipDateTime(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatPkrAmount(value) {
  const num = Number(value || 0);
  if (Number.isNaN(num)) return '0/-';
  const rounded = Number.isInteger(num)
    ? num.toLocaleString('en-US')
    : num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  return `${rounded}/-`;
}

function getStatusColor(status) {
  const s = String(status || 'Paid').toLowerCase();
  if (s === 'paid') return '#15803d';
  if (s === 'partial') return '#b45309';
  return '#b91c1c';
}

/**
 * Official Executive A4 Patient CT Scan Slip Preview — mirrors the generated A4 PDF report 1-to-1.
 * Pulls live hospital branding dynamically from Admin Branding Settings.
 */
export default function PrintableReceipt({
  branding = {},
  order = {},
  printedByName = '',
  copyLabel = '***Original***',
}) {
  const hospitalName = (branding.hospital_name || 'Rahat CT Scan & Imaging Services').trim();
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const emailWeb = [branding.email, branding.website].filter(Boolean).join('  |  ');
  const contactLine = [
    phones ? `Ph: ${phones}` : '',
    emailWeb,
    branding.registration_no ? `Reg: ${branding.registration_no}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const items =
    Array.isArray(order.ordered_tests) && order.ordered_tests.length > 0
      ? order.ordered_tests
      : [
          {
            test_id_snapshot: order.test_id_snapshot || 'TST-0001',
            test_title_snapshot: order.test_title_snapshot || 'CT Brain Plain',
            test_fee_snapshot: Number(order.test_fee_snapshot ?? 0),
          },
        ];

  const totalAmount = Number(
    order.test_fee_snapshot ?? items.reduce((sum, item) => sum + Number(item.test_fee_snapshot || 0), 0)
  );
  const discountAmount = Number(order.discount_amount ?? 0);
  const totalPayable = Number(order.net_fee ?? Math.max(0, totalAmount - discountAmount));
  const amountPaid = Number(order.amount_paid ?? totalPayable);
  const balanceDue = Math.max(0, totalPayable - amountPaid);
  const paymentStatus = String(order.payment_status || 'Paid');
  const statusColor = getStatusColor(paymentStatus);

  const footerNoteRaw =
    (branding.receipt_footer_note || '').trim() ||
    'Please bring this official slip along when collecting your CT scan report.';
  const footerNote = /^note\s*:/i.test(footerNoteRaw) ? footerNoteRaw : `Note: ${footerNoteRaw}`;

  const empId = order.registered_by_code || '—';
  const empName = order.registered_by_name || 'Reception Desk';
  const designation = order.registered_by_role || 'Receptionist';
  const printedBy = printedByName || empName;
  const advisedBy = order.referred_by || 'Self / Walk-in';
  const guardianLabel =
    order.guardian_relation === 'W/O'
      ? 'Husband Name'
      : order.guardian_relation === 'C/O'
        ? 'Guardian Name'
        : 'Father/Husband';
  const guardianDisplay = order.guardian_name
    ? `${order.guardian_relation ? `${order.guardian_relation} ` : ''}${String(order.guardian_name).trim().toUpperCase()}`
    : '—';

  const qrUrl = buildPublicReportUrl(order);
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    if (!qrUrl) {
      setQrDataUrl('');
      return undefined;
    }
    generateQrDataUrl(qrUrl, 220).then((url) => {
      if (active && url) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [qrUrl]);

  return (
    <Box
      sx={{
        bgcolor: '#ffffff',
        color: '#0f172a',
        border: '1px solid #cbd5e1',
        boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
        borderRadius: 0,
        overflow: 'hidden',
        minHeight: { xs: 'auto', sm: 760 },
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        fontFamily: '"Inter", "Helvetica", "Arial", sans-serif',
      }}
    >
      {/* Top Executive Accent Bar */}
      <Box>
        <Box sx={{ height: 6, bgcolor: '#0b5574' }} />
        <Box sx={{ height: 2, bgcolor: '#0d9488' }} />

        <Box sx={{ p: { xs: 1.8, sm: 2.6 } }}>
          {/* 1. Executive Hospital Branding Header Card */}
          <Box
            sx={{
              bgcolor: '#f8fafc',
              border: '1px solid #cbd5e1',
              p: 1.5,
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: branding.logo_url ? '84px 1fr 122px' : '1fr 122px' },
              alignItems: 'center',
              gap: 1.5,
              mb: 1.4,
            }}
          >
            {branding.logo_url && (
              <Box sx={{ display: 'flex', justifyContent: { xs: 'center', sm: 'center' } }}>
                <Box
                  component="img"
                  src={branding.logo_url}
                  alt={hospitalName}
                  sx={{ height: 58, maxWidth: 84, objectFit: 'contain' }}
                />
              </Box>
            )}

            <Box sx={{ textAlign: 'center', px: 0.5 }}>
              <Typography
                sx={{
                  fontWeight: 800,
                  fontSize: { xs: '0.94rem', sm: '1.08rem' },
                  textTransform: 'uppercase',
                  letterSpacing: '0.02em',
                  color: '#07364a',
                  lineHeight: 1.2,
                }}
              >
                {hospitalName}
              </Typography>
              {branding.tagline && (
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#0d9488', mt: 0.25 }}>
                  {branding.tagline}
                </Typography>
              )}
              {branding.address && (
                <Typography sx={{ fontSize: '0.7rem', color: '#475569', mt: 0.2 }}>
                  {branding.address}
                </Typography>
              )}
              {contactLine && (
                <Typography sx={{ fontSize: '0.68rem', color: '#475569', mt: 0.15 }}>
                  {contactLine}
                </Typography>
              )}
            </Box>

            {/* Right Status Stamp Card */}
            <Box
              sx={{
                bgcolor: '#ffffff',
                border: '1px solid #0b5574',
                textAlign: 'center',
                justifySelf: { xs: 'center', sm: 'end' },
                width: 122,
              }}
            >
              <Box sx={{ bgcolor: '#0b5574', color: '#ffffff', py: 0.3 }}>
                <Typography sx={{ fontSize: '0.62rem', fontWeight: 800, letterSpacing: '0.06em' }}>
                  PATIENT SLIP
                </Typography>
              </Box>
              <Box sx={{ px: 0.6, py: 0.55 }}>
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.25 }}>
                  {order.receipt_number || 'RCP-2026-0001'}
                </Typography>
                <Typography sx={{ fontSize: '0.62rem', color: '#475569', lineHeight: 1.25 }}>
                  {order.order_id || 'ORD-2026-0001'}
                </Typography>
                <Typography sx={{ fontSize: '0.66rem', fontWeight: 800, color: statusColor, mt: 0.25 }}>
                  {paymentStatus.toUpperCase()}
                </Typography>
              </Box>
            </Box>
          </Box>

          {/* 2. Official Title Ribbon */}
          <Box
            sx={{
              bgcolor: '#f1f5f9',
              border: '1px solid #cbd5e1',
              borderLeft: '4px solid #0b5574',
              px: 1.4,
              py: 0.65,
              mb: 1.8,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 1,
            }}
          >
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 800, color: '#07364a', letterSpacing: '0.04em' }}>
              OFFICIAL PATIENT REGISTRATION SLIP
            </Typography>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#0f172a' }}>
              {copyLabel}
            </Typography>
            <Typography sx={{ fontSize: '0.7rem', color: '#475569' }}>
              Order Date: {formatSlipDateTime(order.created_at)}
            </Typography>
          </Box>

          {/* 3. Two-Column Patient & Order Information Cards */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1.55fr 1fr' },
              gap: 1.5,
              mb: 2,
            }}
          >
            {/* Left Card: Patient Information */}
            <Box sx={{ border: '1px solid #cbd5e1', bgcolor: '#ffffff' }}>
              <Box sx={{ bgcolor: '#07364a', color: '#ffffff', px: 1.2, py: 0.55 }}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.05em' }}>
                  PATIENT INFORMATION
                </Typography>
              </Box>
              <Box sx={{ px: 1.2, py: 0.8 }}>
                {[
                  ['Patient ID', order.patient_id || '—', true, '#0b5574'],
                  ['Patient Name', String(order.patient_name || '—').toUpperCase(), true, '#0f172a'],
                  [guardianLabel, guardianDisplay, false, '#0f172a'],
                  ['CNIC / National ID', order.cnic_or_id || '—', false, '#0f172a'],
                  ['Contact Number', order.phone || '—', false, '#0f172a'],
                  ['Address / City', order.address || '—', false, '#0f172a'],
                  ['Age / Gender', `${order.age ? `${order.age} Years` : '—'}${order.gender ? ` / ${order.gender}` : ''}`, false, '#0f172a'],
                  ['Order Location', hospitalName, false, '#0f172a'],
                ].map(([lbl, val, bold, col], idx) => (
                  <Box
                    key={lbl}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: '116px 1fr',
                      gap: 0.75,
                      py: 0.42,
                      borderTop: idx > 0 ? '1px solid #eef2f6' : 'none',
                      fontSize: '0.75rem',
                    }}
                  >
                    <Box sx={{ color: '#475569' }}>{lbl}:</Box>
                    <Box sx={{ fontWeight: bold ? 700 : 500, color: col }}>{val}</Box>
                  </Box>
                ))}
              </Box>
            </Box>

            {/* Right Card: Order & Visit Details */}
            <Box sx={{ border: '1px solid #cbd5e1', bgcolor: '#f8fafc' }}>
              <Box sx={{ bgcolor: '#0b5574', color: '#ffffff', px: 1.2, py: 0.55 }}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.05em' }}>
                  ORDER &amp; VISIT DETAILS
                </Typography>
              </Box>
              <Box sx={{ px: 1.2, py: 0.8 }}>
                {[
                  ['Receipt #', order.receipt_number || '—', true, '#0f172a'],
                  ['Order ID', order.order_id || '—', true, '#0f172a'],
                  ['Accession #', order.accession_number || '—', true, '#0b5574'],
                  ['Patient Type', order.priority || 'Routine', true, '#0f172a'],
                  ['Payment Method', order.payment_method || 'Cash', false, '#0f172a'],
                  ['Payment Status', paymentStatus, true, statusColor],
                  ['Scan Advised By', advisedBy, false, '#0f172a'],
                  ['Order Date', formatSlipDateTime(order.created_at).slice(0, 16), false, '#0f172a'],
                ].map(([lbl, val, bold, col], idx) => (
                  <Box
                    key={lbl}
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 1,
                      py: 0.42,
                      borderTop: idx > 0 ? '1px solid #e8edf3' : 'none',
                      fontSize: '0.74rem',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Box sx={{ color: '#475569' }}>{lbl}:</Box>
                    <Box sx={{ fontWeight: bold ? 700 : 500, color: col, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {val}
                    </Box>
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>

          {/* 4. Order Details — Bordered Diagnostic Scans Table */}
          <Box sx={{ mb: 2 }}>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#07364a', letterSpacing: '0.04em', mb: 0.6 }}>
              ORDER DETAILS — DIAGNOSTIC SCANS
            </Typography>
            <Box sx={{ border: '1px solid #cbd5e1' }}>
              <Box
                sx={{
                  bgcolor: '#07364a',
                  color: '#ffffff',
                  display: 'grid',
                  gridTemplateColumns: '28px 74px 104px 1fr 82px',
                  gap: 0.75,
                  px: 1.1,
                  py: 0.65,
                  fontSize: '0.73rem',
                  fontWeight: 700,
                }}
              >
                <Box>#</Box>
                <Box>Test Code</Box>
                <Box>Acc No.</Box>
                <Box>Test / Scan Description</Box>
                <Box sx={{ textAlign: 'right' }}>Price (PKR)</Box>
              </Box>
              {items.map((item, idx) => (
                <Box
                  key={item.id || `${item.test_id_snapshot}-${idx}`}
                  sx={{
                    bgcolor: idx % 2 === 1 ? '#f8fafc' : '#ffffff',
                    borderTop: '1px solid #cbd5e1',
                    display: 'grid',
                    gridTemplateColumns: '28px 74px 104px 1fr 82px',
                    gap: 0.75,
                    px: 1.1,
                    py: 0.75,
                    fontSize: '0.75rem',
                    alignItems: 'center',
                  }}
                >
                  <Box sx={{ color: '#475569' }}>{idx + 1}</Box>
                  <Box sx={{ fontWeight: 700, color: '#0b5574' }}>{item.test_id_snapshot || '—'}</Box>
                  <Box>{order.accession_number || '—'}</Box>
                  <Box sx={{ fontWeight: 700, color: '#0f172a' }}>{item.test_title_snapshot || 'Diagnostic CT Scan'}</Box>
                  <Box sx={{ textAlign: 'right', fontWeight: 700, color: '#07364a' }}>{formatPkrAmount(item.test_fee_snapshot)}</Box>
                </Box>
              ))}
            </Box>
          </Box>

          {/* 5. Two-Column Clinical History & Payment Summary */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1.25fr 1fr' },
              gap: 1.5,
              mb: 1.8,
            }}
          >
            {/* Clinical History Box */}
            <Box sx={{ border: '1px solid #cbd5e1', bgcolor: '#ffffff', display: 'flex', flexDirection: 'column' }}>
              <Box sx={{ bgcolor: '#f1f5f9', borderBottom: '1px solid #cbd5e1', borderLeft: '3px solid #0d9488', px: 1.2, py: 0.55 }}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, color: '#07364a', letterSpacing: '0.04em' }}>
                  CLINICAL HISTORY / INDICATION
                </Typography>
              </Box>
              <Typography
                sx={{
                  p: 1.2,
                  fontSize: '0.75rem',
                  color: '#1e293b',
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.5,
                  flex: 1,
                  minHeight: 74,
                }}
              >
                {String(order.clinical_history || '').trim() || 'No clinical history recorded.'}
              </Typography>
            </Box>

            {/* Payment Summary Box */}
            <Box sx={{ border: '1px solid #0b5574', bgcolor: '#f8fafc' }}>
              <Box sx={{ bgcolor: '#0b5574', color: '#ffffff', px: 1.2, py: 0.55 }}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.05em' }}>
                  PAYMENT SUMMARY
                </Typography>
              </Box>
              <Stack spacing={0} sx={{ fontSize: '0.75rem', py: 0.5 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.2, py: 0.55 }}>
                  <Box>Total Amount</Box>
                  <Box>{formatPkrAmount(totalAmount)} PKR</Box>
                </Box>
                {discountAmount > 0 && (
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.2, py: 0.55, color: '#b45309' }}>
                    <Box>Discount{order.discount_reason ? ` (${order.discount_reason})` : ''}</Box>
                    <Box>- {formatPkrAmount(discountAmount)} PKR</Box>
                  </Box>
                )}
                <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.2, py: 0.6, bgcolor: '#e2eef4', fontWeight: 800, color: '#07364a' }}>
                  <Box>Total Payable</Box>
                  <Box>{formatPkrAmount(totalPayable)} PKR</Box>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.2, py: 0.55, fontWeight: 700, color: '#15803d' }}>
                  <Box>Amount Paid ({order.payment_method || 'Cash'})</Box>
                  <Box>{formatPkrAmount(amountPaid)} PKR</Box>
                </Box>
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    px: 1.2,
                    py: 0.55,
                    fontWeight: balanceDue > 0 ? 700 : 500,
                    color: balanceDue > 0 ? '#b91c1c' : '#475569',
                  }}
                >
                  <Box>Balance Due</Box>
                  <Box>{formatPkrAmount(balanceDue)} PKR</Box>
                </Box>
              </Stack>
            </Box>
          </Box>

          {/* 6. Patient Notice Banner + Online Report QR Code Box */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: qrDataUrl ? '1fr 124px' : '1fr' },
              gap: 1.4,
              mb: 2.4,
              alignItems: 'stretch',
            }}
          >
            <Box
              sx={{
                bgcolor: '#f0f9ff',
                border: '1px solid #bae6fd',
                borderLeft: '4px solid #0b5574',
                px: 1.3,
                py: 0.9,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
              }}
            >
              <Typography sx={{ fontSize: '0.74rem', color: '#07364a', fontWeight: 500, mb: qrDataUrl ? 0.65 : 0 }}>
                {footerNote}
              </Typography>
              {qrDataUrl && (
                <Box>
                  <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#0b5574', letterSpacing: '0.03em' }}>
                    ONLINE DIGITAL REPORT ACCESS:
                  </Typography>
                  <Typography sx={{ fontSize: '0.68rem', color: '#475569', lineHeight: 1.4 }}>
                    Scan the QR code with your mobile camera to check report status or view &amp; download your finalized CT scan report online.
                  </Typography>
                </Box>
              )}
            </Box>

            {qrDataUrl && (
              <Box
                component="a"
                href={qrUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open online report status for ${order.receipt_number || order.order_id}`}
                sx={{
                  textDecoration: 'none',
                  border: '1px solid #0b5574',
                  bgcolor: '#ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: { xs: 124, sm: '100%' },
                  mx: { xs: 'auto', sm: 0 },
                  '&:hover': { boxShadow: '0 2px 8px rgba(11, 85, 116, 0.2)' },
                }}
              >
                <Box sx={{ width: '100%', bgcolor: '#0b5574', color: '#ffffff', py: 0.25, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: '0.58rem', fontWeight: 800, letterSpacing: '0.05em' }}>
                    SCAN FOR REPORT
                  </Typography>
                </Box>
                <Box
                  component="img"
                  src={qrDataUrl}
                  alt="Scan for online radiology report"
                  sx={{ width: 84, height: 84, p: 0.4, display: 'block' }}
                />
                <Typography sx={{ fontSize: '0.6rem', fontWeight: 700, color: '#07364a', pb: 0.35 }}>
                  {order.receipt_number || order.order_id || ''}
                </Typography>
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      {/* Bottom Signatures + Pinned Operator Footer */}
      <Box>
        <Box sx={{ px: { xs: 1.8, sm: 2.6 }, pb: 1.6 }}>
          {/* Signature Row */}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 3, mb: 2, pt: 1 }}>
            <Box sx={{ width: 190, textAlign: 'center' }}>
              <Box sx={{ borderTop: '1px solid #64748b', pt: 0.5 }}>
                <Typography sx={{ fontSize: '0.68rem', color: '#475569' }}>Patient / Attendant Signature</Typography>
              </Box>
            </Box>
            <Box sx={{ width: 210, textAlign: 'center' }}>
              <Box sx={{ borderTop: '1px solid #64748b', pt: 0.5 }}>
                <Typography sx={{ fontSize: '0.68rem', color: '#475569' }}>Reception / Cashier Signature &amp; Stamp</Typography>
              </Box>
            </Box>
          </Box>

          {/* Pinned Operator Audit Band */}
          <Box
            sx={{
              bgcolor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderTop: '2.5px solid #0b5574',
              px: 1.2,
              py: 0.85,
              fontSize: '0.71rem',
              color: '#0f172a',
            }}
          >
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.2fr 1fr' }, gap: 0.5, mb: 0.4 }}>
              <Box><Box component="span" sx={{ color: '#475569' }}>Employee ID: </Box><strong>{empId}</strong></Box>
              <Box><Box component="span" sx={{ color: '#475569' }}>Employee Name: </Box><strong>{empName}</strong></Box>
              <Box><Box component="span" sx={{ color: '#475569' }}>Designation: </Box><strong>{designation}</strong></Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.2fr 1fr' }, gap: 0.5 }}>
              <Box><Box component="span" sx={{ color: '#475569' }}>Work Order By: </Box><strong>{empName}</strong></Box>
              <Box><Box component="span" sx={{ color: '#475569' }}>Printed By: </Box><strong>{printedBy}</strong></Box>
              <Box><Box component="span" sx={{ color: '#475569' }}>Advised By: </Box><strong>{advisedBy}</strong></Box>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.7, fontSize: '0.66rem', color: '#64748b' }}>
            <Box>{hospitalName}</Box>
            <Box>A4 Official Patient Slip</Box>
          </Box>
        </Box>
        <Box sx={{ height: 5, bgcolor: '#0b5574' }} />
      </Box>
    </Box>
  );
}
