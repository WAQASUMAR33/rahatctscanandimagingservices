'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid2 as Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import EditIcon from '@mui/icons-material/Edit';
import api from '@/services/api';
import { formatCurrency } from '@/utils/format';

const GUARDIAN_RELATIONS = [
  { value: 'S/O', label: 'S/O (Son of)' },
  { value: 'D/O', label: 'D/O (Daughter of)' },
  { value: 'W/O', label: 'W/O (Wife of)' },
  { value: 'C/O', label: 'C/O (Care of)' },
];

const SCAN_STATUSES = [
  'Pending',
  'Registered',
  'Verified',
  'In Progress',
  'Scan Completed',
  'DICOM Done',
  'Images Verified',
  'Ready for Reporting',
  'Reported',
  'Collected',
  'Roll Back',
  'Deleted',
];

const PAYMENT_METHODS = ['Cash', 'Card', 'Bank Transfer', 'Online'];
const PRIORITIES = ['Routine', 'Urgent', 'STAT'];

function buildOrderForm(order) {
  if (!order) return null;
  const testIds =
    Array.isArray(order.ordered_tests) && order.ordered_tests.length > 0
      ? order.ordered_tests.map((t) => Number(t.test_db_id)).filter(Boolean)
      : order.test_db_id
        ? [Number(order.test_db_id)]
        : [];
  return {
    id: order.id,
    order_id: order.order_id,
    receipt_number: order.receipt_number || '',
    test_db_ids: testIds,
    discount_amount: Number(order.discount_amount || 0),
    discount_reason: order.discount_reason || '',
    discount_authorized_by: order.discount_authorized_by || '',
    amount_paid: Number(order.amount_paid || 0),
    payment_method: order.payment_method || 'Cash',
    priority: order.priority || 'Routine',
    scan_status: order.scan_status || 'Pending',
    assigned_technician_id: order.assigned_technician_id || '',
    assigned_radiologist_id: order.assigned_radiologist_id || '',
    technician_notes: order.technician_notes || '',
    report_collected_by_name: order.report_collected_by_name || '',
  };
}

