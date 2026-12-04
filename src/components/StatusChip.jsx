'use client';

import React from 'react';
import { Chip } from '@mui/material';

const STATUS_COLOR_MAP = {
  Active: 'success',
  Inactive: 'default',
  Connected: 'success',
  Unreachable: 'error',
  Error: 'error',
  Untested: 'default',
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
  'Images Verified': 'secondary',
  'Ready for Reporting': 'info',
  Reported: 'success',
  Collected: 'default',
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
  Routine: 'default',
  Expired: 'error',
  Purged: 'default',
};

export default function StatusChip({ status, size = 'small' }) {
  return (
    <Chip
      label={status || '—'}
      size={size}
      color={STATUS_COLOR_MAP[status] || 'default'}
      variant={status === 'Inactive' || status === 'Untested' || status === 'Routine' || status === 'Purged' ? 'outlined' : 'filled'}
    />
  );
}
