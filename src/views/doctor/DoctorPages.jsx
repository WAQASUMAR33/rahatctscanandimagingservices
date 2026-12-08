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
  Divider,
  FormControlLabel,
  Grid2 as Grid,
  InputAdornment,
  Slider,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import PeopleIcon from '@mui/icons-material/People';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import DescriptionIcon from '@mui/icons-material/Description';
import VisibilityIcon from '@mui/icons-material/Visibility';
import DownloadIcon from '@mui/icons-material/Download';
import PrintIcon from '@mui/icons-material/Print';
import SearchIcon from '@mui/icons-material/Search';
import api, { getAuthFileUrl } from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import SearchableSelect from '@/components/SearchableSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import { useDebounce } from '@/hooks/useDebounce';
import { formatBytes, formatDateTime } from '@/utils/format';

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
      selectGetters: { patient_report_status: (p) => p.patient_report_status || 'Waiting' },
    }
  );

  return (
    <Box>
      <PageHeader
        title={`Welcome, ${data?.doctor?.full_name || 'Doctor'}`}
        subtitle={
          [data?.doctor?.specialization, data?.doctor?.clinic_or_hospital].filter(Boolean).join(' · ') ||
          'Referring Physician Portal — View your referred patients, DICOM images, and finalized test reports'
        }
        actions={
          <>
            <Button variant="outlined" startIcon={<PhotoLibraryIcon />} onClick={() => router.push('/doctor/dicom-images')}>
              Patient DICOM Images
            </Button>
            <Button variant="contained" startIcon={<DescriptionIcon />} onClick={() => router.push('/doctor/reports')}>
              Patient Test Reports
            </Button>
          </>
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
            <Grid size={{ xs: 6, md: 3 }}>
              <StatCard title="Referred Patients" value={data.stats?.totalPatients || 0} icon={<PeopleIcon />} />
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <StatCard
                title="Waiting"
                value={data.stats?.waitingCount || 0}
                subtitle="Scan / reporting pending"
                icon={<HourglassTopIcon />}
                color="warning.main"
              />
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <StatCard
                title="DICOM Studies"
                value={data.stats?.totalStudies || 0}
                subtitle={`Verified: ${data.stats?.verifiedStudies || 0}`}
                icon={<PhotoLibraryIcon />}
                color="info.main"
              />
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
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
                      { value: 'Waiting', label: 'Waiting' },
                      { value: 'Report Prepared', label: 'Report Prepared' },
                      { value: 'Received', label: 'Received' },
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
                          <StatusChip status={p.patient_report_status || 'Waiting'} />
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" display="block">
                            Waiting: {formatDateTime(p.waiting_since || p.created_at)}
                          </Typography>
                          {p.report_prepared_at && (
                            <Typography variant="caption" color="info.main" display="block">
                              Prepared: {formatDateTime(p.report_prepared_at)}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.8} justifyContent="flex-end">
                            {p.study_db_id && (
                              <Button
                                size="small"
                                variant="outlined"
                                startIcon={<VisibilityIcon />}
                                onClick={() => router.push(`/doctor/dicom-images?studyId=${p.study_db_id}`)}
                              >
                                DICOM
                              </Button>
                            )}
                            {p.report_status === 'Finalized' && (
                              <Button
                                size="small"
                                variant="contained"
                                color="success"
                                startIcon={<DescriptionIcon />}
                                onClick={() => router.push(`/doctor/reports?reportId=${p.report_db_id}`)}
                              >
                                Report
                              </Button>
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
        subtitle="Track your referred patients' scan status, open DICOM images, and review finalized diagnostic reports"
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
                  { value: 'Waiting', label: 'Waiting' },
                  { value: 'Report Prepared', label: 'Report Prepared' },
                  { value: 'Received', label: 'Received' },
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
                  <TableCell align="right">DICOM &amp; Report</TableCell>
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
                      <StatusChip status={p.patient_report_status || 'Waiting'} />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" display="block">
                        <strong>Waiting:</strong> {formatDateTime(p.waiting_since || p.created_at)}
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
                        {p.study_db_id ? (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<VisibilityIcon />}
                            onClick={() => router.push(`/doctor/dicom-images?studyId=${p.study_db_id}`)}
                          >
                            DICOM ({p.instance_count || 0})
                          </Button>
                        ) : (
                          <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center', mr: 1 }}>
                            No DICOM yet
                          </Typography>
                        )}
                        {p.report_status === 'Finalized' && (
                          <Button
                            size="small"
                            variant="contained"
                            color="success"
                            startIcon={<DescriptionIcon />}
                            onClick={() => router.push(`/doctor/reports?reportId=${p.report_db_id}`)}
                          >
                            Test Report
                          </Button>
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

export function DoctorDicomImagesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [studies, setStudies] = useState([]);
  const [selectedId, setSelectedId] = useState(searchParams.get('studyId') || '');
  const [studyDetail, setStudyDetail] = useState(null);
  const [error, setError] = useState('');
  const [sliceIndex, setSliceIndex] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(110);
  const [zoom, setZoom] = useState(100);
  const [invert, setInvert] = useState(false);

  useEffect(() => {
    api.get('/doctors/portal/studies').then((res) => {
      const list = res.data.studies || [];
      setStudies(list);
      if (!selectedId && list.length > 0) {
        setSelectedId(String(list[0].id));
      }
    });
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    setError('');
    api
      .get(`/doctors/portal/studies/${selectedId}`)
      .then((res) => {
        setStudyDetail(res.data);
        setSliceIndex(0);
      })
      .catch((err) => {
        setStudyDetail(null);
        setError(err.response?.data?.message || 'Unable to load this study.');
      });
  }, [selectedId]);

  const allFiles = studyDetail?.files || [];
  const imageFiles = allFiles.filter((f) => (f.mime_type || '').startsWith('image/'));
  const files = imageFiles.length > 0 ? imageFiles : allFiles;
  const currentFile = files[sliceIndex] || null;
  const isImage = currentFile && (currentFile.mime_type || '').startsWith('image/');
  const currentFileUrl = currentFile ? (currentFile.signed_url || getAuthFileUrl(`/dicom/files/${currentFile.id}`)) : '';
  const latestArchive = studyDetail?.archives?.[0] || null;

  return (
    <Box>
      <PageHeader
        title="Patient DICOM & CT Images"
        subtitle="Inspect CT scan slices and download study archives for your referred patients"
        actions={
          <>
            {latestArchive && (
              <Button
                variant="outlined"
                startIcon={<DownloadIcon />}
                href={getAuthFileUrl(`/dicom/archives/${latestArchive.id}/download`)}
              >
                Download Study ZIP
              </Button>
            )}
            <Button variant="contained" startIcon={<DescriptionIcon />} onClick={() => router.push('/doctor/reports')}>
              View Test Reports
            </Button>
          </>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <SearchableSelect
                label="Select Referred Patient Study"
                placeholder="Search patient name, ID, or test..."
                value={selectedId}
                onChange={(val) => setSelectedId(String(val))}
                options={studies.map((s) => ({
                  value: String(s.id),
                  label: `${s.patient_name} — ${s.test_title_snapshot || s.study_description}`,
                  sublabel: `${s.patient_id} · ${s.order_id || '—'} · ${s.instance_count} slices`,
                }))}
                sx={{ mb: 2.5 }}
              />

              <Typography variant="caption">Brightness ({brightness}%)</Typography>
              <Slider size="small" min={30} max={200} value={brightness} onChange={(_, v) => setBrightness(v)} />
              <Typography variant="caption">Contrast ({contrast}%)</Typography>
              <Slider size="small" min={30} max={250} value={contrast} onChange={(_, v) => setContrast(v)} />
              <Typography variant="caption">Zoom ({zoom}%)</Typography>
              <Slider size="small" min={50} max={220} value={zoom} onChange={(_, v) => setZoom(v)} />
              <FormControlLabel
                control={<Switch checked={invert} onChange={(e) => setInvert(e.target.checked)} />}
                label="Invert Grayscale"
              />
              <Button
                size="small"
                fullWidth
                variant="outlined"
                sx={{ mt: 1 }}
                onClick={() => {
                  setBrightness(100);
                  setContrast(110);
                  setZoom(100);
                  setInvert(false);
                }}
              >
                Reset Window/Level
              </Button>

              {studyDetail?.study && (
                <>
                  <Divider sx={{ my: 2 }} />
                  <Typography variant="body2">
                    <strong>Patient:</strong> {studyDetail.study.patient_name} ({studyDetail.study.age}y/
                    {studyDetail.study.gender})
                  </Typography>
                  <Typography variant="caption" display="block">
                    Patient ID: {studyDetail.study.patient_id}
                  </Typography>
                  <Box sx={{ mt: 0.6, mb: 0.4 }}>
                    <OrderedTestsList
                      orderedTests={studyDetail.study.ordered_tests}
                      fallbackTitle={studyDetail.study.test_title_snapshot || studyDetail.study.study_description}
                      fallbackIds={studyDetail.study.test_id_snapshot}
                    />
                  </Box>
                  <Typography variant="caption" display="block">
                    Scanner: {studyDetail.study.manufacturer} ({studyDetail.study.machine_model})
                  </Typography>
                </>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 9 }}>
          <Card sx={{ bgcolor: '#020617', color: '#e2e8f0' }}>
            <CardContent>
              <Box
                sx={{
                  height: { xs: 280, sm: 380, md: 480 },
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  borderRadius: 0,
                  bgcolor: '#000',
                }}
              >
                {studyDetail?.study?.storage_status === 'Purged' ? (
                  <Box sx={{ textAlign: 'center', p: 4, maxWidth: 460 }}>
                    <Typography variant="h6" color="#fbbf24" gutterBottom>
                      CT Images Purged (15-Day Retention Policy)
                    </Typography>
                    <Typography variant="body2" color="#cbd5e1">
                      DICOM image files for this study were automatically removed after the 15-day storage retention window.
                      Your patient&apos;s finalized radiology report remains permanently available in Test Reports.
                    </Typography>
                  </Box>
                ) : currentFile ? (
                  isImage ? (
                    <Box
                      component="img"
                      src={currentFileUrl}
                      alt={currentFile.original_name}
                      sx={{
                        maxWidth: '100%',
                        maxHeight: '100%',
                        transform: `scale(${zoom / 100})`,
                        filter: `brightness(${brightness}%) contrast(${contrast}%) ${invert ? 'invert(1)' : ''}`,
                      }}
                    />
                  ) : (
                    <Box sx={{ textAlign: 'center', p: 4 }}>
                      <Typography variant="h6" color="#38bdf8" gutterBottom>
                        Raw DICOM File (.dcm)
                      </Typography>
                      <Typography variant="body2" color="#94a3b8" sx={{ mb: 2 }}>
                        {currentFile.original_name} ({formatBytes(currentFile.file_size)})
                      </Typography>
                      <Button
                        variant="contained"
                        startIcon={<DownloadIcon />}
                        href={currentFileUrl}
                      >
                        Download DICOM Slice
                      </Button>
                    </Box>
                  )
                ) : (
                  <Typography color="#94a3b8">
                    {studies.length === 0
                      ? 'No DICOM studies available for your referred patients yet.'
                      : 'Select a referred patient study to view CT slices.'}
                  </Typography>
                )}
              </Box>

              {files.length > 0 && (
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2 }}>
                  <Typography variant="caption" color="#cbd5e1">
                    Slice {sliceIndex + 1} of {files.length} — {currentFile?.original_name}
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={sliceIndex === 0}
                      onClick={() => setSliceIndex((i) => Math.max(0, i - 1))}
                    >
                      Prev
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={sliceIndex >= files.length - 1}
                      onClick={() => setSliceIndex((i) => Math.min(files.length - 1, i + 1))}
                    >
                      Next
                    </Button>
                  </Stack>
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}

export function DoctorTestReportsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [reports, setReports] = useState([]);
  const [branding, setBranding] = useState({});
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [radiologistFilter, setRadiologistFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewReport, setViewReport] = useState(null);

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
        subtitle="Finalized radiology reports for your referred patients — view, print, or inspect linked DICOM scans"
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
                        {r.impression || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>{formatDateTime(r.finalized_at)}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end">
                        {r.dicom_study_id && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<VisibilityIcon />}
                            onClick={() => router.push(`/doctor/dicom-images?studyId=${r.dicom_study_id}`)}
                          >
                            DICOM
                          </Button>
                        )}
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

      {/* Branded Printable Radiology Report Dialog */}
      <Dialog open={Boolean(viewReport)} onClose={() => setViewReport(null)} maxWidth="md" fullWidth>
        <DialogTitle className="no-print">Radiology Test Report — {viewReport?.report_id}</DialogTitle>
        <DialogContent dividers>
          {viewReport && (
            <Box>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                alignItems="center"
                justifyContent="center"
                sx={{ mb: 1.5, textAlign: { xs: 'center', sm: branding.logo_url ? 'left' : 'center' } }}
              >
                {branding.logo_url && (
                  <Box
                    component="img"
                    src={branding.logo_url}
                    alt={branding.hospital_name || 'Hospital Logo'}
                    sx={{ height: 60, maxWidth: 120, objectFit: 'contain' }}
                  />
                )}
                <Box>
                  <Typography variant="h6" fontWeight={800} sx={{ color: '#07364a' }}>
                    {branding.hospital_name || 'Rahat CT Scan & Imaging Services'}
                  </Typography>
                  {branding.tagline && (
                    <Typography variant="body2" color="secondary.main" fontWeight={600}>
                      {branding.tagline}
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary" display="block">
                    {[branding.address, branding.phone_primary, branding.phone_secondary, branding.email]
                      .filter(Boolean)
                      .join(' · ')}
                  </Typography>
                </Box>
              </Stack>

              <Typography
                variant="subtitle2"
                align="center"
                sx={{ letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 700 }}
              >
                Radiology Diagnostic Report
              </Typography>
              <Divider sx={{ my: 1.5 }} />

              <Grid container spacing={1} sx={{ mb: 1.5 }}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="body2">
                    <strong>Patient:</strong> {viewReport.patient_name} ({viewReport.age}y / {viewReport.gender})
                  </Typography>
                  <Typography variant="body2">
                    <strong>Patient ID:</strong> {viewReport.patient_id}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Box sx={{ mb: 0.5 }}>
                    <OrderedTestsList
                      orderedTests={viewReport.ordered_tests}
                      fallbackTitle={viewReport.test_title_snapshot}
                      fallbackIds={viewReport.test_id_snapshot}
                    />
                  </Box>
                  <Typography variant="body2">
                    <strong>Referred By:</strong> {viewReport.referred_by || '—'} · <strong>Order:</strong>{' '}
                    {viewReport.order_id}
                  </Typography>
                </Grid>
              </Grid>

              <Divider sx={{ my: 1.5 }} />
              <Typography variant="subtitle2">Clinical Indication</Typography>
              <Typography variant="body2" paragraph>
                {viewReport.clinical_indication || '—'}
              </Typography>
              <Typography variant="subtitle2">Technique (Hitachi CT)</Typography>
              <Typography variant="body2" paragraph>
                {viewReport.technique || '—'}
              </Typography>
              <Typography variant="subtitle2">Findings</Typography>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }} paragraph>
                {viewReport.findings || '—'}
              </Typography>
              <Typography variant="subtitle2">Impression</Typography>
              <Typography variant="body2" fontWeight={700} paragraph>
                {viewReport.impression || '—'}
              </Typography>
              {viewReport.recommendations && (
                <>
                  <Typography variant="subtitle2">Recommendations</Typography>
                  <Typography variant="body2" paragraph>
                    {viewReport.recommendations}
                  </Typography>
                </>
              )}
              <Divider sx={{ my: 1.5 }} />
              <Typography variant="caption" color="text.secondary">
                Reported &amp; Signed by: <strong>{viewReport.radiologist_name}</strong> · Finalized:{' '}
                {formatDateTime(viewReport.finalized_at)}
              </Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions className="no-print">
          {viewReport?.dicom_study_id && (
            <Button
              startIcon={<VisibilityIcon />}
              onClick={() => router.push(`/doctor/dicom-images?studyId=${viewReport.dicom_study_id}`)}
            >
              Open DICOM Images
            </Button>
          )}
          <Button startIcon={<PrintIcon />} variant="outlined" onClick={() => window.print()}>
            Print Report
          </Button>
          <Button variant="contained" onClick={() => setViewReport(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
