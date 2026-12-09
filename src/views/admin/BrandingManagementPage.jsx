'use client';

import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import SaveIcon from '@mui/icons-material/Save';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import PrintableReceipt from '@/components/PrintableReceipt';
import { useBranding } from '@/context/BrandingContext';
import { useAuth } from '@/context/AuthContext';
import {
  downloadPatientSlipPdf,
  openPatientSlipPdfTab,
  printPatientSlipPdf,
} from '@/lib/pdf/patientSlipPdf';

const SAMPLE_PREVIEW_ORDER = {
  receipt_number: 'RCP-2026-0105',
  order_id: 'ORD-2026-0105',
  accession_number: 'ACC-2026-0105',
  patient_id: 'RCSC-2026-0105',
  patient_name: 'Sample Patient',
  guardian_relation: 'S/O',
  guardian_name: 'Muhammad Asghar',
  cnic_or_id: '34402-0000000-1',
  age: 42,
  gender: 'Male',
  phone: '+92-300-0000000',
  address: 'Main City Road',
  priority: 'Emergency',
  referred_by: 'Dr. Consultant',
  clinical_history: 'H/O Headache\nRTA\nR/O Intracranial Bleed',
  test_id_snapshot: 'TST-0001, TST-0003',
  test_title_snapshot: 'CT Brain Plain + CT Chest (HRCT)',
  test_fee_snapshot: 17500,
  ordered_tests: [
    { test_id_snapshot: 'TST-0001', test_title_snapshot: 'CT Brain Plain', test_fee_snapshot: 6500 },
    { test_id_snapshot: 'TST-0003', test_title_snapshot: 'CT Chest (HRCT)', test_fee_snapshot: 11000 },
  ],
  discount_amount: 500,
  discount_reason: 'Referral',
  net_fee: 17000,
  amount_paid: 17000,
  payment_status: 'Paid',
  payment_method: 'Cash',
  registered_by_code: 'USR-0002',
  registered_by_name: 'Reception Desk',
  registered_by_role: 'Receptionist',
};

