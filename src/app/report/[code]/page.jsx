'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import VerifiedIcon from '@mui/icons-material/Verified';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import RefreshIcon from '@mui/icons-material/Refresh';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PrintIcon from '@mui/icons-material/Print';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import { useBranding } from '@/context/BrandingContext';
import PrintableRadiologyReport from '@/components/PrintableRadiologyReport';
import ReportFormatToggle, { useReportParagraphMode } from '@/components/ReportFormatToggle';
import OrderedTestsList from '@/components/OrderedTestsList';
import {
  downloadRadiologyReportPdf,
  openRadiologyReportPdfTab,
  printRadiologyReportPdf,
} from '@/lib/pdf/radiologyReportPdf';
import { formatDateTime } from '@/utils/format';

function getProgressStepIndex(scanStatus = '', reportStatus = '') {
  const s = String(scanStatus || '').toLowerCase();
  const r = String(reportStatus || '').toLowerCase();
  if (r === 'finalized' || s === 'reported' || s === 'collected') return 3;
  if (r === 'draft' || s.includes('verified') || s.includes('ready for reporting')) return 2;
  if (s.includes('completed') || s.includes('in progress')) return 1;
  return 0;
}

const PROGRESS_STEPS = [
  { label: 'Order Registered', desc: 'Patient slip & scan order recorded' },
  { label: 'CT Scan Acquisition', desc: 'Imaging performed on CT scanner' },
  { label: 'Radiologist Review', desc: 'Consultant Radiologist preparing findings' },
  { label: 'Report Finalized', desc: 'Verified digital & printable report ready' },
];

