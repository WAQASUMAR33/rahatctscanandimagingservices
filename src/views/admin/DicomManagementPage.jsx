'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  Grid2 as Grid,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import NetworkCheckIcon from '@mui/icons-material/NetworkCheck';
import SettingsEthernetIcon from '@mui/icons-material/SettingsEthernet';
import DnsIcon from '@mui/icons-material/Dns';
import SyncIcon from '@mui/icons-material/Sync';
import LinkIcon from '@mui/icons-material/Link';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import StorageIcon from '@mui/icons-material/Storage';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import PreviewIcon from '@mui/icons-material/Preview';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatusChip from '@/components/StatusChip';
import SearchableSelect from '@/components/SearchableSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PatientFilterBar, { filterPatientRecords } from '@/components/PatientFilterBar';
import { formatBytes, formatDateTime } from '@/utils/format';

export default function DicomManagementPage() {
  const [tab, setTab] = useState(0);
  const [config, setConfig] = useState(null);
  const [studies, setStudies] = useState([]);
  const [orders, setOrders] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logLevelFilter, setLogLevelFilter] = useState('All');
  const [saving, setSaving] = useState(false);

  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState(null);
  const [testingAssoc, setTestingAssoc] = useState(false);
  const [assocResult, setAssocResult] = useState(null);
  const [checkingOrthanc, setCheckingOrthanc] = useState(false);
  const [orthancResult, setOrthancResult] = useState(null);
  const [syncingOrthanc, setSyncingOrthanc] = useState(false);

  const [matchStudy, setMatchStudy] = useState(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [studySearch, setStudySearch] = useState('');
  const [studyMatchFilter, setStudyMatchFilter] = useState('All');
  const [studyVerifyFilter, setStudyVerifyFilter] = useState('All');
  const [studyStorageFilter, setStudyStorageFilter] = useState('All');
  const [studyDateFrom, setStudyDateFrom] = useState('');
  const [studyDateTo, setStudyDateTo] = useState('');
  const [storageStatus, setStorageStatus] = useState(null);
  const [policyForm, setPolicyForm] = useState({ retention_days: 10, max_storage_gb: 45, auto_cleanup_enabled: true });
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [runningCleanup, setRunningCleanup] = useState(false);
  const [cleanupResult, setCleanupResult] = useState(null);
  const [cleaningOrphans, setCleaningOrphans] = useState(false);
  const [orphanResult, setOrphanResult] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const loadAll = useCallback(async () => {
    try {
      const [cfgRes, studRes, logRes, ordRes, storRes] = await Promise.all([
        api.get('/dicom/config'),
        api.get('/dicom/studies'),
        api.get('/dicom/logs'),
        api.get('/patients/orders'),
        api.get('/dicom/storage/status'),
      ]);
      setConfig(cfgRes.data.config);
      setStudies(studRes.data.studies || []);
      setLogs(logRes.data.logs || []);
      setOrders(ordRes.data.orders || []);
      setStorageStatus(storRes.data || null);
      if (storRes.data?.policy) {
        setPolicyForm({
          retention_days: storRes.data.policy.retention_days ?? 10,
          max_storage_gb: storRes.data.policy.max_storage_gb ?? 45,
          auto_cleanup_enabled: storRes.data.policy.auto_cleanup_enabled !== false,
        });
      }
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to load DICOM data.', severity: 'error' });
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/dicom/config', config);
      setConfig(res.data.config);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      loadAll();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to save config.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const runConnectivityTest = async (target = 'both') => {
    setTestingConn(true);
    try {
      const res = await api.post('/dicom/test-connectivity', { target });
      setConnResult(res.data);
      loadAll();
    } finally {
      setTestingConn(false);
    }
  };

  const runAssociationTest = async (target = 'machine') => {
    setTestingAssoc(true);
    try {
      const res = await api.post('/dicom/test-association', { target });
      setAssocResult(res.data);
      loadAll();
    } finally {
      setTestingAssoc(false);
    }
  };

  const runOrthancCheck = async () => {
    setCheckingOrthanc(true);
    try {
      const res = await api.get('/dicom/orthanc-status');
      setOrthancResult(res.data);
      loadAll();
    } finally {
      setCheckingOrthanc(false);
    }
  };

  const runOrthancSync = async () => {
    setSyncingOrthanc(true);
    try {
      const res = await api.post('/dicom/sync-orthanc');
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      loadAll();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Orthanc sync failed.', severity: 'warning' });
      loadAll();
    } finally {
      setSyncingOrthanc(false);
    }
  };

  const handleManualMatch = async () => {
    if (!matchStudy || !selectedOrderId) return;
    try {
      const res = await api.patch(`/dicom/studies/${matchStudy.id}/match`, { order_db_id: Number(selectedOrderId) });
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setMatchStudy(null);
      setSelectedOrderId('');
      loadAll();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to link study.', severity: 'error' });
    }
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      const res = await api.put('/dicom/storage/policy', policyForm);
      setStorageStatus(res.data.status || null);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to save retention policy.', severity: 'error' });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleRunCleanup = async (dryRun = false) => {
    setRunningCleanup(true);
    try {
      const res = await api.post('/dicom/storage/cleanup', { dryRun });
      setCleanupResult(res.data);
      setSnackbar({
        open: true,
        message: dryRun
          ? `Dry Run: ${res.data.purgedDates?.length || 0} expired date(s) would be removed.`
          : res.data.summary || 'Sliding window cleanup finished.',
        severity: dryRun ? 'info' : 'success',
      });
      if (!dryRun) loadAll();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Storage cleanup failed.', severity: 'error' });
    } finally {
      setRunningCleanup(false);
    }
  };

  const handleCleanupOrphans = async (dryRun = false) => {
    setCleaningOrphans(true);
    try {
      const res = await api.post('/dicom/storage/cleanup-orphans', { dryRun, minAgeMinutes: 20 });
      setOrphanResult(res.data);
      const count = res.data.deletedFolderCount || 0;
      const freed = formatBytes(res.data.freedBytes || 0);
      setSnackbar({
        open: true,
        message: dryRun
          ? count > 0
            ? `Preview: ${count} incomplete/orphan folder(s) (~${freed}) can be safely removed.`
            : 'No incomplete or orphan folders found on storage.'
          : count > 0
            ? `Removed ${count} incomplete/orphan folder(s), freeing ${freed}.`
            : 'Storage is already clean — 0 orphan folders found.',
        severity: dryRun ? 'info' : 'success',
      });
      if (!dryRun && count > 0) loadAll();
    } catch (err) {
      setSnackbar({
        open: true,
        message: err.response?.data?.message || 'Orphan folder cleanup failed.',
        severity: 'error',
      });
    } finally {
      setCleaningOrphans(false);
    }
  };

  const handlePurgeSingleStudy = async (study) => {
    try {
      const res = await api.delete(`/dicom/studies/${study.id}/images`);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      loadAll();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to purge study images.', severity: 'error' });
    }
  };

  const unmatchedStudies = studies.filter((s) => s.match_status === 'Unmatched');
  const filteredStudies = filterPatientRecords(
    studies,
    {
      search: studySearch,
      dateFrom: studyDateFrom,
      dateTo: studyDateTo,
      selects: {
        match_status: studyMatchFilter,
        verification_status: studyVerifyFilter,
        storage_status: studyStorageFilter,
      },
    },
    { getDateValue: (s) => s.storage_date || s.received_at }
  );
  const filteredUnmatched = filterPatientRecords(
    unmatchedStudies,
    { search: studySearch, dateFrom: studyDateFrom, dateTo: studyDateTo },
    { getDateValue: (s) => s.storage_date || s.received_at }
  );
  const errorLogs = logs.filter((l) => l.log_level === 'ERROR');
  const filteredLogs = logLevelFilter === 'All' ? logs : logs.filter((l) => l.log_level === logLevelFilter);

  return (
    <Box>
      <PageHeader
        title="Hitachi CT Scan Machine — DICOM Integration"
        subtitle="Hitachi (Japan) CT scanner DICOM configuration, conformance verification, live association testing, and Orthanc server management"
      />

      <Alert severity="warning" icon={<WarningAmberIcon />} sx={{ mb: 2.5 }}>
        <strong>Hitachi CT Compatibility Requirement:</strong> Do not assume Siemens, GE, or Philips DICOM presets.
        Verify the exact Hitachi Japan CT model, its DICOM Conformance Statement, C-STORE SCU/MWL licenses, and network
        settings before enabling automatic transmission. Controlled manual image import remains enabled until tested on
        the actual machine.
      </Alert>

      <Card sx={{ mb: 2.5 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ borderBottom: 1, borderColor: 'divider', px: 1 }}>
          <Tab label="Hitachi CT Configuration" />
          <Tab label="DICOM Integration Test Page" />
          <Tab label={`Received Studies (${studies.length})`} />
          <Tab label={`Unmatched Studies (${unmatchedStudies.length})`} />
          <Tab label={`Processing Logs (${logs.length})`} />
          <Tab label={`Integration Errors (${errorLogs.length})`} />
          <Tab label={`Storage & ${policyForm.retention_days}-Day Retention`} />
        </Tabs>

        <CardContent>
          {tab === 0 && config && (
            <Box component="form" onSubmit={handleSaveConfig}>
              <Grid container spacing={2.5}>
                <Grid size={{ xs: 12 }}>
                  <Stack direction="row" spacing={3} flexWrap="wrap" alignItems="center">
                    <Box><Typography variant="caption" color="text.secondary" display="block">DICOM Transfer Status</Typography><StatusChip status={config.dicom_transfer_status} /></Box>
                    <Box><Typography variant="caption" color="text.secondary" display="block">Connection Status</Typography><StatusChip status={config.connection_status} /></Box>
                    <Box><Typography variant="caption" color="text.secondary" display="block">Last Successful Study Reception</Typography><Typography variant="body2" fontWeight={600}>{formatDateTime(config.last_successful_study_reception)}</Typography></Box>
                  </Stack>
                </Grid>

                <Grid size={{ xs: 12 }}><Divider textAlign="left"><Typography variant="caption" fontWeight={700} color="primary">HITACHI CT SCANNER SETTINGS (JAPAN)</Typography></Divider></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth label="Machine Manufacturer" value={config.machine_manufacturer || 'Hitachi'} onChange={(e) => setConfig({ ...config, machine_manufacturer: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth required label="Machine Model" value={config.machine_model || ''} onChange={(e) => setConfig({ ...config, machine_model: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth label="Machine Serial / Asset ID" value={config.machine_serial || ''} onChange={(e) => setConfig({ ...config, machine_serial: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth required label="Machine AE Title" value={config.machine_ae_title || ''} onChange={(e) => setConfig({ ...config, machine_ae_title: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth required label="Machine IP Address" value={config.machine_ip || ''} onChange={(e) => setConfig({ ...config, machine_ip: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth required type="number" label="Machine DICOM Port" value={config.machine_dicom_port || 104} onChange={(e) => setConfig({ ...config, machine_dicom_port: Number(e.target.value) })} /></Grid>

                <Grid size={{ xs: 12 }}><Divider textAlign="left"><Typography variant="caption" fontWeight={700} color="secondary">LOCAL ORTHANC DICOM SERVER SETTINGS</Typography></Divider></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth required label="Orthanc Server AE Title" value={config.orthanc_ae_title || ''} onChange={(e) => setConfig({ ...config, orthanc_ae_title: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth required label="Orthanc Server IP" value={config.orthanc_ip || ''} onChange={(e) => setConfig({ ...config, orthanc_ip: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth required type="number" label="Orthanc DICOM Port" value={config.orthanc_dicom_port || 4242} onChange={(e) => setConfig({ ...config, orthanc_dicom_port: Number(e.target.value) })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth label="Orthanc REST API URL" value={config.orthanc_http_url || ''} onChange={(e) => setConfig({ ...config, orthanc_http_url: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth label="Orthanc API Username" value={config.orthanc_username || ''} onChange={(e) => setConfig({ ...config, orthanc_username: e.target.value })} /></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth type="password" label="Orthanc API Password" value={config.orthanc_password || ''} onChange={(e) => setConfig({ ...config, orthanc_password: e.target.value })} /></Grid>

                <Grid size={{ xs: 12 }}><Divider textAlign="left"><Typography variant="caption" fontWeight={700} color="warning.main">CONFORMANCE VERIFICATION &amp; FALLBACK CONTROLS</Typography></Divider></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <SearchableSelect
                    label="DICOM Transfer Status"
                    value={config.dicom_transfer_status || 'Manual Fallback'}
                    onChange={(val) => setConfig({ ...config, dicom_transfer_status: val })}
                    options={[
                      { value: 'Not Verified', label: 'Not Verified' },
                      { value: 'Manual Fallback', label: 'Manual Fallback (Controlled Import)' },
                      { value: 'Configured', label: 'Configured (Pending Live Test)' },
                      { value: 'Active', label: 'Active (Requires Verified Conformance)' },
                      { value: 'Error', label: 'Error' },
                    ]}
                    size="medium"
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth label="Hitachi DICOM Conformance Statement Ref" value={config.conformance_statement_ref || ''} onChange={(e) => setConfig({ ...config, conformance_statement_ref: e.target.value })} />
                </Grid>

                <Grid size={{ xs: 12 }}>
                  <Stack direction="row" flexWrap="wrap" gap={2}>
                    <FormControlLabel control={<Checkbox checked={Boolean(config.conformance_verified)} onChange={(e) => setConfig({ ...config, conformance_verified: e.target.checked })} />} label="Hitachi Model & Conformance Verified" />
                    <FormControlLabel control={<Checkbox checked={Boolean(config.dicom_networking_licensed)} onChange={(e) => setConfig({ ...config, dicom_networking_licensed: e.target.checked })} />} label="DICOM Networking License Active" />
                    <FormControlLabel control={<Checkbox checked={Boolean(config.c_store_supported)} onChange={(e) => setConfig({ ...config, c_store_supported: e.target.checked })} />} label="DICOM C-STORE SCU Supported" />
                    <FormControlLabel control={<Checkbox checked={Boolean(config.mwl_supported)} onChange={(e) => setConfig({ ...config, mwl_supported: e.target.checked })} />} label="Modality Worklist (MWL) Supported" />
                    <FormControlLabel control={<Checkbox checked={Boolean(config.manual_import_enabled)} onChange={(e) => setConfig({ ...config, manual_import_enabled: e.target.checked })} />} label="Enable Controlled Manual Image Import" />
                  </Stack>
                </Grid>

                <Grid size={{ xs: 12 }}>
                  <TextField fullWidth multiline rows={3} label="Hitachi Engineering / Conformance Verification Notes" value={config.conformance_notes || ''} onChange={(e) => setConfig({ ...config, conformance_notes: e.target.value })} />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Button type="submit" variant="contained" startIcon={<SaveIcon />} disabled={saving}>
                    {saving ? 'Saving...' : 'Save Hitachi CT DICOM Configuration'}
                  </Button>
                </Grid>
              </Grid>
            </Box>
          )}

          {tab === 1 && config && (
            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12, md: 4 }}>
                <Card variant="outlined" sx={{ height: '100%' }}>
                  <CardContent>
                    <Typography variant="subtitle1" gutterBottom>1. Test Network Connectivity (TCP)</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Probes live TCP reachability to Hitachi CT ({config.machine_ip}:{config.machine_dicom_port}) and Orthanc ({config.orthanc_ip}:{config.orthanc_dicom_port}).
                    </Typography>
                    <Button fullWidth variant="contained" startIcon={<NetworkCheckIcon />} onClick={() => runConnectivityTest('both')} disabled={testingConn}>
                      {testingConn ? 'Testing TCP...' : 'Test Network Connectivity'}
                    </Button>
                    {connResult && (
                      <Alert severity={connResult.connection_status === 'Connected' ? 'success' : 'error'} sx={{ mt: 2 }}>
                        <Typography variant="caption" display="block"><strong>Hitachi CT:</strong> {connResult.results?.hitachiMachine?.message}</Typography>
                        <Typography variant="caption" display="block" sx={{ mt: 0.5 }}><strong>Orthanc DICOM:</strong> {connResult.results?.orthancDicom?.message}</Typography>
                      </Alert>
                    )}
                  </CardContent>
                </Card>
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <Card variant="outlined" sx={{ height: '100%' }}>
                  <CardContent>
                    <Typography variant="subtitle1" gutterBottom>2. Test DICOM Association (A-ASSOCIATE)</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Sends a real DICOM PS3.8 A-ASSOCIATE-RQ Verification SOP Class PDU to verify AE Title negotiation.
                    </Typography>
                    <Stack spacing={1}>
                      <Button fullWidth variant="contained" color="secondary" startIcon={<SettingsEthernetIcon />} onClick={() => runAssociationTest('machine')} disabled={testingAssoc}>
                        Test Hitachi CT Association
                      </Button>
                      <Button fullWidth variant="outlined" startIcon={<SettingsEthernetIcon />} onClick={() => runAssociationTest('orthanc')} disabled={testingAssoc}>
                        Test Orthanc Association
                      </Button>
                    </Stack>
                    {assocResult && (
                      <Alert severity={assocResult.associated ? 'success' : 'error'} sx={{ mt: 2 }}>
                        <Typography variant="caption">{assocResult.message}</Typography>
                      </Alert>
                    )}
                  </CardContent>
                </Card>
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <Card variant="outlined" sx={{ height: '100%' }}>
                  <CardContent>
                    <Typography variant="subtitle1" gutterBottom>3. Orthanc Server Status &amp; Sync</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Queries Orthanc REST API at <code>{config.orthanc_http_url}</code> for live status &amp; studies.
                    </Typography>
                    <Stack spacing={1}>
                      <Button fullWidth variant="contained" color="info" startIcon={<DnsIcon />} onClick={runOrthancCheck} disabled={checkingOrthanc}>
                        Check Orthanc Server Status
                      </Button>
                      <Button fullWidth variant="outlined" startIcon={<SyncIcon />} onClick={runOrthancSync} disabled={syncingOrthanc}>
                        Sync Studies from Orthanc
                      </Button>
                    </Stack>
                    {orthancResult && (
                      <Alert severity={orthancResult.orthanc?.online ? 'success' : 'warning'} sx={{ mt: 2 }}>
                        <Typography variant="caption">{orthancResult.orthanc?.message}</Typography>
                      </Alert>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            </Grid>
          )}

          {tab === 2 && (
            <Box>
              <PatientFilterBar
                search={studySearch}
                onSearchChange={setStudySearch}
                searchPlaceholder="Search patient name, DICOM name, Order ID, Accession #, Study UID, or test..."
                selectFilters={[
                  {
                    key: 'match_status',
                    label: 'Match',
                    value: studyMatchFilter,
                    onChange: setStudyMatchFilter,
                    options: [
                      { value: 'All', label: 'All Match' },
                      { value: 'Matched', label: 'Matched' },
                      { value: 'Unmatched', label: 'Unmatched' },
                    ],
                    md: 2,
                  },
                  {
                    key: 'verification_status',
                    label: 'Verification',
                    value: studyVerifyFilter,
                    onChange: setStudyVerifyFilter,
                    options: [
                      { value: 'All', label: 'All Verify' },
                      { value: 'Pending', label: 'Pending' },
                      { value: 'Verified', label: 'Verified' },
                      { value: 'Rejected', label: 'Rejected' },
                    ],
                    md: 2,
                  },
                  {
                    key: 'storage_status',
                    label: 'Storage',
                    value: studyStorageFilter,
                    onChange: setStudyStorageFilter,
                    options: [
                      { value: 'All', label: 'All Storage' },
                      { value: 'Active', label: 'Active' },
                      { value: 'Purged', label: 'Purged' },
                    ],
                    md: 2,
                  },
                ]}
                dateFrom={studyDateFrom}
                dateTo={studyDateTo}
                onDateFromChange={setStudyDateFrom}
                onDateToChange={setStudyDateTo}
                totalCount={studies.length}
                filteredCount={filteredStudies.length}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow><TableCell>Study UID</TableCell><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Date Bucket</TableCell><TableCell>Files</TableCell><TableCell>Match / Verify</TableCell><TableCell>Storage</TableCell><TableCell align="right">Action</TableCell></TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredStudies.map((s) => (
                      <TableRow key={s.id} hover>
                        <TableCell>
                          <Typography variant="caption" fontWeight={600} display="block">{s.study_uid}</Typography>
                          <Typography variant="caption" color="text.secondary">{formatDateTime(s.received_at)}</Typography>
                        </TableCell>
                        <TableCell>{s.patient_name || s.patient_name_dicom || 'Unknown'} ({s.order_id || 'Unlinked'})</TableCell>
                        <TableCell>
                          <OrderedTestsList
                            orderedTests={s.ordered_tests}
                            fallbackTitle={s.test_title_snapshot || s.study_description || '—'}
                            fallbackIds={s.test_id_snapshot}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" fontWeight={700} display="block">
                            {s.storage_date ? String(s.storage_date).slice(0, 10) : '—'}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">{s.storage_provider || 'local'}</Typography>
                        </TableCell>
                        <TableCell>{s.instance_count}</TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={0.5} flexWrap="wrap">
                            <StatusChip status={s.match_status} />
                            <StatusChip status={s.verification_status} />
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <StatusChip status={s.storage_status || 'Active'} />
                        </TableCell>
                        <TableCell align="right">
                          {s.storage_status !== 'Purged' ? (
                            <Button size="small" color="warning" variant="outlined" onClick={() => handlePurgeSingleStudy(s)}>
                              Purge Images
                            </Button>
                          ) : (
                            <Typography variant="caption" color="text.secondary">Report Kept</Typography>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                    {filteredStudies.length === 0 && <TableRow><TableCell colSpan={8} align="center" sx={{ py: 4 }}>No DICOM studies match the current filters.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}

          {tab === 3 && (
            <Box>
              <PatientFilterBar
                search={studySearch}
                onSearchChange={setStudySearch}
                searchPlaceholder="Search unmatched studies by patient name, DICOM ID, Accession #, or Study UID..."
                dateFrom={studyDateFrom}
                dateTo={studyDateTo}
                onDateFromChange={setStudyDateFrom}
                onDateToChange={setStudyDateTo}
                totalCount={unmatchedStudies.length}
                filteredCount={filteredUnmatched.length}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead><TableRow><TableCell>Study UID</TableCell><TableCell>DICOM Patient</TableCell><TableCell>Accession</TableCell><TableCell>Received</TableCell><TableCell align="right">Action</TableCell></TableRow></TableHead>
                  <TableBody>
                    {filteredUnmatched.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell>{s.study_uid}</TableCell>
                        <TableCell>{s.patient_id_dicom || '—'} / {s.patient_name_dicom || 'Unknown'}</TableCell>
                        <TableCell>{s.accession_number || '—'}</TableCell>
                        <TableCell>{formatDateTime(s.received_at)}</TableCell>
                        <TableCell align="right">
                          <Button size="small" variant="contained" startIcon={<LinkIcon />} onClick={() => { setMatchStudy(s); setSelectedOrderId(''); }}>
                            Match to Patient
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {filteredUnmatched.length === 0 && <TableRow><TableCell colSpan={5} align="center" sx={{ py: 4 }}>No unmatched studies matching filter.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}

          {tab === 4 && (
            <Box>
              <SearchableSelect
                label="Log Level"
                value={logLevelFilter}
                onChange={(val) => setLogLevelFilter(val)}
                options={[
                  { value: 'All', label: 'All Levels' },
                  { value: 'INFO', label: 'INFO' },
                  { value: 'WARN', label: 'WARN' },
                  { value: 'ERROR', label: 'ERROR' },
                ]}
                sx={{ mb: 2, width: { xs: '100%', sm: 200 } }}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead><TableRow><TableCell>Time</TableCell><TableCell>Level</TableCell><TableCell>Event</TableCell><TableCell>Message</TableCell><TableCell>User</TableCell></TableRow></TableHead>
                  <TableBody>
                    {filteredLogs.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>{formatDateTime(l.created_at)}</TableCell>
                        <TableCell><StatusChip status={l.log_level} /></TableCell>
                        <TableCell><Typography variant="caption" fontWeight={700}>{l.event_type}</Typography></TableCell>
                        <TableCell>{l.message}</TableCell>
                        <TableCell>{l.performed_by_username || 'System'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}

          {tab === 5 && (
            <TableContainer>
              <Table size="small">
                <TableHead><TableRow><TableCell>Time</TableCell><TableCell>Event</TableCell><TableCell>Error Message</TableCell><TableCell>Details</TableCell></TableRow></TableHead>
                <TableBody>
                  {errorLogs.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell>{formatDateTime(l.created_at)}</TableCell>
                      <TableCell><StatusChip status="ERROR" /> {l.event_type}</TableCell>
                      <TableCell>{l.message}</TableCell>
                      <TableCell sx={{ maxWidth: 320 }}><Typography variant="caption" color="text.secondary" noWrap display="block">{l.details || '—'}</Typography></TableCell>
                    </TableRow>
                  ))}
                  {errorLogs.length === 0 && <TableRow><TableCell colSpan={4} align="center" sx={{ py: 4 }}>No integration errors logged.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </TableContainer>
          )}

          {tab === 6 && storageStatus && (
            <Box>
              <Alert severity="info" icon={<StorageIcon />} sx={{ mb: 2.5 }}>
                <strong>{storageStatus.window.retentionDays}-Day Sliding Window Backup Policy:</strong> Keeping active CT images for{' '}
                <strong>{storageStatus.window.keepFrom}</strong> to <strong>{storageStatus.window.keepTo}</strong> (inclusive).
                When <strong>{storageStatus.window.nextRolloverDate}</strong> arrives, images from{' '}
                <strong>{storageStatus.window.nextExpiryDate}</strong> will be automatically removed to make room for new scans.
                Patient profiles, receipts, billing, and finalized radiology reports are <strong>never deleted</strong>.
              </Alert>

              {storageStatus.remoteError && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  Hostinger Storage Bridge Warning: {storageStatus.remoteError}
                </Alert>
              )}

              <Card variant="outlined" sx={{ mb: 2.5, bgcolor: '#f8fafc' }}>
                <CardContent sx={{ py: 1.8 }}>
                  <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={1.5}>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} color="primary.dark">
                        Direct DICOM Auto-Upload Pipeline (Hitachi CT → Local Orthanc → Hostinger Storage)
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3 }}>
                        Active Storage Endpoint:{' '}
                        <strong>{storageStatus.hostingerUrl || 'Local Server Storage'}</strong> · Auto-Synced DICOM Studies:{' '}
                        <strong>{studies.filter((s) => s.source_type === 'Orthanc DICOM').length}</strong> · Manual Imports:{' '}
                        <strong>{studies.filter((s) => s.source_type !== 'Orthanc DICOM').length}</strong>
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      color={storageStatus.storageMode === 'hostinger' ? 'success' : 'warning'}
                      label={storageStatus.storageMode === 'hostinger' ? 'Direct Hostinger Upload Active' : 'Local Mode'}
                    />
                  </Stack>
                </CardContent>
              </Card>

              <Grid container spacing={2.5} sx={{ mb: 3 }}>
                <Grid size={{ xs: 12, md: 6 }}>
                  <Card variant="outlined" sx={{ height: '100%' }}>
                    <CardContent>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                        <Typography variant="subtitle1" fontWeight={700}>Active Storage Quota</Typography>
                        <Chip
                          size="small"
                          color={storageStatus.storageMode === 'hostinger' ? 'primary' : 'default'}
                          label={storageStatus.storageMode === 'hostinger' ? 'Hostinger Private Storage' : 'Local Server Disk'}
                        />
                      </Stack>
                      <Typography variant="h5" fontWeight={800}>
                        {formatBytes(storageStatus.totals.activeBytes)} / {storageStatus.totals.maxStorageGb} GB
                      </Typography>
                      <LinearProgress
                        variant="determinate"
                        value={storageStatus.totals.usagePercent}
                        color={storageStatus.totals.usagePercent > 85 ? 'error' : storageStatus.totals.usagePercent > 65 ? 'warning' : 'primary'}
                        sx={{ my: 1.5, height: 10, borderRadius: 0 }}
                      />
                      <Typography variant="caption" color="text.secondary" display="block">
                        {storageStatus.totals.usagePercent}% of {storageStatus.totals.maxStorageGb} GB cap ·{' '}
                        <strong>{storageStatus.totals.activeStudies}</strong> active study(ies) ·{' '}
                        <strong>{storageStatus.totals.purgedStudies}</strong> purged study(ies) ·{' '}
                        <strong>{storageStatus.totals.expiredDateCount}</strong> expired date bucket(s) ready to purge
                      </Typography>
                      {storageStatus.policy.last_cleanup_at && (
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                          Last cleanup: {formatDateTime(storageStatus.policy.last_cleanup_at)} — {storageStatus.policy.last_cleanup_summary}
                        </Typography>
                      )}
                      <Stack direction="row" spacing={1.2} sx={{ mt: 2 }} flexWrap="wrap" useFlexGap>
                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={<PreviewIcon />}
                          disabled={runningCleanup}
                          onClick={() => handleRunCleanup(true)}
                        >
                          Preview Cleanup (Dry Run)
                        </Button>
                        <Button
                          variant="contained"
                          color="warning"
                          size="small"
                          startIcon={<DeleteSweepIcon />}
                          disabled={runningCleanup}
                          onClick={() => handleRunCleanup(false)}
                        >
                          {runningCleanup ? 'Cleaning...' : `Run ${storageStatus.window.retentionDays}-Day Cleanup Now`}
                        </Button>
                        {storageStatus.storageMode === 'hostinger' && (
                          <Button
                            variant="outlined"
                            color="error"
                            size="small"
                            startIcon={<DeleteSweepIcon />}
                            disabled={cleaningOrphans}
                            onClick={() => handleCleanupOrphans(false)}
                          >
                            {cleaningOrphans ? 'Scanning...' : 'Clean Orphan Folders'}
                          </Button>
                        )}
                      </Stack>
                      {orphanResult && (
                        <Alert severity={orphanResult.deletedFolderCount > 0 ? 'success' : 'info'} sx={{ mt: 1.5 }}>
                          <strong>Incomplete / Orphan Cleanup:</strong>{' '}
                          {orphanResult.deletedFolderCount > 0
                            ? `${orphanResult.dryRun ? 'Would remove' : 'Removed'} ${orphanResult.deletedFolderCount} unfinished folder(s) (${orphanResult.deletedFiles} file(s), ${formatBytes(orphanResult.freedBytes)} freed).`
                            : 'No incomplete or orphaned folders older than 20 minutes were found.'}
                          {orphanResult.skippedRecentFolders > 0
                            ? ` (${orphanResult.skippedRecentFolders} recent active folder(s) protected.)`
                            : ''}
                        </Alert>
                      )}
                      {cleanupResult && (
                        <Alert severity={cleanupResult.dryRun ? 'info' : 'success'} sx={{ mt: 2 }}>
                          {cleanupResult.dryRun ? (
                            <>
                              <strong>Dry Run Preview:</strong> Kept window <strong>{cleanupResult.keptWindow}</strong>.{' '}
                              {cleanupResult.purgedDates?.length > 0
                                ? `Dates to remove: ${cleanupResult.purgedDates.map((d) => d.date).join(', ')} (${cleanupResult.studiesPurged} study(ies), ~${formatBytes(cleanupResult.estimatedFreedBytes)}).`
                                : 'No expired date buckets found.'}
                            </>
                          ) : (
                            cleanupResult.summary
                          )}
                        </Alert>
                      )}
                    </CardContent>
                  </Card>
                </Grid>

                <Grid size={{ xs: 12, md: 6 }}>
                  <Card variant="outlined" sx={{ height: '100%' }}>
                    <CardContent component="form" onSubmit={handleSavePolicy}>
                      <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                        Sliding Window Retention Settings
                      </Typography>
                      <Grid container spacing={2} sx={{ mt: 0.5 }}>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <TextField
                            fullWidth
                            type="number"
                            label="Backup Retention Days"
                            value={policyForm.retention_days}
                            onChange={(e) => setPolicyForm((p) => ({ ...p, retention_days: Number(e.target.value) }))}
                            inputProps={{ min: 1, max: 365 }}
                            helperText="Recommended: 10 days (Day 11 removes Day 1)"
                          />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <TextField
                            fullWidth
                            type="number"
                            label="Max Storage Cap (GB)"
                            value={policyForm.max_storage_gb}
                            onChange={(e) => setPolicyForm((p) => ({ ...p, max_storage_gb: Number(e.target.value) }))}
                            inputProps={{ min: 1, max: 2000 }}
                            helperText="Safety ceiling (default: 45 GB)"
                          />
                        </Grid>
                        <Grid size={{ xs: 12 }}>
                          <FormControlLabel
                            control={
                              <Switch
                                checked={Boolean(policyForm.auto_cleanup_enabled)}
                                onChange={(e) => setPolicyForm((p) => ({ ...p, auto_cleanup_enabled: e.target.checked }))}
                              />
                            }
                            label="Automatically purge oldest date when a new day starts"
                          />
                        </Grid>
                        <Grid size={{ xs: 12 }}>
                          <Button type="submit" variant="contained" startIcon={<SaveIcon />} disabled={savingPolicy}>
                            {savingPolicy ? 'Saving...' : 'Save Retention Policy'}
                          </Button>
                        </Grid>
                      </Grid>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>

              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
                Date-Partitioned Storage Buckets (YYYY-MM-DD)
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Date Folder</TableCell>
                      <TableCell align="right">Active Studies</TableCell>
                      <TableCell align="right">Purged Studies</TableCell>
                      <TableCell align="right">Files / ZIPs</TableCell>
                      <TableCell align="right">Storage Size</TableCell>
                      <TableCell>Window Position</TableCell>
                      <TableCell>Auto-Remove On</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(storageStatus.buckets || []).map((b) => (
                      <TableRow key={b.date} hover>
                        <TableCell><strong>{b.date}</strong></TableCell>
                        <TableCell align="right">{b.activeStudies}</TableCell>
                        <TableCell align="right">{b.purgedStudies}</TableCell>
                        <TableCell align="right">{b.activeFiles} / {b.activeZipCount}</TableCell>
                        <TableCell align="right">{formatBytes(b.effectiveBytes)}</TableCell>
                        <TableCell>
                          {b.status === 'Active' ? `Day ${b.windowDay} of ${storageStatus.window.retentionDays}` : 'Outside Window'}
                        </TableCell>
                        <TableCell>{b.expiresOn}</TableCell>
                        <TableCell><StatusChip status={b.status} /></TableCell>
                      </TableRow>
                    ))}
                    {(!storageStatus.buckets || storageStatus.buckets.length === 0) && (
                      <TableRow>
                        <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                          No date-partitioned CT storage buckets recorded yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(matchStudy)} onClose={() => setMatchStudy(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Match Study to Patient Order</DialogTitle>
        <DialogContent dividers>
          <SearchableSelect
            label="Select Patient & Test Order"
            value={selectedOrderId}
            onChange={(val) => setSelectedOrderId(val)}
            placeholder="Type patient name, ID, or order #..."
            clearable
            options={orders.map((o) => ({
              value: o.id,
              label: `${o.order_id} — ${o.patient_name} (${o.patient_id})`,
              sublabel: o.test_title_snapshot,
            }))}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMatchStudy(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleManualMatch} disabled={!selectedOrderId}>Confirm Match</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}
