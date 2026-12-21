'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid2 as Grid,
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
  Typography,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import SearchIcon from '@mui/icons-material/Search';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import EditIcon from '@mui/icons-material/Edit';
import SaveIcon from '@mui/icons-material/Save';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import VisibilityIcon from '@mui/icons-material/Visibility';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PeopleIcon from '@mui/icons-material/People';
import BiotechIcon from '@mui/icons-material/Biotech';
import PendingActionsIcon from '@mui/icons-material/PendingActions';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import api from '@/services/api';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import SearchableSelect from '@/components/SearchableSelect';
import SearchableMultiSelect from '@/components/SearchableMultiSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PrintableReceipt from '@/components/PrintableReceipt';
import PrintableRadiologyReport from '@/components/PrintableRadiologyReport';
import ReportFormatToggle, { useReportParagraphMode } from '@/components/ReportFormatToggle';
import DeletePatientDialog from '@/components/DeletePatientDialog';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import { useAuth } from '@/context/AuthContext';
import {
  downloadPatientSlipPdf,
  openPatientSlipPdfTab,
  printPatientSlipPdf,
} from '@/lib/pdf/patientSlipPdf';
import {
  downloadRadiologyReportPdf,
  openRadiologyReportPdfTab,
  printRadiologyReportPdf,
} from '@/lib/pdf/radiologyReportPdf';
import { useDebounce } from '@/hooks/useDebounce';
import { formatCurrency, formatDateTime } from '@/utils/format';

