'use client';

import React from 'react';
import { Box, Divider, Stack, Typography } from '@mui/material';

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

/**
 * Official A4 Patient CT Scan Slip Preview matching the generated A4 PDF report 1-to-1.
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
  const contactLine = [phones ? `Ph: ${phones}` : '', emailWeb, branding.registration_no ? `Reg: ${branding.registration_no}` : '']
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

  const footerNoteRaw =
    (branding.receipt_footer_note || '').trim() ||
    'Please bring this official slip along when collecting your CT scan report.';
  const footerNote = /^note\s*:/i.test(footerNoteRaw) ? footerNoteRaw : `Note: ${footerNoteRaw}`;

  const empId = order.registered_by_code || '—';
  const empName = order.registered_by_name || 'Reception Desk';
  const designation = order.registered_by_role || 'Receptionist';
  const printedBy = printedByName || empName;
  const advisedBy = order.referred_by || 'Self / Walk-in';

  return (
    <Box
      sx={{
        bgcolor: '#ffffff',
        color: '#0f172a',
        border: '1px solid #cbd5e1',
        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.08)',
        borderRadius: 0,
        p: { xs: 2, sm: 3.2 },
        minHeight: { xs: 'auto', sm: 680 },
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        fontFamily: '"Inter", "Helvetica", "Arial", sans-serif',
      }}
    >
      {/* Main Upper A4 Report Body */}
      <Box>
        {/* 1. Official Hospital Branding Header */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: branding.logo_url ? '78px 1fr 112px' : '1fr 112px' },
            alignItems: 'center',
            gap: 1.5,
            pb: 1.4,
            borderBottom: '2px solid #0f172a',
          }}
        >
          {branding.logo_url && (
            <Box sx={{ display: 'flex', justifyContent: { xs: 'center', sm: 'flex-start' } }}>
              <Box
                component="img"
                src={branding.logo_url}
                alt={hospitalName}
                sx={{ height: 58, maxWidth: 78, objectFit: 'contain' }}
              />
            </Box>
          )}

          <Box sx={{ textAlign: 'center', px: 0.5 }}>
            <Typography
              sx={{
                fontWeight: 800,
                fontSize: { xs: '0.92rem', sm: '1.02rem' },
                textTransform: 'uppercase',
                letterSpacing: '0.02em',
                color: '#0f172a',
                lineHeight: 1.2,
              }}
            >
              {hospitalName}
            </Typography>
            {branding.tagline && (
              <Typography sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#1e293b', mt: 0.25 }}>
                {branding.tagline}
              </Typography>
            )}
            {branding.address && (
              <Typography sx={{ fontSize: '0.7rem', color: '#334155', mt: 0.2 }}>
                {branding.address}
              </Typography>
            )}
            {contactLine && (
              <Typography sx={{ fontSize: '0.68rem', color: '#475569', mt: 0.15 }}>
                {contactLine}
              </Typography>
            )}
            {branding.receipt_header_note && (
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#0f172a', mt: 0.3 }}>
                {branding.receipt_header_note}
              </Typography>
            )}
          </Box>

          {/* Right Slip Stamp Box */}
          <Box
            sx={{
              border: '1px solid #334155',
              textAlign: 'center',
              justifySelf: { xs: 'center', sm: 'end' },
              width: 112,
            }}
          >
            <Box sx={{ bgcolor: '#f1f5f9', borderBottom: '1px solid #334155', py: 0.25 }}>
              <Typography sx={{ fontSize: '0.62rem', fontWeight: 800, letterSpacing: '0.06em' }}>
                PATIENT SLIP
              </Typography>
            </Box>
            <Box sx={{ px: 0.6, py: 0.5 }}>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, lineHeight: 1.25 }}>
                {order.receipt_number || 'RCP-2026-0001'}
              </Typography>
              <Typography sx={{ fontSize: '0.62rem', color: '#475569', lineHeight: 1.25 }}>
                {order.order_id || 'ORD-2026-0001'}
              </Typography>
              <Typography sx={{ fontSize: '0.64rem', fontWeight: 800, color: '#0b5574', mt: 0.2 }}>
                {String(order.payment_status || 'Paid').toUpperCase()}
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* 2. ***Original*** Subtitle */}
        <Typography
          align="center"
          sx={{
            fontWeight: 700,
            fontSize: '0.8rem',
            letterSpacing: '0.03em',
            my: 1,
            color: '#0f172a',
          }}
        >
          {copyLabel}
        </Typography>

        {/* 3. Patient Information Section */}
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', gap: 2, mb: 1.8 }}>
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.84rem', mb: 0.6, color: '#0f172a' }}>
              Patient Information:
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: '122px 1fr',
                rowGap: 0.3,
                columnGap: 1,
                fontSize: '0.76rem',
                lineHeight: 1.38,
              }}
            >
              <Box sx={{ color: '#475569' }}>Patient ID:</Box>
              <Box sx={{ fontWeight: 700 }}>{order.patient_id || '—'}</Box>

              <Box sx={{ color: '#475569' }}>Name:</Box>
              <Box sx={{ fontWeight: 700, textTransform: 'uppercase' }}>{order.patient_name || '—'}</Box>

              <Box sx={{ color: '#475569' }}>CNIC / National ID:</Box>
              <Box>{order.cnic_or_id || '—'}</Box>

              <Box sx={{ color: '#475569' }}>Contact Number:</Box>
              <Box>{order.phone || '—'}</Box>

              <Box sx={{ color: '#475569' }}>Address / City:</Box>
              <Box>{order.address || '—'}</Box>

              <Box sx={{ color: '#475569' }}>Age / Gender:</Box>
              <Box>
                {order.age ? `${order.age} Years` : '—'}
                {order.gender ? ` / ${order.gender}` : ''}
              </Box>

              <Box sx={{ color: '#475569' }}>Patient Type:</Box>
              <Box>{order.priority || 'Routine'}</Box>

              <Box sx={{ color: '#475569' }}>Order Location:</Box>
              <Box>{hospitalName}</Box>

              <Box sx={{ color: '#475569' }}>Order Date:</Box>
              <Box>{formatSlipDateTime(order.created_at)}</Box>
            </Box>
          </Box>

          {/* Right Slip Reference Box */}
          <Box
            sx={{
              width: { xs: '100%', sm: 175 },
              alignSelf: 'flex-start',
              border: '1px solid #cbd5e1',
              p: 1,
              fontSize: '0.72rem',
            }}
          >
            <Stack spacing={0.45}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ color: '#475569' }}>Receipt #:</Box>
                <Box sx={{ fontWeight: 700 }}>{order.receipt_number || '—'}</Box>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ color: '#475569' }}>Order ID:</Box>
                <Box sx={{ fontWeight: 700 }}>{order.order_id || '—'}</Box>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ color: '#475569' }}>Accession #:</Box>
                <Box sx={{ fontWeight: 700 }}>{order.accession_number || '—'}</Box>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ color: '#475569' }}>Method:</Box>
                <Box sx={{ fontWeight: 700 }}>{order.payment_method || 'Cash'}</Box>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ color: '#475569' }}>Status:</Box>
                <Box sx={{ fontWeight: 700 }}>{order.payment_status || 'Paid'}</Box>
              </Box>
            </Stack>
          </Box>
        </Box>

        <Divider sx={{ borderColor: '#334155', my: 1.4 }} />

        {/* 4. Order Details Section */}
        <Box sx={{ mb: 1.8 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.86rem', mb: 0.7 }}>Order Details</Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: '76px 104px 1fr 78px',
              gap: 0.75,
              fontSize: '0.75rem',
              fontWeight: 700,
              color: '#1e293b',
              mb: 0.5,
            }}
          >
            <Box>Test Code</Box>
            <Box>Acc No.</Box>
            <Box>Test / Scan Description</Box>
            <Box sx={{ textAlign: 'right' }}>Price</Box>
          </Box>
          <Stack spacing={0.45}>
            {items.map((item, idx) => (
              <Box
                key={item.id || `${item.test_id_snapshot}-${idx}`}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '76px 104px 1fr 78px',
                  gap: 0.75,
                  fontSize: '0.75rem',
                  color: '#0f172a',
                }}
              >
                <Box>{item.test_id_snapshot || '—'}</Box>
                <Box>{order.accession_number || '—'}</Box>
                <Box>{item.test_title_snapshot || 'Diagnostic CT Scan'}</Box>
                <Box sx={{ textAlign: 'right' }}>{formatPkrAmount(item.test_fee_snapshot)}</Box>
              </Box>
            ))}
          </Stack>
        </Box>

        <Divider sx={{ borderColor: '#334155', my: 1.4 }} />

        {/* 5. Clinical History Section */}
        <Box sx={{ mb: 1.8 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.86rem', mb: 0.5 }}>History</Typography>
          <Typography
            sx={{
              fontSize: '0.76rem',
              color: '#1e293b',
              whiteSpace: 'pre-wrap',
              minHeight: 36,
              lineHeight: 1.45,
            }}
          >
            {String(order.clinical_history || '').trim() || 'No clinical history recorded.'}
          </Typography>
        </Box>

        <Divider sx={{ borderColor: '#334155', my: 1.4 }} />

        {/* 6. Payment Section */}
        <Box sx={{ mb: 2 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.86rem', mb: 0.6 }}>Payment</Typography>
          <Stack spacing={0.4} sx={{ fontSize: '0.76rem' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Box>Total Amount</Box>
              <Box>{formatPkrAmount(totalAmount)} PKR</Box>
            </Box>
            {discountAmount > 0 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Box>Discount{order.discount_reason ? ` (${order.discount_reason})` : ''}</Box>
                <Box>- {formatPkrAmount(discountAmount)} PKR</Box>
              </Box>
            )}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <Box>Total Payable</Box>
              <Box>{formatPkrAmount(totalPayable)} PKR</Box>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Box>Amount Paid ({order.payment_method || 'Cash'})</Box>
              <Box>{formatPkrAmount(amountPaid)} PKR</Box>
            </Box>
            {balanceDue > 0 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#b91c1c' }}>
                <Box>Balance Due</Box>
                <Box>{formatPkrAmount(balanceDue)} PKR</Box>
              </Box>
            )}
          </Stack>

          <Typography sx={{ fontSize: '0.74rem', color: '#1e293b', mt: 1.8 }}>
            {footerNote}
          </Typography>
        </Box>
      </Box>

      {/* 7. Pinned Bottom Operator & Advisor Footer */}
      <Box sx={{ borderTop: '1.5px solid #0f172a', pt: 1, mt: 3, fontSize: '0.72rem', color: '#0f172a' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.2fr 1fr' }, gap: 0.5, mb: 0.4 }}>
          <Box>Employee ID : {empId}</Box>
          <Box>Employee Name : {empName}</Box>
          <Box>Designation : {designation}</Box>
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.2fr 1fr' }, gap: 0.5, mb: 0.4 }}>
          <Box>Work Order By : {empName}</Box>
          <Box>Printed By : {printedBy}</Box>
          <Box />
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 0.5 }}>
          <Box>Scan Advised By : {advisedBy}</Box>
          <Box sx={{ color: '#475569', fontSize: '0.68rem' }}>A4 Official Report Format</Box>
        </Box>
      </Box>
    </Box>
  );
}
