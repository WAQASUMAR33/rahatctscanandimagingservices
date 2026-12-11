'use client';

import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';

export default function DeletePatientDialog({
  patient,
  deleting = false,
  onClose,
  onConfirm,
}) {
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    setConfirmed(false);
  }, [patient?.dbId, patient?.id]);

  const patientDbId = patient?.dbId ?? patient?.patient_db_id ?? patient?.id;
  const fullName = patient?.full_name || patient?.patient_name || 'Unknown Patient';
  const patientCode = patient?.patient_id || '—';
  const phone = patient?.phone || '';
  const orderSummary = patient?.order_id
    ? `${patient.order_id}${patient.total_orders > 1 ? ` (+${patient.total_orders - 1} more order(s))` : ''}`
    : '';

  return (
    <Dialog
      open={Boolean(patient)}
      onClose={() => {
        if (!deleting) onClose();
      }}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: { borderRadius: 0 } }}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.2,
          color: 'error.dark',
          bgcolor: '#fef2f2',
          borderBottom: '1px solid #fecaca',
          fontWeight: 700,
        }}
      >
        <WarningAmberIcon color="error" />
        Delete Patient Record — Permanent Warning
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="error" variant="outlined" sx={{ borderRadius: 0 }}>
            <strong>Warning: This action cannot be undone.</strong> Deleting this patient record will
            permanently remove:
            <Box component="ul" sx={{ m: 0, mt: 0.7, pl: 2.2 }}>
              <li>The patient demographic profile &amp; clinical history</li>
              <li>All associated CT scan orders, test items, and payment receipts</li>
              <li>All draft or finalized radiology reports linked to this patient</li>
            </Box>
            <Typography variant="caption" display="block" sx={{ mt: 0.8, color: 'text.secondary' }}>
              Any attached DICOM studies will be unlinked back to <strong>Unmatched</strong> status in DICOM Studies.
            </Typography>
          </Alert>

          <Box
            sx={{
              p: 1.6,
              bgcolor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderLeft: '4px solid #dc2626',
            }}
          >
            <Typography variant="caption" color="text.secondary" fontWeight={700} display="block">
              PATIENT RECORD TO BE DELETED
            </Typography>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mt: 0.3 }}>
              {fullName} ({patientCode})
            </Typography>
            {(phone || orderSummary) && (
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.2 }}>
                {[phone ? `Phone: ${phone}` : '', orderSummary ? `Order: ${orderSummary}` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </Typography>
            )}
          </Box>

          <FormControlLabel
            control={
              <Checkbox
                color="error"
                checked={confirmed}
                disabled={deleting}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
            }
            label={
              <Typography variant="body2" fontWeight={600} color="text.primary">
                I understand this will permanently delete this patient record and all linked orders &amp; reports.
              </Typography>
            }
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 2.5, py: 1.5 }}>
        <Button onClick={onClose} disabled={deleting}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="error"
          startIcon={<DeleteForeverIcon />}
          disabled={!confirmed || deleting || !patientDbId}
          onClick={() => onConfirm(patientDbId)}
        >
          {deleting ? 'Deleting...' : 'Delete Permanently'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
