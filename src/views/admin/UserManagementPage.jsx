'use client';

import React, { useCallback, useEffect, useState } from 'react';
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
  FormControl,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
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
  Tooltip,
  Typography,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import SearchIcon from '@mui/icons-material/Search';
import EditIcon from '@mui/icons-material/Edit';
import VisibilityIcon from '@mui/icons-material/Visibility';
import LockResetIcon from '@mui/icons-material/LockReset';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import ToggleOffIcon from '@mui/icons-material/ToggleOff';
import ToggleOnIcon from '@mui/icons-material/ToggleOn';
import ManageAccountsIcon from '@mui/icons-material/ManageAccounts';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import BlockIcon from '@mui/icons-material/Block';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import ConfirmDialog from '@/components/ConfirmDialog';
import SearchableSelect from '@/components/SearchableSelect';
import { useDebounce } from '@/hooks/useDebounce';
import { formatDateTime } from '@/utils/format';

const ROLE_OPTIONS = [
  { value: 'Admin', label: 'Admin' },
  { value: 'Receptionist', label: 'Receptionist' },
  { value: 'Technician', label: 'Technologist' },
  { value: 'Radiologist', label: 'Radiologist' },
  { value: 'Doctor', label: 'Doctor' },
];
const formatRoleName = (role) => (role === 'Technician' ? 'Technologist' : role || '');
const EMPTY_CREATE_FORM = {
  user_id: '',
  full_name: '',
  username: '',
  email: '',
  phone: '',
  password: '',
  confirm_password: '',
  role: 'Receptionist',
  status: 'Active',
};

