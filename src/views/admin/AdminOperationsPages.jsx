'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid2 as Grid,
  InputAdornment,
  InputLabel,
  LinearProgress,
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
import SearchIcon from '@mui/icons-material/Search';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import TableViewIcon from '@mui/icons-material/TableView';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import AssessmentIcon from '@mui/icons-material/Assessment';
import api from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useBranding } from '@/context/BrandingContext';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import SearchableSelect from '@/components/SearchableSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import { useDebounce } from '@/hooks/useDebounce';
import { formatCurrency, formatDateTime } from '@/utils/format';
import {
  downloadFinancialReportPdf,
  generateFinancialReportPdfBlobUrl,
  openFinancialReportPdfTab,
  printFinancialReportPdf,
} from '@/lib/pdf/financialReportPdf';
import { downloadFinancialReportExcel } from '@/lib/export/financialReportExcel';

function toIsoLocalDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function AdminFinancialsPage() {
  const { user } = useAuth();
  const { branding } = useBranding();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [receptionistId, setReceptionistId] = useState('All');
  const [technicianId, setTechnicianId] = useState('All');
  const [radiologistId, setRadiologistId] = useState('All');
  const [referredDoctor, setReferredDoctor] = useState('All');
  const [paymentFilter, setPaymentFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Report Viewer modal + export states
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerPdfUrl, setViewerPdfUrl] = useState('');
  const [buildingReport, setBuildingReport] = useState(false);
  const [exportingType, setExportingType] = useState('');

  useEffect(() => {
    return () => {
      if (viewerPdfUrl) URL.revokeObjectURL(viewerPdfUrl);
    };
  }, [viewerPdfUrl]);

  const loadFinancials = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (receptionistId !== 'All') params.receptionistId = receptionistId;
      if (technicianId !== 'All') params.technicianId = technicianId;
      if (radiologistId !== 'All') params.radiologistId = radiologistId;
      if (referredDoctor !== 'All') params.referredDoctor = referredDoctor;
      if (paymentFilter !== 'All') params.paymentStatus = paymentFilter;
      if (dateFrom) params.dateFrom = dateFrom;
      if (dateTo) params.dateTo = dateTo;
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();

      const res = await api.get('/dashboard/financials', { params });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load financials.');
    } finally {
      setLoading(false);
    }
  }, [receptionistId, technicianId, radiologistId, referredDoctor, paymentFilter, dateFrom, dateTo, debouncedSearch]);

  useEffect(() => {
    loadFinancials();
  }, [loadFinancials]);

  const filterOptions = data?.filterOptions || {};
  const receptionistOptions = [
    { value: 'All', label: 'All Receptionists' },
    ...(filterOptions.receptionists || []).map((u) => ({
      value: String(u.id),
      label: u.full_name,
      sublabel: `${u.user_id} · ${u.role}`,
    })),
  ];
  const technicianOptions = [
    { value: 'All', label: 'All Technologists' },
    ...(filterOptions.technicians || []).map((u) => ({
      value: String(u.id),
      label: u.full_name,
      sublabel: u.user_id,
    })),
  ];
  const radiologistOptions = [
    { value: 'All', label: 'All Radiologists' },
    ...(filterOptions.radiologists || []).map((u) => ({
      value: String(u.id),
      label: u.full_name,
      sublabel: u.user_id,
    })),
  ];
  const referredDoctorOptions = [
    { value: 'All', label: 'All Referred Doctors' },
    { value: '__SELF__', label: 'Self / Walk-in' },
    ...(filterOptions.referredDoctors || []).map((d) => ({
      value: `id:${d.id}`,
      label: d.full_name,
      sublabel: [d.doctor_id, d.specialization].filter(Boolean).join(' · '),
    })),
    ...(filterOptions.extraReferredNames || []).map((name) => ({
      value: name,
      label: name,
      sublabel: 'Recorded Referral',
    })),
  ];

  const activeFilterCount = [
    receptionistId !== 'All',
    technicianId !== 'All',
    radiologistId !== 'All',
    referredDoctor !== 'All',
    paymentFilter !== 'All',
    Boolean(dateFrom),
    Boolean(dateTo),
    Boolean(search.trim()),
  ].filter(Boolean).length;

  const handleClearFilters = () => {
    setSearch('');
    setReceptionistId('All');
    setTechnicianId('All');
    setRadiologistId('All');
    setReferredDoctor('All');
    setPaymentFilter('All');
    setDateFrom('');
    setDateTo('');
  };

  const applyQuickDate = (preset) => {
    const today = new Date();
    const todayStr = toIsoLocalDate(today);
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (preset === 'today') {
      setDateFrom(todayStr);
      setDateTo(todayStr);
    } else if (preset === '7d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      setDateFrom(toIsoLocalDate(start));
      setDateTo(todayStr);
    } else if (preset === '15d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 14);
      setDateFrom(toIsoLocalDate(start));
      setDateTo(todayStr);
    } else if (preset === 'month') {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      setDateFrom(toIsoLocalDate(start));
      setDateTo(todayStr);
    }
  };

  const recentTransactions = data?.recentTransactions || [];

  const buildFiltersSummary = () => {
    const parts = [];
    if (receptionistId !== 'All') {
      const opt = receptionistOptions.find((o) => o.value === receptionistId);
      parts.push(`Receptionist: ${opt?.label || receptionistId}`);
    }
    if (technicianId !== 'All') {
      const opt = technicianOptions.find((o) => o.value === technicianId);
      parts.push(`Technologist: ${opt?.label || technicianId}`);
    }
    if (radiologistId !== 'All') {
      const opt = radiologistOptions.find((o) => o.value === radiologistId);
      parts.push(`Radiologist: ${opt?.label || radiologistId}`);
    }
    if (referredDoctor !== 'All') {
      const opt = referredDoctorOptions.find((o) => o.value === referredDoctor);
      parts.push(`Referred Doctor: ${opt?.label || referredDoctor}`);
    }
    if (paymentFilter !== 'All') parts.push(`Payment Status: ${paymentFilter}`);
    if (dateFrom || dateTo) parts.push(`Date: ${dateFrom || 'Start'} to ${dateTo || 'Today'}`);
    if (search.trim()) parts.push(`Search: "${search.trim()}"`);
    return parts;
  };

  const getReportPayload = () => ({
    branding,
    data,
    filtersSummary: buildFiltersSummary(),
    generatedBy: user?.full_name || 'Administrator',
  });

  const handleOpenReportViewer = async () => {
    if (!data) return;
    setViewerOpen(true);
    setBuildingReport(true);
    try {
      if (viewerPdfUrl) URL.revokeObjectURL(viewerPdfUrl);
      const blobUrl = await generateFinancialReportPdfBlobUrl(getReportPayload());
      setViewerPdfUrl(blobUrl);
    } finally {
      setBuildingReport(false);
    }
  };

  const handleCloseReportViewer = () => {
    setViewerOpen(false);
    if (viewerPdfUrl) {
      URL.revokeObjectURL(viewerPdfUrl);
      setViewerPdfUrl('');
    }
  };

  const handleExportPdf = async () => {
    if (!data) return;
    setExportingType('pdf');
    try {
      await downloadFinancialReportPdf(getReportPayload());
    } finally {
      setExportingType('');
    }
  };

  const handlePrintPdf = async () => {
    if (!data) return;
    setExportingType('print');
    try {
      await printFinancialReportPdf(getReportPayload());
    } finally {
      setExportingType('');
    }
  };

  const handleOpenPdfTab = async () => {
    if (!data) return;
    setExportingType('tab');
    try {
      await openFinancialReportPdfTab(getReportPayload());
    } finally {
      setExportingType('');
    }
  };

  const handleExportExcel = async () => {
    if (!data) return;
    setExportingType('excel');
    try {
      await downloadFinancialReportExcel(getReportPayload());
    } finally {
      setExportingType('');
    }
  };

  return (
    <Box>
      <PageHeader
        title="Financial Management"
        subtitle="Revenue breakdown, authorized discounts, collections, and staff / referring doctor performance audit"
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              variant="outlined"
              color="success"
              startIcon={<TableViewIcon />}
              disabled={!data || loading || exportingType === 'excel'}
              onClick={handleExportExcel}
              sx={{ borderRadius: 0 }}
            >
              {exportingType === 'excel' ? 'Exporting...' : 'Download Excel'}
            </Button>
            <Button
              variant="outlined"
              color="error"
              startIcon={<PictureAsPdfIcon />}
              disabled={!data || loading || exportingType === 'pdf'}
              onClick={handleExportPdf}
              sx={{ borderRadius: 0 }}
            >
              {exportingType === 'pdf' ? 'Generating...' : 'Download PDF'}
            </Button>
            <Button
              variant="contained"
              startIcon={<AssessmentIcon />}
              disabled={!data || loading}
              onClick={handleOpenReportViewer}
              sx={{ borderRadius: 0, fontWeight: 700 }}
            >
              Report Viewer / Print
            </Button>
          </Stack>
        }
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* Global Financial Filters (Applies to Totals, Test Breakdown & Transactions) */}
      <Card sx={{ mb: 2.5 }}>
        {loading && <LinearProgress sx={{ height: 2 }} />}
        <CardContent sx={{ pb: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }} flexWrap="wrap" gap={1}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#07364a', letterSpacing: '0.03em' }}>
                FINANCIAL FILTERS
              </Typography>
              {activeFilterCount > 0 && (
                <Chip
                  size="small"
                  color="primary"
                  label={`${activeFilterCount} Active`}
                  sx={{ borderRadius: 0, height: 20, fontSize: '0.7rem', fontWeight: 700 }}
                />
              )}
            </Stack>
            {activeFilterCount > 0 && (
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                startIcon={<FilterAltOffIcon />}
                onClick={handleClearFilters}
                sx={{ borderRadius: 0 }}
              >
                Clear All Filters
              </Button>
            )}
          </Stack>

          <Grid container spacing={1.5}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <SearchableSelect
                size="small"
                label="Receptionist"
                value={receptionistId}
                onChange={(val) => setReceptionistId(String(val || 'All'))}
                options={receptionistOptions}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <SearchableSelect
                size="small"
                label="Technologist"
                value={technicianId}
                onChange={(val) => setTechnicianId(String(val || 'All'))}
                options={technicianOptions}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <SearchableSelect
                size="small"
                label="Radiologist"
                value={radiologistId}
                onChange={(val) => setRadiologistId(String(val || 'All'))}
                options={radiologistOptions}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <SearchableSelect
                size="small"
                label="Referred Doctor"
                value={referredDoctor}
                onChange={(val) => setReferredDoctor(String(val || 'All'))}
                options={referredDoctorOptions}
              />
            </Grid>

            <Grid size={{ xs: 12, md: 5 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search Receipt #, Order #, Patient Name, Patient ID, or Test..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4, md: 2.5 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Payment Status</InputLabel>
                <Select
                  label="Payment Status"
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                >
                  <MenuItem value="All">All Payments</MenuItem>
                  <MenuItem value="Paid">Paid</MenuItem>
                  <MenuItem value="Partial">Partial</MenuItem>
                  <MenuItem value="Unpaid">Unpaid</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 2.25 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="From Date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 2.25 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="To Date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          </Grid>

          <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ mr: 0.5 }}>
              Quick Date:
            </Typography>
            {[
              { id: 'all', label: 'All' },
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: '15d', label: '15 Days' },
              { id: 'month', label: 'This Month' },
            ].map((q) => (
              <Button
                key={q.id}
                size="small"
                variant={q.id === 'all' && !dateFrom && !dateTo ? 'contained' : 'outlined'}
                onClick={() => applyQuickDate(q.id)}
                sx={{ borderRadius: 0, py: 0.2, px: 1, minWidth: 'auto', fontSize: '0.72rem' }}
              >
                {q.label}
              </Button>
            ))}
            <Box sx={{ flexGrow: 1 }} />
            <Typography variant="caption" color="text.secondary">
              Matching Orders: <strong>{data?.totals?.totalOrders ?? 0}</strong>
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Gross Test Fees"
                value={formatCurrency(data.totals?.grossFees)}
                subtitle={`${data.totals?.totalOrders || 0} matching order(s)`}
                icon={<AccountBalanceWalletIcon />}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Authorized Discounts"
                value={formatCurrency(data.totals?.totalDiscounts)}
                subtitle={`Net Payable: ${formatCurrency(data.totals?.netRevenue)}`}
                icon={<DiscountIcon />}
                color="warning.main"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Total Collected"
                value={formatCurrency(data.totals?.totalPaid)}
                icon={<PaidIcon />}
                color="success.main"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Outstanding Balance"
                value={formatCurrency(data.totals?.totalDue)}
                icon={<PendingIcon />}
                color="error.main"
              />
            </Grid>
          </Grid>

          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>Revenue by Diagnostic Test</Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Test ID</TableCell>
                      <TableCell>Test Title</TableCell>
                      <TableCell align="right">Orders</TableCell>
                      <TableCell align="right">Gross Fees</TableCell>
                      <TableCell align="right">Discounts</TableCell>
                      <TableCell align="right">Net Revenue</TableCell>
                    </TableRow>
                  </TableHead>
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
                    {(!data.byTest || data.byTest.length === 0) && (
                      <TableRow>
                        <TableCell colSpan={6} align="center" sx={{ py: 3 }}>
                          No revenue data matching the selected filters.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="h6">Billing &amp; Receipt Transactions</Typography>
                <Typography variant="caption" color="text.secondary">
                  Showing {recentTransactions.length} of {data.totals?.totalOrders || 0} matching order(s)
                </Typography>
              </Stack>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Receipt #</TableCell>
                      <TableCell>Patient</TableCell>
                      <TableCell>Diagnostic Test</TableCell>
                      <TableCell>Referred Doctor</TableCell>
                      <TableCell>Receptionist / Technologist / Rad</TableCell>
                      <TableCell align="right">Fee / Disc</TableCell>
                      <TableCell align="right">Net / Paid</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Date</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {recentTransactions.map((t) => (
                      <TableRow key={t.order_id} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{t.receipt_number}</Typography>
                          <Typography variant="caption" color="text.secondary">{t.order_id}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>{t.patient_name}</Typography>
                          <Typography variant="caption" color="text.secondary">{t.patient_id}</Typography>
                        </TableCell>
                        <TableCell>
                          <OrderedTestsList
                            orderedTests={t.ordered_tests}
                            fallbackTitle={t.test_title_snapshot}
                            showFees
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>
                            {t.referred_doctor_name || 'Self / Walk-in'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" display="block">
                            <strong>Rec:</strong> {t.registered_by_name || '—'}
                          </Typography>
                          <Typography variant="caption" display="block" color="text.secondary">
                            <strong>Technologist:</strong> {t.technician_name || '—'} · <strong>Rad:</strong> {t.radiologist_name || '—'}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2">{formatCurrency(t.test_fee_snapshot)}</Typography>
                          {Number(t.discount_amount || 0) > 0 && (
                            <Typography variant="caption" color="warning.dark" display="block">
                              -{formatCurrency(t.discount_amount)}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" fontWeight={700}>{formatCurrency(t.net_fee)}</Typography>
                          <Typography variant="caption" color="success.main" display="block">
                            Paid: {formatCurrency(t.amount_paid)}
                          </Typography>
                        </TableCell>
                        <TableCell><StatusChip status={t.payment_status} /></TableCell>
                        <TableCell>{formatDateTime(t.created_at)}</TableCell>
                      </TableRow>
                    ))}
                    {recentTransactions.length === 0 && (
                      <TableRow><TableCell colSpan={9} align="center" sx={{ py: 4 }}>No matching transactions found.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>
        </>
      )}

      {/* Native A4 Vector PDF Financial Report Viewer Dialog (Zero HTML Print Chrome) */}
      <Dialog
        open={viewerOpen}
        onClose={handleCloseReportViewer}
        maxWidth="xl"
        fullWidth
        PaperProps={{ sx: { borderRadius: 0, height: '90vh', display: 'flex', flexDirection: 'column' } }}
      >
        <DialogTitle sx={{ py: 1.5, borderBottom: '1px solid #e2e8f0' }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1}>
            <Box>
              <Typography variant="subtitle1" fontWeight={800} sx={{ color: '#07364a' }}>
                Official Financial Report Viewer (A4 Landscape PDF)
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {buildFiltersSummary().length > 0 ? buildFiltersSummary().join(' · ') : 'All Staff · All Referred Doctors · All Dates'}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button
                size="small"
                variant="outlined"
                color="success"
                startIcon={<TableViewIcon />}
                disabled={exportingType === 'excel'}
                onClick={handleExportExcel}
                sx={{ borderRadius: 0 }}
              >
                Excel (.xlsx)
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                startIcon={<PictureAsPdfIcon />}
                disabled={exportingType === 'pdf'}
                onClick={handleExportPdf}
                sx={{ borderRadius: 0 }}
              >
                Download PDF
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<OpenInNewIcon />}
                disabled={exportingType === 'tab'}
                onClick={handleOpenPdfTab}
                sx={{ borderRadius: 0 }}
              >
                Open Tab
              </Button>
              <Button
                size="small"
                variant="contained"
                startIcon={<PrintIcon />}
                disabled={exportingType === 'print'}
                onClick={handlePrintPdf}
                sx={{ borderRadius: 0, fontWeight: 700 }}
              >
                Print Report
              </Button>
            </Stack>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ p: 0, flex: 1, bgcolor: '#1e293b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {buildingReport || !viewerPdfUrl ? (
            <Stack alignItems="center" spacing={1.5} sx={{ color: '#e2e8f0' }}>
              <CircularProgress size={34} sx={{ color: '#38bdf8' }} />
              <Typography variant="body2">Preparing A4 Financial Report PDF...</Typography>
            </Stack>
          ) : (
            <Box
              component="iframe"
              title="A4 Financial Report PDF Viewer"
              src={viewerPdfUrl}
              sx={{ width: '100%', height: '100%', border: 0, display: 'block' }}
            />
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2, py: 1, borderTop: '1px solid #e2e8f0' }}>
          <Button onClick={handleCloseReportViewer} sx={{ borderRadius: 0 }}>Close Viewer</Button>
        </DialogActions>
      </Dialog>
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
                { value: 'Technician', label: 'Technologist' },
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
            searchPlaceholder="Search patient name, Patient ID, Order ID, Technologist, Radiologist, or test..."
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
              <TableHead><TableRow><TableCell>Order ID</TableCell><TableCell>Patient</TableCell><TableCell>Test</TableCell><TableCell>Technologist</TableCell><TableCell>Radiologist</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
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
