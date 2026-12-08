'use client';

import React from 'react';
import {
  Box,
  Divider,
  Grid2 as Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { formatCurrency, formatDateTime } from '@/utils/format';

/**
 * Official Branded Patient Registration Slip / Receipt supporting single & multi-test orders.
 * Pulls hospital branding header/footer dynamically from the database branding record.
 */
export default function PrintableReceipt({ branding = {}, order = {} }) {
  const hospitalName = branding.hospital_name || 'Rahat CT Scan & Imaging Services';
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const contactLine = [branding.email, branding.website].filter(Boolean).join('  |  ');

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

  const standardFee = Number(order.test_fee_snapshot ?? items.reduce((s, i) => s + Number(i.test_fee_snapshot || 0), 0));
  const discountAmount = Number(order.discount_amount ?? 0);
  const netFee = Number(order.net_fee ?? Math.max(0, standardFee - discountAmount));
  const amountPaid = Number(order.amount_paid ?? netFee);
  const balanceDue = Math.max(0, netFee - amountPaid);

  return (
    <Box
      sx={{
        p: { xs: 2, sm: 2.8 },
        bgcolor: '#ffffff',
        color: '#0f172a',
        border: '1.5px solid #0b4f6c',
        borderRadius: 0,
      }}
    >
      {/* Dynamic Hospital Branding Header from Database */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        alignItems="center"
        justifyContent="center"
        sx={{ textAlign: { xs: 'center', sm: branding.logo_url ? 'left' : 'center' }, mb: 1.2 }}
      >
        {branding.logo_url && (
          <Box
            component="img"
            src={branding.logo_url}
            alt={hospitalName}
            sx={{ height: 66, maxWidth: 125, objectFit: 'contain', flexShrink: 0 }}
          />
        )}
        <Box>
          <Typography variant="h6" fontWeight={800} sx={{ color: '#07364a', lineHeight: 1.15 }}>
            {hospitalName}
          </Typography>
          {branding.tagline && (
            <Typography variant="body2" sx={{ color: '#0d9488', fontWeight: 600, mt: 0.2 }}>
              {branding.tagline}
            </Typography>
          )}
          {branding.address && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.35 }}>
              {branding.address}
            </Typography>
          )}
          {phones && (
            <Typography variant="caption" color="text.secondary" display="block">
              Phone: {phones}
            </Typography>
          )}
          {contactLine && (
            <Typography variant="caption" color="text.secondary" display="block">
              {contactLine}
            </Typography>
          )}
          {branding.registration_no && (
            <Typography variant="caption" color="text.secondary" display="block">
              Reg / License #: {branding.registration_no}
            </Typography>
          )}
        </Box>
      </Stack>

      {branding.receipt_header_note && (
        <Box sx={{ py: 0.5, px: 1.5, my: 1, borderRadius: 0, bgcolor: '#f1f5f9', textAlign: 'center' }}>
          <Typography variant="caption" fontWeight={600} color="text.secondary">
            {branding.receipt_header_note}
          </Typography>
        </Box>
      )}

      <Box
        sx={{
          bgcolor: '#0b4f6c',
          color: '#ffffff',
          py: 0.65,
          px: 1.5,
          borderRadius: 0,
          my: 1.5,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <Typography variant="caption" fontWeight={800} sx={{ letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Patient Registration Slip
        </Typography>
        <Typography variant="caption" fontWeight={700}>
          Receipt #: {order.receipt_number || 'RCP-2026-0001'}
        </Typography>
      </Box>

      {/* Patient & Slip Metadata Grid */}
      <Grid container spacing={1} sx={{ mb: 1.8, px: 0.5 }}>
        <Grid size={{ xs: 6 }}>
          <Typography variant="caption" color="text.secondary" display="block">
            Patient ID
          </Typography>
          <Typography variant="body2" fontWeight={700} color="primary.dark">
            {order.patient_id || 'RCSC-2026-0001'}
          </Typography>
        </Grid>
        <Grid size={{ xs: 6 }}>
          <Typography variant="caption" color="text.secondary" display="block">
            Date &amp; Time
          </Typography>
          <Typography variant="body2">
            {order.created_at ? formatDateTime(order.created_at) : formatDateTime(new Date())}
          </Typography>
        </Grid>
        <Grid size={{ xs: 6 }}>
          <Typography variant="caption" color="text.secondary" display="block">
            Patient Name
          </Typography>
          <Typography variant="body2" fontWeight={700}>
            {order.patient_name || 'Sample Patient'}
            {order.age ? ` (${order.age}y / ${order.gender || ''})` : ''}
          </Typography>
        </Grid>
        <Grid size={{ xs: 6 }}>
          <Typography variant="caption" color="text.secondary" display="block">
            Order / Accession #
          </Typography>
          <Typography variant="body2">
            {order.order_id || 'ORD-2026-0001'} / {order.accession_number || 'ACC-2026-0001'}
          </Typography>
        </Grid>
        <Grid size={{ xs: 6 }}>
          <Typography variant="caption" color="text.secondary" display="block">
            Contact Phone
          </Typography>
          <Typography variant="body2">{order.phone || '—'}</Typography>
        </Grid>
        <Grid size={{ xs: 6 }}>
          <Typography variant="caption" color="text.secondary" display="block">
            Referred By
          </Typography>
          <Typography variant="body2" fontWeight={600}>
            {order.referred_by || 'Self / Walk-in'}
          </Typography>
        </Grid>
      </Grid>

      {/* Itemized Diagnostic Tests Table */}
      <Table
        size="small"
        sx={{
          mb: 1.5,
          border: '1px solid #cbd5e1',
          '& th': { bgcolor: '#f1f5f9', fontWeight: 700, fontSize: '0.75rem', py: 0.7 },
          '& td': { fontSize: '0.8rem', py: 0.7 },
        }}
      >
        <TableHead>
          <TableRow>
            <TableCell width={40}>#</TableCell>
            <TableCell width={90}>Test ID</TableCell>
            <TableCell>Diagnostic Test</TableCell>
            <TableCell align="right">Fee</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item, idx) => (
            <TableRow key={item.id || `${item.test_id_snapshot}-${idx}`}>
              <TableCell>{idx + 1}</TableCell>
              <TableCell>{item.test_id_snapshot}</TableCell>
              <TableCell>
                <strong>{item.test_title_snapshot}</strong>
              </TableCell>
              <TableCell align="right">{formatCurrency(item.test_fee_snapshot)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Financial Totals Box */}
      <Box sx={{ bgcolor: '#f8fafc', p: 1.4, borderRadius: 0, border: '1px solid #cbd5e1' }}>
        <Stack spacing={0.65}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="body2" color="text.secondary">
              Total Fee ({items.length} {items.length === 1 ? 'Test' : 'Tests'})
            </Typography>
            <Typography variant="body2" fontWeight={600}>
              {formatCurrency(standardFee)}
            </Typography>
          </Box>
          {discountAmount > 0 && (
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="body2" color="text.secondary">
                Discount {order.discount_reason ? `(${order.discount_reason})` : ''}
              </Typography>
              <Typography variant="body2" color="warning.main" fontWeight={600}>
                - {formatCurrency(discountAmount)}
              </Typography>
            </Box>
          )}
          <Divider />
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="body2" fontWeight={800}>
              Net Payable
            </Typography>
            <Typography variant="body2" fontWeight={800}>
              {formatCurrency(netFee)}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="body2" color="success.main" fontWeight={700}>
              Amount Paid ({order.payment_method || 'Cash'})
            </Typography>
            <Typography variant="body2" color="success.main" fontWeight={700}>
              {formatCurrency(amountPaid)}
            </Typography>
          </Box>
          {balanceDue > 0 && (
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="body2" color="error.main" fontWeight={700}>
                Balance Due
              </Typography>
              <Typography variant="body2" color="error.main" fontWeight={700}>
                {formatCurrency(balanceDue)}
              </Typography>
            </Box>
          )}
        </Stack>
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', mt: 2.2, pt: 0.5 }}>
        <Typography variant="caption" color="text.secondary">
          Issued By: {order.registered_by_name || 'Reception Desk'}
        </Typography>
        <Box sx={{ textAlign: 'center', minWidth: 140 }}>
          <Divider sx={{ mb: 0.4 }} />
          <Typography variant="caption" color="text.secondary">
            Authorized Signature
          </Typography>
        </Box>
      </Box>

      {branding.receipt_footer_note && (
        <>
          <Divider sx={{ my: 1.2 }} />
          <Typography variant="caption" color="text.secondary" align="center" display="block">
            {branding.receipt_footer_note}
          </Typography>
        </>
      )}
    </Box>
  );
}
