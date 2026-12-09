'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Grid2 as Grid,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EditNoteIcon from '@mui/icons-material/EditNote';
import DownloadIcon from '@mui/icons-material/Download';
import SaveIcon from '@mui/icons-material/Save';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import DraftsIcon from '@mui/icons-material/Drafts';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import api, { getAuthFileUrl } from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import ConfirmDialog from '@/components/ConfirmDialog';
import SearchableSelect from '@/components/SearchableSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import RichTextEditor from '@/components/RichTextEditor';
import RadiantDicomViewer from '@/components/RadiantDicomViewer';
import { CT_FINDINGS_TEMPLATES, stripHtmlToText } from '@/lib/utils/richText';
import { formatBytes, formatDateTime } from '@/utils/format';

export function RadiologistDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    Promise.all([api.get('/dashboard/summary'), api.get('/patients/orders')]).then(([sumRes, ordRes]) => {
      setData(sumRes.data);
      setOrders(ordRes.data.orders || []);
    });
  }, []);

  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { status: statusFilter, priority: priorityFilter } },
    {
      getDateValue: (o) => o.created_at,
      selectGetters: { status: (o) => o.report_status || o.scan_status },
    }
  );

  return (
    <Box>
      <PageHeader
        title="Radiologist Reporting Dashboard"
        subtitle="Review verified Hitachi CT DICOM studies, author clinical findings, and finalize diagnostic reports"
        actions={
          <>
            <Button variant="contained" onClick={() => router.push('/radiologist/queue')}>Open Reporting Queue</Button>
            <Button variant="outlined" onClick={() => router.push('/radiologist/dicom-viewer')}>Launch DICOM Viewer</Button>
          </>
        }
      />
      {data && (
        <Grid container spacing={2.5} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Assigned to Me" value={data.assignedToMe || 0} icon={<AssignmentIndIcon />} onClick={() => router.push('/radiologist/assigned')} /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Images Ready" value={data.imagesReady || 0} subtitle={`Verified studies: ${data.verifiedStudies || 0}`} icon={<PhotoLibraryIcon />} color="info.main" onClick={() => router.push('/radiologist/ready')} /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="My Draft Reports" value={data.draftReports || 0} icon={<DraftsIcon />} color="warning.main" onClick={() => router.push('/radiologist/draft-reports')} /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Finalized Reports" value={data.finalizedReports || 0} subtitle={`Center total: ${data.totalFinalized || 0}`} icon={<FactCheckIcon />} color="success.main" onClick={() => router.push('/radiologist/finalized-reports')} /></Grid>
        </Grid>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>Patient Reporting Queue</Typography>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Order ID, or diagnostic test..."
            selectFilters={[
              {
                key: 'status',
                label: 'Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: buildUniqueOptions(orders, (o) => o.report_status || o.scan_status, 'All Statuses'),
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
              <TableHead><TableRow><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Priority</TableCell><TableCell>Imaging</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredOrders.slice(0, 15).map((o) => (
                  <TableRow key={o.id} hover>
                    <TableCell><Typography variant="body2" fontWeight={700}>{o.patient_name} ({o.patient_id})</Typography><Typography variant="caption" color="text.secondary">{o.order_id} · {o.age}y/{o.gender}</Typography></TableCell>
                    <TableCell><OrderedTestsList orderedTests={o.ordered_tests} fallbackTitle={o.test_title_snapshot} fallbackIds={o.test_id_snapshot} compact /></TableCell>
                    <TableCell><StatusChip status={o.priority} /></TableCell>
                    <TableCell>{o.study_db_id ? <StatusChip status={o.study_verification_status || 'Pending'} /> : 'Awaiting Images'}</TableCell>
                    <TableCell><StatusChip status={o.report_status || o.scan_status} /></TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end">
                        {o.study_db_id && <Button size="small" variant="outlined" startIcon={<VisibilityIcon />} onClick={() => router.push(`/radiologist/dicom-viewer?studyId=${o.study_db_id}`)}>Images</Button>}
                        <Button size="small" variant="contained" startIcon={<EditNoteIcon />} onClick={() => router.push(`/radiologist/report-editor?orderId=${o.id}`)}>Report</Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredOrders.length === 0 && (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No matching patients in reporting queue.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

export function RadiologistQueuePage({ mode = 'queue' }) {
  const router = useRouter();
  const [orders, setOrders] = useState([]);
  const [archives, setArchives] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    if (mode === 'downloads') {
      api.get('/dicom/archives').then((res) => setArchives(res.data.archives || []));
    } else {
      const params = {};
      if (mode === 'assigned') params.assignedToMe = 'true';
      if (mode === 'ready' || mode === 'queue') params.status = 'Images Verified,Ready for Reporting,Scan Completed';
      api.get('/patients/orders', { params }).then((res) => setOrders(res.data.orders || []));
    }
  }, [mode]);

  if (mode === 'downloads') {
    const filteredArchives = filterPatientRecords(
      archives,
      { search, dateFrom, dateTo },
      { getDateValue: (a) => a.created_at }
    );
    return (
      <Box>
        <PageHeader title="Image Downloads (ZIP Archives)" subtitle="Download verified Hitachi CT study packages for workstation review" />
        <Card>
          <CardContent>
            <PatientFilterBar
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search patient name, Patient ID, Archive ID, or test..."
              dateFrom={dateFrom}
              dateTo={dateTo}
              onDateFromChange={setDateFrom}
              onDateToChange={setDateTo}
              totalCount={archives.length}
              filteredCount={filteredArchives.length}
            />
            <TableContainer>
              <Table size="small">
                <TableHead><TableRow><TableCell>Archive ID</TableCell><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Files / Size</TableCell><TableCell>Created</TableCell><TableCell align="right">Download</TableCell></TableRow></TableHead>
                <TableBody>
                  {filteredArchives.map((a) => (
                    <TableRow key={a.id} hover>
                      <TableCell><strong>{a.archive_id}</strong></TableCell>
                      <TableCell>{a.patient_name || '—'} ({a.patient_id || '—'})</TableCell>
                      <TableCell>
                        <OrderedTestsList
                          orderedTests={a.ordered_tests}
                          fallbackTitle={a.test_title_snapshot || '—'}
                        />
                      </TableCell>
                      <TableCell>{a.file_count} files · {formatBytes(a.file_size)}</TableCell>
                      <TableCell>{formatDateTime(a.created_at)}</TableCell>
                      <TableCell align="right"><Button size="small" variant="contained" startIcon={<DownloadIcon />} href={getAuthFileUrl(`/dicom/archives/${a.id}/download`)}>Download ZIP</Button></TableCell>
                    </TableRow>
                  ))}
                  {filteredArchives.length === 0 && (
                    <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No archives matching filter.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      </Box>
    );
  }

  const titles = {
    assigned: ['Assigned Patients', 'Patients assigned directly to you for reporting'],
    ready: ['Images Ready for Review', 'Studies whose CT images have been verified by Technicians'],
    queue: ['Radiology Reporting Queue', 'Review associated Hitachi CT imaging studies and author reports'],
  };
  const [title, subtitle] = titles[mode] || titles.queue;
  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { status: statusFilter, priority: priorityFilter } },
    {
      getDateValue: (o) => o.created_at,
      selectGetters: { status: (o) => o.report_status || o.scan_status },
    }
  );

  return (
    <Box>
      <PageHeader title={title} subtitle={subtitle} />
      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Order ID, or diagnostic test..."
            selectFilters={[
              {
                key: 'status',
                label: 'Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: buildUniqueOptions(orders, (o) => o.report_status || o.scan_status, 'All Statuses'),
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
              <TableHead><TableRow><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Priority</TableCell><TableCell>Imaging</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredOrders.map((o) => (
                  <TableRow key={o.id} hover>
                    <TableCell><Typography variant="body2" fontWeight={700}>{o.patient_name} ({o.patient_id})</Typography><Typography variant="caption" color="text.secondary">{o.order_id} · {o.age}y/{o.gender}</Typography></TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={o.ordered_tests}
                        fallbackTitle={o.test_title_snapshot}
                        fallbackIds={o.test_id_snapshot}
                      />
                    </TableCell>
                    <TableCell><StatusChip status={o.priority} /></TableCell>
                    <TableCell>{o.study_db_id ? <StatusChip status={o.study_verification_status || 'Pending'} /> : 'Awaiting Images'}</TableCell>
                    <TableCell><StatusChip status={o.report_status || o.scan_status} /></TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        {o.study_db_id && <Button size="small" variant="outlined" startIcon={<VisibilityIcon />} onClick={() => router.push(`/radiologist/dicom-viewer?studyId=${o.study_db_id}`)}>View Images</Button>}
                        <Button size="small" variant="contained" startIcon={<EditNoteIcon />} onClick={() => router.push(`/radiologist/report-editor?orderId=${o.id}`)}>
                          {o.report_status === 'Draft' ? 'Resume Draft' : 'Write Report'}
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredOrders.length === 0 && <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No studies matching filter.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

export function DicomViewerPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [studies, setStudies] = useState([]);
  const [selectedId, setSelectedId] = useState(searchParams.get('studyId') || '');
  const [studyDetail, setStudyDetail] = useState(null);
  const [loadingStudy, setLoadingStudy] = useState(false);

  useEffect(() => {
    api.get('/dicom/studies').then((res) => {
      const list = res.data.studies || [];
      setStudies(list);
      if (!selectedId && list.length > 0) setSelectedId(String(list[0].id));
    });
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setLoadingStudy(true);
    api
      .get(`/dicom/studies/${selectedId}`)
      .then((res) => {
        if (active) setStudyDetail(res.data);
      })
      .finally(() => {
        if (active) setLoadingStudy(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  return (
    <Box>
      <RadiantDicomViewer
        studyDetail={studyDetail}
        loading={loadingStudy}
        headerLeft={
          <Box sx={{ minWidth: { xs: 240, sm: 340, md: 420 }, maxWidth: 520, flex: 1 }}>
            <SearchableSelect
              size="small"
              placeholder="Search study by patient, ID, order, or CT test..."
              value={selectedId}
              onChange={(val) => setSelectedId(String(val))}
              options={studies.map((s) => ({
                value: String(s.id),
                label: `${s.patient_name || s.patient_name_dicom || 'Unmatched'} — ${s.test_title_snapshot || s.study_description || 'CT Study'}`,
                sublabel: `${s.patient_id || s.patient_id_dicom || '—'} · ${s.order_id || 'Unlinked'} · ${s.file_count || 0} files`,
              }))}
              sx={{
                '& .MuiOutlinedInput-root': {
                  bgcolor: '#0f172a',
                  color: '#f8fafc',
                  fontSize: '0.82rem',
                  borderRadius: 0,
                  '& fieldset': { borderColor: '#334155' },
                  '&:hover fieldset': { borderColor: '#38bdf8' },
                  '&.Mui-focused fieldset': { borderColor: '#38bdf8' },
                },
                '& .MuiSvgIcon-root': { color: '#94a3b8' },
                '& input::placeholder': { color: '#94a3b8', opacity: 1 },
              }}
            />
          </Box>
        }
        headerRight={
          studyDetail?.study?.order_db_id ? (
            <Button
              size="small"
              variant="contained"
              startIcon={<EditNoteIcon sx={{ fontSize: 17 }} />}
              onClick={() => router.push(`/radiologist/report-editor?orderId=${studyDetail.study.order_db_id}`)}
              sx={{ borderRadius: 0, fontSize: '0.76rem', fontWeight: 700 }}
            >
              Open in Report Editor
            </Button>
          ) : null
        }
      />
    </Box>
  );
}

export function ReportEditorPage() {
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(searchParams.get('orderId') || '');
  const [existingReport, setExistingReport] = useState(null);
  const [form, setForm] = useState({
    clinical_indication: '',
    technique: 'Helical CT scan performed on Hitachi CT Scanner (Japan) with axial and multiplanar reconstructions.',
    findings: '',
    impression: '',
    recommendations: '',
  });
  const [saving, setSaving] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  useEffect(() => {
    api.get('/patients/orders').then((res) => {
      const list = res.data.orders || [];
      setOrders(list);
      if (!selectedOrderId && list.length > 0) setSelectedOrderId(String(list[0].id));
    });
  }, [selectedOrderId]);

  const selectedOrder = orders.find((o) => String(o.id) === String(selectedOrderId)) || null;

  useEffect(() => {
    if (!selectedOrderId) return;
    api.get(`/reports/by-order/${selectedOrderId}`).then((res) => {
      const rep = res.data.report;
      setExistingReport(rep);
      if (rep) {
        setForm({
          clinical_indication: rep.clinical_indication || '',
          technique: rep.technique || '',
          findings: rep.findings || '',
          impression: rep.impression || '',
          recommendations: rep.recommendations || '',
        });
      } else {
        setForm({
          clinical_indication: selectedOrder?.clinical_history || '',
          technique: 'Helical CT scan performed on Hitachi CT Scanner (Japan) with axial and multiplanar reconstructions.',
          findings: '',
          impression: '',
          recommendations: '',
        });
      }
    });
  }, [selectedOrderId, selectedOrder?.clinical_history]);

  const handleSave = async (status) => {
    if (!selectedOrderId) return;
    if (status === 'Finalized' && (!stripHtmlToText(form.findings) || !stripHtmlToText(form.impression))) {
      setConfirmFinalize(false);
      setSnackbar({
        open: true,
        message: 'Radiological Findings and Impression are required before finalizing the report.',
        severity: 'warning',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/reports/save', {
        order_db_id: Number(selectedOrderId),
        study_db_id: selectedOrder?.study_db_id || null,
        ...form,
        status,
      });
      setExistingReport(res.data.report);
      setConfirmFinalize(false);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Save failed.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const isLocked = existingReport?.status === 'Finalized';

  return (
    <Box>
      <PageHeader title="Radiology Report Editor" subtitle="Author draft findings or sign & finalize clinical reports (Radiologist exclusive)" />
      <Card>
        <CardContent>
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <SearchableSelect
                size="medium"
                label="Select Patient & Scan Order"
                placeholder="Search order #, patient name, or test..."
                value={selectedOrderId}
                onChange={(val) => setSelectedOrderId(String(val))}
                options={orders.map((o) => ({
                  value: String(o.id),
                  label: `${o.order_id} — ${o.patient_name}${o.guardian_name ? ` (${[o.guardian_relation, o.guardian_name].filter(Boolean).join(' ')})` : ''} (${o.patient_id})`,
                  sublabel: o.test_title_snapshot,
                }))}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              {selectedOrder && (
                <Box sx={{ p: 1.5, bgcolor: '#f8fafc', borderRadius: 0, border: '1px solid #e2e8f0' }}>
                  <Typography variant="body2" sx={{ mb: 0.5 }}>
                    <strong>{selectedOrder.patient_name}</strong>
                    {selectedOrder.guardian_name && (
                      <Box component="span" sx={{ color: 'text.secondary', ml: 0.5 }}>
                        ({[selectedOrder.guardian_relation, selectedOrder.guardian_name].filter(Boolean).join(' ')})
                      </Box>
                    )}{' '}
                    ({selectedOrder.age}y / {selectedOrder.gender}) ·{' '}
                    <StatusChip status={existingReport?.status || selectedOrder.scan_status} />
                  </Typography>
                  <OrderedTestsList
                    orderedTests={selectedOrder.ordered_tests}
                    fallbackTitle={selectedOrder.test_title_snapshot}
                    fallbackIds={selectedOrder.test_id_snapshot}
                  />
                </Box>
              )}
            </Grid>
            {isLocked && <Grid size={{ xs: 12 }}><Alert severity="success">Report <strong>{existingReport.report_id}</strong> is finalized and locked.</Alert></Grid>}
            <Grid size={{ xs: 12 }}>
              <RichTextEditor
                key={`${selectedOrderId}-indication`}
                compact
                minHeight={72}
                disabled={isLocked}
                label="Clinical Indication"
                placeholder="Enter clinical history, symptoms, or reason for scan..."
                value={form.clinical_indication}
                onChange={(val) => setForm((prev) => ({ ...prev, clinical_indication: val }))}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <RichTextEditor
                key={`${selectedOrderId}-technique`}
                compact
                minHeight={72}
                disabled={isLocked}
                label="Imaging Technique (Hitachi CT)"
                placeholder="Enter CT acquisition protocol, contrast details, and reconstructions..."
                value={form.technique}
                onChange={(val) => setForm((prev) => ({ ...prev, technique: val }))}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <RichTextEditor
                key={`${selectedOrderId}-findings`}
                required
                minHeight={230}
                disabled={isLocked}
                label="Radiological Findings"
                helperText="Use headings, bullet points, bold highlights, or insert a CT template"
                placeholder="Document detailed anatomical findings, measurements, and observations..."
                templates={CT_FINDINGS_TEMPLATES}
                value={form.findings}
                onChange={(val) => setForm((prev) => ({ ...prev, findings: val }))}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <RichTextEditor
                key={`${selectedOrderId}-impression`}
                required
                minHeight={125}
                disabled={isLocked}
                label="Impression / Conclusion"
                helperText="Summarize key diagnostic conclusions clearly"
                placeholder="Enter numbered or bulleted final diagnostic impression..."
                value={form.impression}
                onChange={(val) => setForm((prev) => ({ ...prev, impression: val }))}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <RichTextEditor
                key={`${selectedOrderId}-recommendations`}
                compact
                minHeight={85}
                disabled={isLocked}
                label="Recommendations"
                placeholder="Optional follow-up imaging, clinical correlation, or specialist referral notes..."
                value={form.recommendations}
                onChange={(val) => setForm((prev) => ({ ...prev, recommendations: val }))}
              />
            </Grid>
            {!isLocked && (
              <Grid size={{ xs: 12 }}>
                <Stack direction="row" spacing={2}>
                  <Button variant="outlined" startIcon={<SaveIcon />} disabled={saving || !selectedOrderId} onClick={() => handleSave('Draft')}>Save as Draft</Button>
                  <Button
                    variant="contained"
                    color="success"
                    startIcon={<CheckCircleIcon />}
                    disabled={saving || !selectedOrderId}
                    onClick={() => {
                      if (!stripHtmlToText(form.findings) || !stripHtmlToText(form.impression)) {
                        setSnackbar({
                          open: true,
                          message: 'Radiological Findings and Impression are required before finalizing the report.',
                          severity: 'warning',
                        });
                        return;
                      }
                      setConfirmFinalize(true);
                    }}
                  >
                    Finalize &amp; Release Report
                  </Button>
                </Stack>
              </Grid>
            )}
          </Grid>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmFinalize}
        loading={saving}
        title="Finalize Radiology Report?"
        message="Finalizing locks this report against further edits and releases it immediately to Reception for printing and collection."
        confirmLabel="Sign & Finalize"
        confirmColor="success"
        onCancel={() => setConfirmFinalize(false)}
        onConfirm={() => handleSave('Finalized')}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function RadiologistReportsListPage({ mode = 'history' }) {
  const router = useRouter();
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = useCallback(async () => {
    const params = {};
    if (mode === 'draft') params.status = 'Draft';
    if (mode === 'finalized') params.status = 'Finalized';
    const res = await api.get('/reports', { params });
    setReports(res.data.reports || []);
  }, [mode]);

  useEffect(() => { load(); }, [load]);

  const titles = {
    draft: ['Draft Reports', 'In-progress radiology reports awaiting final sign-off'],
    finalized: ['Finalized Reports', 'Signed diagnostic reports released to Reception'],
    history: ['Report History', 'Complete clinical reporting archive'],
  };
  const [title, subtitle] = titles[mode] || titles.history;
  const filteredReports = filterPatientRecords(
    reports,
    { search, dateFrom, dateTo, selects: { status: statusFilter } },
    { getDateValue: (r) => r.updated_at || r.finalized_at || r.created_at }
  );

  return (
    <Box>
      <PageHeader title={title} subtitle={subtitle} />
      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Report ID, Order ID, or test..."
            selectFilters={
              mode === 'history'
                ? [
                    {
                      key: 'status',
                      label: 'Report Status',
                      value: statusFilter,
                      onChange: setStatusFilter,
                      options: [
                        { value: 'All', label: 'All Statuses' },
                        { value: 'Draft', label: 'Draft' },
                        { value: 'Finalized', label: 'Finalized' },
                      ],
                    },
                  ]
                : []
            }
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            totalCount={reports.length}
            filteredCount={filteredReports.length}
          />
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow><TableCell>Report ID</TableCell><TableCell>Patient</TableCell><TableCell>Test</TableCell><TableCell>Impression</TableCell><TableCell>Status</TableCell><TableCell>Updated</TableCell><TableCell align="right">Action</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredReports.map((r) => (
                  <TableRow key={r.id} hover>
                    <TableCell><strong>{r.report_id}</strong></TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{r.patient_name}</Typography>
                      <Typography variant="caption" display="block" color="text.secondary">
                        {r.guardian_name ? `${[r.guardian_relation, r.guardian_name].filter(Boolean).join(' ')} · ` : ''}
                        {r.patient_id}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={r.ordered_tests}
                        fallbackTitle={r.test_title_snapshot}
                        compact
                      />
                    </TableCell>
                    <TableCell sx={{ maxWidth: 260 }}><Typography variant="caption" noWrap display="block">{stripHtmlToText(r.impression) || '—'}</Typography></TableCell>
                    <TableCell><StatusChip status={r.status} /></TableCell>
                    <TableCell>{formatDateTime(r.updated_at)}</TableCell>
                    <TableCell align="right"><Button size="small" variant={r.status === 'Draft' ? 'contained' : 'outlined'} onClick={() => router.push(`/radiologist/report-editor?orderId=${r.order_db_id}`)}>{r.status === 'Draft' ? 'Continue' : 'View'}</Button></TableCell>
                  </TableRow>
                ))}
                {filteredReports.length === 0 && <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4 }}>No reports matching filter.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}
