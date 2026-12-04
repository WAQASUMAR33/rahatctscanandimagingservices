'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Grid2 as Grid,
  Table,
  TableBody,
  TableCell,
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
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import { formatCurrency, formatDateTime } from '@/utils/format';

export default function AdminDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    api
      .get('/dashboard/summary')
      .then((res) => {
        if (mounted) setData(res.data);
      })
      .catch((err) => {
        if (mounted) setError(err.response?.data?.message || 'Failed to load dashboard metrics.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <Box sx={{ py: 8, textAlign: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <PageHeader
        title="Admin Command Dashboard"
        subtitle="Complete operational oversight for Rahat City Scan Center"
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
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Diagnostic Tests"
                value={`${data.tests?.activeCount || 0} / ${data.tests?.total || 0}`}
                subtitle="Active tests in catalog"
                icon={<BiotechIcon />}
                color="secondary.main"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="System Users"
                value={`${data.users?.activeUsers || 0} / ${data.users?.total || 0}`}
                subtitle={`R:${data.users?.receptionists || 0} T:${data.users?.technicians || 0} Rad:${data.users?.radiologists || 0}`}
                icon={<ManageAccountsIcon />}
                color="info.main"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Net Revenue"
                value={formatCurrency(data.orders?.totalRevenue || 0)}
                subtitle={`Today: ${formatCurrency(data.today?.revenue || 0)}`}
                icon={<AccountBalanceWalletIcon />}
                color="success.main"
              />
            </Grid>
          </Grid>

          <Grid container spacing={2.5} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <RouterIcon color="primary" />
                      <Typography variant="h6">Hitachi CT Machine — DICOM Status</Typography>
                    </Box>
                    <Button size="small" onClick={() => router.push('/admin/dicom')}>
                      Open Config &amp; Test
                    </Button>
                  </Box>

                  {data.dicom ? (
                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          Manufacturer / Model
                        </Typography>
                        <Typography variant="body2" fontWeight={600}>
                          {data.dicom.machine_manufacturer} — {data.dicom.machine_model}
                        </Typography>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          Transfer Mode
                        </Typography>
                        <Box sx={{ mt: 0.4 }}>
                          <StatusChip status={data.dicom.dicom_transfer_status} />
                        </Box>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          Connection Status
                        </Typography>
                        <Box sx={{ mt: 0.4 }}>
                          <StatusChip status={data.dicom.connection_status} />
                        </Box>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          Last Study Reception
                        </Typography>
                        <Typography variant="body2">
                          {formatDateTime(data.dicom.last_successful_study_reception)}
                        </Typography>
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <Typography variant="caption" color="text.secondary">
                          DICOM Studies: <strong>{data.studies?.total || 0}</strong> total ·{' '}
                          <strong>{data.studies?.unmatchedCount || 0}</strong> unmatched ·{' '}
                          <strong>{data.studies?.verifiedCount || 0}</strong> verified ·{' '}
                          <strong>{data.archives || 0}</strong> ZIP archives
                        </Typography>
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
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <DescriptionIcon color="secondary" />
                      <Typography variant="h6">Imaging &amp; Reporting Pipeline</Typography>
                    </Box>
                    <Button size="small" onClick={() => router.push('/admin/analytics')}>
                      Analytics
                    </Button>
                  </Box>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <Typography variant="caption" color="text.secondary">
                        Pending Scans
                      </Typography>
                      <Typography variant="h5">{data.orders?.pendingScans || 0}</Typography>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <Typography variant="caption" color="text.secondary">
                        Ready for Reporting
                      </Typography>
                      <Typography variant="h5">{data.orders?.readyForReporting || 0}</Typography>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <Typography variant="caption" color="text.secondary">
                        Draft Reports
                      </Typography>
                      <Typography variant="h5">{data.reports?.draftCount || 0}</Typography>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <Typography variant="caption" color="text.secondary">
                        Ready Reports
                      </Typography>
                      <Typography variant="h5">{data.orders?.readyReports || 0}</Typography>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <Typography variant="caption" color="text.secondary">
                        Collected
                      </Typography>
                      <Typography variant="h5">{data.orders?.collectedReports || 0}</Typography>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <Typography variant="caption" color="text.secondary">
                        Drive Uploads
                      </Typography>
                      <Typography variant="h5">{data.uploads?.completed || 0}</Typography>
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                <Typography variant="h6">Recent System Audit Activity</Typography>
                <Button size="small" onClick={() => router.push('/admin/activity-logs')}>
                  View All Logs
                </Button>
              </Box>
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
                      <TableCell>{log.username_snapshot || 'System'}</TableCell>
                      <TableCell>{log.role_snapshot ? <StatusChip status={log.role_snapshot} /> : '—'}</TableCell>
                      <TableCell>{log.module}</TableCell>
                      <TableCell>
                        <Typography variant="caption" fontWeight={600}>
                          {log.action}
                        </Typography>
                      </TableCell>
                      <TableCell>{log.entity_id || '—'}</TableCell>
                    </TableRow>
                  ))}
                  {(!data.recentActivity || data.recentActivity.length === 0) && (
                    <TableRow>
                      <TableCell colSpan={6} align="center">
                        No audit events recorded yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </Box>
  );
}