export default function BrandingManagementPage() {
  const { setBranding: setGlobalBranding } = useBranding();
  const { user } = useAuth();
  const [unlocked, setUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [verifiedPassword, setVerifiedPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  const [branding, setBranding] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const handleUnlock = async (e) => {
    e.preventDefault();
    setUnlockError('');
    setUnlocking(true);
    try {
      const res = await api.post('/branding/verify', { branding_password: passwordInput });
      setBranding(res.data.branding);
      setVerifiedPassword(passwordInput);
      setUnlocked(true);
      setPasswordInput('');
    } catch (err) {
      setUnlockError(err.response?.data?.message || 'Incorrect branding password.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = () => {
    setUnlocked(false);
    setVerifiedPassword('');
    setPasswordInput('');
    setUnlockError('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!branding) return;
    setSaving(true);
    try {
      const res = await api.put('/branding', {
        ...branding,
        branding_password: verifiedPassword,
      });
      setBranding(res.data.branding);
      setGlobalBranding(res.data.branding);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to save branding.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const compressLogoToDataUrl = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read selected logo file.'));
      reader.onload = () => {
        const rawDataUrl = String(reader.result || '');
        // Keep SVG and small files (< 150 KB) untouched to preserve vector / crisp quality
        if (file.type === 'image/svg+xml' || file.size <= 150 * 1024) {
          resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/png' });
          return;
        }
        const img = new Image();
        img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/png' });
        img.onload = () => {
          const maxW = 600;
          const maxH = 300;
          let { width, height } = img;
          const ratio = Math.min(maxW / width, maxH / height, 1);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const outMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
          resolve({ dataUrl: canvas.toDataURL(outMime, 0.9), mimeType: outMime });
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const { dataUrl, mimeType } = await compressLogoToDataUrl(file);
      const res = await api.post('/branding/logo', {
        branding_password: verifiedPassword,
        file_name: file.name || 'hospital_logo.png',
        mime_type: mimeType,
        data_base64: dataUrl,
      });
      setBranding(res.data.branding);
      setGlobalBranding(res.data.branding);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || err.message || 'Logo upload failed.', severity: 'error' });
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleRemoveLogo = async () => {
    setUploadingLogo(true);
    try {
      const res = await api.delete('/branding/logo', {
        headers: { 'x-branding-password': verifiedPassword },
      });
      setBranding(res.data.branding);
      setGlobalBranding(res.data.branding);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to remove logo.', severity: 'error' });
    } finally {
      setUploadingLogo(false);
    }
  };

  // Password Gate Screen
  if (!unlocked) {
    return (
      <Box>
        <PageHeader
          title="Hospital Branding & Receipt Settings"
          subtitle="Protected administrative page for hospital identity, logo, contact information, and official receipt printing"
        />
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: { xs: 2, sm: 5 } }}>
          <Card sx={{ maxWidth: 460, width: '100%' }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
              <Box sx={{ textAlign: 'center', mb: 3 }}>
                <Box
                  sx={{
                    display: 'inline-flex',
                    p: 1.5,
                    borderRadius: 0,
                    bgcolor: 'rgba(11, 79, 108, 0.1)',
                    color: 'primary.main',
                    mb: 1.5,
                  }}
                >
                  <LockIcon sx={{ fontSize: 36 }} />
                </Box>
                <Typography variant="h6" fontWeight={700}>
                  Branding Security Verification
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  Enter the authorized Branding Master Password to unlock hospital branding and receipt printing settings.
                </Typography>
              </Box>

              {unlockError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {unlockError}
                </Alert>
              )}

              <Box component="form" onSubmit={handleUnlock}>
                <TextField
                  fullWidth
                  required
                  autoFocus
                  type={showPass ? 'text' : 'password'}
                  label="Branding Master Password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  sx={{ mb: 2.5 }}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => setShowPass(!showPass)} edge="end" size="small">
                          {showPass ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <Button fullWidth type="submit" variant="contained" size="large" startIcon={<LockOpenIcon />} disabled={unlocking}>
                  {unlocking ? 'Verifying...' : 'Unlock Branding Settings'}
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Box>
      </Box>
    );
  }

  return (
    <Box>
      <PageHeader
        title="Hospital Branding & Receipt Settings"
        subtitle="Configure hospital name, tagline, logo, phone numbers, address, and receipt notes printed on all receipts"
        actions={
          <Button variant="outlined" color="warning" startIcon={<LockIcon />} onClick={handleLock}>
            Lock Branding Page
          </Button>
        }
      />

      {branding && (
        <Grid container spacing={2.5} alignItems="flex-start">
          {/* LEFT COLUMN: Branding Form */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Box component="form" onSubmit={handleSave}>
              <Stack spacing={2.5}>
                {/* Logo Upload Card */}
                <Card>
                  <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                    <Typography variant="subtitle1" color="primary.dark" gutterBottom>
                      1. Hospital / Scan Center Logo
                    </Typography>
                    <Divider sx={{ mb: 2 }} />
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems="center">
                      <Box
                        sx={{
                          width: 140,
                          height: 84,
                          border: '1px dashed #94a3b8',
                          borderRadius: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          bgcolor: '#f8fafc',
                          p: 1,
                          flexShrink: 0,
                        }}
                      >
                        {branding.logo_url ? (
                          <Box
                            component="img"
                            src={branding.logo_url}
                            alt="Hospital Logo"
                            sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                          />
                        ) : (
                          <Typography variant="caption" color="text.secondary" align="center">
                            No Logo Uploaded
                          </Typography>
                        )}
                      </Box>
                      <Box sx={{ flex: 1 }}>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                          Upload a transparent PNG, JPG, WEBP, GIF, or SVG logo (large images are automatically optimized for
                          fast receipt &amp; report printing).
                        </Typography>
                        <Stack direction="row" spacing={1.2} flexWrap="wrap">
                          <Button
                            variant="contained"
                            component="label"
                            size="small"
                            startIcon={<CloudUploadIcon />}
                            disabled={uploadingLogo}
                          >
                            {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                            <input type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogoUpload} />
                          </Button>
                          {branding.logo_url && (
                            <Button
                              variant="outlined"
                              color="error"
                              size="small"
                              startIcon={<DeleteOutlineIcon />}
                              onClick={handleRemoveLogo}
                              disabled={uploadingLogo}
                            >
                              Remove Logo
                            </Button>
                          )}
                        </Stack>
                      </Box>
                    </Stack>
                  </CardContent>
                </Card>

                {/* Identity & Contact Details */}
                <Card>
                  <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                    <Typography variant="subtitle1" color="primary.dark" gutterBottom>
                      2. Hospital Identity &amp; Contact Information
                    </Typography>
                    <Divider sx={{ mb: 2.5 }} />

                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          required
                          size="small"
                          label="Hospital / Scan Center Name"
                          value={branding.hospital_name || ''}
                          onChange={(e) => setBranding({ ...branding, hospital_name: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Tagline / Subtitle"
                          placeholder="e.g., Precision CT Imaging & Diagnostic Excellence"
                          value={branding.tagline || ''}
                          onChange={(e) => setBranding({ ...branding, tagline: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          required
                          size="small"
                          label="Primary Phone Number"
                          value={branding.phone_primary || ''}
                          onChange={(e) => setBranding({ ...branding, phone_primary: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Secondary / WhatsApp Phone (Optional)"
                          value={branding.phone_secondary || ''}
                          onChange={(e) => setBranding({ ...branding, phone_secondary: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          type="email"
                          label="Official Email Address"
                          value={branding.email || ''}
                          onChange={(e) => setBranding({ ...branding, email: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Website (Optional)"
                          placeholder="www.rahatcityscan.com"
                          value={branding.website || ''}
                          onChange={(e) => setBranding({ ...branding, website: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Registration / License / NTN #"
                          placeholder="e.g., PHC-REG-12345"
                          value={branding.registration_no || ''}
                          onChange={(e) => setBranding({ ...branding, registration_no: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Receipt Header Banner Note"
                          placeholder="e.g., 24/7 Emergency CT Scan Services"
                          value={branding.receipt_header_note || ''}
                          onChange={(e) => setBranding({ ...branding, receipt_header_note: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <TextField
                          fullWidth
                          required
                          size="small"
                          label="Full Address"
                          value={branding.address || ''}
                          onChange={(e) => setBranding({ ...branding, address: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <TextField
                          fullWidth
                          size="small"
                          multiline
                          rows={2}
                          label="Receipt Footer Note / Terms"
                          placeholder="Printed at the bottom of every patient receipt..."
                          value={branding.receipt_footer_note || ''}
                          onChange={(e) => setBranding({ ...branding, receipt_footer_note: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <Button type="submit" variant="contained" size="large" startIcon={<SaveIcon />} disabled={saving}>
                          {saving ? 'Saving Branding...' : 'Save Branding & Receipt Settings'}
                        </Button>
                      </Grid>
                    </Grid>
                  </CardContent>
                </Card>
              </Stack>
            </Box>
          </Grid>

          {/* RIGHT COLUMN: Live A4 Patient Slip Report Preview */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Card sx={{ position: { lg: 'sticky' }, top: { lg: 84 } }}>
              <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 1.5 }}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={700}>
                      Live A4 Patient Slip Preview
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Prints as a native A4 PDF report using your saved branding
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={0.8} flexWrap="wrap">
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<PrintIcon />}
                      onClick={() =>
                        printPatientSlipPdf({
                          branding,
                          order: SAMPLE_PREVIEW_ORDER,
                          printedByName: user?.full_name,
                        })
                      }
                    >
                      Print A4 Report
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<OpenInNewIcon />}
                      onClick={() =>
                        openPatientSlipPdfTab({
                          branding,
                          order: SAMPLE_PREVIEW_ORDER,
                          printedByName: user?.full_name,
                        })
                      }
                    >
                      Open PDF
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<PictureAsPdfIcon />}
                      onClick={() =>
                        downloadPatientSlipPdf({
                          branding,
                          order: SAMPLE_PREVIEW_ORDER,
                          printedByName: user?.full_name,
                        })
                      }
                    >
                      Download
                    </Button>
                  </Stack>
                </Stack>
                <PrintableReceipt branding={branding} order={SAMPLE_PREVIEW_ORDER} printedByName={user?.full_name} />
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4500}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} variant="filled" onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