export function ReceptionDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    api.get('/dashboard/summary').then((res) => setData(res.data));
  }, []);

  const recentOrders = data?.recentOrders || [];
  const filteredRecentOrders = filterPatientRecords(
    recentOrders,
    { search, dateFrom, dateTo, selects: { scan_status: statusFilter } },
    { getDateValue: (o) => o.created_at }
  );

  return (
    <Box>
      <PageHeader
        title="Receptionist Front-Desk Dashboard"
        subtitle="Patient registration, active test fee selection, billing receipts, and report delivery"
        actions={
          <>
            <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => router.push('/reception/register')}>
              Register Patient
            </Button>
            <Button variant="outlined" onClick={() => router.push('/reception/ready-reports')}>
              Ready Reports
            </Button>
          </>
        }
      />

      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Registered Patients" value={data.patients || 0} subtitle={`Today's orders: ${data.todayOrders || 0}`} icon={<PeopleIcon />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Active Diagnostic Tests" value={data.activeTests || 0} subtitle="Available for registration" icon={<BiotechIcon />} color="secondary.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Pending Reports" value={data.pendingReports || 0} icon={<PendingActionsIcon />} color="warning.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Ready for Collection" value={data.readyReports || 0} subtitle={`Collected: ${data.collectedReports || 0}`} icon={<TaskAltIcon />} color="success.main" />
            </Grid>
          </Grid>

          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Recent Patient Registrations</Typography>
              <PatientFilterBar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Filter patients by name, Patient ID, Order ID, Receipt #, or test..."
                selectFilters={[
                  {
                    key: 'scan_status',
                    label: 'Scan Status',
                    value: statusFilter,
                    onChange: setStatusFilter,
                    options: buildUniqueOptions(recentOrders, 'scan_status', 'All Statuses'),
                  },
                ]}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFromChange={setDateFrom}
                onDateToChange={setDateTo}
                totalCount={recentOrders.length}
                filteredCount={filteredRecentOrders.length}
              />
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow><TableCell>Order / Receipt</TableCell><TableCell>Patient</TableCell><TableCell>Selected Test</TableCell><TableCell align="right">Net Fee</TableCell><TableCell>Status</TableCell><TableCell>Registered At</TableCell></TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredRecentOrders.map((o) => (
                      <TableRow key={o.order_id} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{o.order_id}</Typography>
                          <Typography variant="caption" color="text.secondary">{o.receipt_number}</Typography>
                        </TableCell>
                        <TableCell>{o.full_name} ({o.patient_id})</TableCell>
                        <TableCell>
                          <OrderedTestsList
                            orderedTests={o.ordered_tests}
                            fallbackTitle={o.test_title_snapshot}
                            showFees
                          />
                        </TableCell>
                        <TableCell align="right">{formatCurrency(o.net_fee)}</TableCell>
                        <TableCell><StatusChip status={o.scan_status} /></TableCell>
                        <TableCell>{formatDateTime(o.created_at)}</TableCell>
                      </TableRow>
                    ))}
                    {filteredRecentOrders.length === 0 && (
                      <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No matching patient registrations.</TableCell></TableRow>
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

const INITIAL_REGISTRATION_FORM = {
  full_name: '',
  age: '',
  gender: 'Male',
  guardian_relation: 'S/O',
  guardian_name: '',
  cnic_or_id: '',
  phone: '',
  address: '',
  referred_by: '',
  referred_doctor_id: '',
  clinical_history: '',
  test_db_ids: [],
  discount_amount: '0',
  discount_reason: '',
  amount_paid: '',
  payment_method: 'Cash',
  priority: 'Routine',
  scan_status: 'Pending',
  assigned_technician_id: '',
  assigned_radiologist_id: '',
  discount_authorized_by: '',
  technician_notes: '',
  report_collected_by_name: '',
};

const ADMIN_EDIT_SCAN_STATUSES = [
  'Pending',
  'DICOM Done',
  'Roll Back',
  'Deleted',
  'Registered',
  'Verified',
  'In Progress',
  'Scan Completed',
  'Images Verified',
  'Ready for Reporting',
  'Reported',
  'Collected',
];

function populateFormFromPatientAndOrder(patient, order, doctorsList = []) {
  const matchedDoc =
    (patient?.referred_doctor_id &&
      doctorsList.find((d) => Number(d.id) === Number(patient.referred_doctor_id))) ||
    (patient?.referred_by &&
      doctorsList.find((d) => String(d.full_name || '').trim().toLowerCase() === String(patient.referred_by).trim().toLowerCase()));

  const resolvedRefDocId = matchedDoc
    ? matchedDoc.id
    : patient?.referred_by && String(patient.referred_by).trim()
      ? 'OTHER'
      : '';

  const testIds =
    order && Array.isArray(order.ordered_tests) && order.ordered_tests.length > 0
      ? order.ordered_tests.map((t) => Number(t.test_db_id)).filter(Boolean)
      : order?.test_db_id
        ? [Number(order.test_db_id)]
        : [];

  return {
    full_name: patient?.full_name || '',
    age: patient?.age ?? '',
    gender: patient?.gender || 'Male',
    guardian_relation: patient?.guardian_relation || (patient?.gender === 'Female' ? 'D/O' : 'S/O'),
    guardian_name: patient?.guardian_name || '',
    cnic_or_id: patient?.cnic_or_id || '',
    phone: patient?.phone || '',
    address: patient?.address || '',
    referred_by: patient?.referred_by || '',
    referred_doctor_id: resolvedRefDocId,
    clinical_history: patient?.clinical_history || '',
    test_db_ids: testIds,
    discount_amount: order ? String(Number(order.discount_amount || 0)) : '0',
    discount_reason: order?.discount_reason || '',
    discount_authorized_by: order?.discount_authorized_by || '',
    amount_paid: order ? String(Number(order.amount_paid ?? 0)) : '',
    payment_method: order?.payment_method || 'Cash',
    priority: order?.priority || 'Routine',
    scan_status: order?.scan_status || 'Pending',
    assigned_technician_id: order?.assigned_technician_id || '',
    assigned_radiologist_id: order?.assigned_radiologist_id || '',
    technician_notes: order?.technician_notes || '',
    report_collected_by_name: order?.report_collected_by_name || '',
  };
}

export function RegisterPatientPage({ editMode = false }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editPatientId = editMode ? searchParams.get('patientId') : null;
  const editOrderIdParam = editMode ? searchParams.get('orderId') : null;
  const { user } = useAuth();
  const [activeTests, setActiveTests] = useState([]);
  const [referredDoctors, setReferredDoctors] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [radiologists, setRadiologists] = useState([]);
  const [authorizers, setAuthorizers] = useState([]);
  const [centerInfo, setCenterInfo] = useState({});
  const [branding, setBranding] = useState({});
  const [form, setForm] = useState(INITIAL_REGISTRATION_FORM);
  const [editPatientMeta, setEditPatientMeta] = useState(null);
  const [editOrders, setEditOrders] = useState([]);
  const [selectedEditOrderId, setSelectedEditOrderId] = useState('');
  const [loadingRecord, setLoadingRecord] = useState(Boolean(editMode));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);

  useEffect(() => {
    let active = true;
    if (editMode) {
      if (!editPatientId) {
        setError('No patient ID specified to edit.');
        setLoadingRecord(false);
        return undefined;
      }
      setLoadingRecord(true);
      setError('');
      Promise.all([
        api.get(`/patients/${editPatientId}`),
        api.get('/dashboard/center-info'),
        api.get('/branding'),
      ])
        .then(([patRes, infoRes, brandRes]) => {
          if (!active) return;
          const p = patRes.data.patient;
          const ords = patRes.data.orders || [];
          const testsList = patRes.data.tests || [];
          const docsList = patRes.data.doctors || [];
          setEditPatientMeta(p);
          setEditOrders(ords);
          setActiveTests(testsList);
          setReferredDoctors(docsList);
          setTechnicians(patRes.data.technicians || []);
          setRadiologists(patRes.data.radiologists || []);
          setAuthorizers(patRes.data.authorizers || []);
          setCenterInfo(infoRes.data.info || {});
          setBranding(brandRes.data.branding || {});

          const chosenOrder =
            (editOrderIdParam && ords.find((o) => String(o.id) === String(editOrderIdParam))) ||
            ords[0] ||
            null;
          setSelectedEditOrderId(chosenOrder ? String(chosenOrder.id) : '');
          setForm(populateFormFromPatientAndOrder(p, chosenOrder, docsList));
        })
        .catch((err) => {
          if (active) setError(err.response?.data?.message || 'Failed to load full patient record.');
        })
        .finally(() => {
          if (active) setLoadingRecord(false);
        });
      return () => {
        active = false;
      };
    }

    Promise.all([
      api.get('/tests/active'),
      api.get('/doctors/active'),
      api.get('/users/staff-directory', { params: { role: 'Technician' } }),
      api.get('/users/staff-directory', { params: { role: 'Radiologist' } }),
      api.get('/dashboard/center-info'),
      api.get('/branding'),
    ]).then(([tRes, docRes, techRes, radRes, infoRes, brandRes]) => {
      if (!active) return;
      setActiveTests(tRes.data.tests || []);
      setReferredDoctors(docRes.data.doctors || []);
      setTechnicians(techRes.data.staff || []);
      setRadiologists(radRes.data.staff || []);
      setCenterInfo(infoRes.data.info || {});
      setBranding(brandRes.data.branding || {});
    });
    return () => {
      active = false;
    };
  }, [editMode, editPatientId, editOrderIdParam]);

  const selectedTests = form.test_db_ids
    .map((tid) => activeTests.find((t) => String(t.id) === String(tid)))
    .filter(Boolean);
  const standardFee = Number(selectedTests.reduce((sum, t) => sum + Number(t.fee || 0), 0).toFixed(2));
  const discountNum = Number(form.discount_amount || 0);
  const safeDiscount = Number.isNaN(discountNum) || discountNum < 0 ? 0 : discountNum;
  const netFee = Math.max(0, Number((standardFee - safeDiscount).toFixed(2)));
  const paidPreview = form.amount_paid === '' ? netFee : Math.max(0, Number(form.amount_paid || 0));
  const balanceDue = Math.max(0, Number((netFee - paidPreview).toFixed(2)));
  const activeEditOrder = editMode
    ? editOrders.find((o) => String(o.id) === String(selectedEditOrderId)) || null
    : null;

  const handleSelectEditOrder = (orderId) => {
    setSelectedEditOrderId(String(orderId));
    const chosen = editOrders.find((o) => String(o.id) === String(orderId)) || null;
    setForm(populateFormFromPatientAndOrder(editPatientMeta, chosen, referredDoctors));
  };

  const handleReset = () => {
    if (editMode && editPatientMeta) {
      setForm(populateFormFromPatientAndOrder(editPatientMeta, activeEditOrder, referredDoctors));
      setError('');
      setSuccessMsg('');
      return;
    }
    setForm(INITIAL_REGISTRATION_FORM);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if ((!editMode || activeEditOrder) && selectedTests.length === 0) {
      setError('Please select at least one diagnostic test.');
      return;
    }
    setSubmitting(true);
    try {
      if (editMode) {
        const res = await api.patch(`/patients/${editPatientId}`, {
          full_name: form.full_name,
          age: Number(form.age),
          gender: form.gender,
          guardian_relation: form.guardian_relation,
          guardian_name: form.guardian_name,
          phone: form.phone,
          cnic_or_id: form.cnic_or_id,
          address: form.address,
          referred_doctor_id:
            form.referred_doctor_id && form.referred_doctor_id !== 'OTHER' ? Number(form.referred_doctor_id) : null,
          referred_by: form.referred_by,
          clinical_history: form.clinical_history,
          order: activeEditOrder
            ? {
                id: activeEditOrder.id,
                test_db_ids: selectedTests.map((t) => Number(t.id)),
                discount_amount: safeDiscount,
                discount_reason: form.discount_reason,
                discount_authorized_by: form.discount_authorized_by ? Number(form.discount_authorized_by) : null,
                amount_paid: form.amount_paid === '' ? netFee : Number(form.amount_paid),
                payment_method: form.payment_method,
                priority: form.priority,
                scan_status: form.scan_status,
                assigned_technician_id: form.assigned_technician_id ? Number(form.assigned_technician_id) : null,
                assigned_radiologist_id: form.assigned_radiologist_id ? Number(form.assigned_radiologist_id) : null,
                technician_notes: form.technician_notes,
                report_collected_by_name: form.report_collected_by_name,
              }
            : undefined,
        });
        setSuccessMsg(res.data.message || 'Patient record updated successfully.');
        if (res.data.order) {
          setCreatedOrder(res.data.order);
        }
      } else {
        const res = await api.post('/patients/register', {
          ...form,
          age: Number(form.age),
          test_db_ids: selectedTests.map((t) => Number(t.id)),
          discount_amount: safeDiscount,
          amount_paid: form.amount_paid === '' ? netFee : Number(form.amount_paid),
          assigned_technician_id: form.assigned_technician_id || null,
          assigned_radiologist_id: form.assigned_radiologist_id || null,
          referred_doctor_id:
            form.referred_doctor_id && form.referred_doctor_id !== 'OTHER' ? Number(form.referred_doctor_id) : null,
        });
        setCreatedOrder(res.data.order);
        setForm(INITIAL_REGISTRATION_FORM);
      }
    } catch (err) {
      setError(err.response?.data?.message || (editMode ? 'Failed to save changes.' : 'Registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingRecord) {
    return (
      <Box sx={{ py: 8, textAlign: 'center' }}>
        <CircularProgress />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Loading complete patient record into registration form...
        </Typography>
      </Box>
    );
  }

  return (
    <Box>
      <PageHeader
        title={
          editMode
            ? `Edit Patient Record${editPatientMeta?.patient_id ? ` — ${editPatientMeta.patient_id}` : ''}`
            : 'Register Patient'
        }
        subtitle={
          editMode
            ? 'Admin full edit — modify patient demographics, guardian, referral, CT tests, status, assignments, and billing'
            : 'Create a new patient registration, select an active diagnostic test, and generate an official receipt'
        }
        actions={
          <Stack direction="row" spacing={1}>
            {editMode && (
              <Button
                variant="outlined"
                startIcon={<ArrowBackIcon />}
                onClick={() => router.push('/admin/patients')}
              >
                Back to Patient List
              </Button>
            )}
            <Button variant="outlined" startIcon={<RestartAltIcon />} onClick={handleReset} disabled={submitting}>
              {editMode ? 'Reset Changes' : 'Clear Form'}
            </Button>
          </Stack>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2.5 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      {successMsg && (
        <Alert
          severity="success"
          sx={{ mb: 2.5 }}
          action={
            <Button color="inherit" size="small" onClick={() => router.push('/admin/patients')}>
              Back to List
            </Button>
          }
          onClose={() => setSuccessMsg('')}
        >
          {successMsg}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit}>
        <Grid container spacing={2.5} alignItems="flex-start">
          {/* LEFT COLUMN: Structured Form Sections */}
          <Grid size={{ xs: 12, lg: 8 }}>
            <Stack spacing={2.5}>
              {/* Section 1: Patient Information */}
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack direction="row" spacing={1.2} alignItems="center" sx={{ mb: 2 }}>
                    <PersonOutlineIcon color="primary" />
                    <Box>
                      <Typography variant="subtitle1" color="primary.dark">
                        1. Patient Information
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Core patient demographics and referring physician details
                      </Typography>
                    </Box>
                  </Stack>
                  <Divider sx={{ mb: 2.5 }} />

                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        required
                        size="small"
                        label="Patient Full Name"
                        placeholder="e.g., Muhammad Imran"
                        value={form.full_name}
                        onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 3 }}>
                      <TextField
                        fullWidth
                        required
                        size="small"
                        type="number"
                        label="Age (Years)"
                        inputProps={{ min: 0, max: 130 }}
                        value={form.age}
                        onChange={(e) => setForm({ ...form, age: e.target.value })}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 3 }}>
                      <SearchableSelect
                        required
                        label="Gender"
                        value={form.gender}
                        onChange={(val) =>
                          setForm((prev) => ({
                            ...prev,
                            gender: val,
                            guardian_relation:
                              !prev.guardian_name.trim() && (prev.guardian_relation === 'S/O' || prev.guardian_relation === 'D/O')
                                ? val === 'Female'
                                  ? 'D/O'
                                  : 'S/O'
                                : prev.guardian_relation,
                          }))
                        }
                        options={[
                          { value: 'Male', label: 'Male' },
                          { value: 'Female', label: 'Female' },
                          { value: 'Other', label: 'Other' },
                        ]}
                      />
                    </Grid>

                    <Grid size={{ xs: 12, sm: 4 }}>
                      <SearchableSelect
                        label="Relation (S/O, D/O, W/O)"
                        value={form.guardian_relation}
                        onChange={(val) => setForm({ ...form, guardian_relation: val })}
                        options={[
                          { value: 'S/O', label: 'S/O — Son of' },
                          { value: 'D/O', label: 'D/O — Daughter of' },
                          { value: 'W/O', label: 'W/O — Wife of' },
                          { value: 'C/O', label: 'C/O — Care of' },
                        ]}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 8 }}>
                      <TextField
                        fullWidth
                        size="small"
                        label={
                          form.guardian_relation === 'W/O'
                            ? 'Husband Name'
                            : form.guardian_relation === 'C/O'
                              ? 'Guardian / Care Of Name'
                              : 'Father / Guardian Name'
                        }
                        placeholder={form.guardian_relation === 'W/O' ? 'e.g., Muhammad Tariq' : 'e.g., Muhammad Asghar'}
                        value={form.guardian_name}
                        onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                      />
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        required
                        size="small"
                        label="Contact Phone"
                        placeholder="+92-3XX-XXXXXXX"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        size="small"
                        label="CNIC / National ID (Optional)"
                        placeholder="e.g., 34402-1234567-1"
                        value={form.cnic_or_id}
                        onChange={(e) => setForm({ ...form, cnic_or_id: e.target.value })}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <SearchableSelect
                        clearable
                        label="Referred By Doctor"
                        placeholder="Search referred doctor..."
                        value={form.referred_doctor_id}
                        onChange={(val) => {
                          if (!val) {
                            setForm({ ...form, referred_doctor_id: '', referred_by: '' });
                          } else if (val === 'OTHER') {
                            setForm({ ...form, referred_doctor_id: 'OTHER', referred_by: '' });
                          } else {
                            const found = referredDoctors.find((d) => String(d.id) === String(val));
                            setForm({
                              ...form,
                              referred_doctor_id: val,
                              referred_by: found ? found.full_name : '',
                            });
                          }
                        }}
                        options={[
                          { value: '', label: 'Self / Walk-in' },
                          ...referredDoctors.map((d) => ({
                            value: d.id,
                            label: d.full_name,
                            sublabel: [d.specialization, d.clinic_or_hospital].filter(Boolean).join(' · '),
                          })),
                          { value: 'OTHER', label: 'Other Doctor (Enter Manually)' },
                        ]}
                      />
                    </Grid>
                    {form.referred_doctor_id === 'OTHER' && (
                      <Grid size={{ xs: 12 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Other Referring Doctor / Hospital Name"
                          placeholder="Enter doctor or clinic name"
                          value={form.referred_by}
                          onChange={(e) => setForm({ ...form, referred_by: e.target.value })}
                        />
                      </Grid>
                    )}

                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        size="small"
                        label="Address / City (Optional)"
                        placeholder="Street, area, or city"
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                      />
                    </Grid>
                    <Grid size={{ xs: 12 }}>
                      <TextField
                        fullWidth
                        size="small"
                        multiline
                        rows={2}
                        label="Clinical History / Indication"
                        placeholder="Brief symptoms, clinical notes, or scan indication for the radiologist"
                        value={form.clinical_history}
                        onChange={(e) => setForm({ ...form, clinical_history: e.target.value })}
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>

              {/* Section 2: Diagnostic Test & Staff Assignment */}
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack direction="row" spacing={1.2} alignItems="center" sx={{ mb: 2 }}>
                    <BiotechIcon color="secondary" />
                    <Box>
                      <Typography variant="subtitle1" color="primary.dark">
                        2. Diagnostic Test &amp; Workflow Assignment
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Select an active diagnostic test and assign clinical staff
                      </Typography>
                    </Box>
                  </Stack>
                  <Divider sx={{ mb: 2.5 }} />

                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 8 }}>
                      <SearchableMultiSelect
                        label="Select Active Diagnostic Tests *"
                        placeholder="Type test ID or name to select one or more tests..."
                        values={form.test_db_ids}
                        onChange={(vals) => setForm({ ...form, test_db_ids: vals, amount_paid: '' })}
                        options={activeTests.map((t) => ({
                          value: t.id,
                          label: `${t.test_id} — ${t.title}`,
                          sublabel: t.description || '',
                          badge: formatCurrency(t.fee),
                        }))}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <SearchableSelect
                        label="Scan Priority"
                        value={form.priority}
                        onChange={(val) => setForm({ ...form, priority: val })}
                        options={[
                          { value: 'Routine', label: 'Routine' },
                          { value: 'Urgent', label: 'Urgent' },
                          { value: 'STAT', label: 'STAT (Emergency)' },
                        ]}
                      />
                    </Grid>

                    {selectedTests.length > 0 && (
                      <Grid size={{ xs: 12 }}>
                        <Box
                          sx={{
                            borderRadius: 0,
                            bgcolor: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            overflow: 'hidden',
                          }}
                        >
                          <Table size="small">
                            <TableHead>
                              <TableRow>
                                <TableCell>#</TableCell>
                                <TableCell>Test ID</TableCell>
                                <TableCell>Selected Diagnostic Test</TableCell>
                                <TableCell align="right">Fee</TableCell>
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {selectedTests.map((t, idx) => (
                                <TableRow key={t.id}>
                                  <TableCell>{idx + 1}</TableCell>
                                  <TableCell>{t.test_id}</TableCell>
                                  <TableCell>
                                    <Typography variant="body2" fontWeight={600}>
                                      {t.title}
                                    </Typography>
                                  </TableCell>
                                  <TableCell align="right">
                                    <strong>{formatCurrency(t.fee)}</strong>
                                  </TableCell>
                                </TableRow>
                              ))}
                              <TableRow sx={{ bgcolor: '#f0f9ff' }}>
                                <TableCell colSpan={3}>
                                  <strong>Total ({selectedTests.length} {selectedTests.length === 1 ? 'Test' : 'Tests'})</strong>
                                </TableCell>
                                <TableCell align="right">
                                  <strong>{formatCurrency(standardFee)}</strong>
                                </TableCell>
                              </TableRow>
                            </TableBody>
                          </Table>
                        </Box>
                      </Grid>
                    )}

                    <Grid size={{ xs: 12, sm: 6 }}>
                      <SearchableSelect
                        clearable
                        label="Assign CT Technologist (Optional)"
                        placeholder="Search technologist..."
                        value={form.assigned_technician_id}
                        onChange={(val) => setForm({ ...form, assigned_technician_id: val })}
                        options={[
                          { value: '', label: 'Unassigned (Open Queue)' },
                          ...technicians.map((u) => ({
                            value: u.id,
                            label: `${u.full_name} (${u.user_id})`,
                          })),
                        ]}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <SearchableSelect
                        clearable
                        label="Assign Radiologist (Optional)"
                        placeholder="Search radiologist..."
                        value={form.assigned_radiologist_id}
                        onChange={(val) => setForm({ ...form, assigned_radiologist_id: val })}
                        options={[
                          { value: '', label: 'Unassigned (Reporting Pool)' },
                          ...radiologists.map((u) => ({
                            value: u.id,
                            label: `${u.full_name} (${u.user_id})`,
                          })),
                        ]}
                      />
                    </Grid>

                    {editMode && activeEditOrder && (
                      <>
                        {editOrders.length > 1 && (
                          <Grid size={{ xs: 12, sm: 6 }}>
                            <SearchableSelect
                              label="Select Patient Order to Edit"
                              value={selectedEditOrderId}
                              onChange={handleSelectEditOrder}
                              options={editOrders.map((o) => ({
                                value: String(o.id),
                                label: `${o.order_id} · ${o.receipt_number || 'No Receipt'}`,
                                sublabel: `${o.test_title_snapshot || '—'} · ${o.scan_status}`,
                              }))}
                            />
                          </Grid>
                        )}
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <SearchableSelect
                            label="Patient / Scan Workflow Status"
                            value={form.scan_status}
                            onChange={(val) => setForm({ ...form, scan_status: val })}
                            options={ADMIN_EDIT_SCAN_STATUSES.map((st) => ({ value: st, label: st }))}
                          />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <TextField
                            fullWidth
                            size="small"
                            label="Technologist Notes"
                            value={form.technician_notes}
                            onChange={(e) => setForm({ ...form, technician_notes: e.target.value })}
                          />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <TextField
                            fullWidth
                            size="small"
                            label="Report Collected By (Name)"
                            value={form.report_collected_by_name}
                            onChange={(e) => setForm({ ...form, report_collected_by_name: e.target.value })}
                          />
                        </Grid>
                      </>
                    )}
                  </Grid>
                </CardContent>
              </Card>

              {/* Section 3: Billing & Authorized Discount */}
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack direction="row" spacing={1.2} alignItems="center" sx={{ mb: 2 }}>
                    <PaymentsOutlinedIcon color="success" />
                    <Box>
                      <Typography variant="subtitle1" color="primary.dark">
                        3. Payment &amp; Authorized Discount
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Record payment method, authorized discount, and amount received
                      </Typography>
                    </Box>
                  </Stack>
                  <Divider sx={{ mb: 2.5 }} />

                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <SearchableSelect
                        label="Payment Method"
                        value={form.payment_method}
                        onChange={(val) => setForm({ ...form, payment_method: val })}
                        options={[
                          { value: 'Cash', label: 'Cash' },
                          { value: 'Card', label: 'Card' },
                          { value: 'Bank Transfer', label: 'Bank Transfer' },
                          { value: 'Online', label: 'Online' },
                        ]}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        label="Authorized Discount (PKR)"
                        inputProps={{ min: 0, max: standardFee, step: '0.01' }}
                        value={form.discount_amount}
                        onChange={(e) => setForm({ ...form, discount_amount: e.target.value })}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        label="Amount Paid (PKR)"
                        placeholder={String(netFee)}
                        inputProps={{ min: 0, max: netFee, step: '0.01' }}
                        value={form.amount_paid}
                        onChange={(e) => setForm({ ...form, amount_paid: e.target.value })}
                        helperText="Leave blank for full payment"
                      />
                    </Grid>

                    <Grid size={{ xs: 12, sm: editMode ? 6 : 12 }}>
                      <TextField
                        fullWidth
                        size="small"
                        required={safeDiscount > 0}
                        label={safeDiscount > 0 ? 'Discount Authorization Reason (Required)' : 'Discount Authorization Reason (If Applicable)'}
                        placeholder="e.g., Senior citizen / Doctor referral / Staff family discount"
                        value={form.discount_reason}
                        onChange={(e) => setForm({ ...form, discount_reason: e.target.value })}
                      />
                    </Grid>
                    {editMode && (
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <SearchableSelect
                          clearable
                          label="Discount Authorized By"
                          value={form.discount_authorized_by}
                          onChange={(val) => setForm({ ...form, discount_authorized_by: val })}
                          options={[
                            { value: '', label: 'None' },
                            ...authorizers.map((a) => ({ value: a.id, label: a.full_name })),
                          ]}
                        />
                      </Grid>
                    )}
                  </Grid>
                </CardContent>
              </Card>
            </Stack>
          </Grid>

          {/* RIGHT COLUMN: Sticky Live Registration & Billing Summary */}
          <Grid size={{ xs: 12, lg: 4 }}>
            <Card sx={{ position: { lg: 'sticky' }, top: { lg: 84 } }}>
              <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                <Typography variant="h6" color="primary.dark" gutterBottom>
                  {editMode ? 'Updated Record Summary' : 'Registration Summary'}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
                  {editMode
                    ? `Editing ${editPatientMeta?.patient_id || ''}${activeEditOrder ? ` · ${activeEditOrder.order_id}` : ''}`
                    : 'Review patient & fee breakdown before generating the receipt'}
                </Typography>
                <Divider sx={{ mb: 2 }} />

                <Stack spacing={1.4} sx={{ mb: 2.5 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Typography variant="body2" color="text.secondary">Patient</Typography>
                    <Typography variant="body2" fontWeight={600} align="right">
                      {form.full_name.trim() || 'Not entered'}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Typography variant="body2" color="text.secondary">Age / Gender</Typography>
                    <Typography variant="body2" align="right">
                      {form.age ? `${form.age}y` : '—'} / {form.gender}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Typography variant="body2" color="text.secondary">Priority</Typography>
                    <StatusChip status={form.priority} />
                  </Box>
                  <Box>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.6 }}>
                      Diagnostic Tests ({selectedTests.length})
                    </Typography>
                    {selectedTests.length === 0 ? (
                      <Typography variant="body2" color="text.secondary">
                        None selected
                      </Typography>
                    ) : (
                      <Stack spacing={0.5}>
                        {selectedTests.map((t) => (
                          <Box key={t.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                            <Typography variant="caption" fontWeight={600}>
                              {t.title}
                            </Typography>
                            <Typography variant="caption" fontWeight={700} color="primary.main">
                              {formatCurrency(t.fee)}
                            </Typography>
                          </Box>
                        ))}
                      </Stack>
                    )}
                  </Box>
                </Stack>

                <Divider sx={{ mb: 2 }} />

                <Stack spacing={1.2} sx={{ mb: 2.5 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2" color="text.secondary">Standard Fee</Typography>
                    <Typography variant="body2" fontWeight={600}>{formatCurrency(standardFee)}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2" color="text.secondary">Authorized Discount</Typography>
                    <Typography variant="body2" color="warning.main" fontWeight={600}>
                      - {formatCurrency(safeDiscount)}
                    </Typography>
                  </Box>
                  <Divider />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="subtitle1" fontWeight={700}>Net Payable</Typography>
                    <Typography variant="h6" color="primary.main" fontWeight={700}>
                      {formatCurrency(netFee)}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2" color="text.secondary">Amount Paid ({form.payment_method})</Typography>
                    <Typography variant="body2" color="success.main" fontWeight={600}>
                      {formatCurrency(paidPreview)}
                    </Typography>
                  </Box>
                  {balanceDue > 0 && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography variant="body2" color="error.main">Balance Due</Typography>
                      <Typography variant="body2" color="error.main" fontWeight={700}>
                        {formatCurrency(balanceDue)}
                      </Typography>
                    </Box>
                  )}
                </Stack>

                <Button
                  fullWidth
                  type="submit"
                  variant="contained"
                  size="large"
                  startIcon={editMode ? <SaveIcon /> : <PersonAddIcon />}
                  disabled={submitting}
                  sx={{ py: 1.3 }}
                >
                  {submitting
                    ? editMode
                      ? 'Saving Changes...'
                      : 'Registering Patient...'
                    : editMode
                      ? 'Save Patient & Order Changes'
                      : 'Register & Generate Receipt'}
                </Button>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Box>

      <Dialog open={Boolean(createdOrder)} onClose={() => setCreatedOrder(null)} maxWidth="lg" fullWidth>
        <DialogTitle className="no-print">Official A4 Patient Slip — {createdOrder?.receipt_number}</DialogTitle>
        <DialogContent dividers sx={{ bgcolor: '#f1f5f9', p: { xs: 1.5, sm: 3 } }}>
          {createdOrder && <PrintableReceipt branding={branding} order={createdOrder} printedByName={user?.full_name} />}
        </DialogContent>
        <DialogActions className="no-print" sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Button
            variant="outlined"
            startIcon={<OpenInNewIcon />}
            onClick={() => openPatientSlipPdfTab({ branding, order: createdOrder, printedByName: user?.full_name })}
          >
            Open A4 PDF
          </Button>
          <Button
            variant="outlined"
            startIcon={<PictureAsPdfIcon />}
            onClick={() => downloadPatientSlipPdf({ branding, order: createdOrder, printedByName: user?.full_name })}
          >
            Download PDF
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            onClick={() => printPatientSlipPdf({ branding, order: createdOrder, printedByName: user?.full_name })}
          >
            Print A4 Report
          </Button>
          <Button variant="outlined" color="inherit" onClick={() => setCreatedOrder(null)}>Done</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export function PatientListPage() {
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const [patients, setPatients] = useState([]);
  const [stats, setStats] = useState({ totalPatients: 0, waitingCount: 0, preparedCount: 0, receivedCount: 0 });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(15);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingPatient, setDeletingPatient] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const debouncedSearch = useDebounce(search, 250);

  const handleDeletePatient = async (patientDbId) => {
    setDeletingPatient(true);
    try {
      const res = await api.delete(`/patients/${patientDbId}`);
      setSnackbar({ open: true, message: res.data.message || 'Patient record deleted.', severity: 'success' });
      setDeleteTarget(null);
      setSelectedPatient(null);
      load();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Failed to delete patient record.', severity: 'error' });
    } finally {
      setDeletingPatient(false);
    }
  };

  const openEditPatient = (p) => {
    if (!isAdmin) return;
    const qs = p.latest_order_db_id ? `?patientId=${p.id}&orderId=${p.latest_order_db_id}` : `?patientId=${p.id}`;
    router.push(`/admin/edit-patient${qs}`);
  };

  const load = useCallback(async () => {
    const res = await api.get('/patients', {
      params: {
        page: page + 1,
        limit: rowsPerPage,
        search: debouncedSearch.trim() || undefined,
        status: statusFilter,
      },
    });
    setPatients(res.data.patients || []);
    setStats(res.data.stats || { totalPatients: 0, waitingCount: 0, preparedCount: 0, receivedCount: 0 });
    setTotal(res.data.pagination?.total || 0);
  }, [page, rowsPerPage, debouncedSearch, statusFilter]);

  const [referredFilter, setReferredFilter] = useState('All');
  const [radiologistFilter, setRadiologistFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    load();
  }, [load]);

  const filteredPatients = filterPatientRecords(
    patients,
    {
      search: '',
      dateFrom,
      dateTo,
      selects: { referred_by: referredFilter, radiologist_name: radiologistFilter },
    },
    { getDateValue: (p) => p.waiting_since || p.created_at }
  );

  return (
    <Box>
      <PageHeader
        title="Patient List & Report Status"
        subtitle="Track patient registrations, referred doctors, radiologists, and status (Pending, DICOM Done, Report Prepared, Received, Roll Back, Deleted)"
      />

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard title="Total Patients" value={stats.totalPatients || 0} icon={<PeopleIcon />} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard
            title="Pending"
            value={stats.pendingCount ?? stats.waitingCount ?? 0}
            subtitle="Scan / reporting pending"
            icon={<HourglassTopIcon />}
            color="warning.main"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard
            title="Report Prepared"
            value={stats.preparedCount || 0}
            subtitle="Ready for handover"
            icon={<TaskAltIcon />}
            color="info.main"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard
            title="Received"
            value={stats.receivedCount || 0}
            subtitle="Collected by patient"
            icon={<CheckCircleIcon />}
            color="success.main"
          />
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(0);
            }}
            searchPlaceholder="Search by Patient ID, Name, Phone, Referred By, Radiologist, or Test..."
            selectFilters={[
              {
                key: 'status',
                label: 'Report Status',
                value: statusFilter,
                onChange: (val) => {
                  setStatusFilter(val);
                  setPage(0);
                },
                options: [
                  { value: 'All', label: 'All Statuses' },
                  { value: 'Pending', label: 'Pending' },
                  { value: 'DICOM Done', label: 'DICOM Done' },
                  { value: 'Report Prepared', label: 'Report Prepared' },
                  { value: 'Received', label: 'Received' },
                  { value: 'Roll Back', label: 'Roll Back' },
                  { value: 'Deleted', label: 'Deleted' },
                ],
                md: 2,
              },
              {
                key: 'referred_by',
                label: 'Referred By',
                value: referredFilter,
                onChange: setReferredFilter,
                options: buildUniqueOptions(patients, 'referred_by', 'All Doctors'),
                md: 2,
              },
              {
                key: 'radiologist_name',
                label: 'Radiologist',
                value: radiologistFilter,
                onChange: setRadiologistFilter,
                options: buildUniqueOptions(patients, 'radiologist_name', 'All Radiologists'),
                md: 2,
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
              setReferredFilter('All');
              setRadiologistFilter('All');
              setDateFrom('');
              setDateTo('');
              setPage(0);
            }}
          />

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Patient ID &amp; Name</TableCell>
                  <TableCell>Test &amp; Order</TableCell>
                  <TableCell>Referred By</TableCell>
                  <TableCell>Radiologist</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Dates (Pending / Prepared / Received)</TableCell>
                  <TableCell align="right">Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredPatients.map((p) => (
                  <TableRow key={p.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700} color="primary.main">
                        {p.patient_id}
                      </Typography>
                      <Typography variant="body2" fontWeight={600}>
                        {p.full_name}
                        {p.guardian_name && (
                          <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary', ml: 0.6 }}>
                            ({[p.guardian_relation, p.guardian_name].filter(Boolean).join(' ')})
                          </Box>
                        )}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {p.age}y / {p.gender} · {p.phone}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={p.ordered_tests}
                        fallbackTitle={p.test_title_snapshot || '—'}
                        compact
                      />
                      <Typography variant="caption" color="text.secondary" display="block">
                        {p.order_id || 'No order'}
                        {p.total_orders > 1 ? ` (+${p.total_orders - 1} more)` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{p.referred_by || 'Self / Walk-in'}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={p.radiologist_name ? 600 : 400}>
                        {p.radiologist_name || 'Unassigned'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <StatusChip status={p.patient_report_status || 'Pending'} />
                      {p.scan_status && p.scan_status !== p.patient_report_status && (
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3 }}>
                          Stage: {p.scan_status}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" display="block">
                        <strong>Pending:</strong> {formatDateTime(p.waiting_since || p.created_at)}
                      </Typography>
                      <Typography
                        variant="caption"
                        display="block"
                        color={p.report_prepared_at ? 'info.main' : 'text.secondary'}
                      >
                        <strong>Prepared:</strong> {formatDateTime(p.report_prepared_at)}
                      </Typography>
                      <Typography
                        variant="caption"
                        display="block"
                        color={p.report_received_at ? 'success.main' : 'text.secondary'}
                      >
                        <strong>Received:</strong> {formatDateTime(p.report_received_at)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end" flexWrap="wrap">
                        {isAdmin && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<EditIcon />}
                            onClick={() => openEditPatient(p)}
                          >
                            Edit
                          </Button>
                        )}
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<VisibilityIcon />}
                          onClick={() => setSelectedPatient(p)}
                        >
                          Details
                        </Button>
                        {isAdmin && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            startIcon={<DeleteOutlineIcon />}
                            onClick={() => setDeleteTarget(p)}
                          >
                            Delete
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {patients.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      No patients matched your search or status filter.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>

          <TablePagination
            component="div"
            count={total}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[10, 15, 25, 50]}
          />
        </CardContent>
      </Card>

      {/* Patient Full Details & Status Timeline Dialog */}
      <Dialog open={Boolean(selectedPatient)} onClose={() => setSelectedPatient(null)} maxWidth="md" fullWidth>
        <DialogTitle>
          Patient Details — {selectedPatient?.full_name} ({selectedPatient?.patient_id})
        </DialogTitle>
        <DialogContent dividers>
          {selectedPatient && (
            <Stack spacing={2.5}>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography variant="caption" color="text.secondary">Patient ID</Typography>
                  <Typography variant="body1" fontWeight={700} color="primary.main">
                    {selectedPatient.patient_id}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography variant="caption" color="text.secondary">Patient Name &amp; Demographics</Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {selectedPatient.full_name} ({selectedPatient.age}y / {selectedPatient.gender})
                  </Typography>
                  {selectedPatient.guardian_name && (
                    <Typography variant="caption" color="text.secondary" display="block">
                      {[selectedPatient.guardian_relation || 'Guardian', selectedPatient.guardian_name].join(' ')}
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary">{selectedPatient.phone}</Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography variant="caption" color="text.secondary" display="block">Current Report Status</Typography>
                  <Box sx={{ mt: 0.4 }}>
                    <StatusChip status={selectedPatient.patient_report_status || 'Pending'} />
                  </Box>
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography variant="caption" color="text.secondary">Referred By</Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {selectedPatient.referred_by || 'Self / Walk-in'}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography variant="caption" color="text.secondary">Assigned / Reporting Radiologist</Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {selectedPatient.radiologist_name || 'Unassigned'}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography variant="caption" color="text.secondary">CT Technologist</Typography>
                  <Typography variant="body2">
                    {selectedPatient.technician_name || 'Unassigned'}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="caption" color="text.secondary">Diagnostic Tests &amp; Order</Typography>
                  <Box sx={{ mt: 0.25 }}>
                    <OrderedTestsList
                      orderedTests={selectedPatient.ordered_tests}
                      fallbackTitle={selectedPatient.test_title_snapshot || '—'}
                      fallbackIds={selectedPatient.test_id_snapshot}
                      showFees
                    />
                  </Box>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.4 }}>
                    Order: {selectedPatient.order_id || '—'} · Receipt: {selectedPatient.receipt_number || '—'}
                    {selectedPatient.report_id ? ` · Report: ${selectedPatient.report_id}` : ''}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="caption" color="text.secondary">Billing Summary</Typography>
                  <Typography variant="body2" fontWeight={600}>
                    Net: {formatCurrency(selectedPatient.net_fee)} · Paid: {formatCurrency(selectedPatient.amount_paid)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Payment: {selectedPatient.payment_status || '—'} ({selectedPatient.payment_method || 'Cash'})
                  </Typography>
                </Grid>

                {selectedPatient.address && (
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">Address</Typography>
                    <Typography variant="body2">{selectedPatient.address}</Typography>
                  </Grid>
                )}
                {selectedPatient.clinical_history && (
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">Clinical History / Indication</Typography>
                    <Typography variant="body2">{selectedPatient.clinical_history}</Typography>
                  </Grid>
                )}
              </Grid>

              <Divider />

              <Box>
                <Typography variant="subtitle2" color="primary.dark" gutterBottom>
                  Report Status &amp; Dates Timeline
                </Typography>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Card variant="outlined" sx={{ bgcolor: '#fffbeb', borderColor: '#fde68a' }}>
                      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                        <Typography variant="caption" fontWeight={700} color="warning.main" display="block">
                          1. PENDING (REGISTERED)
                        </Typography>
                        <Typography variant="body2" fontWeight={600} sx={{ mt: 0.4 }}>
                          {formatDateTime(selectedPatient.waiting_since || selectedPatient.created_at)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          By: {selectedPatient.registered_by_name || 'Reception'}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Card
                      variant="outlined"
                      sx={{
                        bgcolor: selectedPatient.report_prepared_at ? '#f0f9ff' : '#f8fafc',
                        borderColor: selectedPatient.report_prepared_at ? '#bae6fd' : '#e2e8f0',
                      }}
                    >
                      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                        <Typography variant="caption" fontWeight={700} color="info.main" display="block">
                          2. REPORT PREPARED
                        </Typography>
                        <Typography variant="body2" fontWeight={600} sx={{ mt: 0.4 }}>
                          {selectedPatient.report_prepared_at
                            ? formatDateTime(selectedPatient.report_prepared_at)
                            : 'Pending'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Radiologist: {selectedPatient.radiologist_name || 'Unassigned'}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Card
                      variant="outlined"
                      sx={{
                        bgcolor: selectedPatient.report_received_at ? '#f0fdf4' : '#f8fafc',
                        borderColor: selectedPatient.report_received_at ? '#bbf7d0' : '#e2e8f0',
                      }}
                    >
                      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                        <Typography variant="caption" fontWeight={700} color="success.main" display="block">
                          3. RECEIVED / COLLECTED
                        </Typography>
                        <Typography variant="body2" fontWeight={600} sx={{ mt: 0.4 }}>
                          {selectedPatient.report_received_at
                            ? formatDateTime(selectedPatient.report_received_at)
                            : 'Not Collected Yet'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {selectedPatient.report_collected_by_name
                            ? `Received by: ${selectedPatient.report_collected_by_name}`
                            : 'Awaiting collection'}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                </Grid>
              </Box>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          {isAdmin && selectedPatient && (
            <Button variant="outlined" startIcon={<EditIcon />} onClick={() => openEditPatient(selectedPatient)}>
              Edit Full Record
            </Button>
          )}
          <Button variant="contained" onClick={() => setSelectedPatient(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <DeletePatientDialog
        patient={deleteTarget}
        deleting={deletingPatient}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeletePatient}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function ActiveTestCatalogPage() {
  const [tests, setTests] = useState([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  useEffect(() => { api.get('/tests/active', { params: { search: debouncedSearch.trim() || undefined } }).then((res) => setTests(res.data.tests || [])); }, [debouncedSearch]);

  return (
    <Box>
      <PageHeader title="Active Diagnostic Tests (Read-Only)" subtitle="Receptionist can view and select active tests; only Admin may create, modify, or reprice tests" />
      <Card>
        <CardContent>
          <TextField size="small" placeholder="Search active tests by ID or title..." value={search} onChange={(e) => setSearch(e.target.value)} sx={{ mb: 2, width: { xs: '100%', sm: 340 } }} />
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow><TableCell>Test ID</TableCell><TableCell>Test Title</TableCell><TableCell align="right">Standard Fee</TableCell><TableCell>Description</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
              <TableBody>
                {tests.map((t) => (
                  <TableRow key={t.id} hover>
                    <TableCell><strong>{t.test_id}</strong></TableCell>
                    <TableCell>{t.title}</TableCell>
                    <TableCell align="right"><strong>{formatCurrency(t.fee)}</strong></TableCell>
                    <TableCell>{t.description || '—'}</TableCell>
                    <TableCell><StatusChip status={t.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

export function ReceiptsPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [branding, setBranding] = useState({});
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [printingId, setPrintingId] = useState(null);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  useEffect(() => {
    Promise.all([api.get('/patients/orders'), api.get('/branding')]).then(([oRes, bRes]) => {
      setOrders(oRes.data.orders || []);
      setBranding(bRes.data.branding || {});
    });
  }, []);

  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { payment_status: paymentFilter } },
    { getDateValue: (o) => o.created_at }
  );

  const openReceipt = async (orderId) => {
    const [rRes, bRes] = await Promise.all([api.get(`/patients/orders/${orderId}/receipt`), api.get('/branding')]);
    setBranding(bRes.data.branding || {});
    setSelectedReceipt(rRes.data.receipt);
  };

  const quickPrintA4 = async (orderId) => {
    setPrintingId(orderId);
    try {
      const [rRes, bRes] = await Promise.all([api.get(`/patients/orders/${orderId}/receipt`), api.get('/branding')]);
      const freshBranding = bRes.data.branding || branding;
      setBranding(freshBranding);
      await printPatientSlipPdf({
        branding: freshBranding,
        order: rRes.data.receipt,
        printedByName: user?.full_name,
      });
    } finally {
      setPrintingId(null);
    }
  };

  return (
    <Box>
      <PageHeader title="Patient Receipts" subtitle="Preserved billing records and printable payment receipts" />
      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by Receipt #, Patient Name, Patient ID, Order ID, or Test..."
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
            totalCount={orders.length}
            filteredCount={filteredOrders.length}
          />
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow><TableCell>Receipt #</TableCell><TableCell>Patient</TableCell><TableCell>Diagnostic Test</TableCell><TableCell align="right">Original Fee</TableCell><TableCell align="right">Discount</TableCell><TableCell align="right">Net Paid</TableCell><TableCell>Status</TableCell><TableCell align="right">Receipt</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredOrders.map((o) => (
                  <TableRow key={o.id} hover>
                    <TableCell><strong>{o.receipt_number}</strong></TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{o.patient_name}</Typography>
                      <Typography variant="caption" display="block" color="text.secondary">
                        {o.guardian_name ? `${[o.guardian_relation, o.guardian_name].filter(Boolean).join(' ')} · ` : ''}
                        {o.patient_id}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <OrderedTestsList
                        orderedTests={o.ordered_tests}
                        fallbackTitle={o.test_title_snapshot}
                        showFees
                      />
                    </TableCell>
                    <TableCell align="right">{formatCurrency(o.test_fee_snapshot)}</TableCell>
                    <TableCell align="right">{formatCurrency(o.discount_amount)}</TableCell>
                    <TableCell align="right">{formatCurrency(o.amount_paid)}</TableCell>
                    <TableCell><StatusChip status={o.payment_status} /></TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end">
                        <Button size="small" variant="outlined" startIcon={<ReceiptLongIcon />} onClick={() => openReceipt(o.id)}>
                          Preview
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<PrintIcon />}
                          disabled={printingId === o.id}
                          onClick={() => quickPrintA4(o.id)}
                        >
                          {printingId === o.id ? 'Preparing...' : 'Print A4'}
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredOrders.length === 0 && (
                  <TableRow><TableCell colSpan={8} align="center" sx={{ py: 4 }}>No matching receipts found.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Dialog open={Boolean(selectedReceipt)} onClose={() => setSelectedReceipt(null)} maxWidth="lg" fullWidth>
        <DialogTitle className="no-print">Official A4 Patient Slip — {selectedReceipt?.receipt_number}</DialogTitle>
        <DialogContent dividers sx={{ bgcolor: '#f1f5f9', p: { xs: 1.5, sm: 3 } }}>
          {selectedReceipt && <PrintableReceipt branding={branding} order={selectedReceipt} printedByName={user?.full_name} />}
        </DialogContent>
        <DialogActions className="no-print" sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Button
            variant="outlined"
            startIcon={<OpenInNewIcon />}
            onClick={() => openPatientSlipPdfTab({ branding, order: selectedReceipt, printedByName: user?.full_name })}
          >
            Open A4 PDF
          </Button>
          <Button
            variant="outlined"
            startIcon={<PictureAsPdfIcon />}
            onClick={() => downloadPatientSlipPdf({ branding, order: selectedReceipt, printedByName: user?.full_name })}
          >
            Download PDF
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            onClick={() => printPatientSlipPdf({ branding, order: selectedReceipt, printedByName: user?.full_name })}
          >
            Print A4 Report
          </Button>
          <Button variant="outlined" color="inherit" onClick={() => setSelectedReceipt(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export function ReceptionReportsPage({ mode = 'ready' }) {
  const [orders, setOrders] = useState([]);
  const [reports, setReports] = useState([]);
  const [branding, setBranding] = useState({});
  const [viewReport, setViewReport] = useState(null);
  const [collectTarget, setCollectTarget] = useState(null);
  const [collectorName, setCollectorName] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [radiologistFilter, setRadiologistFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [paragraphMode, setParagraphMode] = useReportParagraphMode(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const load = useCallback(async () => {
    const brandPromise = api.get('/branding').then((bRes) => setBranding(bRes.data.branding || {}));
    if (mode === 'pending') {
      const [res] = await Promise.all([api.get('/patients/orders', { params: { reportStatus: 'Pending' } }), brandPromise]);
      setOrders(res.data.orders || []);
    } else {
      const [res] = await Promise.all([api.get('/reports'), brandPromise]);
      setReports(res.data.reports || []);
    }
  }, [mode]);

  useEffect(() => { load(); }, [load]);

  const handlePrint = async (report) => {
    try {
      await api.post(`/reports/${report.id}/print`);
      await printRadiologyReportPdf({ branding, report, paragraphMode });
      load();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Unable to log print.', severity: 'error' });
    }
  };

  const handleCollect = async () => {
    if (!collectTarget || !collectorName.trim()) return;
    try {
      const res = await api.patch(`/patients/orders/${collectTarget.order_db_id}/collect-report`, { collected_by_name: collectorName.trim() });
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
      setCollectTarget(null);
      setCollectorName('');
      load();
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Collection failed.', severity: 'error' });
    }
  };

  const titles = {
    pending: ['Pending Reports', 'Registered scans awaiting completion or radiologist finalization'],
    ready: ['Ready Reports', 'Finalized radiology reports ready for printing and patient collection'],
    print: ['Report Printing', 'Print finalized radiology reports for patient delivery'],
    collection: ['Report Collection & Handover', 'Record patient handover of finalized reports'],
    admin: ['All Radiology Reports', 'System-wide overview of draft and finalized medical reports'],
  };
  const [title, subtitle] = titles[mode] || titles.ready;

  const filteredPendingOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { scan_status: statusFilter } },
    { getDateValue: (o) => o.created_at }
  );

  const filteredReports = filterPatientRecords(
    reports,
    { search, dateFrom, dateTo, selects: { effective_status: statusFilter, radiologist_name: radiologistFilter } },
    {
      getDateValue: (r) => r.finalized_at || r.updated_at || r.created_at,
      selectGetters: {
        effective_status: (r) => (r.scan_status === 'Collected' ? 'Collected' : r.status),
      },
    }
  );

  return (
    <Box>
      <PageHeader title={title} subtitle={subtitle} />
      <Card>
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Order ID, Report ID, or test..."
            selectFilters={
              mode === 'pending'
                ? [
                  {
                    key: 'scan_status',
                    label: 'Scan Status',
                    value: statusFilter,
                    onChange: setStatusFilter,
                    options: buildUniqueOptions(orders, 'scan_status', 'All Statuses'),
                  },
                ]
                : [
                  {
                    key: 'effective_status',
                    label: 'Report Status',
                    value: statusFilter,
                    onChange: setStatusFilter,
                    options: [
                      { value: 'All', label: 'All Statuses' },
                      { value: 'Draft', label: 'Draft' },
                      { value: 'Finalized', label: 'Finalized' },
                      { value: 'Collected', label: 'Collected' },
                    ],
                  },
                  {
                    key: 'radiologist_name',
                    label: 'Radiologist',
                    value: radiologistFilter,
                    onChange: setRadiologistFilter,
                    options: buildUniqueOptions(reports, 'radiologist_name', 'All Radiologists'),
                  },
                ]
            }
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            totalCount={mode === 'pending' ? orders.length : reports.length}
            filteredCount={mode === 'pending' ? filteredPendingOrders.length : filteredReports.length}
          />
          {mode === 'pending' ? (
            <TableContainer>
              <Table size="small">
                <TableHead><TableRow><TableCell>Order ID</TableCell><TableCell>Patient</TableCell><TableCell>Test</TableCell><TableCell>Status</TableCell><TableCell>Registered</TableCell></TableRow></TableHead>
                <TableBody>
                  {filteredPendingOrders.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell>{o.order_id}</TableCell>
                      <TableCell>
                      <Typography variant="body2" fontWeight={600}>{o.patient_name}</Typography>
                      <Typography variant="caption" display="block" color="text.secondary">
                        {o.guardian_name ? `${[o.guardian_relation, o.guardian_name].filter(Boolean).join(' ')} · ` : ''}
                        {o.patient_id}
                      </Typography>
                    </TableCell>
                      <TableCell>
                        <OrderedTestsList
                          orderedTests={o.ordered_tests}
                          fallbackTitle={o.test_title_snapshot}
                          fallbackIds={o.test_id_snapshot}
                        />
                      </TableCell>
                      <TableCell><StatusChip status={o.scan_status} /></TableCell>
                      <TableCell>{formatDateTime(o.created_at)}</TableCell>
                    </TableRow>
                  ))}
                  {filteredPendingOrders.length === 0 && <TableRow><TableCell colSpan={5} align="center" sx={{ py: 4 }}>No pending reports matching filter.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead><TableRow><TableCell>Report ID</TableCell><TableCell>Patient &amp; Order</TableCell><TableCell>Test</TableCell><TableCell>Radiologist</TableCell><TableCell>Status</TableCell><TableCell>Prints / Collected</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
                <TableBody>
                  {filteredReports.map((r) => (
                    <TableRow key={r.id} hover>
                      <TableCell><strong>{r.report_id}</strong></TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {r.patient_name} ({r.patient_id})
                        </Typography>
                        {r.guardian_name && (
                          <Typography variant="caption" display="block" color="text.secondary">
                            {[r.guardian_relation, r.guardian_name].filter(Boolean).join(' ')}
                          </Typography>
                        )}
                        <Typography variant="caption" display="block" color="text.secondary">{r.order_id}</Typography>
                      </TableCell>
                      <TableCell>
                        <OrderedTestsList
                          orderedTests={r.ordered_tests}
                          fallbackTitle={r.test_title_snapshot}
                          fallbackIds={r.test_id_snapshot}
                        />
                      </TableCell>
                      <TableCell>{r.radiologist_name || '—'}</TableCell>
                      <TableCell><StatusChip status={r.scan_status === 'Collected' ? 'Collected' : r.status} /></TableCell>
                      <TableCell>
                        <Typography variant="caption" display="block">Prints: {r.printed_count || 0}</Typography>
                        {r.report_collected_by_name && <Typography variant="caption" color="success.main">Collected by {r.report_collected_by_name}</Typography>}
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={() => setViewReport(r)}>View / Print</Button>
                          {r.status === 'Finalized' && r.scan_status !== 'Collected' && (
                            <Button size="small" variant="contained" color="success" startIcon={<CheckCircleIcon />} onClick={() => { setCollectTarget(r); setCollectorName(r.patient_name || ''); }}>
                              Mark Collected
                            </Button>
                          )}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredReports.length === 0 && <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4 }}>No reports matching filter.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(viewReport)} onClose={() => setViewReport(null)} maxWidth="lg" fullWidth>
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
          {viewReport?.status === 'Finalized' && (
            <>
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
              <Button variant="contained" startIcon={<PrintIcon />} onClick={() => handlePrint(viewReport)}>
                Print A4 Report
              </Button>
            </>
          )}
          <Button variant="outlined" color="inherit" onClick={() => setViewReport(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(collectTarget)} onClose={() => setCollectTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Record Report Collection</DialogTitle>
        <DialogContent dividers>
          <TextField fullWidth required label="Collected By (Patient / Attendant Name)" value={collectorName} onChange={(e) => setCollectorName(e.target.value)} sx={{ mt: 1 }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCollectTarget(null)}>Cancel</Button>
          <Button variant="contained" color="success" onClick={handleCollect} disabled={!collectorName.trim()}>Confirm Collection</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}
