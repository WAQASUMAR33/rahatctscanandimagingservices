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
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import EditIcon from '@mui/icons-material/Edit';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ToggleOffIcon from '@mui/icons-material/ToggleOff';
import ToggleOnIcon from '@mui/icons-material/ToggleOn';
import BiotechIcon from '@mui/icons-material/Biotech';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PauseCircleOutlineIcon from '@mui/icons-material/PauseCircleOutline';
import PaymentsIcon from '@mui/icons-material/Payments';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import ConfirmDialog from '@/components/ConfirmDialog';
import SearchableSelect from '@/components/SearchableSelect';
import { useDebounce } from '@/hooks/useDebounce';
import { formatCurrency, formatDateTime } from '@/utils/format';

const EMPTY_FORM = { test_id: '', title: '', fee: '', description: '', status: 'Active' };

export default function TestManagementPage() {
  const [tests, setTests] = useState([]);
  const [stats, setStats] = useState({ totalTests: 0, activeTests: 0, inactiveTests: 0, averageFee: 0 });
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTest, setEditingTest] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmState, setConfirmState] = useState({ open: false, type: '', test: null });
  const [actionLoading, setActionLoading] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const fetchTests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/tests', {
        params: {
          page: page + 1,
          limit: rowsPerPage,
          search: debouncedSearch.trim() || undefined,
          status: statusFilter,
          sortBy,
          sortOrder,
        },
      });
      setTests(res.data.tests || []);
      setStats(res.data.stats || { totalTests: 0, activeTests: 0, inactiveTests: 0, averageFee: 0 });
      setTotalCount(res.data.pagination?.total || 0);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load diagnostic tests.');
    } finally {
      setLoading(false);
    }
  }, [page, rowsPerPage, debouncedSearch, statusFilter, sortBy, sortOrder]);

  useEffect(() => {
    fetchTests();
  }, [fetchTests]);

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortOrder('asc');
    }
    setPage(0);
  };

  const openAddDialog = async () => {
    setEditingTest(null);
    setFormError('');
    setForm({ ...EMPTY_FORM, test_id: 'Loading...' });
    setDialogOpen(true);
    try {
      const res = await api.get('/tests/next-id');
      setForm((prev) => ({ ...prev, test_id: res.data.test_id }));
    } catch {
      setForm((prev) => ({ ...prev, test_id: 'Assigned on Save' }));
    }
  };

  const openEditDialog = (test) => {
    setEditingTest(test);
    setFormError('');
    setForm({
      test_id: test.test_id,
      title: test.title,
      fee: String(test.fee),
      description: test.description || '',
      status: test.status,
    });
    setDialogOpen(true);
  };

  const handleSaveTest = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.title.trim()) {
      setFormError('Test Title is required.');
      return;
    }
    const feeNum = Number(form.fee);
    if (form.fee === '' || Number.isNaN(feeNum) || feeNum < 0) {
      setFormError('Please enter a valid non-negative numeric Test Fee.');
      return;
    }

    setSaving(true);
    try {
      if (editingTest) {
        const res = await api.put(`/tests/${editingTest.id}`, {
          title: form.title.trim(),
          fee: feeNum,
          description: form.description.trim(),
          status: form.status,
        });
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      } else {
        const res = await api.post('/tests', {
          title: form.title.trim(),
          fee: feeNum,
          description: form.description.trim(),
          status: form.status,
        });
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      }
      setDialogOpen(false);
      fetchTests();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save diagnostic test.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    const { type, test } = confirmState;
    if (!test) return;
    setActionLoading(true);
    try {
      if (type === 'toggle') {
        const nextStatus = test.status === 'Active' ? 'Inactive' : 'Active';
        const res = await api.patch(`/tests/${test.id}/status`, { status: nextStatus });
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      } else if (type === 'delete') {
        const res = await api.delete(`/tests/${test.id}`);
        setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      }
      setConfirmState({ open: false, type: '', test: null });
      fetchTests();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Action failed.', severity: 'error' });
      setConfirmState({ open: false, type: '', test: null });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Test Management"
        subtitle="Manage all diagnostic CT tests, standard fees, and registration availability"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAddDialog}>
            Add New Test
          </Button>
        }
      />

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title="Total Tests" value={stats.totalTests || 0} icon={<BiotechIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title="Active Tests" value={stats.activeTests || 0} subtitle="Selectable at Reception" icon={<CheckCircleIcon />} color="success.main" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title="Inactive Tests" value={stats.inactiveTests || 0} subtitle="Hidden from new registrations" icon={<PauseCircleOutlineIcon />} color="warning.main" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title="Avg Active Fee" value={formatCurrency(stats.averageFee || 0)} icon={<PaymentsIcon />} color="secondary.main" />
        </Grid>
      </Grid>

      <Alert severity="info" sx={{ mb: 2.5 }}>
        <strong>Business Rules Enforced:</strong> Inactive tests are automatically excluded from Reception patient
        registration. Editing a test&apos;s fee updates future registrations only — existing patient receipts preserve
        their original test details and fees.
      </Alert>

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
              placeholder="Search by Test ID or Test Title..."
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
              sx={{ width: { xs: '100%', sm: 175 } }}
            />

            <SearchableSelect
              label="Sort By"
              value={`${sortBy}:${sortOrder}`}
              onChange={(val) => {
                const [col, ord] = String(val).split(':');
                setSortBy(col);
                setSortOrder(ord);
                setPage(0);
              }}
              options={[
                { value: 'created_at:desc', label: 'Newest First' },
                { value: 'title:asc', label: 'Test Name (A–Z)' },
                { value: 'title:desc', label: 'Test Name (Z–A)' },
                { value: 'fee:asc', label: 'Fee (Low to High)' },
                { value: 'fee:desc', label: 'Fee (High to Low)' },
              ]}
              sx={{ width: { xs: '100%', sm: 200 } }}
            />
          </Stack>

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Test ID</TableCell>
                  <TableCell>
                    <TableSortLabel active={sortBy === 'title'} direction={sortBy === 'title' ? sortOrder : 'asc'} onClick={() => handleSort('title')}>
                      Test Title
                    </TableSortLabel>
                  </TableCell>
                  <TableCell align="right">
                    <TableSortLabel active={sortBy === 'fee'} direction={sortBy === 'fee' ? sortOrder : 'asc'} onClick={() => handleSort('fee')}>
                      Standard Fee
                    </TableSortLabel>
                  </TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Created / Updated</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading &&
                  tests.map((t) => (
                    <TableRow key={t.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700} color="primary.main">
                          {t.test_id}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {t.title}
                        </Typography>
                        {t.usage_count > 0 && (
                          <Typography variant="caption" color="text.secondary">
                            Used in {t.usage_count} patient order(s)
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>
                          {formatCurrency(t.fee)}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 280 }}>
                        <Typography variant="caption" color="text.secondary" noWrap display="block">
                          {t.description || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <StatusChip status={t.status} />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" display="block">
                          C: {formatDateTime(t.created_at)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          U: {formatDateTime(t.updated_at)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Edit Test & Fee">
                          <IconButton size="small" color="primary" onClick={() => openEditDialog(t)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t.status === 'Active' ? 'Deactivate Test' : 'Activate Test'}>
                          <IconButton
                            size="small"
                            color={t.status === 'Active' ? 'warning' : 'success'}
                            onClick={() => setConfirmState({ open: true, type: 'toggle', test: t })}
                          >
                            {t.status === 'Active' ? <ToggleOffIcon fontSize="small" /> : <ToggleOnIcon fontSize="small" />}
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t.usage_count > 0 ? 'In use — deactivate instead' : 'Delete Test Permanently'}>
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setConfirmState({ open: true, type: 'delete', test: t })}
                          >
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}

                {!loading && tests.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      No diagnostic tests matched your search or filter criteria.
                    </TableCell>
                  </TableRow>
                )}

                {loading && (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      Loading diagnostic tests...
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
            onPageChange={(_, newPage) => setPage(newPage)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[5, 10, 25, 50]}
          />
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onClose={saving ? undefined : () => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <Box component="form" onSubmit={handleSaveTest}>
          <DialogTitle>{editingTest ? `Edit Test — ${editingTest.test_id}` : 'Add New Diagnostic Test'}</DialogTitle>
          <DialogContent dividers>
            {formError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {formError}
              </Alert>
            )}
            <Grid container spacing={2} sx={{ mt: 0.2 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth label="Test ID" value={form.test_id} InputProps={{ readOnly: true }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  required
                  size="medium"
                  label="Status"
                  value={form.status}
                  onChange={(val) => setForm({ ...form, status: val })}
                  options={[
                    { value: 'Active', label: 'Active' },
                    { value: 'Inactive', label: 'Inactive' },
                  ]}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  required
                  label="Test Title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  required
                  type="number"
                  label="Standard Test Fee (PKR)"
                  inputProps={{ min: 0, step: '0.01' }}
                  value={form.fee}
                  onChange={(e) => setForm({ ...form, fee: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  multiline
                  rows={4}
                  label="Description"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving...' : editingTest ? 'Save Changes' : 'Create Test'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <ConfirmDialog
        open={confirmState.open}
        loading={actionLoading}
        title={
          confirmState.type === 'delete'
            ? `Delete Test ${confirmState.test?.test_id}?`
            : `${confirmState.test?.status === 'Active' ? 'Deactivate' : 'Activate'} Test ${confirmState.test?.test_id}?`
        }
        message={
          confirmState.type === 'delete'
            ? `Are you sure you want to permanently delete "${confirmState.test?.title}"? Tests referenced by patient orders cannot be deleted and must be deactivated instead.`
            : confirmState.test?.status === 'Active'
            ? `Deactivating "${confirmState.test?.title}" immediately removes it from new patient registrations while preserving historical patient records.`
            : `Activating "${confirmState.test?.title}" makes it selectable during patient registration.`
        }
        confirmLabel={
          confirmState.type === 'delete'
            ? 'Delete Permanently'
            : confirmState.test?.status === 'Active'
            ? 'Deactivate Test'
            : 'Activate Test'
        }
        confirmColor={confirmState.type === 'delete' ? 'error' : confirmState.test?.status === 'Active' ? 'warning' : 'success'}
        onCancel={() => setConfirmState({ open: false, type: '', test: null })}
        onConfirm={handleConfirmAction}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snackbar.severity} variant="filled" onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
