'use client';

import React from 'react';
import { Box, Chip } from '@mui/material';

const TONE_STYLES = {
  success: { bg: '#ecfdf5', text: '#15803d', border: '#bbf7d0', dot: '#22c55e' },
  warning: { bg: '#fffbeb', text: '#b45309', border: '#fde68a', dot: '#f59e0b' },
  error: { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca', dot: '#ef4444' },
  info: { bg: '#f0f9ff', text: '#0369a1', border: '#bae6fd', dot: '#0ea5e9' },
  primary: { bg: '#ecfeff', text: '#0b5574', border: '#a5f3fc', dot: '#0e7490' },
  secondary: { bg: '#f0fdfa', text: '#0f766e', border: '#99f6e4', dot: '#14b8a6' },
  neutral: { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1', dot: '#94a3b8' },
};

const STATUS_TONE_MAP = {
  Active: 'success',
  Inactive: 'neutral',
  Connected: 'success',
  Unreachable: 'error',
  Error: 'error',
  Untested: 'neutral',
  'Not Verified': 'warning',
  Configured: 'info',
  'Manual Fallback': 'secondary',
  Matched: 'success',
  Unmatched: 'warning',
  Verified: 'success',
  Pending: 'warning',
  Rejected: 'error',
  Paid: 'success',
  Partial: 'warning',
  Unpaid: 'error',
  Draft: 'warning',
  Finalized: 'success',
  Registered: 'info',
  'In Progress': 'warning',
  'Scan Completed': 'primary',
  'DICOM Done': 'success',
  'Resend DICOM': 'error',
  'Roll Back': 'warning',
  Deleted: 'error',
  'Images Verified': 'secondary',
  'Ready for Reporting': 'info',
  Reported: 'success',
  Collected: 'neutral',
  Waiting: 'warning',
  'Report Prepared': 'info',
  Received: 'success',
  Uploaded: 'success',
  Staged: 'info',
  Failed: 'error',
  Generated: 'success',
  Admin: 'primary',
  Receptionist: 'secondary',
  Technician: 'info',
  Radiologist: 'success',
  Doctor: 'warning',
  INFO: 'info',
  WARN: 'warning',
  ERROR: 'error',
  STAT: 'error',
  Urgent: 'warning',
  Routine: 'neutral',
  Expired: 'error',
  Purged: 'neutral',
};

const LIVE_PULSE_STATUSES = new Set(['Pending', 'Waiting', 'In Progress', 'Resend DICOM', 'Connected', 'Active', 'STAT']);

export default function StatusChip({ status, size = 'small' }) {
  const toneKey = STATUS_TONE_MAP[status] || 'neutral';
  const style = TONE_STYLES[toneKey];
  const shouldPulse = LIVE_PULSE_STATUSES.has(status);
  const displayLabel = status === 'Technician' ? 'Technologist' : status || '—';

  return (
    <Chip
      size={size}
      label={
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7 }}>
          <Box
            component="span"
            className={shouldPulse ? 'rcsc-pulse-dot' : undefined}
            sx={{
              width: 6.5,
              height: 6.5,
              borderRadius: '50%',
              bgcolor: style.dot,
              flexShrink: 0,
            }}
          />
          <span>{displayLabel}</span>
        </Box>
      }
      sx={{
        bgcolor: style.bg,
        color: style.text,
        border: `1px solid ${style.border}`,
        fontWeight: 700,
        fontSize: '0.73rem',
        height: size === 'small' ? 24 : 28,
        borderRadius: 0,
        '& .MuiChip-label': {
          px: 1.15,
        },
      }}
    />
  );
}