export default function AdminEditPatientDialog({
  open,
  patientDbId,
  initialOrderId = null,
  onClose,
  onSaved,
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [patientMeta, setPatientMeta] = useState(null);
  const [orders, setOrders] = useState([]);
  const [tests, setTests] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [radiologists, setRadiologists] = useState([]);
  const [authorizers, setAuthorizers] = useState([]);

  const [patientForm, setPatientForm] = useState({
    full_name: '',
    guardian_relation: 'S/O',
    guardian_name: '',
    age: '',
    gender: 'Male',
    phone: '',
    cnic_or_id: '',
    address: '',
    referred_doctor_id: '',
    referred_by: '',
    clinical_history: '',
  });
  const [orderForm, setOrderForm] = useState(null);

  useEffect(() => {
    if (!open || !patientDbId) return;
    let active = true;
    setLoading(true);
    setError('');
    api
      .get(`/patients/${patientDbId}`)
      .then((res) => {
        if (!active) return;
        const p = res.data.patient;
        const ords = res.data.orders || [];
        setPatientMeta(p);
        setOrders(ords);
        setTests(res.data.tests || []);
        setDoctors(res.data.doctors || []);
        setTechnicians(res.data.technicians || []);
        setRadiologists(res.data.radiologists || []);
        setAuthorizers(res.data.authorizers || []);

        setPatientForm({
          full_name: p.full_name || '',
          guardian_relation: p.guardian_relation || (p.gender === 'Female' ? 'D/O' : 'S/O'),
          guardian_name: p.guardian_name || '',
          age: p.age ?? '',
          gender: p.gender || 'Male',
          phone: p.phone || '',
          cnic_or_id: p.cnic_or_id || '',
          address: p.address || '',
          referred_doctor_id: p.referred_doctor_id || '',
          referred_by: p.referred_by || '',
          clinical_history: p.clinical_history || '',
        });

        const chosen =
          (initialOrderId && ords.find((o) => Number(o.id) === Number(initialOrderId))) ||
          ords[0] ||
          null;
        setOrderForm(buildOrderForm(chosen));
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load full patient record.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, patientDbId, initialOrderId]);

  const selectedTestObjects = useMemo(() => {
    if (!orderForm?.test_db_ids?.length) return [];
    const byId = new Map(tests.map((t) => [Number(t.id), t]));
    return orderForm.test_db_ids.map((id) => byId.get(Number(id))).filter(Boolean);
  }, [orderForm?.test_db_ids, tests]);

  const grossFee = useMemo(
    () => selectedTestObjects.reduce((sum, t) => sum + Number(t.fee || 0), 0),
    [selectedTestObjects]
  );
  const safeDiscount = Math.min(Math.max(0, Number(orderForm?.discount_amount || 0)), grossFee);
  const netFee = Math.max(0, grossFee - safeDiscount);
  const amountPaidNum = Math.min(netFee, Math.max(0, Number(orderForm?.amount_paid || 0)));
  const balanceDue = Math.max(0, netFee - amountPaidNum);
  const computedPaymentStatus = amountPaidNum >= netFee ? 'Paid' : amountPaidNum > 0 ? 'Partial' : 'Unpaid';

  const handleOrderSelectChange = (newOrderId) => {
    const chosen = orders.find((o) => Number(o.id) === Number(newOrderId)) || null;
    setOrderForm(buildOrderForm(chosen));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!patientDbId) return;
    setError('');

    if (orderForm && (!orderForm.test_db_ids || orderForm.test_db_ids.length === 0)) {
      setError('Please select at least one diagnostic test for the order.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...patientForm,
        age: Number(patientForm.age),
        referred_doctor_id: patientForm.referred_doctor_id ? Number(patientForm.referred_doctor_id) : null,
        order: orderForm
          ? {
              ...orderForm,
              discount_amount: Number(orderForm.discount_amount || 0),
              discount_authorized_by: orderForm.discount_authorized_by ? Number(orderForm.discount_authorized_by) : null,
              amount_paid: Number(orderForm.amount_paid || 0),
              assigned_technician_id: orderForm.assigned_technician_id ? Number(orderForm.assigned_technician_id) : null,
              assigned_radiologist_id: orderForm.assigned_radiologist_id ? Number(orderForm.assigned_radiologist_id) : null,
            }
          : undefined,
      };
      const res = await api.patch(`/patients/${patientDbId}`, payload);
      onSaved?.(res.data.message || 'Patient record updated successfully.');
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update patient record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !saving && onClose?.()}
      maxWidth="md"
      fullWidth
      PaperProps={{ sx: { borderRadius: 0 } }}
    >
      <Box component="form" onSubmit={handleSubmit}>
        <DialogTitle sx={{ borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <EditIcon color="primary" fontSize="small" />
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>
                Edit Patient Record (Admin Only) {patientMeta?.patient_id ? `— ${patientMeta.patient_id}` : ''}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Modify demographics, guardian, referral, diagnostic tests, billing, assignments, and workflow status
              </Typography>
            </Box>
          </Stack>
        </DialogTitle>

        <DialogContent dividers sx={{ py: 2.5 }}>
          {error && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 0 }}>
              {error}
            </Alert>
          )}

          {loading ? (
            <Box sx={{ py: 6, textAlign: 'center' }}>
              <CircularProgress size={32} />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                Loading complete patient record...
              </Typography>
            </Box>
          ) : (
            <Stack spacing={2.5}>
              {/* Section 1: Patient & Guardian Demographics */}
              <Box>
                <Typography variant="subtitle2" fontWeight={700} color="primary.dark" sx={{ mb: 1.5 }}>
                  1. Patient &amp; Guardian Demographics
                </Typography>
                <Grid container spacing={1.8}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      size="small"
                      required
                      label="Patient Full Name"
                      value={patientForm.full_name}
                      onChange={(e) => setPatientForm((p) => ({ ...p, full_name: e.target.value }))}
                    />
                  </Grid>
                  <Grid size={{ xs: 5, sm: 2.5 }}>
                    <TextField
                      fullWidth
                      select
                      size="small"
                      label="Relation"
                      value={patientForm.guardian_relation}
                      onChange={(e) => setPatientForm((p) => ({ ...p, guardian_relation: e.target.value }))}
                    >
                      {GUARDIAN_RELATIONS.map((rel) => (
                        <MenuItem key={rel.value} value={rel.value}>
                          {rel.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 7, sm: 3.5 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Father / Husband / Guardian Name"
                      value={patientForm.guardian_name}
                      onChange={(e) => setPatientForm((p) => ({ ...p, guardian_name: e.target.value }))}
                    />
                  </Grid>
                  <Grid size={{ xs: 4, sm: 2.5 }}>
                    <TextField
                      fullWidth
                      size="small"
                      required
                      type="number"
                      label="Age (Years)"
                      inputProps={{ min: 0, max: 130 }}
                      value={patientForm.age}
                      onChange={(e) => setPatientForm((p) => ({ ...p, age: e.target.value }))}
                    />
                  </Grid>
                  <Grid size={{ xs: 8, sm: 3 }}>
                    <TextField
                      fullWidth
                      select
                      size="small"
                      required
                      label="Gender"
                      value={patientForm.gender}
                      onChange={(e) => setPatientForm((p) => ({ ...p, gender: e.target.value }))}
                    >
                      <MenuItem value="Male">Male</MenuItem>
                      <MenuItem value="Female">Female</MenuItem>
                      <MenuItem value="Other">Other</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3.5 }}>
                    <TextField
                      fullWidth
                      size="small"
                      required
                      label="Phone Number"
                      value={patientForm.phone}
                      onChange={(e) => setPatientForm((p) => ({ ...p, phone: e.target.value }))}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="CNIC / ID"
                      value={patientForm.cnic_or_id}
                      onChange={(e) => setPatientForm((p) => ({ ...p, cnic_or_id: e.target.value }))}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Address"
                      value={patientForm.address}
                      onChange={(e) => setPatientForm((p) => ({ ...p, address: e.target.value }))}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <TextField
                      fullWidth
                      select
                      size="small"
                      label="Referred Doctor Account"
                      value={patientForm.referred_doctor_id}
                      onChange={(e) => {
                        const docId = e.target.value;
                        const doc = doctors.find((d) => String(d.id) === String(docId));
                        setPatientForm((p) => ({
                          ...p,
                          referred_doctor_id: docId,
                          referred_by: doc ? doc.full_name : p.referred_by,
                        }));
                      }}
                    >
                      <MenuItem value="">Self / Custom Name</MenuItem>
                      {doctors.map((d) => (
                        <MenuItem key={d.id} value={d.id}>
                          {d.full_name}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Referred By (Text)"
                      value={patientForm.referred_by}
                      onChange={(e) =>
                        setPatientForm((p) => ({
                          ...p,
                          referred_by: e.target.value,
                          referred_doctor_id: '',
                        }))
                      }
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      minRows={2}
                      label="Clinical History / Indication"
                      value={patientForm.clinical_history}
                      onChange={(e) => setPatientForm((p) => ({ ...p, clinical_history: e.target.value }))}
                    />
                  </Grid>
                </Grid>
              </Box>

              {/* Section 2 & 3: Order Tests, Workflow, Assignments & Billing */}
              {orderForm && (
                <>
                  <Divider />
                  <Box>
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      justifyContent="space-between"
                      alignItems={{ sm: 'center' }}
                      spacing={1}
                      sx={{ mb: 1.5 }}
                    >
                      <Typography variant="subtitle2" fontWeight={700} color="primary.dark">
                        2. Scan Order, Diagnostic Tests &amp; Staff Assignments ({orderForm.order_id})
                      </Typography>
                      {orders.length > 1 && (
                        <TextField
                          select
                          size="small"
                          label="Select Order to Edit"
                          value={orderForm.id}
                          onChange={(e) => handleOrderSelectChange(e.target.value)}
                          sx={{ minWidth: 230 }}
                        >
                          {orders.map((o) => (
                            <MenuItem key={o.id} value={o.id}>
                              {o.order_id} · {o.receipt_number || 'No Receipt'} ({o.scan_status})
                            </MenuItem>
                          ))}
                        </TextField>
                      )}
                    </Stack>

                    <Grid container spacing={1.8}>
                      <Grid size={{ xs: 12 }}>
                        <Autocomplete
                          multiple
                          size="small"
                          options={tests}
                          value={selectedTestObjects}
                          isOptionEqualToValue={(opt, val) => Number(opt.id) === Number(val.id)}
                          getOptionLabel={(opt) => `${opt.test_id} — ${opt.test_title} (${formatCurrency(opt.fee)})`}
                          onChange={(_, newValues) => {
                            const newIds = newValues.map((t) => Number(t.id));
                            const newGross = newValues.reduce((s, t) => s + Number(t.fee || 0), 0);
                            setOrderForm((prev) => {
                              const nextDiscount = Math.min(Number(prev.discount_amount || 0), newGross);
                              const nextNet = Math.max(0, newGross - nextDiscount);
                              const wasFullyPaid =
                                Number(prev.amount_paid || 0) >= Math.max(0, grossFee - Number(prev.discount_amount || 0));
                              return {
                                ...prev,
                                test_db_ids: newIds,
                                discount_amount: nextDiscount,
                                amount_paid: wasFullyPaid ? nextNet : Math.min(Number(prev.amount_paid || 0), nextNet),
                              };
                            });
                          }}
                          renderTags={(value, getTagProps) =>
                            value.map((option, index) => {
                              const { key, ...tagProps } = getTagProps({ index });
                              return (
                                <Chip
                                  key={key}
                                  size="small"
                                  label={`${option.test_title} (${formatCurrency(option.fee)})`}
                                  sx={{ borderRadius: 0 }}
                                  {...tagProps}
                                />
                              );
                            })
                          }
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              label="Ordered CT Diagnostic Tests"
                              placeholder="Search & add or remove tests..."
                            />
                          )}
                        />
                      </Grid>

                      <Grid size={{ xs: 6, sm: 3 }}>
                        <TextField
                          fullWidth
                          select
                          size="small"
                          label="Priority"
                          value={orderForm.priority}
                          onChange={(e) => setOrderForm((p) => ({ ...p, priority: e.target.value }))}
                        >
                          {PRIORITIES.map((pr) => (
                            <MenuItem key={pr} value={pr}>
                              {pr}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <TextField
                          fullWidth
                          select
                          size="small"
                          label="Scan / Workflow Status"
                          value={orderForm.scan_status}
                          onChange={(e) => setOrderForm((p) => ({ ...p, scan_status: e.target.value }))}
                        >
                          {SCAN_STATUSES.map((st) => (
                            <MenuItem key={st} value={st}>
                              {st}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 3 }}>
                        <TextField
                          fullWidth
                          select
                          size="small"
                          label="Assigned Technologist"
                          value={orderForm.assigned_technician_id}
                          onChange={(e) => setOrderForm((p) => ({ ...p, assigned_technician_id: e.target.value }))}
                        >
                          <MenuItem value="">Unassigned</MenuItem>
                          {technicians.map((t) => (
                            <MenuItem key={t.id} value={t.id}>
                              {t.full_name}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 3 }}>
                        <TextField
                          fullWidth
                          select
                          size="small"
                          label="Assigned Radiologist"
                          value={orderForm.assigned_radiologist_id}
                          onChange={(e) => setOrderForm((p) => ({ ...p, assigned_radiologist_id: e.target.value }))}
                        >
                          <MenuItem value="">Unassigned</MenuItem>
                          {radiologists.map((r) => (
                            <MenuItem key={r.id} value={r.id}>
                              {r.full_name}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Technologist Notes"
                          value={orderForm.technician_notes}
                          onChange={(e) => setOrderForm((p) => ({ ...p, technician_notes: e.target.value }))}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Report Collected By (Name)"
                          value={orderForm.report_collected_by_name}
                          onChange={(e) => setOrderForm((p) => ({ ...p, report_collected_by_name: e.target.value }))}
                        />
                      </Grid>
                    </Grid>
                  </Box>

                  <Divider />

                  {/* Section 3: Billing & Payment Adjustments */}
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700} color="primary.dark" sx={{ mb: 1.5 }}>
                      3. Billing, Discount &amp; Payment Adjustments
                    </Typography>
                    <Grid container spacing={1.8}>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <TextField
                          fullWidth
                          size="small"
                          type="number"
                          label="Discount (PKR)"
                          inputProps={{ min: 0, max: grossFee }}
                          value={orderForm.discount_amount}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value || 0));
                            const nextNet = Math.max(0, grossFee - Math.min(val, grossFee));
                            setOrderForm((p) => ({
                              ...p,
                              discount_amount: val,
                              amount_paid: Math.min(Number(p.amount_paid || 0), nextNet),
                            }));
                          }}
                        />
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <TextField
                          fullWidth
                          size="small"
                          type="number"
                          label="Amount Paid (PKR)"
                          inputProps={{ min: 0, max: netFee }}
                          value={orderForm.amount_paid}
                          onChange={(e) => setOrderForm((p) => ({ ...p, amount_paid: e.target.value }))}
                        />
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <TextField
                          fullWidth
                          select
                          size="small"
                          label="Payment Method"
                          value={orderForm.payment_method}
                          onChange={(e) => setOrderForm((p) => ({ ...p, payment_method: e.target.value }))}
                        >
                          {PAYMENT_METHODS.map((pm) => (
                            <MenuItem key={pm} value={pm}>
                              {pm}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <TextField
                          fullWidth
                          select
                          size="small"
                          label="Discount Authorized By"
                          value={orderForm.discount_authorized_by}
                          onChange={(e) => setOrderForm((p) => ({ ...p, discount_authorized_by: e.target.value }))}
                        >
                          <MenuItem value="">None</MenuItem>
                          {authorizers.map((a) => (
                            <MenuItem key={a.id} value={a.id}>
                              {a.full_name}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Discount Reason"
                          value={orderForm.discount_reason}
                          onChange={(e) => setOrderForm((p) => ({ ...p, discount_reason: e.target.value }))}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Box
                          sx={{
                            p: 1.2,
                            bgcolor: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 1,
                          }}
                        >
                          <Typography variant="caption">
                            Gross: <strong>{formatCurrency(grossFee)}</strong> · Net:{' '}
                            <strong>{formatCurrency(netFee)}</strong> · Due:{' '}
                            <strong style={{ color: balanceDue > 0 ? '#dc2626' : '#15803d' }}>
                              {formatCurrency(balanceDue)}
                            </strong>
                          </Typography>
                          <Chip
                            size="small"
                            label={computedPaymentStatus}
                            color={
                              computedPaymentStatus === 'Paid'
                                ? 'success'
                                : computedPaymentStatus === 'Partial'
                                  ? 'warning'
                                  : 'error'
                            }
                            sx={{ borderRadius: 0, fontWeight: 700 }}
                          />
                        </Box>
                      </Grid>
                    </Grid>
                  </Box>
                </>
              )}
            </Stack>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 2.5, py: 1.5, bgcolor: '#f8fafc' }}>
          <Button variant="outlined" color="inherit" disabled={saving} onClick={() => onClose?.()} sx={{ borderRadius: 0 }}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            startIcon={<SaveIcon />}
            disabled={loading || saving}
            sx={{ borderRadius: 0, fontWeight: 700 }}
          >
            {saving ? 'Saving Changes...' : 'Save All Changes'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
