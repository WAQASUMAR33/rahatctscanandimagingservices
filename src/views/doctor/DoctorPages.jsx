'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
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
  Grid2 as Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import PeopleIcon from '@mui/icons-material/People';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import DescriptionIcon from '@mui/icons-material/Description';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import OrderedTestsList from '@/components/OrderedTestsList';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import PrintableRadiologyReport from '@/components/PrintableRadiologyReport';
import ReportFormatToggle, { useReportParagraphMode } from '@/components/ReportFormatToggle';
import {
  downloadRadiologyReportPdf,
  openRadiologyReportPdfTab,
  printRadiologyReportPdf,
} from '@/lib/pdf/radiologyReportPdf';
import { stripHtmlToText } from '@/lib/utils/richText';
import { useDebounce } from '@/hooks/useDebounce';
import { formatDateTime } from '@/utils/format';

export function DoctorDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [radiologistFilter, setRadiologistFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    api
      .get('/doctors/portal/summary')
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load doctor dashboard.'));
  }, []);

  const recentPatients = data?.recentPatients || [];
  const filteredRecentPatients = filterPatientRecords(
    recentPatients,
    {
      search,
      dateFrom,
      dateTo,
      selects: { patient_report_status: statusFilter, radiologist_name: radiologistFilter },
    },
    {
      getDateValue: (p) => p.waiting_since || p.created_at,
      selectGetters: { patient_report_status: (p) => p.patient_report_status || 'Pending' },
    }
  );

  return (
    <Box>
      <PageHeader
        title={`Welcome, ${data?.doctor?.full_name || 'Doctor'}`}
        subtitle={
          [data?.doctor?.specialization, data?.doctor?.clinic_or_hospital].filter(Boolean).join(' · ') ||
          'Referring Physician Portal — View your referred patients and finalized diagnostic reports'
        }
        actions={
          <Button variant="contained" startIcon={<DescriptionIcon />} onClick={() => router.push('/doctor/reports')}>
            Patient Test Reports
          </Button>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard title="Referred Patients" value={data.stats?.totalPatients || 0} icon={<PeopleIcon />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard
                title="Pending"
                value={data.stats?.waitingCount || 0}
                subtitle="Scan / reporting pending"
                icon={<HourglassTopIcon />}
                color="warning.main"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard
                title="Test Reports Ready"
                value={data.stats?.finalizedReports || 0}
                subtitle={`Received: ${data.stats?.receivedCount || 0}`}
                icon={<DescriptionIcon />}
                color="success.main"
              />
            </Grid>
          </Grid>

          <Card>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="h6">Recent Referred Patients</Typography>
                <Button size="small" onClick={() => router.push('/doctor/patients')}>
                  View All Patients
                </Button>
              </Stack>
              <PatientFilterBar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search your referred patients by name, Patient ID, Order ID, or test..."
                selectFilters={[
                  {
                    key: 'patient_report_status',
                    label: 'Report Status',
                    value: statusFilter,
                    onChange: setStatusFilter,
                    options: [
                      { value: 'All', label: 'All Statuses' },
                      { value: 'Pending', label: 'Pending' },
                      { value: 'DICOM Done', label: 'DICOM Done' },
                      { value: 'Report Prepared', label: 'Report Prepared' },
                      { value: 'Received', label: 'Received' },
                      { value: 'Roll Back', label: 'Roll Back' },
                      { value: 'Deleted', label: 'Deleted' },
                    ],
                  },
                  {
                    key: 'radiologist_name',
                    label: 'Radiologist',
                    value: radiologistFilter,
                    onChange: setRadiologistFilter,
                    options: buildUniqueOptions(recentPatients, 'radiologist_name', 'All Radiologists'),
                  },
                ]}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={setDateFrom}
                onDateToChange={setDateTo}
                totalCount={recentPatients.length}
                filteredCount={filteredRecentPatients.length}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Patient</TableCell>
                      <TableCell>Diagnostic Test</TableCell>
                      <TableCell>Radiologist</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Dates</TableCell>
                      <TableCell align="right">Quick Access</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredRecentPatients.map((p) => (
                      <TableRow key={`${p.id}-${p.order_id || 'none'}`} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700} color="primary.main">
                            {p.patient_id}
                          </Typography>
                          <Typography variant="body2" fontWeight={600}>
                            {p.full_name} ({p.age}y/{p.gender})
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <OrderedTestsList
                            orderedTests={p.ordered_tests}
                            fallbackTitle={p.test_title_snapshot || '—'}
                          />
                          <Typography variant="caption" color="text.secondary">
                            {p.order_id || '—'}
                          </Typography>
                        </TableCell>
                        <TableCell>{p.radiologist_name || 'Unassigned'}</TableCell>
                        <TableCell>
                          <StatusChip status={p.patient_report_status || 'Pending'} />
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" display="block">
                            Pending: {formatDateTime(p.waiting_since || p.created_at)}
                          </Typography>
                          {p.report_prepared_at && (
                            <Typography variant="caption" color="info.main" display="block">
                              Prepared: {formatDateTime(p.report_prepared_at)}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.8} justifyContent="flex-end">
                            {p.report_status === 'Finalized' ? (
                              <Button
                                size="small"
                                variant="contained"
                                color="success"
                                startIcon={<DescriptionIcon />}
                                onClick={() => router.push(`/doctor/reports?reportId=${p.report_db_id}`)}
                              >
                                Report
                              </Button>
                            ) : (
                              <Typography variant="caption" color="text.secondary">
                                Pending
                              </Typography>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                    {(!data.recentPatients || data.recentPatients.length === 0) && (
                      <TableRow>
                        <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                          No referred patients found yet. When Reception registers a patient referred by you, they will
                          appear here automatically.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>
        </>
      )}
    </Box>
  );
}

export function DoctorPatientsPage() {
  const router = useRouter();
  const [patients, setPatients] = useState([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState('All');
  const [radiologistFilter, setRadiologistFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = useCallback(async () => {
    const res = await api.get('/doctors/portal/patients', {
      params: { search: debouncedSearch.trim() || undefined, status: statusFilter },
    });
    setPatients(res.data.patients || []);
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredPatients = filterPatientRecords(
    patients,
    { search: '', dateFrom, dateTo, selects: { radiologist_name: radiologistFilter } },
    { getDateValue: (p) => p.waiting_since || p.created_at }
  );

  return (
    <Box>
      <PageHeader
        title="My Referred Patients"
        subtitle="Track your referred patients' scan status and review finalized diagnostic reports"
      />
      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by Patient ID, Name, Phone, Order #, or Test..."
            selectFilters={[
              {
                key: 'status',
                label: 'Report Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: 'All', label: 'All Statuses' },
                  { value: 'Pending', label: 'Pending' },
                  { value: 'DICOM Done', label: 'DICOM Done' },
                  { value: 'Report Prepared', label: 'Report Prepared' },
                  { value: 'Received', label: 'Received' },
                  { value: 'Roll Back', label: 'Roll Back' },
                  { value: 'Deleted', label: 'Deleted' },
                ],
              },
              {
                key: 'radiologist_name',
                label: 'Radiologist',
                value: radiologistFilter,
                onChange: setRadiologistFilter,
                options: buildUniqueOptions(patients, 'radiologist_name', 'All Radiologists'),
              },
            ]}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            totalCount={patients.length}
            filteredCount={filteredPatients.length}
            onReset={() => {
              setSearch('');
              setStatusFilter('All');
              setRadiologistFilter('All');
              setDateFrom('');
              setDateTo('');
            }}
          />

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Patient</TableCell>
                  <TableCell>Diagnostic Test &amp; Order</TableCell>
                  <TableCell>Radiologist</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Dates</TableCell>
                  <TableCell align="right">Report</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredPatients.map((p) => (
                  <TableRow key={`${p.id}-${p.order_db_id || 'none'}`} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700} color="primary.main">
                        {p.patient_id}
                      </Typography>
                      <Typography variant="body2" fontWeight={600}>
                        {p.full_name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {p.age}y / {p.gender} · {p.phone}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={p.ordered_tests}
                        fallbackTitle={p.test_title_snapshot || '—'}
                        compact
                      />
                      <Typography variant="caption" color="text.secondary">
                        {p.order_id || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>{p.radiologist_name || 'Unassigned'}</TableCell>
                    <TableCell>
                      <StatusChip status={p.patient_report_status || 'Pending'} />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" display="block">
                        <strong>Pending:</strong> {formatDateTime(p.waiting_since || p.created_at)}
                      </Typography>
                      <Typography variant="caption" display="block" color={p.report_prepared_at ? 'info.main' : 'text.secondary'}>
                        <strong>Prepared:</strong> {formatDateTime(p.report_prepared_at)}
                      </Typography>
                      <Typography variant="caption" display="block" color={p.report_received_at ? 'success.main' : 'text.secondary'}>
                        <strong>Received:</strong> {formatDateTime(p.report_received_at)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end" flexWrap="wrap">
                        {p.report_status === 'Finalized' ? (
                          <Button
                            size="small"
                            variant="contained"
                            color="success"
                            startIcon={<DescriptionIcon />}
                            onClick={() => router.push(`/doctor/reports?reportId=${p.report_db_id}`)}
                          >
                            Test Report
                          </Button>
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            Report Pending
                          </Typography>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {patients.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                      No referred patients matched your filter.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

export function DoctorTestReportsPage() {
  const searchParams = useSearchParams();
  const [reports, setReports] = useState([]);
  const [branding, setBranding] = useState({});
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [radiologistFilter, setRadiologistFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewReport, setViewReport] = useState(null);
  const [paragraphMode, setParagraphMode] = useReportParagraphMode(false);

  const load = useCallback(async () => {
    const [rRes, bRes] = await Promise.all([
      api.get('/doctors/portal/reports', { params: { search: debouncedSearch.trim() || undefined } }),
      api.get('/branding'),
    ]);
    const list = rRes.data.reports || [];
    setReports(list);
    setBranding(bRes.data.branding || {});

    const targetId = searchParams.get('reportId');
    if (targetId) {
      const match = list.find((r) => String(r.id) === String(targetId));
      if (match) setViewReport(match);
    }
  }, [debouncedSearch, searchParams]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredReports = filterPatientRecords(
    reports,
    { search: '', dateFrom, dateTo, selects: { radiologist_name: radiologistFilter } },
    { getDateValue: (r) => r.finalized_at || r.registered_at }
  );

  return (
    <Box>
      <PageHeader
        title="Patient Test Reports"
        subtitle="Finalized radiology reports for your referred patients — view, print, or download A4 PDF"
      />

      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by Report ID, Patient ID, Name, Order #, or Test..."
            selectFilters={[
              {
                key: 'radiologist_name',
                label: 'Radiologist',
                value: radiologistFilter,
                onChange: setRadiologistFilter,
                options: buildUniqueOptions(reports, 'radiologist_name', 'All Radiologists'),
              },
            ]}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            totalCount={reports.length}
            filteredCount={filteredReports.length}
            onReset={() => {
              setSearch('');
              setRadiologistFilter('All');
              setDateFrom('');
              setDateTo('');
            }}
          />

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Report ID</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Diagnostic Test</TableCell>
                  <TableCell>Radiologist</TableCell>
                  <TableCell>Impression</TableCell>
                  <TableCell>Report Prepared</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredReports.map((r) => (
                  <TableRow key={r.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700} color="primary.main">
                        {r.report_id}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>
                        {r.patient_name}
                      </Typography>
                      {r.guardian_name && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          {[r.guardian_relation, r.guardian_name].filter(Boolean).join(' ')}
                        </Typography>
                      )}
                      <Typography variant="caption" color="text.secondary">
                        {r.patient_id} · {r.age}y/{r.gender}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={r.ordered_tests}
                        fallbackTitle={r.test_title_snapshot}
                        compact
                      />
                    </TableCell>
                    <TableCell>{r.radiologist_name || '—'}</TableCell>
                    <TableCell sx={{ maxWidth: 240 }}>
                      <Typography variant="caption" noWrap display="block">
                        {stripHtmlToText(r.impression) || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>{formatDateTime(r.finalized_at)}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end">
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<DescriptionIcon />}
                          onClick={() => setViewReport(r)}
                        >
                          View / Print
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {reports.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      No finalized test reports available for your referred patients yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      {/* Official A4 Branded Printable Radiology Report Dialog */}
      <Dialog open={Boolean(viewReport)} onClose={() => setViewReport(null)} maxWidth="md" fullWidth>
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
            onClick={() => printRadiologyReportPdf({ branding, report: viewReport, paragraphMode })}
          >
            Print A4 Report
          </Button>
          <Button variant="outlined" color="inherit" onClick={() => setViewReport(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
