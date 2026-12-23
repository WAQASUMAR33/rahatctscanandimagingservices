'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid2 as Grid,
  LinearProgress,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ScannerIcon from '@mui/icons-material/Scanner';
import VerifiedIcon from '@mui/icons-material/Verified';
import FolderZipIcon from '@mui/icons-material/FolderZip';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import DownloadIcon from '@mui/icons-material/Download';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import VisibilityIcon from '@mui/icons-material/Visibility';
import LinkIcon from '@mui/icons-material/Link';
import RefreshIcon from '@mui/icons-material/Refresh';
import PrintIcon from '@mui/icons-material/Print';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import ReplayIcon from '@mui/icons-material/Replay';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import api, { getAuthFileUrl } from '@/services/api';
import { useBranding } from '@/context/BrandingContext';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import SearchableSelect from '@/components/SearchableSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PrintableRadiologyReport from '@/components/PrintableRadiologyReport';
import ReportFormatToggle, { useReportParagraphMode } from '@/components/ReportFormatToggle';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import {
  downloadRadiologyReportPdf,
  openRadiologyReportPdfTab,
  printRadiologyReportPdf,
} from '@/lib/pdf/radiologyReportPdf';
import { formatBytes, formatDateTime } from '@/utils/format';

function CompletedReportsTablePanel({
  reports = [],
  branding = {},
  onReload,
  onNotify,
  compactTitle = '',
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [radiologistFilter, setRadiologistFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewReport, setViewReport] = useState(null);
  const [printingId, setPrintingId] = useState(null);
  const [paragraphMode, setParagraphMode] = useReportParagraphMode(true);

  const filteredReports = filterPatientRecords(
    reports,
    {
      search,
      dateFrom,
      dateTo,
      selects: { effective_status: statusFilter, radiologist_name: radiologistFilter },
    },
    {
      getDateValue: (r) => r.finalized_at || r.updated_at || r.created_at,
      selectGetters: {
        effective_status: (r) => (r.scan_status === 'Collected' ? 'Collected' : r.status),
      },
    }
  );

  const handlePrint = async (report) => {
    if (!report) return;
    setPrintingId(report.id);
    try {
      await api.post(`/reports/${report.id}/print`);
      await printRadiologyReportPdf({ branding, report, paragraphMode });
      if (onReload) onReload();
    } catch (err) {
      if (onNotify) {
        onNotify({
          open: true,
          message: err.response?.data?.message || 'Unable to print finalized report.',
          severity: 'error',
        });
      }
    } finally {
      setPrintingId(null);
    }
  };

  return (
    <>
      {compactTitle && (
        <Typography variant="h6" gutterBottom>
          {compactTitle}
        </Typography>
      )}
      <PatientFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search patient name, Patient ID, Order ID, Report ID, or test..."
        selectFilters={[
          {
            key: 'effective_status',
            label: 'Report Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'All', label: 'All Statuses' },
              { value: 'Finalized', label: 'Finalized' },
              { value: 'Collected', label: 'Collected' },
            ],
            md: 2,
          },
          {
            key: 'radiologist_name',
            label: 'Radiologist',
            value: radiologistFilter,
            onChange: setRadiologistFilter,
            options: buildUniqueOptions(reports, 'radiologist_name', 'All Radiologists'),
            md: 2,
          },
        ]}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        totalCount={reports.length}
        filteredCount={filteredReports.length}
      />
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Report ID</TableCell>
              <TableCell>Patient &amp; Order</TableCell>
              <TableCell>Test</TableCell>
              <TableCell>Radiologist</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Finalized / Prints</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredReports.map((r) => (
              <TableRow key={r.id} hover>
                <TableCell>
                  <strong>{r.report_id}</strong>
                </TableCell>
                <TableCell>
                  <Typography variant="body2" fontWeight={700}>
                    {r.patient_name} ({r.patient_id})
                  </Typography>
                  {r.guardian_name && (
                    <Typography variant="caption" display="block" color="text.secondary">
                      {[r.guardian_relation, r.guardian_name].filter(Boolean).join(' ')}
                    </Typography>
                  )}
                  <Typography variant="caption" display="block" color="text.secondary">
                    {r.order_id}
                  </Typography>
                </TableCell>
                <TableCell>
                  <OrderedTestsList
                    orderedTests={r.ordered_tests}
                    fallbackTitle={r.test_title_snapshot}
                    fallbackIds={r.test_id_snapshot}
                    compact
                  />
                </TableCell>
                <TableCell>{r.radiologist_name || '—'}</TableCell>
                <TableCell>
                  <StatusChip status={r.scan_status === 'Collected' ? 'Collected' : r.status} />
                </TableCell>
                <TableCell>
                  <Typography variant="caption" display="block">
                    {formatDateTime(r.finalized_at || r.updated_at)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Prints: {r.printed_count || 0}
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.8} justifyContent="flex-end" flexWrap="wrap">
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<VisibilityIcon />}
                      onClick={() => setViewReport(r)}
                    >
                      Preview
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<PrintIcon />}
                      disabled={printingId === r.id}
                      onClick={() => handlePrint(r)}
                    >
                      {printingId === r.id ? 'Printing...' : 'Print'}
                    </Button>
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
            {filteredReports.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                  No completed reports matching filter.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={Boolean(viewReport)} onClose={() => setViewReport(null)} maxWidth="lg" fullWidth>
        <DialogTitle className="no-print">
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1}>
            <span>Official A4 Radiology Report — {viewReport?.report_id}</span>
            <ReportFormatToggle paragraphMode={paragraphMode} onChange={setParagraphMode} />
          </Stack>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: '#f1f5f9', p: { xs: 1.5, sm: 3 } }}>
          {viewReport && <PrintableRadiologyReport branding={branding} report={viewReport} paragraphMode={paragraphMode} />}
        </DialogContent>
        <DialogActions className="no-print" sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
          {viewReport?.status === 'Finalized' && (
            <>
              <Button
                variant="outlined"
                startIcon={<OpenInNewIcon />}
                onClick={() => openRadiologyReportPdfTab({ branding, report: viewReport, paragraphMode })}
              >
                Open A4 PDF
              </Button>
              <Button
                variant="outlined"
                startIcon={<PictureAsPdfIcon />}
                onClick={() => downloadRadiologyReportPdf({ branding, report: viewReport, paragraphMode })}
              >
                Download PDF
              </Button>
              <Button
                variant="contained"
                startIcon={<PrintIcon />}
                disabled={printingId === viewReport.id}
                onClick={() => handlePrint(viewReport)}
              >
                {printingId === viewReport.id ? 'Printing...' : 'Print A4 Report'}
              </Button>
            </>
          )}
          <Button variant="outlined" color="inherit" onClick={() => setViewReport(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function TechnicianDashboardPage() {
  const router = useRouter();
  const { branding } = useBranding();
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [reports, setReports] = useState([]);
  const [activeTab, setActiveTab] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const loadDashboard = useCallback(async () => {
    const [sumRes, ordRes, repRes] = await Promise.all([
      api.get('/dashboard/summary'),
      api.get('/patients/orders'),
      api.get('/reports'),
    ]);
    setData(sumRes.data);
    setOrders(ordRes.data.orders || []);
    setReports(repRes.data.reports || []);
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { scan_status: statusFilter, priority: priorityFilter } },
    { getDateValue: (o) => o.created_at }
  );

  return (
    <Box>
      <PageHeader
        title="CT Technologist Scan Processing Dashboard"
        subtitle="Hitachi CT patient verification, scan acquisition, DICOM study management, and completed reports preview/printing"
        actions={
          <>
            <Button variant="contained" onClick={() => router.push('/technician/scan-processing')}>Open Scan Queue</Button>
            <Button variant="outlined" onClick={() => router.push('/technician/dicom-studies')}>DICOM Studies</Button>
            <Button variant="outlined" color="success" startIcon={<TaskAltIcon />} onClick={() => router.push('/technician/completed-reports')}>
              Completed Reports
            </Button>
          </>
        }
      />
      {data && (
        <Grid container spacing={2.5} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard title="Scan Processing Queue" value={orders.length} subtitle={`Active scans: ${data.pendingScans || 0}`} icon={<ScannerIcon />} onClick={() => router.push('/technician/scan-processing')} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard title="DICOM Studies" value={data.studiesTotal || 0} subtitle={`Pending verification: ${data.pendingVerification || 0}`} icon={<VerifiedIcon />} color="warning.main" onClick={() => router.push('/technician/dicom-studies')} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard title="Completed Reports" value={data.completedReports ?? reports.length} subtitle="Preview & print A4" icon={<TaskAltIcon />} color="success.main" onClick={() => setActiveTab(1)} />
          </Grid>
        </Grid>
      )}

      <Card>
        <Box sx={{ borderBottom: '1px solid #e2e8f0', px: 2 }}>
          <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)} sx={{ minHeight: 46 }}>
            <Tab label={`Patient Scan Queue (${orders.length})`} sx={{ fontWeight: 700, textTransform: 'none' }} />
            <Tab label={`Completed Reports (${reports.length})`} sx={{ fontWeight: 700, textTransform: 'none' }} />
          </Tabs>
        </Box>
        <CardContent>
          {activeTab === 0 ? (
            <>
              <Typography variant="h6" gutterBottom>Patient Scan Queue</Typography>
              <PatientFilterBar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Filter patients by name, Patient ID, Order ID, Accession #, or test..."
                selectFilters={[
                  {
                    key: 'scan_status',
                    label: 'Scan Status',
                    value: statusFilter,
                    onChange: setStatusFilter,
                    options: buildUniqueOptions(orders, 'scan_status', 'All Statuses'),
                  },
                  {
                    key: 'priority',
                    label: 'Priority',
                    value: priorityFilter,
                    onChange: setPriorityFilter,
                    options: [
                      { value: 'All', label: 'All Priorities' },
                      { value: 'STAT', label: 'STAT' },
                      { value: 'Urgent', label: 'Urgent' },
                      { value: 'Routine', label: 'Routine' },
                    ],
                    md: 2,
                  },
                ]}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={setDateFrom}
                onDateToChange={setDateTo}
                totalCount={orders.length}
                filteredCount={filteredOrders.length}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead><TableRow><TableCell>Patient / Order / Accession</TableCell><TableCell>Test</TableCell><TableCell>Priority</TableCell><TableCell>Status</TableCell><TableCell>Registered</TableCell><TableCell align="right">Action</TableCell></TableRow></TableHead>
                  <TableBody>
                    {filteredOrders.slice(0, 15).map((o) => (
                      <TableRow key={o.id} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{o.patient_name} ({o.patient_id})</Typography>
                          <Typography variant="caption" color="text.secondary">{o.order_id} · ACC: {o.accession_number}</Typography>
                        </TableCell>
                        <TableCell>
                          <OrderedTestsList orderedTests={o.ordered_tests} fallbackTitle={o.test_title_snapshot} fallbackIds={o.test_id_snapshot} compact />
                        </TableCell>
                        <TableCell><StatusChip status={o.priority} /></TableCell>
                        <TableCell><StatusChip status={o.scan_status} /></TableCell>
                        <TableCell>{formatDateTime(o.created_at)}</TableCell>
                        <TableCell align="right">
                          <Button size="small" variant="outlined" onClick={() => router.push('/technician/scan-processing')}>Process</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {filteredOrders.length === 0 && (
                      <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No matching patients in scan queue.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          ) : (
            <CompletedReportsTablePanel
              reports={reports}
              branding={branding}
              onReload={loadDashboard}
              onNotify={setSnackbar}
              compactTitle="Completed Radiology Reports"
            />
          )}
        </CardContent>
      </Card>

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function TechnicianCompletedReportsPage() {
  const { branding } = useBranding();
  const [reports, setReports] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const loadReports = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await api.get('/reports');
      setReports(res.data.reports || []);
    } catch (err) {
      setSnackbar({
        open: true,
        message: err.response?.data?.message || 'Failed to load completed reports.',
        severity: 'error',
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  return (
    <Box>
      <PageHeader
        title="Completed Reports"
        subtitle="View, preview, download, and print finalized CT radiology reports"
        actions={
          <Button
            size="small"
            variant="outlined"
            startIcon={<RefreshIcon />}
            disabled={refreshing}
            onClick={loadReports}
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
        }
      />
      <Card>
        <CardContent>
          <CompletedReportsTablePanel
            reports={reports}
            branding={branding}
            onReload={loadReports}
            onNotify={setSnackbar}
          />
        </CardContent>
      </Card>

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function TechnicianWorkflowPage({ mode = 'all' }) {
  const [orders, setOrders] = useState([]);
  const [radiologists, setRadiologists] = useState([]);
  const [importOrder, setImportOrder] = useState(null);
  const [importFiles, setImportFiles] = useState([]);
  const [importDesc, setImportDesc] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusActionDialog, setStatusActionDialog] = useState(null);
  const [statusActionNote, setStatusActionNote] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success', undoOrderId: null });

  const load = useCallback(async () => {
    const params = {};
    if (mode === 'new') params.status = 'Pending,Registered,Resend DICOM';
    if (mode === 'assigned') params.assignedToMe = 'true';
    if (mode === 'pending') params.status = 'Pending,Registered,Resend DICOM,Verified,In Progress';
    const [oRes, rRes] = await Promise.all([
      api.get('/patients/orders', { params }),
      api.get('/users/staff-directory', { params: { role: 'Radiologist' } }),
    ]);
    setOrders(oRes.data.orders || []);
    setRadiologists(rRes.data.staff || []);
  }, [mode]);

  useEffect(() => { load(); }, [load]);

  const triggerAction = async (orderId, action, extra = {}, { label = '', allowUndo = false } = {}) => {
    setSubmittingAction(true);
    try {
      const res = await api.patch(`/patients/orders/${orderId}/scan-workflow`, { action, ...extra });
      setSnackbar({
        open: true,
        message: label || res.data.message,
        severity: 'success',
        undoOrderId: allowUndo ? orderId : null,
      });
      setStatusActionDialog(null);
      setStatusActionNote('');
      load();
    } catch (err) {
      setSnackbar({
        open: true,
        message: err.response?.data?.message || 'Action failed.',
        severity: 'error',
        undoOrderId: null,
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleManualImport = async (e) => {
    e.preventDefault();
    if (!importFiles.length) return;
    setUploading(true);
    setUploadProgress({ uploaded: 0, total: importFiles.length, bytes: 0, stage: 'Preparing upload...' });
    const uploadJobUid = `manual_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
    const reportManualProgress = (status, uploadedCount, bytesTotal, errorMessage = null) =>
      api
        .post('/dicom/storage/progress', {
          study_uid: uploadJobUid,
          patient_name_dicom: importOrder?.patient_name || '',
          patient_id_dicom: importOrder?.patient_id || '',
          accession_number: importOrder?.accession_number || '',
          study_description: importDesc || importOrder?.test_title_snapshot || 'Hitachi CT Scan Study',
          source_type: 'Manual Import',
          total_slices: importFiles.length,
          total_files: importFiles.length,
          uploaded_files: uploadedCount,
          uploaded_bytes: bytesTotal,
          status,
          error_message: errorMessage,
        })
        .catch(() => {});

    try {
      const modeRes = await api.get('/dicom/storage/mode').catch(() => ({ data: { storageMode: 'local' } }));
      const storageMode = modeRes.data?.storageMode || 'local';

      if (storageMode === 'hostinger') {
        const tokenRes = await api.post('/dicom/storage/upload-token');
        const { uploadUrl, storageDate, folderRel } = tokenRes.data;
        const uploadedMeta = [];
        const batchSize = 5;
        let bytesUploaded = 0;

        setUploadProgress({ uploaded: 0, total: importFiles.length, bytes: 0, stage: 'Uploading CT images to storage...' });
        await reportManualProgress('Uploading', 0, 0);

        for (let i = 0; i < importFiles.length; i += batchSize) {
          const batch = importFiles.slice(i, i + batchSize);
          const fd = new FormData();
          for (const f of batch) fd.append('files[]', f);
          const upResp = await fetch(uploadUrl, { method: 'POST', body: fd });
          const upJson = await upResp.json().catch(() => ({}));
          if (!upResp.ok || !upJson.ok) {
            throw new Error(upJson.message || `Storage upload failed (HTTP ${upResp.status}).`);
          }
          uploadedMeta.push(...(upJson.files || []));
          bytesUploaded += batch.reduce((sum, f) => sum + (f.size || 0), 0);
          setUploadProgress({
            uploaded: uploadedMeta.length,
            total: importFiles.length,
            bytes: bytesUploaded,
            stage: 'Uploading CT images to storage...',
          });
          await reportManualProgress('Uploading', uploadedMeta.length, bytesUploaded);
        }

        setUploadProgress({
          uploaded: uploadedMeta.length,
          total: importFiles.length,
          bytes: bytesUploaded,
          stage: 'Finalizing & linking study...',
        });
        await reportManualProgress('Registering', uploadedMeta.length, bytesUploaded);

        const regRes = await api.post('/dicom/studies/register-remote', {
          order_db_id: importOrder ? importOrder.id : '',
          accession_number: importOrder?.accession_number || '',
          patient_id_dicom: importOrder?.patient_id || '',
          patient_name_dicom: importOrder?.patient_name || '',
          study_description: importDesc || importOrder?.test_title_snapshot || 'Hitachi CT Scan Study',
          storage_date: storageDate,
          folder_rel: folderRel,
          upload_job_uid: uploadJobUid,
          files: uploadedMeta,
        });
        setSnackbar({ open: true, message: regRes.data.message, severity: 'success' });
      } else {
        setUploadProgress({ uploaded: 0, total: importFiles.length, bytes: 0, stage: 'Uploading CT images...' });
        const formData = new FormData();
        if (importOrder) {
          formData.append('order_db_id', String(importOrder.id));
          formData.append('accession_number', importOrder.accession_number || '');
          formData.append('patient_id_dicom', importOrder.patient_id || '');
          formData.append('patient_name_dicom', importOrder.patient_name || '');
          formData.append('study_description', importDesc || importOrder.test_title_snapshot);
        }
        for (const f of importFiles) formData.append('files', f);
        const res = await api.post('/dicom/manual-import', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      }

      setImportOrder(null);
      setImportFiles([]);
      setImportDesc('');
      load();
    } catch (err) {
      await reportManualProgress('Failed', uploadProgress?.uploaded || 0, uploadProgress?.bytes || 0, err.message);
      setSnackbar({ open: true, message: err.response?.data?.message || err.message || 'Manual import failed.', severity: 'error' });
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const titles = {
    new: ['New Patient List (Pending)', 'Pending patients registered by Reception — update status to DICOM Done, Roll Back, or Delete'],
    assigned: ['Assigned Patients', 'Scans assigned directly to your technologist queue'],
    pending: ['Pending Scans', 'Patients waiting for Hitachi CT scan acquisition'],
    all: ['Scan Processing & Hitachi CT Workflow', 'Verify patient IDs, perform Hitachi CT scans, and import DICOM/CT images'],
  };
  const [title, subtitle] = titles[mode] || titles.all;
  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { scan_status: statusFilter, priority: priorityFilter } },
    { getDateValue: (o) => o.created_at }
  );
  const resendOrdersCount = orders.filter((o) => o.scan_status === 'Resend DICOM').length;

  return (
    <Box>
      <PageHeader title={title} subtitle={subtitle} />
      {resendOrdersCount > 0 && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: 0, border: '1px solid #fca5a5' }}>
          <strong>DICOM Resend Requested by Radiologist ({resendOrdersCount}):</strong> Please review the highlighted patient(s) below, resend the complete CT DICOM study from the workstation, and click <strong>DICOM Done</strong> once uploaded.
        </Alert>
      )}
      <Alert severity="info" sx={{ mb: 2 }}>
        Technologist workflow uses registered Patient ID, Accession Number, and Test ID directly from Reception. Financial
        billing &amp; radiology report modification are strictly restricted for this role.
      </Alert>

      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Order ID, Accession #, or test..."
            selectFilters={[
              ...(mode !== 'new' || resendOrdersCount > 0
                ? [
                    {
                      key: 'scan_status',
                      label: 'Scan Status',
                      value: statusFilter,
                      onChange: setStatusFilter,
                      options: buildUniqueOptions(orders, 'scan_status', 'All Statuses'),
                    },
                  ]
                : []),
              {
                key: 'priority',
                label: 'Priority',
                value: priorityFilter,
                onChange: setPriorityFilter,
                options: [
                  { value: 'All', label: 'All Priorities' },
                  { value: 'STAT', label: 'STAT' },
                  { value: 'Urgent', label: 'Urgent' },
                  { value: 'Routine', label: 'Routine' },
                ],
                md: 2,
              },
            ]}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            totalCount={orders.length}
            filteredCount={filteredOrders.length}
          />
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow><TableCell>Patient / Order / Accession</TableCell><TableCell>Test</TableCell><TableCell>Priority</TableCell><TableCell>Status</TableCell><TableCell>Radiologist</TableCell><TableCell align="right">Hitachi CT Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredOrders.map((o) => {
                  const isResend = o.scan_status === 'Resend DICOM';
                  return (
                  <TableRow key={o.id} hover sx={isResend ? { bgcolor: '#fef2f2', '&:hover': { bgcolor: '#fee2e2 !important' } } : undefined}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>{o.patient_name} ({o.patient_id})</Typography>
                      <Typography variant="caption" color="text.secondary">{o.order_id} · ACC: {o.accession_number} · {o.age}y/{o.gender}</Typography>
                      {isResend && o.dicom_resend_comment && (
                        <Box sx={{ mt: 0.75, p: 0.85, bgcolor: '#ffffff', border: '1px solid #fca5a5', borderLeft: '3px solid #dc2626' }}>
                          <Typography variant="caption" sx={{ fontWeight: 800, color: '#b91c1c', display: 'block' }}>
                            Radiologist Request{o.dicom_resend_requested_by_name ? ` (${o.dicom_resend_requested_by_name})` : ''}{o.dicom_resend_requested_at ? ` · ${formatDateTime(o.dicom_resend_requested_at)}` : ''}:
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#7f1d1d', whiteSpace: 'pre-line', display: 'block', mt: 0.2 }}>
                            {o.dicom_resend_comment}
                          </Typography>
                        </Box>
                      )}
                    </TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={o.ordered_tests}
                        fallbackTitle={o.test_title_snapshot}
                        fallbackIds={o.test_id_snapshot}
                      />
                    </TableCell>
                    <TableCell><StatusChip status={o.priority} /></TableCell>
                    <TableCell><StatusChip status={o.scan_status} /></TableCell>
                    <TableCell sx={{ minWidth: 195 }}>
                      <SearchableSelect
                        clearable
                        placeholder="Assign Radiologist..."
                        value={o.assigned_radiologist_id || ''}
                        onChange={(val) =>
                          triggerAction(o.id, 'assign', { assigned_radiologist_id: val || null })
                        }
                        options={[
                          { value: '', label: 'Unassigned' },
                          ...radiologists.map((r) => ({ value: r.id, label: r.full_name })),
                        ]}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end" flexWrap="wrap">
                        {mode === 'new' ? (
                          <>
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              startIcon={<CheckCircleIcon />}
                              disabled={submittingAction}
                              onClick={() =>
                                triggerAction(
                                  o.id,
                                  'dicom_done',
                                  {},
                                  { label: `${o.patient_name} (${o.order_id}) marked as DICOM Done.`, allowUndo: true }
                                )
                              }
                            >
                              DICOM Done
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="warning"
                              startIcon={<ReplayIcon />}
                              disabled={submittingAction}
                              onClick={() => {
                                setStatusActionNote(o.technician_notes || '');
                                setStatusActionDialog({ order: o, action: 'roll_back', targetStatus: 'Roll Back' });
                              }}
                            >
                              Roll Back
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              startIcon={<DeleteOutlineIcon />}
                              disabled={submittingAction}
                              onClick={() => {
                                setStatusActionNote(o.technician_notes || '');
                                setStatusActionDialog({ order: o, action: 'delete_order', targetStatus: 'Deleted' });
                              }}
                            >
                              Delete
                            </Button>
                          </>
                        ) : (
                          <>
                            {(o.scan_status === 'Pending' || o.scan_status === 'Registered') && <Button size="small" variant="outlined" startIcon={<CheckCircleIcon />} onClick={() => triggerAction(o.id, 'verify_patient')}>Verify</Button>}
                            {(o.scan_status === 'Pending' || o.scan_status === 'Registered' || o.scan_status === 'Verified') && <Button size="small" variant="contained" startIcon={<PlayArrowIcon />} onClick={() => triggerAction(o.id, 'start_scan')}>Start Scan</Button>}
                            {o.scan_status === 'In Progress' && <Button size="small" variant="contained" color="secondary" onClick={() => triggerAction(o.id, 'complete_scan')}>Complete Scan</Button>}
                            <Button size="small" variant="outlined" startIcon={<UploadFileIcon />} onClick={() => { setImportOrder(o); setImportDesc(o.test_title_snapshot); setImportFiles([]); }}>Import Study</Button>
                          </>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                  );
                })}
                {filteredOrders.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                      {mode === 'new' ? 'No pending patients in the queue.' : 'No patient orders in this queue.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Dialog open={Boolean(importOrder)} onClose={() => setImportOrder(null)} maxWidth="sm" fullWidth>
        <Box component="form" onSubmit={handleManualImport}>
          <DialogTitle>Controlled Manual Image / DICOM Import</DialogTitle>
          <DialogContent dividers>
            <Alert severity="info" sx={{ mb: 2 }}>
              Files are linked directly to <strong>{importOrder?.order_id}</strong> ({importOrder?.patient_id}).
            </Alert>
            <TextField fullWidth label="Study Description" value={importDesc} onChange={(e) => setImportDesc(e.target.value)} sx={{ mb: 2 }} />
            <Button variant="outlined" component="label" fullWidth startIcon={<UploadFileIcon />} sx={{ py: 2 }}>
              Select DICOM (.dcm) or CT Scan Images (.png, .jpg)
              <input type="file" hidden multiple accept=".dcm,.dicom,image/*" onChange={(e) => setImportFiles(Array.from(e.target.files || []))} />
            </Button>
            {importFiles.length > 0 && <Typography variant="body2" color="success.main" sx={{ mt: 1.5 }}>Selected {importFiles.length} file(s)</Typography>}
            {uploading && uploadProgress && (
              <Box sx={{ mt: 2, p: 1.5, bgcolor: '#f0f9ff', border: '1px solid #bae6fd', borderLeft: '4px solid #0b5574' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
                  <Typography variant="caption" fontWeight={700} color="primary.dark">
                    {uploadProgress.stage}
                  </Typography>
                  <Typography variant="caption" fontWeight={700} color="primary.main">
                    {uploadProgress.total > 0 ? Math.min(100, Math.round((uploadProgress.uploaded / uploadProgress.total) * 100)) : 0}%
                  </Typography>
                </Stack>
                <LinearProgress
                  variant={uploadProgress.total > 0 ? 'determinate' : 'indeterminate'}
                  value={uploadProgress.total > 0 ? Math.min(100, Math.round((uploadProgress.uploaded / uploadProgress.total) * 100)) : 0}
                  sx={{ height: 8, borderRadius: 0 }}
                />
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.6, display: 'block' }}>
                  {uploadProgress.uploaded} / {uploadProgress.total} file(s) uploaded
                  {uploadProgress.bytes > 0 ? ` · ${formatBytes(uploadProgress.bytes)}` : ''}
                </Typography>
              </Box>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setImportOrder(null)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={uploading || importFiles.length === 0}>{uploading ? 'Importing...' : 'Import & Link Study'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={Boolean(statusActionDialog)}
        onClose={() => !submittingAction && setStatusActionDialog(null)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 0 } }}
      >
        <DialogTitle>
          {statusActionDialog?.action === 'delete_order' ? 'Confirm Delete Status' : 'Confirm Roll Back Status'}
        </DialogTitle>
        <DialogContent dividers>
          {statusActionDialog && (
            <Stack spacing={2}>
              <Alert severity={statusActionDialog.action === 'delete_order' ? 'error' : 'warning'} sx={{ borderRadius: 0 }}>
                Change status of <strong>{statusActionDialog.order.patient_name}</strong> ({statusActionDialog.order.order_id}) from{' '}
                <strong>Pending</strong> to <strong>{statusActionDialog.targetStatus}</strong>? This will remove it from the Pending queue.
              </Alert>
              <TextField
                fullWidth
                multiline
                minRows={2}
                size="small"
                label="Reason / Notes (Optional)"
                placeholder={
                  statusActionDialog.action === 'delete_order'
                    ? 'e.g., Duplicate registration, scan cancelled...'
                    : 'e.g., Returned to reception, fasting not done, test correction needed...'
                }
                value={statusActionNote}
                onChange={(e) => setStatusActionNote(e.target.value)}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStatusActionDialog(null)} disabled={submittingAction} sx={{ borderRadius: 0 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color={statusActionDialog?.action === 'delete_order' ? 'error' : 'warning'}
            disabled={submittingAction || !statusActionDialog}
            onClick={() =>
              triggerAction(
                statusActionDialog.order.id,
                statusActionDialog.action,
                { technician_notes: statusActionNote },
                {
                  label: `${statusActionDialog.order.patient_name} (${statusActionDialog.order.order_id}) status changed to ${statusActionDialog.targetStatus}.`,
                  allowUndo: true,
                }
              )
            }
            sx={{ borderRadius: 0, fontWeight: 700 }}
          >
            {submittingAction
              ? 'Updating...'
              : statusActionDialog?.action === 'delete_order'
                ? 'Set to Deleted'
                : 'Set to Roll Back'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false, undoOrderId: null }))}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          action={
            snackbar.undoOrderId ? (
              <Button
                color="inherit"
                size="small"
                onClick={() =>
                  triggerAction(
                    snackbar.undoOrderId,
                    'restore_pending',
                    {},
                    { label: 'Order restored back to Pending.', allowUndo: false }
                  )
                }
              >
                UNDO
              </Button>
            ) : undefined
          }
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export function TechnicianDicomStudiesPage({ mode = 'studies' }) {
  const [studies, setStudies] = useState([]);
  const [activeUploads, setActiveUploads] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [orders, setOrders] = useState([]);
  const [matchStudy, setMatchStudy] = useState(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [matching, setMatching] = useState(false);
  const [previewStudy, setPreviewStudy] = useState(null);
  const [previewPage, setPreviewPage] = useState(0);
  const [previewImagesOnly, setPreviewImagesOnly] = useState(true);
  const [rejectStudy, setRejectStudy] = useState(null);
  const [rejectNotes, setRejectNotes] = useState('');
  const [verifyingId, setVerifyingId] = useState(null);
  const [search, setSearch] = useState('');
  const [matchFilter, setMatchFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success', undoStudyId: null });

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setRefreshing(true);
    try {
      const params = mode === 'verify' ? { verificationStatus: 'Pending' } : { pendingOnly: 'true' };
      const res = await api.get('/dicom/studies', { params });
      setStudies(res.data.studies || []);
      setActiveUploads(res.data.activeUploads || []);
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, [mode]);

  useEffect(() => { load(); }, [load]);

  // Smart auto-polling: every 3s while CT images are actively uploading, every 12s when idle
  const hasLiveUpload = activeUploads.some((u) => u.status === 'Uploading' || u.status === 'Registering');
  useEffect(() => {
    const intervalMs = hasLiveUpload ? 3000 : 12000;
    const timer = window.setInterval(() => {
      load({ silent: true });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [hasLiveUpload, load]);

  const openMatchDialog = async (study) => {
    setMatchStudy(study);
    setSelectedOrderId('');
    try {
      const ordRes = await api.get('/patients/orders');
      setOrders(ordRes.data.orders || []);
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to load registered patient orders.', severity: 'error' });
    }
  };

  const handleLinkToPatient = async () => {
    if (!matchStudy || !selectedOrderId) return;
    setMatching(true);
    try {
      const res = await api.patch(`/dicom/studies/${matchStudy.id}/match`, { order_db_id: Number(selectedOrderId) });
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setMatchStudy(null);
      setSelectedOrderId('');
      load();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to link study to patient.', severity: 'error' });
    } finally {
      setMatching(false);
    }
  };

  const openPreview = async (studyId) => {
    const res = await api.get(`/dicom/studies/${studyId}`);
    const files = res.data?.files || [];
    const hasImages = files.some((f) => (f.mime_type || '').startsWith('image/'));
    setPreviewImagesOnly(hasImages);
    setPreviewPage(0);
    setPreviewStudy(res.data);
  };

  const handleVerify = async (studyId, status, notes = '') => {
    setVerifyingId(studyId);
    try {
      const res = await api.patch(`/dicom/studies/${studyId}/verify`, {
        verification_status: status,
        verification_notes: notes,
      });
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setPreviewStudy(null);
      setRejectStudy(null);
      setRejectNotes('');
      load();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Verification failed.', severity: 'error' });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleStatusChange = async (study, nextStatus) => {
    if (!study?.id || !nextStatus || nextStatus === 'Pending') return;
    setVerifyingId(study.id);
    try {
      const res = await api.patch(`/dicom/studies/${study.id}/status`, { status: nextStatus });
      setSnackbar({
        open: true,
        message: `${study.patient_name || study.patient_name_dicom || 'Patient'} updated to ${nextStatus}.`,
        severity: 'success',
        undoStudyId: study.id,
      });
      load();
    } catch (err) {
      setSnackbar({
        open: true,
        message: err.response?.data?.message || 'Failed to update status.',
        severity: 'error',
        undoStudyId: null,
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleUndoStatus = async (studyId) => {
    if (!studyId) return;
    setVerifyingId(studyId);
    try {
      await api.patch(`/dicom/studies/${studyId}/status`, { status: 'Pending' });
      setSnackbar({
        open: true,
        message: 'Patient status restored back to Pending.',
        severity: 'info',
        undoStudyId: null,
      });
      load();
    } catch (err) {
      setSnackbar({
        open: true,
        message: err.response?.data?.message || 'Failed to undo status change.',
        severity: 'error',
        undoStudyId: null,
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const filteredStudies = filterPatientRecords(
    studies,
    { search, dateFrom, dateTo, selects: { match_status: matchFilter } },
    { getDateValue: (s) => s.storage_date || s.received_at }
  ).sort((a, b) => {
    const aUnlinked = !a.order_db_id || a.match_status !== 'Matched' ? 0 : 1;
    const bUnlinked = !b.order_db_id || b.match_status !== 'Matched' ? 0 : 1;
    if (aUnlinked !== bUnlinked) return aUnlinked - bUnlinked;
    return Number(b.id || 0) - Number(a.id || 0);
  });

  return (
    <Box>
      <PageHeader
        title="DICOM & Imaging Studies"
        subtitle="Pending patients only — link unlinked Hitachi CT studies to patients and update status to DICOM Done or Roll Back"
        actions={
          <Button
            size="small"
            variant="outlined"
            startIcon={<RefreshIcon />}
            disabled={refreshing}
            onClick={() => load()}
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
        }
      />

      {/* Radiologist DICOM Resend Alert Banner */}
      {studies.some((s) => s.patient_status === 'Resend DICOM') && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: 0, border: '1px solid #fca5a5' }}>
          <strong>
            DICOM Resend Requested by Radiologist ({studies.filter((s) => s.patient_status === 'Resend DICOM').length}):
          </strong>{' '}
          Please read the Radiologist comment on the highlighted row(s) below, resend the complete scan from the CT workstation/Orthanc, and change status to <strong>DICOM Done</strong> once uploaded.
        </Alert>
      )}

      {/* Live Upload Progress Banner — shown automatically whenever CT slices are uploading to cloud storage */}
      {activeUploads.length > 0 && (
        <Card
          sx={{
            mb: 2.5,
            border: '1px solid #bae6fd',
            borderLeft: '4px solid #0b5574',
            bgcolor: '#f0f9ff',
          }}
        >
          <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
              <Stack direction="row" spacing={1.2} alignItems="center">
                <CloudUploadIcon color="primary" />
                <Box>
                  <Typography variant="subtitle1" fontWeight={700} color="primary.dark">
                    CT Study Upload in Progress ({activeUploads.length})
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Images are being uploaded to storage — progress refreshes automatically every 3 seconds
                  </Typography>
                </Box>
              </Stack>
              {hasLiveUpload && (
                <Stack direction="row" spacing={0.8} alignItems="center">
                  <Box className="rcsc-pulse-dot" sx={{ width: 9, height: 9, bgcolor: '#0d9488' }} />
                  <Typography variant="caption" fontWeight={700} color="secondary.dark">
                    LIVE
                  </Typography>
                </Stack>
              )}
            </Stack>

            <Stack spacing={1.5}>
              {activeUploads.map((job) => {
                const total = Number(job.total_files || 0);
                const uploaded = Number(job.uploaded_files || 0);
                const pct = total > 0 ? Math.min(100, Math.round((uploaded / total) * 100)) : 0;
                const isRegistering = job.status === 'Registering';
                const isFailed = job.status === 'Failed';

                return (
                  <Box
                    key={job.id || job.study_uid}
                    sx={{
                      p: 1.5,
                      bgcolor: '#ffffff',
                      border: isFailed ? '1px solid #fca5a5' : '1px solid #cbd5e1',
                    }}
                  >
                    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={0.5} sx={{ mb: 0.9 }}>
                      <Box>
                        <Typography variant="body2" fontWeight={700} color="text.primary">
                          {job.patient_name_dicom || 'Incoming Hitachi CT Study'}
                          {job.patient_id_dicom ? ` (${job.patient_id_dicom})` : ''}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          {job.study_description || 'CT Study'} · {job.source_type || 'Orthanc DICOM'}
                          {job.accession_number ? ` · Acc: ${job.accession_number}` : ''}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="caption" fontWeight={700} color={isFailed ? 'error.main' : 'primary.dark'}>
                          {isFailed
                            ? 'Upload Failed'
                            : isRegistering
                              ? 'Finalizing Study...'
                              : `Uploading Images — ${pct}%`}
                        </Typography>
                      </Stack>
                    </Stack>

                    <LinearProgress
                      variant={isFailed ? 'determinate' : isRegistering || total === 0 ? 'indeterminate' : 'determinate'}
                      color={isFailed ? 'error' : isRegistering ? 'success' : 'primary'}
                      value={pct}
                      sx={{ height: 10, borderRadius: 0, bgcolor: '#e2e8f0' }}
                    />

                    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" sx={{ mt: 0.7 }}>
                      <Typography variant="caption" color={isFailed ? 'error.main' : 'text.secondary'}>
                        {isFailed
                          ? job.error_message || 'Upload interrupted — will retry automatically.'
                          : `${uploaded} of ${total || '?'} file(s) uploaded${job.total_slices ? ` (${job.total_slices} CT slices)` : ''}${Number(job.uploaded_bytes) > 0 ? ` · ${formatBytes(Number(job.uploaded_bytes))}` : ''}`}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Updated: {formatDateTime(job.updated_at)}
                      </Typography>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, DICOM name, Patient ID, Order ID, Accession #, or Study UID..."
            selectFilters={[
              {
                key: 'match_status',
                label: 'Match Status',
                value: matchFilter,
                onChange: setMatchFilter,
                options: [
                  { value: 'All', label: 'All Match' },
                  { value: 'Matched', label: 'Matched' },
                  { value: 'Unmatched', label: 'Unmatched' },
                ],
                md: 2,
              },
            ]}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            totalCount={studies.length}
            filteredCount={filteredStudies.length}
          />
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow><TableCell>Patient / Order</TableCell><TableCell>Test / Study UID</TableCell><TableCell>Source / Files</TableCell><TableCell>Match</TableCell><TableCell>Patient Status</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredStudies.map((s) => {
                  const isResend = s.patient_status === 'Resend DICOM';
                  return (
                  <TableRow key={s.id} hover sx={isResend ? { bgcolor: '#fef2f2', '&:hover': { bgcolor: '#fee2e2 !important' } } : undefined}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>{s.patient_name || s.patient_name_dicom || 'Unmatched'}</Typography>
                      <Typography variant="caption" color="text.secondary">{s.patient_id || s.patient_id_dicom || '—'} · {s.order_id || 'Unlinked'}</Typography>
                      {isResend && s.dicom_resend_comment && (
                        <Box sx={{ mt: 0.75, p: 0.85, bgcolor: '#ffffff', border: '1px solid #fca5a5', borderLeft: '3px solid #dc2626', maxWidth: 340 }}>
                          <Typography variant="caption" sx={{ fontWeight: 800, color: '#b91c1c', display: 'block' }}>
                            Radiologist Request{s.dicom_resend_requested_by_name ? ` (${s.dicom_resend_requested_by_name})` : ''}{s.dicom_resend_requested_at ? ` · ${formatDateTime(s.dicom_resend_requested_at)}` : ''}:
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#7f1d1d', whiteSpace: 'pre-line', display: 'block', mt: 0.2 }}>
                            {s.dicom_resend_comment}
                          </Typography>
                        </Box>
                      )}
                    </TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={s.ordered_tests}
                        fallbackTitle={s.test_title_snapshot || s.study_description}
                        fallbackIds={s.test_id_snapshot}
                      />
                      <Typography variant="caption" color="text.secondary" display="block">{s.study_uid}</Typography>
                    </TableCell>
                    <TableCell><StatusChip status={s.source_type} /> ({s.instance_count})</TableCell>
                    <TableCell><StatusChip status={s.match_status} /></TableCell>
                    <TableCell>
                      <StatusChip status={s.patient_status || 'Pending'} />
                    </TableCell>
                    <TableCell align="right">
                      {s.storage_status === 'Purged' ? (
                        <StatusChip status="Purged" />
                      ) : (
                        <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" flexWrap="wrap">
                          {s.match_status !== 'Matched' && (
                            <Button size="small" variant="contained" color="primary" startIcon={<LinkIcon />} onClick={() => openMatchDialog(s)}>
                              Link Patient
                            </Button>
                          )}
                          <Tooltip
                            title={
                              s.match_status !== 'Matched' || !s.order_db_id
                                ? 'Link this study to a registered patient first'
                                : 'Change patient status to DICOM Done or Roll Back'
                            }
                          >
                            <span>
                              <FormControl size="small" sx={{ minWidth: 162 }}>
                                <Select
                                  value={isResend ? 'Resend DICOM' : 'Pending'}
                                  disabled={s.match_status !== 'Matched' || !s.order_db_id || verifyingId === s.id}
                                  onChange={(e) => handleStatusChange(s, e.target.value)}
                                  sx={{ borderRadius: 0, fontSize: '0.82rem', fontWeight: 600, bgcolor: '#ffffff' }}
                                >
                                  {isResend && <MenuItem value="Resend DICOM" disabled>Resend DICOM</MenuItem>}
                                  {!isResend && <MenuItem value="Pending">Pending</MenuItem>}
                                  <MenuItem value="DICOM Done">DICOM Done</MenuItem>
                                  <MenuItem value="Roll Back">Roll Back</MenuItem>
                                </Select>
                              </FormControl>
                            </span>
                          </Tooltip>
                        </Stack>
                      )}
                    </TableCell>
                  </TableRow>
                  );
                })}
                {filteredStudies.length === 0 && <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No pending DICOM studies in this queue.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Dialog open={Boolean(previewStudy)} onClose={() => setPreviewStudy(null)} maxWidth="md" fullWidth>
        <DialogTitle>Inspect Hitachi CT Study</DialogTitle>
        <DialogContent dividers>
          {previewStudy && (() => {
            const allFiles = previewStudy.files || [];
            const imageFiles = allFiles.filter((f) => (f.mime_type || '').startsWith('image/'));
            const filtered = previewImagesOnly && imageFiles.length > 0 ? imageFiles : allFiles;
            const pageSize = 12;
            const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
            const safePage = Math.min(previewPage, totalPages - 1);
            const pageFiles = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

            return (
              <Box>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1} sx={{ mb: 2 }}>
                  <Typography variant="caption" color="text.secondary">
                    Showing {pageFiles.length} of {filtered.length} {previewImagesOnly && imageFiles.length > 0 ? 'preview image(s)' : 'total file(s)'} (Page {safePage + 1} / {totalPages})
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    {imageFiles.length > 0 && imageFiles.length < allFiles.length && (
                      <Button size="small" variant="outlined" onClick={() => { setPreviewImagesOnly((v) => !v); setPreviewPage(0); }}>
                        {previewImagesOnly ? `Show All (${allFiles.length})` : `Previews Only (${imageFiles.length})`}
                      </Button>
                    )}
                    <Button size="small" variant="outlined" disabled={safePage <= 0} onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}>
                      Prev 12
                    </Button>
                    <Button size="small" variant="outlined" disabled={safePage >= totalPages - 1} onClick={() => setPreviewPage((p) => Math.min(totalPages - 1, p + 1))}>
                      Next 12
                    </Button>
                  </Stack>
                </Stack>
                <Grid container spacing={2}>
                  {pageFiles.map((f) => {
                    const isImg = (f.mime_type || '').startsWith('image/');
                    const fileUrl = f.signed_url || getAuthFileUrl(`/dicom/files/${f.id}`);
                    return (
                      <Grid key={f.id} size={{ xs: 12, sm: 4 }}>
                        <Card variant="outlined"><CardContent sx={{ p: 1.5 }}>
                          {isImg ? (
                            <Box component="img" loading="lazy" src={fileUrl} alt={f.original_name} sx={{ width: '100%', height: 160, objectFit: 'contain', bgcolor: '#000', borderRadius: 0 }} />
                          ) : (
                            <Box sx={{ height: 160, bgcolor: '#0f172a', color: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 0 }}><Typography variant="caption">DICOM Slice #{f.slice_number}</Typography></Box>
                          )}
                          <Typography variant="caption" noWrap display="block" sx={{ mt: 1 }}>{f.original_name} ({formatBytes(f.file_size)})</Typography>
                        </CardContent></Card>
                      </Grid>
                    );
                  })}
                </Grid>
              </Box>
            );
          })()}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreviewStudy(null)}>Close</Button>
          {previewStudy?.study && previewStudy.study.match_status !== 'Matched' && (
            <Button
              variant="contained"
              color="primary"
              startIcon={<LinkIcon />}
              onClick={() => {
                const st = previewStudy.study;
                setPreviewStudy(null);
                openMatchDialog(st);
              }}
            >
              Link to Patient First
            </Button>
          )}
          {previewStudy?.study && previewStudy.study.verification_status !== 'Rejected' && (
            <Button
              variant="outlined"
              color="error"
              startIcon={<CancelIcon />}
              disabled={verifyingId === previewStudy.study.id}
              onClick={() => {
                const st = previewStudy.study;
                setPreviewStudy(null);
                setRejectStudy(st);
                setRejectNotes(st.verification_notes || '');
              }}
            >
              Reject
            </Button>
          )}
          {previewStudy?.study && previewStudy.study.match_status === 'Matched' && previewStudy.study.verification_status !== 'Verified' && (
            <Button
              variant="contained"
              color="success"
              startIcon={<CheckCircleIcon />}
              disabled={verifyingId === previewStudy.study.id}
              onClick={() => handleVerify(previewStudy.study.id, 'Verified')}
            >
              Verify Images
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(rejectStudy)} onClose={() => setRejectStudy(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Reject DICOM Study</DialogTitle>
        <DialogContent dividers>
          {rejectStudy && (
            <Stack spacing={2}>
              <Alert severity="warning">
                Mark study for <strong>{rejectStudy.patient_name || rejectStudy.patient_name_dicom || 'Unmatched Study'}</strong>{' '}
                ({rejectStudy.order_id || rejectStudy.patient_id_dicom || 'Unlinked'}) as <strong>Rejected</strong>?
              </Alert>
              <TextField
                fullWidth
                multiline
                minRows={3}
                label="Rejection Reason / Quality Notes (Optional)"
                placeholder="e.g., Motion artifact, incomplete CT slices, wrong scan protocol, repeat scan needed..."
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejectStudy(null)}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            startIcon={<CancelIcon />}
            disabled={!rejectStudy || verifyingId === rejectStudy?.id}
            onClick={() => handleVerify(rejectStudy.id, 'Rejected', rejectNotes)}
          >
            {verifyingId === rejectStudy?.id ? 'Rejecting...' : 'Confirm Reject'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(matchStudy)} onClose={() => setMatchStudy(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Link DICOM Study to Registered Patient</DialogTitle>
        <DialogContent dividers>
          {matchStudy && (
            <Stack spacing={2}>
              <Alert severity="info">
                <strong>DICOM Study:</strong> {matchStudy.patient_name_dicom || 'Unknown'} · ID: {matchStudy.patient_id_dicom || '—'} · Acc: {matchStudy.accession_number || '—'} · {matchStudy.study_description || 'CT Study'}
              </Alert>
              <SearchableSelect
                label="Select Registered Patient & Test Order"
                placeholder="Search by patient name, Patient ID, Order ID, or test..."
                value={selectedOrderId}
                onChange={(val) => setSelectedOrderId(val)}
                clearable
                options={orders.map((o) => ({
                  value: o.id,
                  label: `${o.order_id} — ${o.patient_name} (${o.patient_id})`,
                  sublabel: `${o.test_title_snapshot || '—'} · Acc: ${o.accession_number || '—'} · ${o.scan_status}`,
                }))}
              />
              {orders.length === 0 && (
                <Typography variant="caption" color="warning.main">
                  No registered patient orders found yet. Please register the patient in Reception first, then link this study.
                </Typography>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMatchStudy(null)}>Cancel</Button>
          <Button
            variant="contained"
            startIcon={<LinkIcon />}
            onClick={handleLinkToPatient}
            disabled={!selectedOrderId || matching}
          >
            {matching ? 'Linking...' : 'Confirm Link'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false, undoStudyId: null }))}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          action={
            snackbar.undoStudyId ? (
              <Button color="inherit" size="small" onClick={() => handleUndoStatus(snackbar.undoStudyId)}>
                UNDO
              </Button>
            ) : undefined
          }
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export function TechnicianArchivesDrivePage({ mode = 'archives' }) {
  const [archives, setArchives] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const load = useCallback(async () => {
    const [aRes, uRes] = await Promise.all([api.get('/dicom/archives'), api.get('/dicom/drive-uploads')]);
    setArchives(aRes.data.archives || []);
    setUploads(uRes.data.uploads || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleUploadDrive = async (archiveId) => {
    try {
      const res = await api.post(`/dicom/archives/${archiveId}/upload-drive`);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      load();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Upload failed.', severity: 'error' });
    }
  };

  const showHistory = mode === 'history' || mode === 'admin-drive';
  const filteredArchives = filterPatientRecords(
    archives,
    { search, dateFrom, dateTo, selects: { drive_status: statusFilter } },
    {
      getDateValue: (a) => a.created_at,
      selectGetters: { drive_status: (a) => a.drive_upload_status || 'Pending' },
    }
  );
  const filteredUploads = filterPatientRecords(
    uploads,
    { search, dateFrom, dateTo, selects: { upload_status: statusFilter } },
    { getDateValue: (u) => u.uploaded_at || u.created_at }
  );

  return (
    <Box>
      <PageHeader
        title={mode === 'archives' ? 'ZIP Archive Management' : mode === 'uploads' ? 'Google Drive Uploads' : 'Google Drive Upload History & Management'}
        subtitle="Real ZIP packaging of verified Hitachi CT studies and delivery to Google Drive / Radiologist reporting queue"
      />
      <PatientFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by Patient Name, Order ID, Archive ID, Upload ID, or Test..."
        selectFilters={[
          {
            key: 'status',
            label: 'Drive Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'All', label: 'All Statuses' },
              { value: 'Pending', label: 'Pending' },
              { value: 'Uploaded', label: 'Uploaded' },
              { value: 'Staged', label: 'Staged' },
              { value: 'Failed', label: 'Failed' },
            ],
          },
        ]}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        totalCount={showHistory ? uploads.length : archives.length}
        filteredCount={showHistory ? filteredUploads.length : filteredArchives.length}
      />
      {!showHistory && (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="h6" gutterBottom>Generated Study ZIP Archives</Typography>
            <TableContainer>
              <Table size="small">
                <TableHead><TableRow><TableCell>Archive ID</TableCell><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Files / Size</TableCell><TableCell>Drive Status</TableCell><TableCell>Created</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
                <TableBody>
                  {filteredArchives.map((a) => (
                    <TableRow key={a.id} hover>
                      <TableCell><strong>{a.archive_id}</strong></TableCell>
                      <TableCell>{a.patient_name || '—'} ({a.order_id || '—'})</TableCell>
                      <TableCell>
                        <OrderedTestsList
                          orderedTests={a.ordered_tests}
                          fallbackTitle={a.test_title_snapshot || '—'}
                        />
                      </TableCell>
                      <TableCell>{a.file_count} files · {formatBytes(a.file_size)}</TableCell>
                      <TableCell><StatusChip status={a.drive_upload_status || 'Pending'} /></TableCell>
                      <TableCell>{formatDateTime(a.created_at)}</TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          <Button size="small" variant="outlined" startIcon={<DownloadIcon />} href={getAuthFileUrl(`/dicom/archives/${a.id}/download`)}>Download ZIP</Button>
                          {!a.drive_upload_status && <Button size="small" variant="contained" startIcon={<CloudUploadIcon />} onClick={() => handleUploadDrive(a.id)}>Upload to Drive</Button>}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredArchives.length === 0 && <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4 }}>No ZIP archives matching filter.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>Google Drive Upload History ({filteredUploads.length})</Typography>
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow><TableCell>Upload ID</TableCell><TableCell>Archive / Patient</TableCell><TableCell>Mode</TableCell><TableCell>Status</TableCell><TableCell>Notes</TableCell><TableCell>Time</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredUploads.map((u) => (
                  <TableRow key={u.id} hover>
                    <TableCell><strong>{u.upload_id}</strong></TableCell>
                    <TableCell>{u.archive_id} · {u.patient_name || '—'} ({u.order_id || '—'})</TableCell>
                    <TableCell>{u.upload_mode}</TableCell>
                    <TableCell><StatusChip status={u.upload_status} /></TableCell>
                    <TableCell sx={{ maxWidth: 320 }}><Typography variant="caption" color="text.secondary">{u.error_message || u.drive_web_link || '—'}</Typography></TableCell>
                    <TableCell>{formatDateTime(u.uploaded_at)}</TableCell>
                  </TableRow>
                ))}
                {filteredUploads.length === 0 && <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No Drive uploads matching filter.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}