export default function UserManagementPage() {
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({});
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(EMPTY_CREATE_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [resetForm, setResetForm] = useState({ new_password: '', confirm_password: '' });
  const [resetError, setResetError] = useState('');

  const [roleTarget, setRoleTarget] = useState(null);
  const [newRoleValue, setNewRoleValue] = useState('Receptionist');
  const [toggleTarget, setToggleTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/users', {
        params: { page: page + 1, limit: rowsPerPage, search: debouncedSearch.trim() || undefined, role: roleFilter, status: statusFilter },
      });
      setUsers(res.data.users || []);
      setStats(res.data.stats || {});
      setTotalCount(res.data.pagination?.total || 0);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [page, rowsPerPage, debouncedSearch, roleFilter, statusFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openCreateDialog = async () => {
    setEditingUser(null);
    setFormError('');
    setForm({ ...EMPTY_CREATE_FORM, user_id: 'Loading...' });
    setFormOpen(true);
    try {
      const res = await api.get('/users/next-id');
      setForm((prev) => ({ ...prev, user_id: res.data.user_id }));
    } catch {
      setForm((prev) => ({ ...prev, user_id: 'Assigned on Save' }));
    }
  };

  const openEditDialog = (u) => {
    setEditingUser(u);
    setFormError('');
    setForm({
      user_id: u.user_id,
      full_name: u.full_name,
      username: u.username,
      email: u.email,
      phone: u.phone,
      password: '',
      confirm_password: '',
      role: u.role,
      status: u.status,
    });
    setFormOpen(true);
  };

  const openUserDetails = async (u) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const res = await api.get(`/users/${u.id}`);
      setDetailData(res.data);
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to load user details.', severity: 'error' });
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!editingUser) {
      if (form.password.length < 6) {
        setFormError('Password must be at least 6 characters.');
        return;
      }
      if (form.password !== form.confirm_password) {
        setFormError('Password and Confirm Password do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      if (editingUser) {
        const res = await api.put(`/users/${editingUser.id}`, {
          full_name: form.full_name,
          username: form.username,
          email: form.email,
          phone: form.phone,
          role: form.role,
          status: form.status,
        });
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      } else {
        const res = await api.post('/users', form);
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      }
      setFormOpen(false);
      fetchUsers();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!toggleTarget) return;
    setActionLoading(true);
    try {
      const nextStatus = toggleTarget.status === 'Active' ? 'Inactive' : 'Active';
      const res = await api.patch(`/users/${toggleTarget.id}/status`, { status: nextStatus });
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setToggleTarget(null);
      fetchUsers();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Status update failed.', severity: 'error' });
      setToggleTarget(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleChangeRole = async () => {
    if (!roleTarget) return;
    setActionLoading(true);
    try {
      const res = await api.patch(`/users/${roleTarget.id}/role`, { role: newRoleValue });
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setRoleTarget(null);
      fetchUsers();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Role update failed.', severity: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetError('');
    if (resetForm.new_password.length < 6) {
      setResetError('New password must be at least 6 characters.');
      return;
    }
    if (resetForm.new_password !== resetForm.confirm_password) {
      setResetError('Passwords do not match.');
      return;
    }
    setActionLoading(true);
    try {
      const res = await api.post(`/users/${resetTarget.id}/reset-password`, resetForm);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setResetTarget(null);
      setResetForm({ new_password: '', confirm_password: '' });
    } catch (err) {
      setResetError(err.response?.data?.message || 'Password reset failed.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="User Management & Role Control"
        subtitle="Admin-only control over application accounts, roles, passwords, status, and user audit activity"
        actions={
          <Button variant="contained" startIcon={<PersonAddIcon />} onClick={openCreateDialog}>
            Add New User
          </Button>
        }
      />

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title="Total Users" value={stats.totalUsers || 0} icon={<ManageAccountsIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title="Active Accounts" value={stats.activeUsers || 0} icon={<VerifiedUserIcon />} color="success.main" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title="Inactive / Blocked" value={stats.inactiveUsers || 0} subtitle="Login blocked automatically" icon={<BlockIcon />} color="error.main" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            title="Role Distribution"
            value={`${stats.adminCount || 0}A / ${stats.receptionistCount || 0}R / ${stats.technicianCount || 0}T / ${stats.radiologistCount || 0}D`}
            subtitle="Admin / Recep / Tech / Rad"
            icon={<AdminPanelSettingsIcon />}
            color="secondary.main"
          />
        </Grid>
      </Grid>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2.5 }} alignItems={{ xs: 'stretch', sm: 'center' }}>
            <TextField
              size="small"
              fullWidth
              placeholder="Search by User ID, Name, Username, Email, or Phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              sx={{ flex: 1 }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
            <SearchableSelect
              label="Filter by Role"
              value={roleFilter}
              onChange={(val) => { setRoleFilter(val); setPage(0); }}
              options={[{ value: 'All', label: 'All Roles' }, ...ROLE_OPTIONS]}
              sx={{ width: { xs: '100%', sm: 175 } }}
            />
            <SearchableSelect
              label="Filter by Status"
              value={statusFilter}
              onChange={(val) => { setStatusFilter(val); setPage(0); }}
              options={[
                { value: 'All', label: 'All Statuses' },
                { value: 'Active', label: 'Active' },
                { value: 'Inactive', label: 'Inactive' },
              ]}
              sx={{ width: { xs: '100%', sm: 165 } }}
            />
          </Stack>

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>User ID</TableCell>
                  <TableCell>Full Name &amp; Username</TableCell>
                  <TableCell>Email &amp; Contact</TableCell>
                  <TableCell>Role</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Last Login</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading &&
                  users.map((u) => (
                    <TableRow key={u.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700} color="primary.main">
                          {u.user_id}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {u.full_name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          @{u.username}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{u.email}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {u.phone}
                        </Typography>
                      </TableCell>
                      <TableCell><StatusChip status={u.role} /></TableCell>
                      <TableCell><StatusChip status={u.status} /></TableCell>
                      <TableCell><Typography variant="caption">{formatDateTime(u.last_login)}</Typography></TableCell>
                      <TableCell align="right">
                        <Tooltip title="View Details & Activity">
                          <IconButton size="small" onClick={() => openUserDetails(u)}><VisibilityIcon fontSize="small" /></IconButton>
                        </Tooltip>
                        <Tooltip title="Edit User">
                          <IconButton size="small" color="primary" onClick={() => openEditDialog(u)}><EditIcon fontSize="small" /></IconButton>
                        </Tooltip>
                        <Tooltip title="Change Role">
                          <IconButton size="small" color="info" onClick={() => { setRoleTarget(u); setNewRoleValue(u.role); }}>
                            <SwapHorizIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Reset Password">
                          <IconButton size="small" color="secondary" onClick={() => { setResetTarget(u); setResetError(''); setResetForm({ new_password: '', confirm_password: '' }); }}>
                            <LockResetIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={u.status === 'Active' ? 'Deactivate User' : 'Activate User'}>
                          <IconButton size="small" color={u.status === 'Active' ? 'warning' : 'success'} onClick={() => setToggleTarget(u)}>
                            {u.status === 'Active' ? <ToggleOffIcon fontSize="small" /> : <ToggleOnIcon fontSize="small" />}
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </TableContainer>

          <TablePagination
            component="div"
            count={totalCount}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
            rowsPerPageOptions={[5, 10, 25, 50]}
          />
        </CardContent>
      </Card>

      <Dialog open={formOpen} onClose={saving ? undefined : () => setFormOpen(false)} maxWidth="sm" fullWidth>
        <Box component="form" onSubmit={handleSaveUser}>
          <DialogTitle>{editingUser ? `Edit User — ${editingUser.user_id}` : 'Create New User'}</DialogTitle>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Grid container spacing={2} sx={{ mt: 0.2 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth label="User ID" value={form.user_id} InputProps={{ readOnly: true }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  required
                  size="medium"
                  label="Account Status"
                  value={form.status}
                  onChange={(val) => setForm({ ...form, status: val })}
                  options={[
                    { value: 'Active', label: 'Active' },
                    { value: 'Inactive', label: 'Inactive' },
                  ]}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField fullWidth required label="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required label="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  required
                  size="medium"
                  label="User Role"
                  value={form.role}
                  onChange={(val) => setForm({ ...form, role: val })}
                  options={ROLE_OPTIONS}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required type="email" label="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required label="Contact Number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Grid>
              {!editingUser && (
                <>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth required type="password" label="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth required type="password" label="Confirm Password" value={form.confirm_password} onChange={(e) => setForm({ ...form, confirm_password: e.target.value })} />
                  </Grid>
                </>
              )}
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>User Details &amp; Activity Audit</DialogTitle>
        <DialogContent dividers>
          {detailLoading || !detailData ? (
            <Typography sx={{ py: 3 }} align="center">Loading...</Typography>
          ) : (
            <>
              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid size={{ xs: 12, sm: 4 }}><Typography variant="caption">User ID</Typography><Typography fontWeight={700}>{detailData.user.user_id}</Typography></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><Typography variant="caption">Full Name</Typography><Typography fontWeight={600}>{detailData.user.full_name}</Typography></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><Stack direction="row" spacing={1}><StatusChip status={detailData.user.role} /><StatusChip status={detailData.user.status} /></Stack></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><Typography variant="caption">Username</Typography><Typography variant="body2">@{detailData.user.username}</Typography></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><Typography variant="caption">Email / Phone</Typography><Typography variant="body2">{detailData.user.email} · {detailData.user.phone}</Typography></Grid>
                <Grid size={{ xs: 12, sm: 4 }}><Typography variant="caption">Last Login</Typography><Typography variant="body2">{formatDateTime(detailData.user.last_login)}</Typography></Grid>
              </Grid>
              <Divider sx={{ my: 2 }} />
              <Typography variant="subtitle1" gutterBottom>Recent User Activity ({detailData.activities?.length || 0})</Typography>
              <TableContainer sx={{ maxHeight: 300 }}>
                <Table size="small" stickyHeader>
                  <TableHead><TableRow><TableCell>Time</TableCell><TableCell>Module</TableCell><TableCell>Action</TableCell><TableCell>Entity</TableCell></TableRow></TableHead>
                  <TableBody>
                    {(detailData.activities || []).map((a) => (
                      <TableRow key={a.id}>
                        <TableCell>{formatDateTime(a.created_at)}</TableCell>
                        <TableCell>{a.module}</TableCell>
                        <TableCell><Typography variant="caption" fontWeight={700}>{a.action}</Typography></TableCell>
                        <TableCell>{a.entity_id || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setDetailOpen(false)}>Close</Button></DialogActions>
      </Dialog>

      <Dialog open={Boolean(roleTarget)} onClose={() => setRoleTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Change User Role — {roleTarget?.full_name}</DialogTitle>
        <DialogContent dividers>
          <SearchableSelect
            label="Assign Role"
            size="medium"
            value={newRoleValue}
            onChange={(val) => setNewRoleValue(val)}
            options={ROLE_OPTIONS}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRoleTarget(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleChangeRole} disabled={actionLoading}>Update Role</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(resetTarget)} onClose={() => setResetTarget(null)} maxWidth="xs" fullWidth>
        <Box component="form" onSubmit={handleResetPassword}>
          <DialogTitle>Reset Password — @{resetTarget?.username}</DialogTitle>
          <DialogContent dividers>
            {resetError && <Alert severity="error" sx={{ mb: 2 }}>{resetError}</Alert>}
            <TextField fullWidth required type="password" label="New Password" value={resetForm.new_password} onChange={(e) => setResetForm({ ...resetForm, new_password: e.target.value })} sx={{ mb: 2 }} />
            <TextField fullWidth required type="password" label="Confirm New Password" value={resetForm.confirm_password} onChange={(e) => setResetForm({ ...resetForm, confirm_password: e.target.value })} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setResetTarget(null)}>Cancel</Button>
            <Button type="submit" variant="contained" color="secondary" disabled={actionLoading}>Reset Password</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        loading={actionLoading}
        title={`${toggleTarget?.status === 'Active' ? 'Deactivate' : 'Activate'} ${toggleTarget?.full_name}?`}
        message={
          toggleTarget?.status === 'Active'
            ? `Deactivating @${toggleTarget?.username} immediately revokes system access and blocks login.`
            : `Activating @${toggleTarget?.username} restores ${formatRoleName(toggleTarget?.role)} access.`
        }
        confirmLabel={toggleTarget?.status === 'Active' ? 'Deactivate Account' : 'Activate Account'}
        confirmColor={toggleTarget?.status === 'Active' ? 'warning' : 'success'}
        onCancel={() => setToggleTarget(null)}
        onConfirm={handleToggleStatus}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}
