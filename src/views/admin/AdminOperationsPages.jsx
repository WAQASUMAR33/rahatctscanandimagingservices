'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  Grid2 as Grid,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import DiscountIcon from '@mui/icons-material/Discount';
import PaidIcon from '@mui/icons-material/Paid';
import PendingIcon from '@mui/icons-material/Pending';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import SearchableSelect from '@/components/SearchableSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import { useDebounce } from '@/hooks/useDebounce';
import { formatCurrency, formatDateTime } from '@/utils/format';

export function AdminFinancialsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    api.get('/dashboard/financials').then((res) => setData(res.data)).catch((err) => setError(err.response?.data?.message || 'Failed to load financials.'));
  }, []);

  const recentTransactions = data?.recentTransactions || [];
  const filteredTransactions = filterPatientRecords(
    recentTransactions,
    { search, dateFrom, dateTo, selects: { payment_status: paymentFilter } },
    { getDateValue: (t) => t.created_at }
  );

  return (
    <Box>
      <PageHeader title="Financial Management" subtitle="Revenue breakdown, authorized discounts, collections, and preserved fee audit" />
      {error && <Alert severity="error">{error}</Alert>}
      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Gross Test Fees" value={formatCurrency(data.totals?.grossFees)} icon={<AccountBalanceWalletIcon />} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Authorized Discounts" value={formatCurrency(data.totals?.totalDiscounts)} icon={<DiscountIcon />} color="warning.main" /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Total Collected" value={formatCurrency(data.totals?.totalPaid)} icon={<PaidIcon />} color="success.main" /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Outstanding Balance" value={formatCurrency(data.totals?.totalDue)} icon={<PendingIcon />} color="error.main" /></Grid>
          </Grid>

          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>Revenue by Diagnostic Test</Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead><TableRow><TableCell>Test ID</TableCell><TableCell>Test Title</TableCell><TableCell align="right">Orders</TableCell><TableCell align="right">Gross Fees</TableCell><TableCell align="right">Discounts</TableCell><TableCell align="right">Net Revenue</TableCell></TableRow></TableHead>
                  <TableBody>
                    {(data.byTest || []).map((row) => (
                      <TableRow key={`${row.test_id_snapshot}-${row.test_title_snapshot}`}>
                        <TableCell>{row.test_id_snapshot}</TableCell>
                        <TableCell>{row.test_title_snapshot}</TableCell>
                        <TableCell align="right">{row.orderCount}</TableCell>
                        <TableCell align="right">{formatCurrency(row.grossAmount)}</TableCell>
                        <TableCell align="right">{formatCurrency(row.discountAmount)}</TableCell>
                        <TableCell align="right"><strong>{formatCurrency(row.netAmount)}</strong></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Recent Billing &amp; Receipt Transactions</Typography>
              <PatientFilterBar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search by Receipt #, Patient Name, Patient ID, or Test..."
                selectFilters={[
                  {
                    key: 'payment_status',
                    label: 'Payment Status',
                    value: paymentFilter,
                    onChange: setPaymentFilter,
                    options: [
                      { value: 'All', label: 'All Payments' },
                      { value: 'Paid', label: 'Paid' },
                      { value: 'Partial', label: 'Partial' },
                      { value: 'Unpaid', label: 'Unpaid' },
                    ],
                  },
                ]}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={setDateFrom}
                onDateToChange={setDateTo}
                totalCount={recentTransactions.length}
                filteredCount={filteredTransactions.length}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead><TableRow><TableCell>Receipt #</TableCell><TableCell>Patient</TableCell><TableCell>Diagnostic Test</TableCell><TableCell align="right">Original Fee</TableCell><TableCell align="right">Discount</TableCell><TableCell align="right">Net / Paid</TableCell><TableCell>Status</TableCell><TableCell>Date</TableCell></TableRow></TableHead>
                  <TableBody>
                    {filteredTransactions.map((t) => (
                      <TableRow key={t.order_id} hover>
                        <TableCell>{t.receipt_number}</TableCell>
                        <TableCell>{t.patient_name} ({t.patient_id})</TableCell>
                        <TableCell>
                          <OrderedTestsList
                            orderedTests={t.ordered_tests}
                            fallbackTitle={t.test_title_snapshot}
                            showFees
                          />
                        </TableCell>
                        <TableCell align="right">{formatCurrency(t.test_fee_snapshot)}</TableCell>
                        <TableCell align="right">{formatCurrency(t.discount_amount)}</TableCell>
                        <TableCell align="right">{formatCurrency(t.net_fee)} / {formatCurrency(t.amount_paid)}</TableCell>
                        <TableCell><StatusChip status={t.payment_status} /></TableCell>
                        <TableCell>{formatDateTime(t.created_at)}</TableCell>
                      </TableRow>
                    ))}
                    {filteredTransactions.length === 0 && (
                      <TableRow><TableCell colSpan={8} align="center" sx={{ py: 4 }}>No matching transactions found.</TableCell></TableRow>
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

export function AdminAnalyticsPage() {
  const [data, setData] = useState(null);
  useEffect(() => { api.get('/dashboard/analytics').then((res) => setData(res.data)); }, []);

  return (
    <Box>
      <PageHeader title="Operational Analytics" subtitle="Scan workflow distribution, test demand, and staff productivity" />
      {data && (
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Card><CardContent>
              <Typography variant="h6" gutterBottom>Order Workflow Breakdown</Typography>
              <Table size="small">
                <TableHead><TableRow><TableCell>Stage</TableCell><TableCell align="right">Orders</TableCell></TableRow></TableHead>
                <TableBody>{(data.statusBreakdown || []).map((r) => <TableRow key={r.scan_status}><TableCell><StatusChip status={r.scan_status} /></TableCell><TableCell align="right"><strong>{r.count}</strong></TableCell></TableRow>)}</TableBody>
              </Table>
            </CardContent></Card>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Card><CardContent>
              <Typography variant="h6" gutterBottom>Top Diagnostic Tests</Typography>
              <Table size="small">
                <TableHead><TableRow><TableCell>Test</TableCell><TableCell align="right">Volume</TableCell><TableCell align="right">Revenue</TableCell></TableRow></TableHead>
                <TableBody>{(data.topTests || []).map((r) => <TableRow key={r.title}><TableCell>{r.title}</TableCell><TableCell align="right">{r.count}</TableCell><TableCell align="right">{formatCurrency(r.revenue)}</TableCell></TableRow>)}</TableBody>
              </Table>
            </CardContent></Card>
          </Grid>
          <Grid size={{ xs: 12 }}>
            <Card><CardContent>
              <Typography variant="h6" gutterBottom>Staff Workload Overview</Typography>
              <Table size="small">
                <TableHead><TableRow><TableCell>User ID</TableCell><TableCell>Staff</TableCell><TableCell>Role</TableCell><TableCell>Status</TableCell><TableCell align="right">Registered</TableCell><TableCell align="right">Scans Assigned</TableCell><TableCell align="right">Finalized Reports</TableCell></TableRow></TableHead>
                <TableBody>
                  {(data.staffWorkload || []).map((s) => (
                    <TableRow key={s.user_id}>
                      <TableCell>{s.user_id}</TableCell><TableCell>{s.full_name}</TableCell>
                      <TableCell><StatusChip status={s.role} /></TableCell><TableCell><StatusChip status={s.status} /></TableCell>
                      <TableCell align="right">{s.registeredCount}</TableCell><TableCell align="right">{s.techAssignedCount}</TableCell><TableCell align="right">{s.finalizedReportsCount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent></Card>
          </Grid>
        </Grid>
      )}
    </Box>
  );
}

export function AdminActivityLogsPage() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [roleFilter, setRoleFilter] = useState('All');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);

  const fetchLogs = useCallback(async () => {
    const res = await api.get('/dashboard/activity-logs', {
      params: { page: page + 1, limit: rowsPerPage, role: roleFilter, search: debouncedSearch.trim() || undefined },
    });
    setLogs(res.data.logs || []);
    setTotal(res.data.pagination?.total || 0);
  }, [page, rowsPerPage, roleFilter, debouncedSearch]);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  return (
    <Box>
      <PageHeader title="System Activity & Security Audit Logs" subtitle="Immutable audit trail of logins, role changes, account status changes, and clinical actions" />
      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
            <TextField size="small" placeholder="Search action, username, module, or entity ID..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} sx={{ flex: 1 }} />
            <SearchableSelect
              label="Role"
              value={roleFilter}
              onChange={(val) => { setRoleFilter(val); setPage(0); }}
              options={[
                { value: 'All', label: 'All Roles' },
                { value: 'Admin', label: 'Admin' },
                { value: 'Receptionist', label: 'Receptionist' },
                { value: 'Technician', label: 'Technician' },
                { value: 'Radiologist', label: 'Radiologist' },
                { value: 'Doctor', label: 'Doctor' },
              ]}
              sx={{ minWidth: { xs: '100%', sm: 180 }, width: { xs: '100%', sm: 180 } }}
            />
          </Stack>
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow><TableCell>Time</TableCell><TableCell>User</TableCell><TableCell>Role</TableCell><TableCell>Module</TableCell><TableCell>Action</TableCell><TableCell>Entity</TableCell></TableRow></TableHead>
              <TableBody>
                {logs.map((l) => (
                  <TableRow key={l.id} hover>
                    <TableCell>{formatDateTime(l.created_at)}</TableCell>
                    <TableCell>{l.username_snapshot || 'Anonymous'}</TableCell>
                    <TableCell>{l.role_snapshot ? <StatusChip status={l.role_snapshot} /> : '—'}</TableCell>
                    <TableCell>{l.module}</TableCell>
                    <TableCell><Typography variant="caption" fontWeight={700}>{l.action}</Typography></TableCell>
                    <TableCell>{l.entity_id || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination component="div" count={total} page={page} onPageChange={(_, p) => setPage(p)} rowsPerPage={rowsPerPage} onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }} />
        </CardContent>
      </Card>
    </Box>
  );
}

export function AdminSettingsPage() {
  const [settings, setSettings] = useState([]);
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  useEffect(() => { api.get('/dashboard/settings').then((res) => setSettings(res.data.settings || [])); }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/dashboard/settings', { settings });
      setSettings(res.data.settings);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Save failed.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <PageHeader title="Administrative Settings" subtitle="Center metadata, discount limits, and Google Drive credentials" />
      <Card>
        <CardContent>
          <Box component="form" onSubmit={handleSave}>
            <Grid container spacing={2.5}>
              {settings.map((s) => (
                <Grid key={s.setting_key} size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    label={`${s.category}: ${s.setting_key}`}
                    value={s.setting_value ?? ''}
                    onChange={(e) => setSettings((prev) => prev.map((x) => (x.setting_key === s.setting_key ? { ...x, setting_value: e.target.value } : x)))}
                    helperText={s.description}
                  />
                </Grid>
              ))}
              <Grid size={{ xs: 12 }}>
                <Button type="submit" variant="contained" startIcon={<SaveIcon />} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Settings'}
                </Button>
              </Grid>
            </Grid>
          </Box>
        </CardContent>
      </Card>
      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function AdminStaffOversightPage({ roleName, title, subtitle }) {
  const [users, setUsers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    Promise.all([api.get('/users', { params: { role: roleName, limit: 50 } }), api.get('/patients/orders')]).then(([uRes, oRes]) => {
      setUsers(uRes.data.users || []);
      setOrders(oRes.data.orders || []);
    });
  }, [roleName]);

  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { scan_status: statusFilter } },
    { getDateValue: (o) => o.created_at }
  );

  return (
    <Box>
      <PageHeader title={title} subtitle={subtitle} />
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>{roleName} Staff Accounts ({users.length})</Typography>
          <Table size="small">
            <TableHead><TableRow><TableCell>User ID</TableCell><TableCell>Full Name</TableCell><TableCell>Username</TableCell><TableCell>Phone</TableCell><TableCell>Status</TableCell><TableCell>Last Login</TableCell></TableRow></TableHead>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>{u.user_id}</TableCell><TableCell>{u.full_name}</TableCell><TableCell>@{u.username}</TableCell><TableCell>{u.phone}</TableCell>
                  <TableCell><StatusChip status={u.status} /></TableCell><TableCell>{formatDateTime(u.last_login)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>Active Workflow Orders ({filteredOrders.length})</Typography>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Order ID, Technician, Radiologist, or test..."
            selectFilters={[
              {
                key: 'scan_status',
                label: 'Scan Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: buildUniqueOptions(orders, 'scan_status', 'All Statuses'),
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
              <TableHead><TableRow><TableCell>Order ID</TableCell><TableCell>Patient</TableCell><TableCell>Test</TableCell><TableCell>Technician</TableCell><TableCell>Radiologist</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredOrders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>{o.order_id}</TableCell>
                    <TableCell>{o.patient_name} ({o.patient_id})</TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={o.ordered_tests}
                        fallbackTitle={o.test_title_snapshot}
                        compact
                      />
                    </TableCell>
                    <TableCell>{o.technician_name || 'Unassigned'}</TableCell>
                    <TableCell>{o.radiologist_name || 'Unassigned'}</TableCell>
                    <TableCell><StatusChip status={o.scan_status} /></TableCell>
                  </TableRow>
                ))}
                {filteredOrders.length === 0 && (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No matching workflow orders.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}