export default function PublicQrReportPage() {
  const params = useParams();
  const code = decodeURIComponent(String(params?.code || '')).trim();
  const { branding } = useBranding();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [busyPdf, setBusyPdf] = useState(false);
  const [paragraphMode, setParagraphMode] = useReportParagraphMode(false);

  const loadStatus = useCallback(async () => {
    if (!code) {
      setErrorMsg('No receipt or report code provided.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/public/report/${encodeURIComponent(code)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.found) {
        setData(null);
        setErrorMsg(json.message || 'No scan record found for this QR code.');
      } else {
        setData(json);
      }
    } catch {
      setErrorMsg('Unable to connect to the scan center server. Please check your internet connection and retry.');
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handlePdfAction = async (fn) => {
    if (!data?.report) return;
    setBusyPdf(true);
    try {
      await fn({ branding, report: data.report, paragraphMode });
    } finally {
      setBusyPdf(false);
    }
  };

  const hospitalName = branding.hospital_name || 'Rahat CT Scan & Imaging Services';
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const activeStep = data ? getProgressStepIndex(data.scan_status, data.report_status) : 0;

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f1f5f9', pb: 6 }}>
      {/* Top Hospital Brand Bar */}
      <Box sx={{ bgcolor: '#07364a', color: '#ffffff', borderBottom: '3px solid #0d9488' }}>
        <Container maxWidth="md" sx={{ py: 2 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} alignItems="center" justifyContent="space-between" spacing={1.5}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              {branding.logo_url && (
                <Box
                  component="img"
                  src={branding.logo_url}
                  alt={hospitalName}
                  sx={{ height: 48, width: 48, objectFit: 'contain', bgcolor: '#ffffff', p: 0.4 }}
                />
              )}
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800, letterSpacing: '0.02em', lineHeight: 1.2 }}>
                  {hospitalName}
                </Typography>
                {branding.tagline && (
                  <Typography variant="caption" sx={{ color: '#99f6e4', display: 'block' }}>
                    {branding.tagline}
                  </Typography>
                )}
                {branding.address && (
                  <Typography variant="caption" sx={{ color: '#cbd5e1', display: 'block' }}>
                    {branding.address}
                    {phones ? ` · ${phones}` : ''}
                  </Typography>
                )}
              </Box>
            </Stack>
            <Chip
              label={`Ref: ${code || '—'}`}
              sx={{
                borderRadius: 0,
                bgcolor: 'rgba(255,255,255,0.12)',
                color: '#f8fafc',
                fontWeight: 700,
                fontFamily: 'monospace',
                border: '1px solid rgba(255,255,255,0.25)',
              }}
            />
          </Stack>
        </Container>
      </Box>

      <Container maxWidth="md" sx={{ mt: 3 }}>
        {loading ? (
          <Card sx={{ borderRadius: 0 }}>
            <CardContent sx={{ py: 7, textAlign: 'center' }}>
              <CircularProgress size={36} sx={{ color: '#0b5574', mb: 2 }} />
              <Typography variant="subtitle1" fontWeight={700}>
                Checking Official Radiology Report Status...
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Verifying receipt / order code <strong>{code}</strong>
              </Typography>
            </CardContent>
          </Card>
        ) : errorMsg ? (
          <Card sx={{ borderRadius: 0, borderTop: '4px solid #dc2626' }}>
            <CardContent sx={{ py: 5, textAlign: 'center' }}>
              <ErrorOutlineIcon sx={{ fontSize: 48, color: '#dc2626', mb: 1.5 }} />
              <Typography variant="h6" fontWeight={800} gutterBottom>
                Report Record Not Found
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 460, mx: 'auto', mb: 2.5 }}>
                {errorMsg}
              </Typography>
              <Button variant="contained" startIcon={<RefreshIcon />} onClick={loadStatus} sx={{ borderRadius: 0 }}>
                Try Again
              </Button>
            </CardContent>
          </Card>
        ) : data?.ready && data?.report ? (
          /* ================= FINALIZED REPORT VIEW ================= */
          <Box>
            <Alert
              severity="success"
              icon={<VerifiedIcon />}
              sx={{ mb: 2, borderRadius: 0, border: '1px solid #86efac' }}
              action={
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <ReportFormatToggle paragraphMode={paragraphMode} onChange={setParagraphMode} />
                  <Button
                    size="small"
                    variant="outlined"
                    color="inherit"
                    startIcon={<OpenInNewIcon />}
                    disabled={busyPdf}
                    onClick={() => handlePdfAction(openRadiologyReportPdfTab)}
                    sx={{ borderRadius: 0 }}
                  >
                    Open PDF
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="inherit"
                    startIcon={<PictureAsPdfIcon />}
                    disabled={busyPdf}
                    onClick={() => handlePdfAction(downloadRadiologyReportPdf)}
                    sx={{ borderRadius: 0 }}
                  >
                    Download PDF
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    color="success"
                    startIcon={<PrintIcon />}
                    disabled={busyPdf}
                    onClick={() => handlePdfAction(printRadiologyReportPdf)}
                    sx={{ borderRadius: 0 }}
                  >
                    Print A4
                  </Button>
                </Stack>
              }
            >
              <strong>Verified Official Radiology Report Ready</strong> — Report{' '}
              <strong>{data.report.report_id}</strong> has been electronically signed and finalized.
            </Alert>

            <PrintableRadiologyReport branding={branding} report={data.report} paragraphMode={paragraphMode} />
          </Box>
        ) : (
          /* ================= REPORT STILL IN PROGRESS VIEW ================= */
          <Card sx={{ borderRadius: 0, borderTop: '4px solid #d97706' }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ xs: 'flex-start', sm: 'center' }} justifyContent="space-between" sx={{ mb: 2.5 }}>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box
                    sx={{
                      width: 48,
                      height: 48,
                      bgcolor: '#fef3c7',
                      border: '1px solid #f59e0b',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <HourglassTopIcon sx={{ color: '#b45309', fontSize: 28 }} />
                  </Box>
                  <Box>
                    <Chip
                      size="small"
                      label="REPORT STILL IN PROGRESS"
                      sx={{
                        borderRadius: 0,
                        bgcolor: '#fef3c7',
                        color: '#92400e',
                        fontWeight: 800,
                        fontSize: '0.7rem',
                        mb: 0.4,
                      }}
                    />
                    <Typography variant="h6" fontWeight={800} sx={{ color: '#0f172a', lineHeight: 1.2 }}>
                      Your Radiology Report is Being Prepared
                    </Typography>
                  </Box>
                </Stack>
                <Button
                  variant="outlined"
                  startIcon={<RefreshIcon />}
                  onClick={loadStatus}
                  sx={{ borderRadius: 0, flexShrink: 0 }}
                >
                  Check Status Again
                </Button>
              </Stack>

              <Alert severity="info" sx={{ mb: 3, borderRadius: 0 }}>
                Your CT scan order has been registered and the official diagnostic report is <strong>still in progress</strong>.
                As soon as our Consultant Radiologist signs and finalizes your report, scanning this same QR code will automatically open and download your official A4 report.
              </Alert>

              {/* Patient & Order Details Box */}
              {data?.order && (
                <Box sx={{ border: '1px solid #cbd5e1', bgcolor: '#f8fafc', p: 2, mb: 3 }}>
                  <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#07364a', mb: 1.2 }}>
                    PATIENT &amp; EXAMINATION DETAILS
                  </Typography>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                      gap: 1.2,
                      fontSize: '0.86rem',
                    }}
                  >
                    <Box>
                      <Typography variant="caption" color="text.secondary" display="block">Patient Name</Typography>
                      <Typography variant="body2" fontWeight={700}>
                        {data.order.patient_name}
                        {data.order.guardian_name
                          ? ` (${[data.order.guardian_relation, data.order.guardian_name].filter(Boolean).join(' ')})`
                          : ''}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" display="block">Patient ID / Age / Gender</Typography>
                      <Typography variant="body2" fontWeight={600}>
                        {data.order.patient_id} · {data.order.age ? `${data.order.age} Years` : '—'} / {data.order.gender || '—'}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" display="block">Receipt # / Order #</Typography>
                      <Typography variant="body2" fontWeight={700} sx={{ color: '#0b5574' }}>
                        {data.order.receipt_number || '—'} · {data.order.order_id || '—'}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" display="block">Order Date</Typography>
                      <Typography variant="body2" fontWeight={600}>
                        {formatDateTime(data.order.created_at)}
                      </Typography>
                    </Box>
                    <Box sx={{ gridColumn: { sm: '1 / -1' } }}>
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.4 }}>
                        Ordered CT Scan Investigation(s)
                      </Typography>
                      <OrderedTestsList
                        orderedTests={data.order.ordered_tests}
                        fallbackTitle={data.order.test_title_snapshot}
                        fallbackIds={data.order.test_id_snapshot}
                      />
                    </Box>
                  </Box>
                </Box>
              )}

              {/* 4-Step Live Status Tracker */}
              <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#07364a', mb: 1.5 }}>
                CURRENT REPORT PROGRESS
              </Typography>
              <Stack spacing={1.2}>
                {PROGRESS_STEPS.map((step, idx) => {
                  const completed = idx <= activeStep;
                  const isCurrent = idx === activeStep;
                  return (
                    <Box
                      key={step.label}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        p: 1.25,
                        border: isCurrent ? '1.5px solid #0b5574' : '1px solid #e2e8f0',
                        bgcolor: isCurrent ? '#f0f9ff' : completed ? '#f8fafc' : '#ffffff',
                      }}
                    >
                      {completed ? (
                        <CheckCircleIcon sx={{ color: isCurrent ? '#0b5574' : '#15803d', fontSize: 22 }} />
                      ) : (
                        <RadioButtonUncheckedIcon sx={{ color: '#94a3b8', fontSize: 22 }} />
                      )}
                      <Box sx={{ flex: 1 }}>
                        <Typography variant="body2" fontWeight={700} sx={{ color: completed ? '#0f172a' : '#64748b' }}>
                          {idx + 1}. {step.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {step.desc}
                        </Typography>
                      </Box>
                      {isCurrent && (
                        <Chip
                          size="small"
                          label="Current Stage"
                          color="primary"
                          sx={{ borderRadius: 0, fontWeight: 700, fontSize: '0.68rem' }}
                        />
                      )}
                    </Box>
                  );
                })}
              </Stack>

              <Divider sx={{ my: 3 }} />
              <Typography variant="caption" color="text.secondary" display="block" textAlign="center">
                Need assistance? Contact {hospitalName}
                {phones ? ` at ${phones}` : ''}.
              </Typography>
            </CardContent>
          </Card>
        )}
      </Container>
    </Box>
  );
}
