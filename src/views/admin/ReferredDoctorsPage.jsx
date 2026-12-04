'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  Snackbar,
  Stack,
  Switch,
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
import ToggleOffIcon from '@mui/icons-material/ToggleOff';
import ToggleOnIcon from '@mui/icons-material/ToggleOn';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import ConfirmDialog from '@/components/ConfirmDialog';
import SearchableSelect from '@/components/SearchableSelect';
import { useDebounce } from '@/hooks/useDebounce';
import { formatDateTime } from '@/utils/format';

const EMPTY_FORM = {
  doctor_id: '',
  full_name: '',
  specialization: '',
  qualification: '',
  clinic_or_hospital: '',
  phone: '',
  email: '',
  address: '',
  status: 'Active',
  notes: '',
  create_portal_account: true,
  portal_username: '',
  portal_password: '',
  user_db_id: '',
};

export default function ReferredDoctorsPage() {
  const [doctors, setDoctors] = useState([]);
  const [unlinkedUsers, setUnlinkedUsers] = useState([]);
  const [stats, setStats] = useState({ totalDoctors: 0, activeDoctors: 0, withPortalAccess: 0 });
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const fetchDoctors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/doctors', {
        params: {
          page: page + 1,
          limit: rowsPerPage,
          search: debouncedSearch.trim() || undefined,
          status: statusFilter,
        },
      });
      setDoctors(res.data.doctors || []);
      setStats(res.data.stats || { totalDoctors: 0, activeDoctors: 0, withPortalAccess: 0 });
      setUnlinkedUsers(res.data.unlinkedDoctorUsers || []);
      setTotalCount(res.data.pagination?.total || 0);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load referred doctors.');
    } finally {
      setLoading(false);
    }
  }, [page, rowsPerPage, debouncedSearch, statusFilter]);

  useEffect(() => {
    fetchDoctors();
  }, [fetchDoctors]);

  const openAddDialog = async () => {
    setEditingDoctor(null);
    setFormError('');
    setForm({ ...EMPTY_FORM, doctor_id: 'Loading...' });
    setDialogOpen(true);
    try {
      const res = await api.get('/doctors/next-id');
      setForm((prev) => ({ ...prev, doctor_id: res.data.doctor_id }));
    } catch {
      setForm((prev) => ({ ...prev, doctor_id: 'Assigned on Save' }));
    }
  };

  const openEditDialog = (d) => {
    setEditingDoctor(d);
    setFormError('');
    setForm({
      doctor_id: d.doctor_id,
      full_name: d.full_name,
      specialization: d.specialization || '',
      qualification: d.qualification || '',
      clinic_or_hospital: d.clinic_or_hospital || '',
      phone: d.phone || '',
      email: d.email || '',
      address: d.address || '',
      status: d.status,
      notes: d.notes || '',
      create_portal_account: false,
      portal_username: '',
      portal_password: '',
      user_db_id: d.user_db_id || '',
    });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.full_name.trim() || !form.phone.trim()) {
      setFormError('Doctor Full Name and Phone Number are required.');
      return;
    }

    if (form.create_portal_account && !editingDoctor?.user_db_id) {
      if (!form.portal_username.trim() || form.portal_password.length < 6) {
        setFormError('Portal Username and Password (min 6 characters) are required when creating portal access.');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        user_db_id: form.create_portal_account ? null : form.user_db_id || null,
      };
      if (editingDoctor) {
        const res = await api.put(`/doctors/${editingDoctor.id}`, payload);
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      } else {
        const res = await api.post('/doctors', payload);
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      }
      setDialogOpen(false);
      fetchDoctors();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save referred doctor.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!toggleTarget) return;
    setActionLoading(true);
    try {
      const nextStatus = toggleTarget.status === 'Active' ? 'Inactive' : 'Active';
      const res = await api.patch(`/doctors/${toggleTarget.id}/status`, { status: nextStatus });
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setToggleTarget(null);
      fetchDoctors();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to update status.', severity: 'error' });
      setToggleTarget(null);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Referred Doctor Management"
        subtitle="Manage referring physicians, clinic affiliations, and Doctor Portal accounts for viewing patient DICOM images & test reports"
        actions={
          <Button variant="contained" startIcon={<PersonAddIcon />} onClick={openAddDialog}>
            Add Referred Doctor
          </Button>
        }
      />

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard title="Total Referred Doctors" value={stats.totalDoctors || 0} icon={<LocalHospitalIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            title="Active Doctors"
            value={stats.activeDoctors || 0}
            subtitle="Selectable at patient registration"
            icon={<CheckCircleIcon />}
            color="success.main"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            title="Portal Accounts Linked"
            value={stats.withPortalAccess || 0}
            subtitle="Can view their patients' DICOM & reports"
            icon={<VpnKeyIcon />}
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
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{ mb: 2.5 }}
            alignItems={{ xs: 'stretch', sm: 'center' }}
          >
            <TextField
              size="small"
              fullWidth
              placeholder="Search by Doctor ID, Name, Specialization, Clinic, Phone, or Email..."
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
              label="Filter Status"
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(0);
              }}
              options={[
                { value: 'All', label: 'All Statuses' },
                { value: 'Active', label: 'Active Only' },
                { value: 'Inactive', label: 'Inactive Only' },
              ]}
              sx={{ width: { xs: '100%', sm: 185 } }}
            />
          </Stack>

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Doctor ID</TableCell>
                  <TableCell>Doctor Name &amp; Qualification</TableCell>
                  <TableCell>Specialization &amp; Clinic</TableCell>
                  <TableCell>Contact</TableCell>
                  <TableCell>Doctor Portal Account</TableCell>
                  <TableCell align="right">Referrals / Reports</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading &&
                  doctors.map((d) => (
                    <TableRow key={d.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700} color="primary.main">
                          {d.doctor_id}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {d.full_name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {d.qualification || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{d.specialization || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {d.clinic_or_hospital || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{d.phone}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {d.email || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        {d.portal_username ? (
                          <Box>
                            <Chip size="small" color="warning" variant="outlined" label={`@${d.portal_username}`} />
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3 }}>
                              Last login: {formatDateTime(d.portal_last_login)}
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            Not Linked
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>
                          {d.referred_patients_count || 0} patients
                        </Typography>
                        <Typography variant="caption" color="success.main">
                          {d.ready_reports_count || 0} reports ready
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <StatusChip status={d.status} />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Edit Referred Doctor">
                          <IconButton size="small" color="primary" onClick={() => openEditDialog(d)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={d.status === 'Active' ? 'Deactivate Doctor' : 'Activate Doctor'}>
                          <IconButton
                            size="small"
                            color={d.status === 'Active' ? 'warning' : 'success'}
                            onClick={() => setToggleTarget(d)}
                          >
                            {d.status === 'Active' ? (
                              <ToggleOffIcon fontSize="small" />
                            ) : (
                              <ToggleOnIcon fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}

                {!loading && doctors.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                      No referred doctors found. Click &quot;Add Referred Doctor&quot; to register one.
                    </TableCell>
                  </TableRow>
                )}

                {loading && (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                      Loading referred doctors...
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>

          <TablePagination
            component="div"
            count={totalCount}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[5, 10, 25, 50]}
          />
        </CardContent>
      </Card>

      {/* Add / Edit Referred Doctor Dialog */}
      <Dialog open={dialogOpen} onClose={saving ? undefined : () => setDialogOpen(false)} maxWidth="md" fullWidth>
        <Box component="form" onSubmit={handleSave}>
          <DialogTitle>
            {editingDoctor ? `Edit Referred Doctor — ${editingDoctor.doctor_id}` : 'Add New Referred Doctor'}
          </DialogTitle>
          <DialogContent dividers>
            {formError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {formError}
              </Alert>
            )}

            <Grid container spacing={2} sx={{ mt: 0.2 }}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth size="small" label="Doctor ID" value={form.doctor_id} InputProps={{ readOnly: true }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <SearchableSelect
                  required
                  label="Status"
                  value={form.status}
                  onChange={(val) => setForm({ ...form, status: val })}
                  options={[
                    { value: 'Active', label: 'Active' },
                    { value: 'Inactive', label: 'Inactive' },
                  ]}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  required
                  size="small"
                  label="Phone Number"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  required
                  size="small"
                  label="Doctor Full Name"
                  placeholder="e.g., Dr. Kamran Ali"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Specialization"
                  placeholder="e.g., Neurology, Pulmonology, Orthopedics"
                  value={form.specialization}
                  onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Qualification"
                  placeholder="e.g., MBBS, FCPS"
                  value={form.qualification}
                  onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Clinic / Hospital Name"
                  placeholder="e.g., City Specialist Clinic"
                  value={form.clinic_or_hospital}
                  onChange={(e) => setForm({ ...form, clinic_or_hospital: e.target.value })}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  type="email"
                  label="Email Address"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Clinic Address"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <Divider sx={{ my: 1 }} />
                <Typography variant="subtitle2" color="primary.dark" gutterBottom>
                  Doctor Portal Login Access (View Referred Patients&apos; DICOM Images &amp; Test Reports)
                </Typography>
              </Grid>

              {editingDoctor?.portal_username ? (
                <Grid size={{ xs: 12 }}>
                  <Alert severity="success">
                    Linked to Doctor Portal account <strong>@{editingDoctor.portal_username}</strong> (ID:{' '}
                    {editingDoctor.portal_user_id}). Manage password resets from User Management.
                  </Alert>
                </Grid>
              ) : (
                <>
                  <Grid size={{ xs: 12 }}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={form.create_portal_account}
                          onChange={(e) => setForm({ ...form, create_portal_account: e.target.checked })}
                        />
                      }
                      label="Create a new Doctor Portal login account automatically"
                    />
                  </Grid>

                  {form.create_portal_account ? (
                    <>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          required
                          size="small"
                          label="Doctor Portal Username"
                          placeholder="e.g., dr.kamran"
                          value={form.portal_username}
                          onChange={(e) => setForm({ ...form, portal_username: e.target.value })}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          required
                          size="small"
                          type="password"
                          label="Portal Password (min 6 chars)"
                          value={form.portal_password}
                          onChange={(e) => setForm({ ...form, portal_password: e.target.value })}
                        />
                      </Grid>
                    </>
                  ) : (
                    <Grid size={{ xs: 12 }}>
                      <SearchableSelect
                        clearable
                        label="Or Link Existing Unassigned Doctor User (Optional)"
                        placeholder="Select an existing Doctor account..."
                        value={form.user_db_id}
                        onChange={(val) => setForm({ ...form, user_db_id: val })}
                        options={[
                          { value: '', label: 'No Portal Account Linked' },
                          ...unlinkedUsers.map((u) => ({
                            value: u.id,
                            label: `${u.full_name} (@${u.username})`,
                            sublabel: `${u.user_id} · ${u.email}`,
                          })),
                        ]}
                      />
                    </Grid>
                  )}
                </>
              )}

              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  size="small"
                  multiline
                  rows={2}
                  label="Notes (Optional)"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving...' : editingDoctor ? 'Save Changes' : 'Save Referred Doctor'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        loading={actionLoading}
        title={`${toggleTarget?.status === 'Active' ? 'Deactivate' : 'Activate'} ${toggleTarget?.full_name}?`}
        message={
          toggleTarget?.status === 'Active'
            ? `Deactivating ${toggleTarget?.full_name} removes them from new patient referrals and pauses their linked Doctor Portal login.`
            : `Activating ${toggleTarget?.full_name} restores referral selection and linked Doctor Portal login.`
        }
        confirmLabel={toggleTarget?.status === 'Active' ? 'Deactivate' : 'Activate'}
        confirmColor={toggleTarget?.status === 'Active' ? 'warning' : 'success'}
        onCancel={() => setToggleTarget(null)}
        onConfirm={handleToggleStatus}
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4500}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} variant="filled" onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
