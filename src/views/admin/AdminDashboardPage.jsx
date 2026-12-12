'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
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
import PeopleIcon from '@mui/icons-material/People';
import BiotechIcon from '@mui/icons-material/Biotech';
import ManageAccountsIcon from '@mui/icons-material/ManageAccounts';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import RouterIcon from '@mui/icons-material/Router';
import DescriptionIcon from '@mui/icons-material/Description';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import EditIcon from '@mui/icons-material/Edit';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import OrderedTestsList from '@/components/OrderedTestsList';
import DeletePatientDialog from '@/components/DeletePatientDialog';
import AdminEditPatientDialog from '@/components/AdminEditPatientDialog';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import { useBranding } from '@/context/BrandingContext';
import { formatCurrency, formatDateTime } from '@/utils/format';

export default function AdminDashboardPage() {
  const router = useRouter();
  const { branding } = useBranding();
  const [data, setData] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [patientSearch, setPatientSearch] = useState('');
  const [patientStatus, setPatientStatus] = useState('All');
  const [patientDateFrom, setPatientDateFrom] = useState('');
  const [patientDateTo, setPatientDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingPatient, setDeletingPatient] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const loadDashboard = useCallback(async () => {
    try {
      const [sumRes, ordRes] = await Promise.all([api.get('/dashboard/summary'), api.get('/patients/orders')]);
      setData(sumRes.data);
      setRecentOrders(ordRes.data.orders || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleDeletePatient = async (patientDbId) => {
    setDeletingPatient(true);
    try {
      const res = await api.delete(`/patients/${patientDbId}`);
      setSnackbar({ open: true, message: res.data.message || 'Patient record deleted.', severity: 'success' });
      setDeleteTarget(null);
      loadDashboard();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to delete patient record.', severity: 'error' });
    } finally {
      setDeletingPatient(false);
    }
  };

  const filteredOrders = filterPatientRecords(
    recentOrders,
    { search: patientSearch, dateFrom: patientDateFrom, dateTo: patientDateTo, selects: { scan_status: patientStatus } },
    { getDateValue: (o) => o.created_at }
  );

  if (loading) {
    return (
      <Box sx={{ py: 8, textAlign: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  const pipelineTiles = [
    { label: 'Ready for Reporting', value: data?.orders?.readyForReporting || 0, color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd', path: '/admin/reports' },
    { label: 'Draft Reports', value: data?.reports?.draftCount || 0, color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe', path: '/admin/reports' },
    { label: 'Ready Reports', value: data?.orders?.readyReports || 0, color: '#0f766e', bg: '#f0fdfa', border: '#99f6e4', path: '/admin/reports' },
    { label: 'Collected', value: data?.orders?.collectedReports || 0, color: '#15803d', bg: '#ecfdf5', border: '#bbf7d0', path: '/admin/patients' },
  ];

  return (
    <Box>
      <PageHeader
        title="Admin Command Dashboard"
        subtitle={`Complete operational oversight for ${branding?.hospital_name || 'Rahat CT Scan & Imaging Services'}`}
        actions={
          <>
            <Button variant="outlined" onClick={() => router.push('/admin/tests')}>
              Manage Tests
            </Button>
            <Button variant="outlined" onClick={() => router.push('/admin/users')}>
              Manage Users
            </Button>
            <Button variant="contained" onClick={() => router.push('/admin/dicom')}>
              Hitachi CT DICOM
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
          <Grid container spacing={2.5} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Total Patients"
                value={data.patients || 0}
                subtitle={`Today's orders: ${data.today?.total || 0}`}
                icon={<PeopleIcon />}
                onClick={() => router.push('/admin/patients')}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Diagnostic Tests"
                value={`${data.tests?.activeCount || 0} / ${data.tests?.total || 0}`}
                subtitle="Active tests in catalog"
                icon={<BiotechIcon />}
                color="secondary.main"
                onClick={() => router.push('/admin/tests')}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="System Users"
                value={`${data.users?.activeUsers || 0} / ${data.users?.total || 0}`}
                subtitle={`R:${data.users?.receptionists || 0} T:${data.users?.technicians || 0} Rad:${data.users?.radiologists || 0}`}
                icon={<ManageAccountsIcon />}
                color="info.main"
                onClick={() => router.push('/admin/users')}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Net Revenue"
                value={formatCurrency(data.orders?.totalRevenue || 0)}
                subtitle={`Today: ${formatCurrency(data.today?.revenue || 0)}`}
                icon={<AccountBalanceWalletIcon />}
                color="success.main"
                onClick={() => router.push('/admin/financials')}
              />
            </Grid>
          </Grid>

          <Grid container spacing={2.5} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.6 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2.2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
                      <Box
                        sx={{
                          p: 0.9,
                          borderRadius: 0,
                          bgcolor: 'rgba(11, 85, 116, 0.1)',
                          color: 'primary.main',
                          display: 'flex',
                        }}
                      >
                        <RouterIcon fontSize="small" />
                      </Box>
                      <Typography variant="h6">Hitachi CT Machine — DICOM Status</Typography>
                    </Box>
                    <Button size="small" endIcon={<ArrowForwardIcon />} onClick={() => router.push('/admin/dicom')}>
                      Open Config
                    </Button>
                  </Box>

                  {data.dicom ? (
                    <Grid container spacing={1.8}>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={600}>
                          Manufacturer / Model
                        </Typography>
                        <Typography variant="body2" fontWeight={700} sx={{ mt: 0.3 }}>
                          {data.dicom.machine_manufacturer} — {data.dicom.machine_model}
                        </Typography>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={600}>
                          Transfer Mode
                        </Typography>
                        <Box sx={{ mt: 0.4 }}>
                          <StatusChip status={data.dicom.dicom_transfer_status} />
                        </Box>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={600}>
                          Connection Status
                        </Typography>
                        <Box sx={{ mt: 0.4 }}>
                          <StatusChip status={data.dicom.connection_status} />
                        </Box>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={600}>
                          Last Study Reception
                        </Typography>
                        <Typography variant="body2" fontWeight={500} sx={{ mt: 0.3 }}>
                          {formatDateTime(data.dicom.last_successful_study_reception)}
                        </Typography>
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <Box
                          sx={{
                            mt: 0.5,
                            p: 1.4,
                            borderRadius: 0,
                            bgcolor: '#f8fafc',
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            DICOM Studies: <strong>{data.studies?.total || 0}</strong> total ·{' '}
                            <strong>{data.studies?.unmatchedCount || 0}</strong> unmatched ·{' '}
                            <strong>{data.studies?.verifiedCount || 0}</strong> verified
                          </Typography>
                        </Box>
                      </Grid>
                    </Grid>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      No DICOM configuration found.
                    </Typography>
                  )}
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.6 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2.2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
                      <Box
                        sx={{
                          p: 0.9,
                          borderRadius: 0,
                          bgcolor: 'rgba(13, 148, 136, 0.1)',
                          color: 'secondary.main',
                          display: 'flex',
                        }}
                      >
                        <DescriptionIcon fontSize="small" />
                      </Box>
                      <Typography variant="h6">Imaging &amp; Reporting Pipeline</Typography>
                    </Box>
                    <Button size="small" endIcon={<ArrowForwardIcon />} onClick={() => router.push('/admin/analytics')}>
                      Analytics
                    </Button>
                  </Box>
                  <Grid container spacing={1.5}>
                    {pipelineTiles.map((tile) => (
                      <Grid key={tile.label} size={{ xs: 6 }}>
                        <Box
                          role="button"
                          tabIndex={0}
                          onClick={() => router.push(tile.path)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') router.push(tile.path); }}
                          sx={{
                            p: 1.5,
                            borderRadius: 0,
                            bgcolor: tile.bg,
                            border: `1px solid ${tile.border}`,
                            cursor: 'pointer',
                            transition: 'transform 160ms ease, box-shadow 160ms ease',
                            '&:hover': {
                              transform: 'translateY(-2px)',
                              boxShadow: '0 6px 14px rgba(15, 23, 42, 0.08)',
                            },
                          }}
                        >
                          <Typography variant="caption" sx={{ color: tile.color, fontWeight: 700, display: 'block', lineHeight: 1.2 }}>
                            {tile.label}
                          </Typography>
                          <Typography variant="h5" sx={{ mt: 0.6, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                            {tile.value}
                          </Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          <Card sx={{ mb: 3 }}>
            <CardContent sx={{ p: 2.6 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.8 }}>
                <Typography variant="h6">Recent Patients &amp; Orders</Typography>
                <Button size="small" endIcon={<ArrowForwardIcon />} onClick={() => router.push('/admin/patients')}>
                  Full Patient List
                </Button>
              </Box>
              <PatientFilterBar
                search={patientSearch}
                onSearchChange={setPatientSearch}
                searchPlaceholder="Filter patients by name, Patient ID, Order ID, Receipt #, or test..."
                selectFilters={[
                  {
                    key: 'scan_status',
                    label: 'Status',
                    value: patientStatus,
                    onChange: setPatientStatus,
                    options: buildUniqueOptions(recentOrders, 'scan_status', 'All Statuses'),
                  },
                ]}
                dateFrom={patientDateFrom}
                dateTo={patientDateTo}
                onDateFromChange={setPatientDateFrom}
                onDateToChange={setPatientDateTo}
                totalCount={recentOrders.length}
                filteredCount={filteredOrders.length}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Patient &amp; Order</TableCell>
                      <TableCell>Diagnostic Tests</TableCell>
                      <TableCell>Radiologist</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Net / Paid</TableCell>
                      <TableCell>Registered</TableCell>
                      <TableCell align="right">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredOrders.slice(0, 15).map((o) => (
                      <TableRow key={o.id} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{o.patient_name} ({o.patient_id})</Typography>
                          <Typography variant="caption" color="text.secondary">{o.order_id} · {o.receipt_number || '—'}</Typography>
                        </TableCell>
                        <TableCell>
                          <OrderedTestsList
                            orderedTests={o.ordered_tests}
                            fallbackTitle={o.test_title_snapshot}
                            fallbackIds={o.test_id_snapshot}
                            compact
                          />
                        </TableCell>
                        <TableCell>{o.radiologist_name || 'Unassigned'}</TableCell>
                        <TableCell><StatusChip status={o.scan_status} /></TableCell>
                        <TableCell align="right">
                          {formatCurrency(o.net_fee)} / {formatCurrency(o.amount_paid)}
                        </TableCell>
                        <TableCell>{formatDateTime(o.created_at)}</TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.8} justifyContent="flex-end">
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<EditIcon />}
                              onClick={() =>
                                setEditTarget({
                                  patientDbId: o.patient_db_id,
                                  initialOrderId: o.id,
                                })
                              }
                            >
                              Edit
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              startIcon={<DeleteOutlineIcon />}
                              onClick={() =>
                                setDeleteTarget({
                                  dbId: o.patient_db_id,
                                  patient_id: o.patient_id,
                                  full_name: o.patient_name,
                                  phone: o.phone,
                                  order_id: o.order_id,
                                })
                              }
                            >
                              Delete
                            </Button>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                    {filteredOrders.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                          No patients match the selected filters.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>

          <Card>
            <CardContent sx={{ p: 2.6 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.8 }}>
                <Typography variant="h6">Recent System Audit Activity</Typography>
                <Button size="small" endIcon={<ArrowForwardIcon />} onClick={() => router.push('/admin/activity-logs')}>
                  View All Logs
                </Button>
              </Box>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Time</TableCell>
                      <TableCell>User</TableCell>
                      <TableCell>Role</TableCell>
                      <TableCell>Module</TableCell>
                      <TableCell>Action</TableCell>
                      <TableCell>Entity</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(data.recentActivity || []).map((log) => (
                      <TableRow key={log.id} hover>
                        <TableCell>{formatDateTime(log.created_at)}</TableCell>
                        <TableCell><strong>{log.username_snapshot || 'System'}</strong></TableCell>
                        <TableCell>{log.role_snapshot ? <StatusChip status={log.role_snapshot} /> : '—'}</TableCell>
                        <TableCell>{log.module}</TableCell>
                        <TableCell>
                          <Typography variant="caption" fontWeight={700} color="primary.dark">
                            {log.action}
                          </Typography>
                        </TableCell>
                        <TableCell>{log.entity_id || '—'}</TableCell>
                      </TableRow>
                    ))}
                    {(!data.recentActivity || data.recentActivity.length === 0) && (
                      <TableRow>
                        <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                          No audit events recorded yet.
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
      <AdminEditPatientDialog
        open={Boolean(editTarget)}
        patientDbId={editTarget?.patientDbId}
        initialOrderId={editTarget?.initialOrderId}
        onClose={() => setEditTarget(null)}
        onSaved={(msg) => {
          setSnackbar({ open: true, message: msg, severity: 'success' });
          loadDashboard();
        }}
      />

      <DeletePatientDialog
        patient={deleteTarget}
        deleting={deletingPatient}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeletePatient}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}
