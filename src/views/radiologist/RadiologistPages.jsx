'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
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
  LinearProgress,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Skeleton,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EditNoteIcon from '@mui/icons-material/EditNote';
import DownloadIcon from '@mui/icons-material/Download';
import SaveIcon from '@mui/icons-material/Save';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import DraftsIcon from '@mui/icons-material/Drafts';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import VerticalSplitIcon from '@mui/icons-material/VerticalSplit';
import BookmarkAddIcon from '@mui/icons-material/BookmarkAdd';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import PreviewIcon from '@mui/icons-material/Preview';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PrintIcon from '@mui/icons-material/Print';
import RefreshIcon from '@mui/icons-material/Refresh';
import BoltIcon from '@mui/icons-material/Bolt';
import CloudDoneIcon from '@mui/icons-material/CloudDone';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import ReplayIcon from '@mui/icons-material/Replay';
import api, { getAuthFileUrl } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useBranding } from '@/context/BrandingContext';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import StatusChip from '@/components/StatusChip';
import ConfirmDialog from '@/components/ConfirmDialog';
import SearchableSelect from '@/components/SearchableSelect';
import OrderedTestsList from '@/components/OrderedTestsList';
import PatientFilterBar, { buildUniqueOptions, filterPatientRecords } from '@/components/PatientFilterBar';
import RichTextEditor from '@/components/RichTextEditor';
import RadiantDicomViewer from '@/components/RadiantDicomViewer';
import PrintableRadiologyReport from '@/components/PrintableRadiologyReport';
import ReportFormatToggle, { useReportParagraphMode } from '@/components/ReportFormatToggle';

const Cornerstone3DViewer = dynamic(() => import('@/components/Cornerstone3DViewer'), {
  ssr: false,
  loading: () => (
    <Box
      sx={{
        height: 'calc(100vh - 108px)',
        minHeight: 580,
        bgcolor: '#05080f',
        border: '1px solid #1e293b',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Typography sx={{ color: '#34d399', fontFamily: 'monospace', fontSize: '0.86rem' }}>
        Initializing Cornerstone3D GPU Workstation...
      </Typography>
    </Box>
  ),
});
import {
  downloadRadiologyReportPdf,
  openRadiologyReportPdfTab,
  printRadiologyReportPdf,
} from '@/lib/pdf/radiologyReportPdf';
import { CT_FINDINGS_TEMPLATES, stripHtmlToText } from '@/lib/utils/richText';
import { studyPrefetchManager } from '@/lib/dicom/studyPrefetchCache';
import { formatBytes, formatDateTime } from '@/utils/format';

const TEMPLATE_CATEGORIES = [
  'CT Brain',
  'CT Chest / HRCT',
  'CT Abdomen & Pelvis',
  'CT KUB',
  'CT Spine',
  'CT Neck / ENT',
  'CT Angiography',
  'CT Limbs / 3D',
  'General CT',
];

const DEFAULT_TECHNIQUE =
  'Helical CT scan performed on Hitachi CT Scanner (Japan) with axial and multiplanar reconstructions.';

function RadiologyReportPreviewDialog({ open, onClose, report, isDraft = false }) {
  const { branding } = useBranding();
  const [busyPdf, setBusyPdf] = useState(false);
  const [paragraphMode, setParagraphMode] = useReportParagraphMode(true);

  const runPdf = async (fn) => {
    if (!report) return;
    setBusyPdf(true);
    try {
      await fn({ branding, report, paragraphMode });
    } finally {
      setBusyPdf(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth PaperProps={{ sx: { borderRadius: 0 } }}>
      <DialogTitle sx={{ py: 1.5, borderBottom: '1px solid #e2e8f0' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1}>
          <Box>
            <Typography variant="subtitle1" fontWeight={800} sx={{ color: '#07364a' }}>
              Official A4 Radiology Report Preview — {report?.report_id || 'Draft Preview'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {report?.patient_name || 'Patient'} · {report?.order_id || '—'} · Exact layout as printed &amp; released to Reception
            </Typography>
          </Box>
          <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
            <ReportFormatToggle paragraphMode={paragraphMode} onChange={setParagraphMode} />
            <StatusChip status={report?.status || (isDraft ? 'Draft' : 'Finalized')} />
          </Stack>
        </Stack>
      </DialogTitle>
      <DialogContent dividers sx={{ bgcolor: '#f1f5f9', p: { xs: 1.5, sm: 3 } }}>
        {isDraft && (
          <Alert severity="info" sx={{ mb: 2, borderRadius: 0 }}>
            <strong>Live Draft Preview:</strong> Review your formatting, headings, and impression below before saving or finalizing the report.
          </Alert>
        )}
        {report && <PrintableRadiologyReport branding={branding} report={report} paragraphMode={paragraphMode} />}
      </DialogContent>
      <DialogActions sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
        <Button
          variant="outlined"
          startIcon={<OpenInNewIcon />}
          disabled={busyPdf || !report}
          onClick={() => runPdf(openRadiologyReportPdfTab)}
          sx={{ borderRadius: 0 }}
        >
          Open A4 PDF
        </Button>
        <Button
          variant="outlined"
          startIcon={<PictureAsPdfIcon />}
          disabled={busyPdf || !report}
          onClick={() => runPdf(downloadRadiologyReportPdf)}
          sx={{ borderRadius: 0 }}
        >
          Download PDF
        </Button>
        <Button
          variant="contained"
          startIcon={<PrintIcon />}
          disabled={busyPdf || !report}
          onClick={() => runPdf(printRadiologyReportPdf)}
          sx={{ borderRadius: 0 }}
        >
          Print A4 Report
        </Button>
        <Button onClick={onClose} sx={{ borderRadius: 0 }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function ReportTemplatesDialog({
  open,
  onClose,
  templates = [],
  onRefresh,
  onApplyTemplate,
  initialDraft = null,
}) {
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tplForm, setTplForm] = useState({
    title: '',
    category: 'CT Brain',
    technique: DEFAULT_TECHNIQUE,
    findings_html: '',
    impression_html: '',
    recommendations_html: '',
    is_shared: true,
  });

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialDraft) {
      setEditingId(null);
      setTplForm({
        title: initialDraft.title || '',
        category: initialDraft.category || 'General CT',
        technique: initialDraft.technique || DEFAULT_TECHNIQUE,
        findings_html: initialDraft.findings || '',
        impression_html: initialDraft.impression || '',
        recommendations_html: initialDraft.recommendations || '',
        is_shared: true,
      });
    } else {
      setEditingId(null);
      setTplForm({
        title: '',
        category: 'CT Brain',
        technique: DEFAULT_TECHNIQUE,
        findings_html: '',
        impression_html: '',
        recommendations_html: '',
        is_shared: true,
      });
    }
  }, [open, initialDraft]);

  const startNew = () => {
    setEditingId(null);
    setError('');
    setTplForm({
      title: '',
      category: 'CT Brain',
      technique: DEFAULT_TECHNIQUE,
      findings_html: '',
      impression_html: '',
      recommendations_html: '',
      is_shared: true,
    });
  };

  const startEdit = (tpl) => {
    setEditingId(tpl.id);
    setError('');
    setTplForm({
      title: tpl.title || '',
      category: tpl.category || 'General CT',
      technique: tpl.technique || '',
      findings_html: tpl.findings_html || '',
      impression_html: tpl.impression_html || '',
      recommendations_html: tpl.recommendations_html || '',
      is_shared: tpl.is_shared !== 0,
    });
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    setError('');
    if (!tplForm.title.trim() || !stripHtmlToText(tplForm.findings_html)) {
      setError('Template title and findings text are required.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await api.patch(`/reports/templates/${editingId}`, tplForm);
      } else {
        await api.post('/reports/templates', tplForm);
      }
      await onRefresh();
      startNew();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async (tpl) => {
    if (!window.confirm(`Delete custom template "${tpl.title}"?`)) return;
    try {
      await api.delete(`/reports/templates/${tpl.id}`);
      if (editingId === tpl.id) startNew();
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete template.');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth PaperProps={{ sx: { borderRadius: 0 } }}>
      <DialogTitle sx={{ fontWeight: 800, pb: 1 }}>
        Custom CT Report Templates Manager
      </DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={2.5}>
          {/* Left: Saved Templates Library */}
          <Grid size={{ xs: 12, md: 5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="subtitle2" fontWeight={700}>
                Saved Templates ({templates.length})
              </Typography>
              <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={startNew} sx={{ borderRadius: 0 }}>
                New Template
              </Button>
            </Stack>
            <Box sx={{ maxHeight: 480, overflowY: 'auto', border: '1px solid #e2e8f0' }}>
              {templates.length === 0 ? (
                <Box sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>
                  <Typography variant="body2">
                    No custom saved templates yet. Create your frequently used normal/abnormal CT templates on the right!
                  </Typography>
                </Box>
              ) : (
                templates.map((tpl) => (
                  <Box
                    key={tpl.id}
                    sx={{
                      p: 1.4,
                      borderBottom: '1px solid #e2e8f0',
                      bgcolor: editingId === tpl.id ? '#f0f9ff' : '#ffffff',
                      '&:hover': { bgcolor: editingId === tpl.id ? '#f0f9ff' : '#f8fafc' },
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" fontWeight={700} noWrap>
                          {tpl.title}
                        </Typography>
                        <Stack direction="row" spacing={0.7} alignItems="center" sx={{ mt: 0.4 }} flexWrap="wrap">
                          <Chip size="small" label={tpl.category || 'General CT'} sx={{ height: 20, fontSize: '0.68rem', borderRadius: 0 }} />
                          <Typography variant="caption" color="text.secondary">
                            {tpl.is_shared ? 'Shared' : 'Private'}
                            {tpl.created_by_name ? ` · ${tpl.created_by_name}` : ''}
                          </Typography>
                        </Stack>
                      </Box>
                      <Stack direction="row" spacing={0.4}>
                        {onApplyTemplate && (
                          <Button
                            size="small"
                            variant="contained"
                            onClick={() => {
                              onApplyTemplate(tpl);
                              onClose();
                            }}
                            sx={{ borderRadius: 0, minWidth: 'auto', px: 1, fontSize: '0.72rem' }}
                          >
                            Apply
                          </Button>
                        )}
                        <Tooltip title="Edit Template">
                          <IconButton size="small" onClick={() => startEdit(tpl)} sx={{ borderRadius: 0 }}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Template">
                          <IconButton size="small" color="error" onClick={() => handleDeleteTemplate(tpl)} sx={{ borderRadius: 0 }}>
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </Stack>
                  </Box>
                ))
              )}
            </Box>
          </Grid>

          {/* Right: Create / Edit Template Form */}
          <Grid size={{ xs: 12, md: 7 }}>
            <Box component="form" onSubmit={handleSaveTemplate}>
              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.2 }}>
                {editingId ? 'Edit Saved Template' : 'Create / Save New CT Template'}
              </Typography>
              {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 12, sm: 7 }}>
                  <TextField
                    fullWidth
                    size="small"
                    required
                    label="Template Name"
                    placeholder="e.g. Normal CT Brain Plain (Adult)"
                    value={tplForm.title}
                    onChange={(e) => setTplForm((p) => ({ ...p, title: e.target.value }))}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 5 }}>
                  <TextField
                    fullWidth
                    select
                    size="small"
                    label="Category"
                    value={tplForm.category}
                    onChange={(e) => setTplForm((p) => ({ ...p, category: e.target.value }))}
                  >
                    {TEMPLATE_CATEGORIES.map((cat) => (
                      <MenuItem key={cat} value={cat}>{cat}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`tpl-tech-${editingId || 'new'}-${open}`}
                    compact
                    minHeight={56}
                    label="Default Technique (Optional)"
                    value={tplForm.technique}
                    onChange={(val) => setTplForm((p) => ({ ...p, technique: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`tpl-find-${editingId || 'new'}-${open}`}
                    required
                    compact
                    minHeight={135}
                    label="Findings Template"
                    placeholder="Write or dictate standard structured CT findings..."
                    value={tplForm.findings_html}
                    onChange={(val) => setTplForm((p) => ({ ...p, findings_html: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`tpl-imp-${editingId || 'new'}-${open}`}
                    compact
                    minHeight={72}
                    label="Default Impression (Optional)"
                    placeholder="Standard impression / conclusion..."
                    value={tplForm.impression_html}
                    onChange={(val) => setTplForm((p) => ({ ...p, impression_html: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={Boolean(tplForm.is_shared)}
                        onChange={(e) => setTplForm((p) => ({ ...p, is_shared: e.target.checked }))}
                      />
                    }
                    label="Share this template with all center Radiologists"
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Stack direction="row" spacing={1.5}>
                    <Button type="submit" variant="contained" startIcon={<SaveIcon />} disabled={saving} sx={{ borderRadius: 0 }}>
                      {saving ? 'Saving...' : editingId ? 'Update Template' : 'Save Template'}
                    </Button>
                    {editingId && (
                      <Button variant="outlined" onClick={startNew} sx={{ borderRadius: 0 }}>
                        Cancel Edit
                      </Button>
                    )}
                  </Stack>
                </Grid>
              </Grid>
            </Box>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ borderRadius: 0 }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Compact Side-by-Side Split Report Editor Panel shown directly alongside RadiantDicomViewer.
 */
function SplitReportEditorPanel({ orderId, studyId, study, customTemplates, onOpenTemplates, onSaveAsTemplate, onReportSaved, onNotify }) {
  const { user } = useAuth();
  const [existingReport, setExistingReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [form, setForm] = useState({
    clinical_indication: '',
    technique: DEFAULT_TECHNIQUE,
    findings: '',
    impression: '',
    recommendations: '',
  });

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    setLoading(true);
    api
      .get(`/reports/by-order/${orderId}`)
      .then((res) => {
        if (!active) return;
        const rep = res.data.report;
        setExistingReport(rep);
        if (rep) {
          setForm({
            clinical_indication: rep.clinical_indication || '',
            technique: rep.technique || '',
            findings: rep.findings || '',
            impression: rep.impression || '',
            recommendations: rep.recommendations || '',
          });
        } else {
          setForm({
            clinical_indication: study?.clinical_history || '',
            technique: DEFAULT_TECHNIQUE,
            findings: '',
            impression: '',
            recommendations: '',
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, study?.clinical_history]);

  const applyCustomTemplate = (tpl) => {
    setForm((prev) => ({
      ...prev,
      technique: tpl.technique && stripHtmlToText(tpl.technique) ? tpl.technique : prev.technique,
      findings: tpl.findings_html || prev.findings,
      impression: tpl.impression_html && stripHtmlToText(tpl.impression_html) ? tpl.impression_html : prev.impression,
      recommendations:
        tpl.recommendations_html && stripHtmlToText(tpl.recommendations_html)
          ? tpl.recommendations_html
          : prev.recommendations,
    }));
    onNotify?.(`Applied template "${tpl.title}"`, 'info');
  };

  const handleSave = async (status) => {
    if (!orderId) return;
    if (status === 'Finalized' && (!stripHtmlToText(form.findings) || !stripHtmlToText(form.impression))) {
      setConfirmFinalize(false);
      onNotify?.('Findings and Impression are required before finalizing.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/reports/save', {
        order_db_id: Number(orderId),
        study_db_id: studyId ? Number(studyId) : null,
        ...form,
        status,
      });
      setExistingReport(res.data.report);
      setConfirmFinalize(false);
      onReportSaved?.(res.data.report);
      onNotify?.(res.data.message, 'success');
    } catch (err) {
      onNotify?.(err.response?.data?.message || 'Failed to save report.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const isFinalized = existingReport?.status === 'Finalized';

  return (
    <Box
      sx={{
        height: { xs: 'auto', lg: 'calc(100vh - 108px)' },
        minHeight: 580,
        display: 'flex',
        flexDirection: 'column',
        bgcolor: '#ffffff',
        border: '1px solid #cbd5e1',
      }}
    >
      {/* Panel Header */}
      <Box sx={{ px: 1.75, py: 1.2, bgcolor: '#0b5574', color: '#ffffff' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" fontWeight={800} noWrap>
              LIVE SPLIT REPORT — {study?.patient_name || study?.patient_name_dicom || 'Patient'}
            </Typography>
            <Typography variant="caption" sx={{ color: '#bae6fd', display: 'block' }} noWrap>
              {study?.order_id || `Order #${orderId}`} · {study?.test_title_snapshot || study?.study_description || 'CT Scan'}
            </Typography>
          </Box>
          <Stack direction="row" spacing={0.75} alignItems="center">
            <StatusChip status={existingReport?.status || study?.scan_status || 'Pending'} />
            <Tooltip title="Preview Official A4 Report">
              <IconButton
                size="small"
                onClick={() => setPreviewOpen(true)}
                sx={{ color: '#e0f2fe', borderRadius: 0 }}
              >
                <PreviewIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Save Current Text as Custom Template">
              <IconButton
                size="small"
                onClick={() => onSaveAsTemplate?.(form, study?.test_title_snapshot)}
                sx={{ color: '#e0f2fe', borderRadius: 0 }}
              >
                <BookmarkAddIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
      </Box>

      {/* Scrollable Editor Body */}
      <Box sx={{ flex: 1, overflowY: 'auto', p: 1.75 }}>
        {loading ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
            Loading report draft...
          </Typography>
        ) : (
          <Stack spacing={1.75}>
            {isFinalized && (
              <Alert severity="info" sx={{ py: 0.4 }}>
                Report <strong>{existingReport.report_id}</strong> is finalized — edits are enabled. Click <strong>Update Finalized Report</strong> to save changes.
              </Alert>
            )}
            <RichTextEditor
              key={`split-${orderId}-ind`}
              compact
              minHeight={58}
              label="Clinical Indication"
              placeholder="Clinical history / reason for CT..."
              value={form.clinical_indication}
              onChange={(val) => setForm((p) => ({ ...p, clinical_indication: val }))}
            />
            <RichTextEditor
              key={`split-${orderId}-tech`}
              compact
              minHeight={58}
              label="Technique"
              value={form.technique}
              onChange={(val) => setForm((p) => ({ ...p, technique: val }))}
            />
            <RichTextEditor
              key={`split-${orderId}-find`}
              required
              minHeight={185}
              label="Radiological Findings"
              placeholder="Dictate with mic or type structured CT findings while scrolling slices on the left..."
              templates={CT_FINDINGS_TEMPLATES}
              customTemplates={customTemplates}
              onApplyFullTemplate={applyCustomTemplate}
              onManageTemplates={onOpenTemplates}
              value={form.findings}
              onChange={(val) => setForm((p) => ({ ...p, findings: val }))}
            />
            <RichTextEditor
              key={`split-${orderId}-imp`}
              required
              compact
              minHeight={95}
              label="Impression / Conclusion"
              placeholder="Final diagnostic impression..."
              value={form.impression}
              onChange={(val) => setForm((p) => ({ ...p, impression: val }))}
            />
            <RichTextEditor
              key={`split-${orderId}-rec`}
              compact
              minHeight={64}
              label="Recommendations"
              placeholder="Optional follow-up or clinical correlation..."
              value={form.recommendations}
              onChange={(val) => setForm((p) => ({ ...p, recommendations: val }))}
            />
          </Stack>
        )}
      </Box>

      {/* Sticky Footer Action Bar */}
      <Box sx={{ px: 1.75, py: 1.2, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
        <Stack direction="row" spacing={1.2} justifyContent="space-between" alignItems="center">
          <Button
            size="small"
            variant="outlined"
            startIcon={<SaveIcon />}
            disabled={saving || loading}
            onClick={() => handleSave('Draft')}
            sx={{ borderRadius: 0 }}
          >
            Save Draft
          </Button>
          <Button
            size="small"
            variant="contained"
            color="success"
            startIcon={<CheckCircleIcon />}
            disabled={saving || loading}
            onClick={() => {
              if (!stripHtmlToText(form.findings) || !stripHtmlToText(form.impression)) {
                onNotify?.('Findings and Impression are required before saving a finalized report.', 'warning');
                return;
              }
              setConfirmFinalize(true);
            }}
            sx={{ borderRadius: 0, fontWeight: 700 }}
          >
            {isFinalized ? 'Update Finalized Report' : 'Finalize & Release'}
          </Button>
        </Stack>
      </Box>

      <ConfirmDialog
        open={confirmFinalize}
        loading={saving}
        title={isFinalized ? 'Save Updated Finalized Report?' : 'Finalize Radiology Report?'}
        message={
          isFinalized
            ? 'This will update the finalized radiology report immediately across Reception, Technologist, and Doctor portals.'
            : 'Finalizing signs this report and releases it immediately to Reception for printing and collection. You can still edit it later if needed.'
        }
        confirmLabel={isFinalized ? 'Save Changes' : 'Sign & Finalize'}
        confirmColor="success"
        onCancel={() => setConfirmFinalize(false)}
        onConfirm={() => handleSave('Finalized')}
      />

      <RadiologyReportPreviewDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        isDraft={!isFinalized}
        report={{
          ...(existingReport || {}),
          report_id: existingReport?.report_id || 'DRAFT-PREVIEW',
          status: existingReport?.status || 'Draft',
          order_id: existingReport?.order_id || study?.order_id || '',
          accession_number: existingReport?.accession_number || study?.accession_number || study?.order_accession || '',
          patient_id: existingReport?.patient_id || study?.patient_id || study?.patient_id_dicom || '',
          patient_name: existingReport?.patient_name || study?.patient_name || study?.patient_name_dicom || '',
          age: existingReport?.age || study?.age || '',
          gender: existingReport?.gender || study?.gender || '',
          test_id_snapshot: existingReport?.test_id_snapshot || study?.test_id_snapshot || '',
          test_title_snapshot: existingReport?.test_title_snapshot || study?.test_title_snapshot || study?.study_description || '',
          ordered_tests: existingReport?.ordered_tests || study?.ordered_tests || [],
          radiologist_name: existingReport?.radiologist_name || user?.full_name || 'Consultant Radiologist',
          clinical_indication: form.clinical_indication,
          technique: form.technique,
          findings: form.findings,
          impression: form.impression,
          recommendations: form.recommendations,
          updated_at: existingReport?.finalized_at || existingReport?.updated_at || new Date().toISOString(),
        }}
      />
    </Box>
  );
}

function useRadiantLauncher() {
  const [launchingStudyId, setLaunchingStudyId] = useState(null);
  const [radiantProtocolUrl, setRadiantProtocolUrl] = useState('');
  const [radiantPatientLabel, setRadiantPatientLabel] = useState('');
  const [radiantError, setRadiantError] = useState('');

  const openInRadiant = useCallback(async (studyId, patientLabel = '') => {
    if (!studyId) return;
    setRadiantError('');
    setRadiantPatientLabel(patientLabel);

    // Instant launch if signed RadiAnt protocol URL was already pre-warmed in background
    const cachedUrl = studyPrefetchManager.getCachedRadiantLink(studyId);
    if (cachedUrl) {
      setRadiantProtocolUrl(cachedUrl);
      window.location.assign(cachedUrl);
      return;
    }

    setLaunchingStudyId(studyId);
    setRadiantProtocolUrl('');
    try {
      const res = await api.post(`/dicom/studies/${studyId}/radiant-link`);
      const protocolUrl = res.data?.protocolUrl;
      if (protocolUrl) {
        setRadiantProtocolUrl(protocolUrl);
        window.location.assign(protocolUrl);
      } else {
        setRadiantError('Could not generate RadiAnt Desktop launch link.');
      }
    } catch (err) {
      setRadiantError(err.response?.data?.message || 'Failed to prepare CT study for RadiAnt Desktop.');
    } finally {
      setLaunchingStudyId(null);
    }
  }, []);

  const dismissRadiant = useCallback(() => {
    setRadiantProtocolUrl('');
    setRadiantError('');
  }, []);

  return {
    launchingStudyId,
    radiantProtocolUrl,
    radiantPatientLabel,
    radiantError,
    openInRadiant,
    dismissRadiant,
  };
}

function RadiantLaunchBanner({ protocolUrl, patientLabel, error, onDismiss }) {
  if (!protocolUrl && !error) return null;
  return (
    <Box sx={{ mb: 2 }}>
      {error && (
        <Alert severity="error" onClose={onDismiss} sx={{ borderRadius: 0 }}>
          {error}
        </Alert>
      )}
      {protocolUrl && (
        <Alert
          severity="warning"
          sx={{ borderRadius: 0, alignItems: 'center' }}
          action={
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Button
                size="small"
                variant="contained"
                color="primary"
                startIcon={<OpenInNewIcon />}
                onClick={() => window.location.assign(protocolUrl)}
                sx={{ borderRadius: 0, fontWeight: 700 }}
              >
                Launch RadiAnt Now
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                startIcon={<DownloadIcon />}
                component="a"
                href="/downloads/RahatCTScan-Desktop-Setup.zip?v=2.2"
                download="RahatCTScan-Desktop-Setup-v2.2.zip"
                sx={{ borderRadius: 0 }}
              >
                Download Launcher v2.2
              </Button>
              <Button size="small" color="inherit" onClick={onDismiss} sx={{ borderRadius: 0 }}>
                Dismiss
              </Button>
            </Stack>
          }
        >
          <strong>Launching RadiAnt Desktop{patientLabel ? ` — ${patientLabel}` : ''}...</strong> If nothing opens on this PC, install <strong>Download Launcher Setup</strong> once, then click <strong>Launch RadiAnt Now</strong>.
        </Alert>
      )}
    </Box>
  );
}

const RESEND_DICOM_PRESETS = [
  'Some images / slices are missing in DICOM study — please resend complete scan.',
  'Bone / Soft tissue reconstruction series is missing — please resend.',
  'Coronal / Sagittal MPR series is missing — please resend.',
  'Contrast phase (Arterial / Venous / Delayed) images are missing.',
  'Motion artifact / incomplete scan — please resend or verify study.',
];

function RequestResendDicomDialog({ open, order, onClose, onSubmitted }) {
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setComment(order?.dicom_resend_comment || '');
      setError('');
    }
  }, [open, order]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = comment.trim();
    if (!trimmed) {
      setError('Please enter a comment for the Technologist (e.g., which images or series are missing).');
      return;
    }
    if (!order?.id) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.patch(`/patients/orders/${order.id}/request-resend-dicom`, {
        comment: trimmed,
      });
      onSubmitted?.(res.data?.message || 'Resend DICOM request sent to Technologist.', order);
      onClose?.();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to send resend DICOM request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 0 } }}>
      <form onSubmit={handleSubmit}>
        <DialogTitle sx={{ pb: 1, borderBottom: '1px solid #e2e8f0' }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <ReplayIcon color="warning" />
            <Box>
              <Typography variant="subtitle1" fontWeight={800} sx={{ color: '#07364a' }}>
                Request Technologist to Resend DICOM
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Moves patient back to Technologist queue with your comment highlighted
              </Typography>
            </Box>
          </Stack>
        </DialogTitle>
        <DialogContent dividers>
          {order && (
            <Box sx={{ p: 1.5, mb: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <Typography variant="body2" fontWeight={700}>
                {order.patient_name} ({order.patient_id})
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                {order.order_id} · {order.test_title_snapshot || 'CT Scan'}
              </Typography>
            </Box>
          )}
          {error && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 0 }}>
              {error}
            </Alert>
          )}
          <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
            Quick Reasons (click to fill):
          </Typography>
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
            {RESEND_DICOM_PRESETS.map((preset) => (
              <Chip
                key={preset}
                size="small"
                label={preset.replace(/\s*—.*$/, '')}
                variant="outlined"
                onClick={() => {
                  setError('');
                  setComment((prev) => (prev.trim() ? `${prev.trim()}\n${preset}` : preset));
                }}
                sx={{
                  borderRadius: 0,
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  '&:hover': { bgcolor: '#fffbeb', borderColor: '#d97706' },
                }}
              />
            ))}
          </Stack>
          <TextField
            fullWidth
            required
            multiline
            minRows={3}
            maxRows={6}
            label="Comment for Technologist"
            placeholder="Example: Some axial slices are missing in the DICOM study. Please resend the complete scan from the CT workstation."
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              if (error) setError('');
            }}
            InputProps={{ sx: { borderRadius: 0 } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={onClose} disabled={submitting} sx={{ borderRadius: 0 }}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            color="warning"
            startIcon={<ReplayIcon />}
            disabled={submitting || !comment.trim()}
            sx={{ borderRadius: 0, fontWeight: 700 }}
          >
            {submitting ? 'Sending Request...' : 'Send Resend Request'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function RadiologistDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [resendOrder, setResendOrder] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const radiant = useRadiantLauncher();

  const loadDashboard = useCallback(() => {
    Promise.all([
      api.get('/dashboard/summary'),
      api.get('/patients/orders', { params: { status: 'DICOM Done', reportStatus: 'Pending' } }),
    ]).then(([sumRes, ordRes]) => {
      setData(sumRes.data);
      setOrders(ordRes.data.orders || []);
    });
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { status: statusFilter, priority: priorityFilter } },
    {
      getDateValue: (o) => o.created_at,
      selectGetters: { status: (o) => o.report_status || o.scan_status },
    }
  );

  return (
    <Box>
      <PageHeader
        title="Radiologist Reporting Dashboard"
        subtitle="Review verified Hitachi CT DICOM studies directly in RadiAnt Desktop, author clinical findings, and finalize diagnostic reports"
        actions={
          <Button variant="contained" onClick={() => router.push('/radiologist/report-editor')}>
            Open Report Editor
          </Button>
        }
      />
      <RadiantLaunchBanner
        protocolUrl={radiant.radiantProtocolUrl}
        patientLabel={radiant.radiantPatientLabel}
        error={radiant.radiantError}
        onDismiss={radiant.dismissRadiant}
      />
      {data && (
        <Grid container spacing={2.5} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Assigned to Me" value={data.assignedToMe || 0} icon={<AssignmentIndIcon />} onClick={() => router.push('/radiologist/assigned')} /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Images Ready" value={data.imagesReady || 0} subtitle={`Verified studies: ${data.verifiedStudies || 0}`} icon={<PhotoLibraryIcon />} color="info.main" onClick={() => router.push('/radiologist/assigned')} /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="My Draft Reports" value={data.draftReports || 0} icon={<DraftsIcon />} color="warning.main" onClick={() => router.push('/radiologist/draft-reports')} /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}><StatCard title="Finalized Reports" value={data.finalizedReports || 0} subtitle={`Center total: ${data.totalFinalized || 0}`} icon={<FactCheckIcon />} color="success.main" onClick={() => router.push('/radiologist/finalized-reports')} /></Grid>
        </Grid>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>Patient Reporting Queue (DICOM Done)</Typography>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Order ID, or diagnostic test..."
            selectFilters={[
              {
                key: 'status',
                label: 'Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: buildUniqueOptions(orders, (o) => o.report_status || o.scan_status, 'All Statuses'),
              },
              {
                key: 'priority',
                label: 'Priority',
                value: priorityFilter,
                onChange: setPriorityFilter,
                options: [
                  { value: 'All', label: 'All Priorities' },
                  { value: 'STAT', label: 'STAT' },
                  { value: 'Urgent', label: 'Urgent' },
                  { value: 'Routine', label: 'Routine' },
                ],
                md: 2,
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
              <TableHead><TableRow><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Priority</TableCell><TableCell>Imaging</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {filteredOrders.map((o) => (
                  <TableRow key={o.id} hover>
                    <TableCell><Typography variant="body2" fontWeight={700}>{o.patient_name} ({o.patient_id})</Typography><Typography variant="caption" color="text.secondary">{o.order_id} · {o.age}y/{o.gender}</Typography></TableCell>
                    <TableCell><OrderedTestsList orderedTests={o.ordered_tests} fallbackTitle={o.test_title_snapshot} fallbackIds={o.test_id_snapshot} compact /></TableCell>
                    <TableCell><StatusChip status={o.priority} /></TableCell>
                    <TableCell>{o.study_db_id ? <StatusChip status={o.study_verification_status || 'Pending'} /> : 'Awaiting Images'}</TableCell>
                    <TableCell><StatusChip status={o.report_status || o.scan_status} /></TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.8} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                        <Tooltip title="Ask Technologist to resend DICOM images with comment">
                          <Button
                            size="small"
                            variant="outlined"
                            color="warning"
                            startIcon={<ReplayIcon />}
                            onClick={() => setResendOrder(o)}
                            sx={{ borderRadius: 0 }}
                          >
                            Resend DICOM
                          </Button>
                        </Tooltip>
                        <Tooltip title={o.study_db_id ? 'Open CT study directly in RadiAnt DICOM Viewer Desktop' : 'Awaiting CT scan images'}>
                          <span>
                            <Button
                              size="small"
                              variant="contained"
                              startIcon={<OpenInNewIcon />}
                              disabled={!o.study_db_id || radiant.launchingStudyId === o.study_db_id}
                              onClick={() => radiant.openInRadiant(o.study_db_id, `${o.patient_name} (${o.order_id})`)}
                              sx={{ borderRadius: 0 }}
                            >
                              {radiant.launchingStudyId === o.study_db_id ? 'Opening...' : 'Open in RadiAnt'}
                            </Button>
                          </span>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredOrders.length === 0 && (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No patients with &quot;DICOM Done&quot; status awaiting reporting.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <RequestResendDicomDialog
        open={Boolean(resendOrder)}
        order={resendOrder}
        onClose={() => setResendOrder(null)}
        onSubmitted={(msg) => {
          setSnackbar({ open: true, message: msg, severity: 'success' });
          loadDashboard();
        }}
      />
      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled" sx={{ borderRadius: 0 }}>{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

function AutoParallelPrefetchPanel({
  snapshot,
  autoPrefetch,
  onToggleAutoPrefetch,
  assignedStudyIds = [],
  onClearCache,
  onCancelStudy,
  onDismissNotification,
}) {
  const totalStudies = assignedStudyIds.length;
  const activeStudies = Object.values(snapshot?.byStudyId || {}).filter(
    (s) => s.status === 'fetching' || s.status === 'downloading'
  );
  const readyAssignedCount = assignedStudyIds.filter((id) => snapshot?.byStudyId?.[id]?.status === 'ready').length;
  const totalCachedCount = snapshot?.readyCount || 0;
  const queuedCount = snapshot?.queuedCount || 0;
  const notif = snapshot?.notification;

  return (
    <Box sx={{ mb: 2 }}>
      {notif && (
        <Alert
          severity={notif.type === 'error' ? 'error' : notif.type === 'success' ? 'success' : 'info'}
          onClose={onDismissNotification}
          sx={{ mb: 1.5, borderRadius: 0 }}
        >
          {notif.message}
        </Alert>
      )}
      {totalStudies > 0 && (
        <Card sx={{ border: '1px solid #cbd5e1', bgcolor: '#f8fafc', boxShadow: 'none' }}>
          <CardContent sx={{ py: 1.25, px: 2, '&:last-child': { pb: 1.25 } }}>
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', md: 'center' }}
              spacing={1.25}
            >
              <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
                <FormControlLabel
                  sx={{ m: 0 }}
                  control={
                    <Switch
                      size="small"
                      checked={autoPrefetch}
                      onChange={(e) => onToggleAutoPrefetch(e.target.checked)}
                      color="primary"
                    />
                  }
                  label={
                    <Typography variant="body2" fontWeight={700} sx={{ color: '#07364a' }}>
                      Auto Parallel Pre-Download
                    </Typography>
                  }
                />
                <Chip
                  size="small"
                  icon={<CloudDoneIcon sx={{ fontSize: 15 }} />}
                  label={`${readyAssignedCount}/${totalStudies} Ready for Instant Open${snapshot?.totalCachedBytes ? ` (${formatBytes(snapshot.totalCachedBytes)})` : ''}`}
                  color={readyAssignedCount > 0 ? 'success' : 'default'}
                  variant={readyAssignedCount > 0 ? 'filled' : 'outlined'}
                  sx={{ borderRadius: 0, fontWeight: 700, fontSize: '0.73rem' }}
                />
                {activeStudies.length > 0 && (
                  <Chip
                    size="small"
                    icon={<BoltIcon sx={{ fontSize: 15 }} />}
                    label={`Downloading ${activeStudies.length} in parallel${queuedCount > 0 ? ` · ${queuedCount} queued` : ''}`}
                    color="info"
                    variant="outlined"
                    sx={{ borderRadius: 0, fontWeight: 700, fontSize: '0.73rem' }}
                  />
                )}
              </Stack>

              {totalCachedCount > 0 && (
                <Button
                  size="small"
                  variant="outlined"
                  color="inherit"
                  startIcon={<DeleteOutlineIcon sx={{ fontSize: 16 }} />}
                  onClick={onClearCache}
                  sx={{ borderRadius: 0, fontSize: '0.74rem', borderColor: '#cbd5e1', color: '#475569' }}
                >
                  Clear Local Cache
                </Button>
              )}
            </Stack>

            {activeStudies.length > 0 && (
              <Grid container spacing={1.25} sx={{ mt: 1 }}>
                {activeStudies.map((st) => {
                  const pct =
                    st.total > 0 ? Math.min(100, Math.round(((st.completed || 0) / st.total) * 100)) : 0;
                  return (
                    <Grid key={st.studyId} size={{ xs: 12, md: activeStudies.length > 1 ? 6 : 12 }}>
                      <Box sx={{ p: 1, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                          <Typography variant="caption" fontWeight={700} noWrap sx={{ color: '#0f172a' }}>
                            {st.patientLabel}
                            {st.willAutoSave ? ' · Auto-saving ZIP at 100%' : ''}
                          </Typography>
                          <Stack direction="row" spacing={1} alignItems="center" flexShrink={0}>
                            <Typography variant="caption" sx={{ color: '#0b5574', fontWeight: 700 }}>
                              {st.status === 'fetching'
                                ? 'Preparing...'
                                : `${st.completed}/${st.total} (${pct}%) · ${formatBytes(st.bytes || 0)}`}
                            </Typography>
                            <Button
                              size="small"
                              color="inherit"
                              onClick={() => onCancelStudy(st.studyId)}
                              sx={{ minWidth: 'auto', px: 0.75, py: 0, fontSize: '0.68rem', borderRadius: 0 }}
                            >
                              Stop
                            </Button>
                          </Stack>
                        </Stack>
                        <LinearProgress
                          variant={st.status === 'fetching' ? 'indeterminate' : 'determinate'}
                          value={pct}
                          sx={{ mt: 0.6, height: 5, borderRadius: 0 }}
                        />
                      </Box>
                    </Grid>
                  );
                })}
              </Grid>
            )}
          </CardContent>
        </Card>
      )}
    </Box>
  );
}

export function RadiologistQueuePage({ mode = 'queue' }) {
  const router = useRouter();
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [archives, setArchives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [autoPrefetch, setAutoPrefetch] = useState(true);
  const [prefetchSnap, setPrefetchSnap] = useState(() => studyPrefetchManager.getSnapshot());
  const [menuAnchorEl, setMenuAnchorEl] = useState(null);
  const [menuOrder, setMenuOrder] = useState(null);
  const [previewReport, setPreviewReport] = useState(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState(null);
  const [resendOrder, setResendOrder] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const radiant = useRadiantLauncher();

  const handleOpenActionsMenu = (event, orderRow) => {
    setMenuAnchorEl(event.currentTarget);
    setMenuOrder(orderRow);
  };

  const handleCloseActionsMenu = () => {
    setMenuAnchorEl(null);
    setMenuOrder(null);
  };

  const handlePreviewOrderReport = async (orderRow) => {
    if (!orderRow) return;
    setLoadingPreviewId(orderRow.id);
    try {
      const res = await api.get(`/reports/by-order/${orderRow.id}`);
      const rep = res.data?.report || null;
      if (rep) {
        setPreviewReport(rep);
      } else {
        setPreviewReport({
          report_id: 'DRAFT-PREVIEW',
          status: orderRow.report_status || 'Draft',
          order_id: orderRow.order_id || '',
          receipt_number: orderRow.receipt_number || '',
          accession_number: orderRow.accession_number || '',
          patient_id: orderRow.patient_id || '',
          patient_name: orderRow.patient_name || '',
          guardian_relation: orderRow.guardian_relation || '',
          guardian_name: orderRow.guardian_name || '',
          age: orderRow.age || '',
          gender: orderRow.gender || '',
          phone: orderRow.phone || '',
          cnic_or_id: orderRow.cnic_or_id || '',
          address: orderRow.address || '',
          referred_by: orderRow.referred_by || '',
          clinical_history: orderRow.clinical_history || '',
          clinical_indication: orderRow.clinical_history || '',
          test_id_snapshot: orderRow.test_id_snapshot || '',
          test_title_snapshot: orderRow.test_title_snapshot || '',
          ordered_tests: orderRow.ordered_tests || [],
          radiologist_name: user?.full_name || 'Consultant Radiologist',
          technique: DEFAULT_TECHNIQUE,
          findings: '',
          impression: '',
          recommendations: '',
          scan_completed_at: orderRow.scan_completed_at || null,
          order_created_at: orderRow.created_at || null,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (err) {
      setLoadError(err?.response?.data?.message || 'Failed to load report preview.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('rahat_auto_prefetch_dicom');
      if (saved === 'false') setAutoPrefetch(false);
    } catch {
      // Ignore storage access errors
    }
    const unsub = studyPrefetchManager.subscribe((snap) => setPrefetchSnap(snap));
    studyPrefetchManager.hydrateFromIndexedDb();
    return unsub;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (mode === 'downloads') {
        const res = await api.get('/dicom/archives');
        setArchives(res.data.archives || []);
      } else {
        const params = {};
        if (mode === 'assigned') {
          params.assignedToMe = 'true';
          params.status = 'DICOM Done';
          params.reportStatus = 'Pending';
        }
        if (mode === 'ready' || mode === 'queue') {
          params.status = 'Images Verified,Ready for Reporting,Scan Completed';
        }
        const res = await api.get('/patients/orders', { params });
        setOrders(res.data.orders || []);
      }
    } catch (err) {
      setLoadError(err?.response?.data?.message || 'Failed to load assigned patients.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Automatically start parallel pre-downloading of linked DICOM studies as soon as the list loads
  useEffect(() => {
    if (mode === 'downloads' || loading) return;
    const studyTargets = [];
    const seen = new Set();
    for (const o of orders) {
      if (!o.study_db_id || seen.has(o.study_db_id)) continue;
      seen.add(o.study_db_id);
      studyTargets.push({
        studyId: o.study_db_id,
        patientLabel: `${o.patient_name} (${o.order_id})`,
      });
    }
    studyPrefetchManager.syncAssignedStudies(studyTargets, { autoEnabled: autoPrefetch });
  }, [orders, loading, mode, autoPrefetch]);

  const handleToggleAutoPrefetch = useCallback((enabled) => {
    setAutoPrefetch(enabled);
    try {
      window.localStorage.setItem('rahat_auto_prefetch_dicom', enabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    if (!enabled) {
      studyPrefetchManager.pauseBackgroundQueue();
    }
  }, []);

  if (mode === 'downloads') {
    const filteredArchives = filterPatientRecords(
      archives,
      { search, dateFrom, dateTo },
      { getDateValue: (a) => a.created_at }
    );
    return (
      <Box>
        <PageHeader title="Image Downloads (ZIP Archives)" subtitle="Download verified Hitachi CT study packages for workstation review" />
        <Card>
          <CardContent>
            <PatientFilterBar
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search patient name, Patient ID, Archive ID, or test..."
              dateFrom={dateFrom}
              dateTo={dateTo}
              onDateFromChange={setDateFrom}
              onDateToChange={setDateTo}
              totalCount={archives.length}
              filteredCount={filteredArchives.length}
            />
            <TableContainer>
              <Table size="small">
                <TableHead><TableRow><TableCell>Archive ID</TableCell><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Files / Size</TableCell><TableCell>Created</TableCell><TableCell align="right">Download</TableCell></TableRow></TableHead>
                <TableBody>
                  {filteredArchives.map((a) => (
                    <TableRow key={a.id} hover>
                      <TableCell><strong>{a.archive_id}</strong></TableCell>
                      <TableCell>{a.patient_name || '—'} ({a.patient_id || '—'})</TableCell>
                      <TableCell>
                        <OrderedTestsList
                          orderedTests={a.ordered_tests}
                          fallbackTitle={a.test_title_snapshot || '—'}
                        />
                      </TableCell>
                      <TableCell>{a.file_count} files · {formatBytes(a.file_size)}</TableCell>
                      <TableCell>{formatDateTime(a.created_at)}</TableCell>
                      <TableCell align="right"><Button size="small" variant="contained" startIcon={<DownloadIcon />} href={getAuthFileUrl(`/dicom/archives/${a.id}/download`)}>Download ZIP</Button></TableCell>
                    </TableRow>
                  ))}
                  {filteredArchives.length === 0 && (
                    <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No archives matching filter.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      </Box>
    );
  }

  const titles = {
    assigned: [
      'Assigned Patients (DICOM Done)',
      'Assigned patients with DICOM Done status — preview/edit reports, open in RadiAnt, or download DICOM ZIP (excludes finalized reports)',
    ],
    ready: ['Images Ready for Review', 'Studies whose CT images have been verified by Technologists'],
    queue: ['Radiology Reporting Queue', 'Review associated Hitachi CT imaging studies and author reports'],
  };
  const [title, subtitle] = titles[mode] || titles.queue;
  const filteredOrders = filterPatientRecords(
    orders,
    { search, dateFrom, dateTo, selects: { status: statusFilter, priority: priorityFilter } },
    {
      getDateValue: (o) => o.created_at,
      selectGetters: { status: (o) => o.report_status || o.scan_status },
    }
  );

  const menuStudyId = menuOrder?.study_db_id ? Number(menuOrder.study_db_id) : null;
  const menuCacheSt = menuStudyId ? prefetchSnap.byStudyId?.[menuStudyId] : null;
  const menuIsCached = menuCacheSt?.status === 'ready';
  const menuIsDownloading = menuCacheSt?.status === 'fetching' || menuCacheSt?.status === 'downloading';
  const menuDlPct =
    menuIsDownloading && menuCacheSt?.total > 0
      ? Math.min(100, Math.round(((menuCacheSt.completed || 0) / menuCacheSt.total) * 100))
      : null;

  return (
    <Box>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <Button
            size="small"
            variant="outlined"
            startIcon={<RefreshIcon />}
            disabled={loading}
            onClick={loadData}
            sx={{ borderRadius: 0 }}
          >
            {loading ? 'Loading...' : 'Refresh'}
          </Button>
        }
      />
      {loadError && (
        <Alert severity="error" onClose={() => setLoadError('')} sx={{ mb: 2, borderRadius: 0 }}>
          {loadError}
        </Alert>
      )}
      <RadiantLaunchBanner
        protocolUrl={radiant.radiantProtocolUrl}
        patientLabel={radiant.radiantPatientLabel}
        error={radiant.radiantError}
        onDismiss={radiant.dismissRadiant}
      />
      <AutoParallelPrefetchPanel
        snapshot={prefetchSnap}
        autoPrefetch={autoPrefetch}
        onToggleAutoPrefetch={handleToggleAutoPrefetch}
        assignedStudyIds={Array.from(new Set(orders.map((o) => Number(o.study_db_id)).filter(Boolean)))}
        onClearCache={() => studyPrefetchManager.clearAllCache()}
        onCancelStudy={(sid) => studyPrefetchManager.cancelStudy(sid)}
        onDismissNotification={() => studyPrefetchManager.clearNotification()}
      />
      <Card sx={{ position: 'relative', overflow: 'hidden' }}>
        {loading && (
          <LinearProgress
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 3,
              borderRadius: 0,
            }}
          />
        )}
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Order ID, or diagnostic test..."
            selectFilters={[
              {
                key: 'status',
                label: 'Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: buildUniqueOptions(orders, (o) => o.report_status || o.scan_status, 'All Statuses'),
              },
              {
                key: 'priority',
                label: 'Priority',
                value: priorityFilter,
                onChange: setPriorityFilter,
                options: [
                  { value: 'All', label: 'All Priorities' },
                  { value: 'STAT', label: 'STAT' },
                  { value: 'Urgent', label: 'Urgent' },
                  { value: 'Routine', label: 'Routine' },
                ],
                md: 2,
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
              <TableHead><TableRow><TableCell>Patient / Order</TableCell><TableCell>Test</TableCell><TableCell>Priority</TableCell><TableCell>Imaging</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {loading
                  ? Array.from({ length: 6 }).map((_, idx) => (
                      <TableRow key={`skeleton-${idx}`}>
                        <TableCell>
                          <Skeleton animation="wave" variant="text" width={190} height={20} />
                          <Skeleton animation="wave" variant="text" width={135} height={14} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="text" width={210} height={20} />
                          <Skeleton animation="wave" variant="text" width={85} height={14} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="rectangular" width={68} height={22} sx={{ borderRadius: 0 }} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="rectangular" width={72} height={22} sx={{ borderRadius: 0 }} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="rectangular" width={88} height={22} sx={{ borderRadius: 0 }} />
                        </TableCell>
                        <TableCell align="right">
                          <Skeleton
                            animation="wave"
                            variant="rectangular"
                            width={106}
                            height={30}
                            sx={{ borderRadius: 0, ml: 'auto' }}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  : filteredOrders.map((o) => {
                      const studyId = o.study_db_id ? Number(o.study_db_id) : null;
                      const cacheSt = studyId ? prefetchSnap.byStudyId?.[studyId] : null;
                      const isReady = cacheSt?.status === 'ready';
                      const isActive = cacheSt?.status === 'fetching' || cacheSt?.status === 'downloading';
                      const isQueued = cacheSt?.status === 'queued';
                      const dlPct =
                        isActive && cacheSt?.total > 0
                          ? Math.min(100, Math.round(((cacheSt.completed || 0) / cacheSt.total) * 100))
                          : null;
                      const isLaunchingRadiant = Boolean(studyId) && radiant.launchingStudyId === studyId;
                      const isLoadingPreview = loadingPreviewId === o.id;

                      return (
                        <TableRow key={`${o.id}-${o.study_db_id || 'none'}`} hover>
                          <TableCell><Typography variant="body2" fontWeight={700}>{o.patient_name} ({o.patient_id})</Typography><Typography variant="caption" color="text.secondary">{o.order_id} · {o.age}y/{o.gender}</Typography></TableCell>
                          <TableCell>
                            <OrderedTestsList
                              orderedTests={o.ordered_tests}
                              fallbackTitle={o.test_title_snapshot}
                              fallbackIds={o.test_id_snapshot}
                            />
                          </TableCell>
                          <TableCell><StatusChip status={o.priority} /></TableCell>
                          <TableCell>
                            <Stack spacing={0.5} alignItems="flex-start">
                              {o.study_db_id ? <StatusChip status={o.study_verification_status || 'Pending'} /> : 'Awaiting Images'}
                              {isReady && (
                                <Chip
                                  size="small"
                                  icon={<CloudDoneIcon sx={{ fontSize: 13 }} />}
                                  label={`Ready · ${formatBytes(cacheSt.totalBytes || 0)}`}
                                  color="success"
                                  variant="outlined"
                                  sx={{ height: 20, fontSize: '0.67rem', fontWeight: 700, borderRadius: 0 }}
                                />
                              )}
                              {isActive && (
                                <Box sx={{ width: 112 }}>
                                  <Typography variant="caption" sx={{ fontSize: '0.67rem', fontWeight: 700, color: '#0b5574', display: 'block' }}>
                                    {dlPct !== null ? `Pre-loading ${dlPct}%` : 'Preparing...'}
                                  </Typography>
                                  <LinearProgress
                                    variant={dlPct !== null ? 'determinate' : 'indeterminate'}
                                    value={dlPct || 0}
                                    sx={{ height: 4, borderRadius: 0 }}
                                  />
                                </Box>
                              )}
                              {isQueued && (
                                <Typography variant="caption" sx={{ fontSize: '0.67rem', color: '#64748b' }}>
                                  Queued for auto-cache
                                </Typography>
                              )}
                            </Stack>
                          </TableCell>
                          <TableCell><StatusChip status={o.report_status || o.scan_status} /></TableCell>
                          <TableCell align="right">
                            <Button
                              size="small"
                              variant="contained"
                              color={isActive && cacheSt?.willAutoSave ? 'info' : 'primary'}
                              endIcon={<KeyboardArrowDownIcon />}
                              disabled={isLoadingPreview}
                              onClick={(e) => handleOpenActionsMenu(e, o)}
                              sx={{ borderRadius: 0, fontWeight: 700, whiteSpace: 'nowrap' }}
                            >
                              {isLoadingPreview
                                ? 'Loading...'
                                : isLaunchingRadiant
                                  ? 'Opening...'
                                  : isActive && cacheSt?.willAutoSave
                                    ? dlPct !== null
                                      ? `Saving ${dlPct}%`
                                      : 'Preparing...'
                                    : 'Actions'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                {!loading && filteredOrders.length === 0 && (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No studies matching filter.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      {/* Single Compact Actions Dropdown Menu (Matches Finalized Reports) */}
      <Menu
        anchorEl={menuAnchorEl}
        open={Boolean(menuAnchorEl && menuOrder)}
        onClose={handleCloseActionsMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { borderRadius: 0, minWidth: 235, border: '1px solid #cbd5e1' } }}
      >
        <MenuItem
          onClick={() => {
            const target = menuOrder;
            handleCloseActionsMenu();
            if (target) handlePreviewOrderReport(target);
          }}
        >
          <ListItemIcon><PreviewIcon fontSize="small" color="primary" /></ListItemIcon>
          <ListItemText
            primary="Preview Report"
            secondary="Official A4 preview, PDF & print"
            primaryTypographyProps={{ variant: 'body2', fontWeight: 600 }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <MenuItem
          onClick={() => {
            const orderId = menuOrder?.id;
            handleCloseActionsMenu();
            if (orderId) router.push(`/radiologist/report-editor?orderId=${orderId}`);
          }}
        >
          <ListItemIcon><EditNoteIcon fontSize="small" color="primary" /></ListItemIcon>
          <ListItemText
            primary={menuOrder?.report_status === 'Draft' ? 'Continue Draft' : 'Edit Report'}
            secondary="Open in Radiology Report Editor"
            primaryTypographyProps={{ variant: 'body2', fontWeight: 600 }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <Divider sx={{ my: 0.5 }} />

        <MenuItem
          disabled={!menuStudyId || radiant.launchingStudyId === menuStudyId}
          onClick={() => {
            const sid = menuStudyId;
            const label = menuOrder ? `${menuOrder.patient_name} (${menuOrder.order_id})` : '';
            handleCloseActionsMenu();
            if (sid) radiant.openInRadiant(sid, label);
          }}
        >
          <ListItemIcon><OpenInNewIcon fontSize="small" color="primary" /></ListItemIcon>
          <ListItemText
            primary="Open in RadiAnt"
            secondary={
              !menuStudyId
                ? 'Awaiting CT scan images'
                : 'Reuses local PC cache (no re-download)'
            }
            primaryTypographyProps={{ variant: 'body2', fontWeight: 600 }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <MenuItem
          disabled={!menuStudyId}
          onClick={() => {
            const sid = menuStudyId;
            const label = menuOrder ? `${menuOrder.patient_name} (${menuOrder.order_id})` : '';
            handleCloseActionsMenu();
            if (sid) studyPrefetchManager.downloadOrSaveStudy(sid, label);
          }}
        >
          <ListItemIcon>
            {menuIsCached ? (
              <BoltIcon fontSize="small" color="success" />
            ) : (
              <DownloadIcon fontSize="small" color="primary" />
            )}
          </ListItemIcon>
          <ListItemText
            primary={
              menuIsCached
                ? 'Instant DICOM ZIP'
                : menuIsDownloading
                  ? menuDlPct !== null
                    ? `Downloading ZIP (${menuDlPct}%)`
                    : 'Preparing DICOM ZIP...'
                  : 'Download DICOM ZIP'
            }
            secondary={
              !menuStudyId
                ? 'Awaiting CT scan images'
                : menuIsCached
                  ? `Cached locally (${formatBytes(menuCacheSt?.totalBytes || 0)})`
                  : 'Stores locally for instant reopen'
            }
            primaryTypographyProps={{
              variant: 'body2',
              fontWeight: 600,
              color: menuIsCached ? 'success.main' : 'text.primary',
            }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <Divider sx={{ my: 0.5 }} />

        <MenuItem
          onClick={() => {
            const target = menuOrder;
            handleCloseActionsMenu();
            if (target) setResendOrder(target);
          }}
        >
          <ListItemIcon><ReplayIcon fontSize="small" color="warning" /></ListItemIcon>
          <ListItemText
            primary="Request Resend DICOM"
            secondary="Ask Technologist to resend with comment"
            primaryTypographyProps={{ variant: 'body2', fontWeight: 700, color: 'warning.dark' }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>
      </Menu>

      <RadiologyReportPreviewDialog
        open={Boolean(previewReport)}
        onClose={() => setPreviewReport(null)}
        isDraft={previewReport?.status !== 'Finalized'}
        report={previewReport}
      />

      <RequestResendDicomDialog
        open={Boolean(resendOrder)}
        order={resendOrder}
        onClose={() => setResendOrder(null)}
        onSubmitted={(msg) => {
          setSnackbar({ open: true, message: msg, severity: 'success' });
          loadData();
        }}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled" sx={{ borderRadius: 0 }}>{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function DicomViewerPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialStudyId = searchParams.get('studyId') || '';
  const [studies, setStudies] = useState([]);
  const [selectedId, setSelectedId] = useState(initialStudyId);
  const [studyDetail, setStudyDetail] = useState(null);
  const [loadingStudy, setLoadingStudy] = useState(false);
  const [studyLoadError, setStudyLoadError] = useState('');
  const [splitReporting, setSplitReporting] = useState(searchParams.get('split') === '1');
  const [viewerEngine, setViewerEngine] = useState('cornerstone3d'); // cornerstone3d | classic
  const [customTemplates, setCustomTemplates] = useState([]);
  const [templatesDialogOpen, setTemplatesDialogOpen] = useState(false);
  const [templateSeedDraft, setTemplateSeedDraft] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const loadCustomTemplates = useCallback(async () => {
    try {
      const res = await api.get('/reports/templates');
      setCustomTemplates(res.data.templates || []);
    } catch {
      // Ignore quietly
    }
  }, []);

  const loadInProgressStudies = useCallback(async (autoSelectIfEmpty = false) => {
    const res = await api.get('/dicom/studies', { params: { excludeFinalized: 'true' } });
    const list = res.data.studies || [];
    setStudies(list);
    if (autoSelectIfEmpty) {
      setSelectedId((prev) => {
        if (prev) return prev;
        return list.length > 0 ? String(list[0].id) : '';
      });
    }
    return list;
  }, []);

  useEffect(() => {
    loadCustomTemplates();
  }, [loadCustomTemplates]);

  useEffect(() => {
    loadInProgressStudies(true);
  }, [loadInProgressStudies]);

  useEffect(() => {
    if (!selectedId) {
      setStudyDetail(null);
      return;
    }
    let active = true;
    setLoadingStudy(true);
    setStudyLoadError('');
    api
      .get(`/dicom/studies/${selectedId}`, { timeout: 90000 })
      .then((res) => {
        if (active) setStudyDetail(res.data);
      })
      .catch((err) => {
        if (active) {
          setStudyDetail(null);
          setStudyLoadError(err.response?.data?.message || 'Failed to load CT study slices.');
        }
      })
      .finally(() => {
        if (active) setLoadingStudy(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const linkedOrderId = studyDetail?.study?.order_db_id || null;
  const showSplit = Boolean(splitReporting && linkedOrderId);
  const studyHasDcm = Boolean(
    (studyDetail?.files || []).some(
      (f) => !(f.mime_type || '').startsWith('image/') || /\.dcm$/i.test(f.original_name || f.file_name || '')
    )
  );
  const useCornerstone3D = viewerEngine === 'cornerstone3d' && (loadingStudy || !studyDetail || studyHasDcm);
  const ActiveViewerComponent = useCornerstone3D ? Cornerstone3DViewer : RadiantDicomViewer;

  return (
    <Box>
      {studyLoadError && (
        <Alert severity="error" sx={{ mb: 1.5, borderRadius: 0 }}>
          {studyLoadError}
        </Alert>
      )}
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 12, lg: showSplit ? 7 : 12 }}>
          <ActiveViewerComponent
            studyDetail={studyDetail}
            loading={loadingStudy}
            compactMode={showSplit}
            onSwitchClassic={useCornerstone3D ? () => setViewerEngine('classic') : undefined}
            onSwitchCornerstone={!useCornerstone3D && studyHasDcm ? () => setViewerEngine('cornerstone3d') : undefined}
            headerLeft={
              <Box sx={{ minWidth: { xs: 220, sm: 300, md: showSplit ? 280 : 420 }, maxWidth: 520, flex: 1 }}>
                <SearchableSelect
                  size="small"
                  placeholder="Search in-progress study by patient, ID, order, or CT test..."
                  value={selectedId}
                  onChange={(val) => setSelectedId(String(val))}
                  options={studies.map((s) => ({
                    value: String(s.id),
                    label: `${s.patient_name || s.patient_name_dicom || 'Unmatched'} — ${s.test_title_snapshot || s.study_description || 'CT Study'}`,
                    sublabel: `${s.patient_id || s.patient_id_dicom || '—'} · ${s.order_id || 'Unlinked'} · ${s.instance_count || s.file_count || 0} files`,
                  }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#0f172a',
                      color: '#f8fafc',
                      fontSize: '0.82rem',
                      borderRadius: 0,
                      '& fieldset': { borderColor: '#334155' },
                      '&:hover fieldset': { borderColor: '#38bdf8' },
                      '&.Mui-focused fieldset': { borderColor: '#38bdf8' },
                    },
                    '& .MuiSvgIcon-root': { color: '#94a3b8' },
                    '& input::placeholder': { color: '#94a3b8', opacity: 1 },
                  }}
                />
              </Box>
            }
            headerRight={
              linkedOrderId ? (
                <Stack direction="row" spacing={0.8}>
                  <Button
                    size="small"
                    variant={showSplit ? 'contained' : 'outlined'}
                    color={showSplit ? 'info' : 'inherit'}
                    startIcon={<VerticalSplitIcon sx={{ fontSize: 17 }} />}
                    onClick={() => setSplitReporting((v) => !v)}
                    sx={{
                      borderRadius: 0,
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: showSplit ? '#ffffff' : '#38bdf8',
                      borderColor: '#38bdf8',
                    }}
                  >
                    {showSplit ? 'Close Split Report' : 'Split Report Editor'}
                  </Button>
                  {!showSplit && (
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<EditNoteIcon sx={{ fontSize: 17 }} />}
                      onClick={() => router.push(`/radiologist/report-editor?orderId=${linkedOrderId}`)}
                      sx={{ borderRadius: 0, fontSize: '0.75rem', fontWeight: 700 }}
                    >
                      Full Report Editor
                    </Button>
                  )}
                </Stack>
              ) : null
            }
          />
        </Grid>

        {showSplit && (
          <Grid size={{ xs: 12, lg: 5 }}>
            <SplitReportEditorPanel
              orderId={linkedOrderId}
              studyId={studyDetail?.study?.id}
              study={studyDetail?.study}
              customTemplates={customTemplates}
              onOpenTemplates={() => {
                setTemplateSeedDraft(null);
                setTemplatesDialogOpen(true);
              }}
              onSaveAsTemplate={(draftForm, testTitle) => {
                setTemplateSeedDraft({
                  title: testTitle ? `${testTitle} Template` : '',
                  ...draftForm,
                });
                setTemplatesDialogOpen(true);
              }}
              onReportSaved={(savedRep) => {
                if (savedRep?.status === 'Finalized') {
                  loadInProgressStudies(false);
                }
              }}
              onNotify={(message, severity = 'success') => setSnackbar({ open: true, message, severity })}
            />
          </Grid>
        )}
      </Grid>

      <ReportTemplatesDialog
        open={templatesDialogOpen}
        onClose={() => setTemplatesDialogOpen(false)}
        templates={customTemplates}
        onRefresh={loadCustomTemplates}
        initialDraft={templateSeedDraft}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function ReportEditorPage() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(searchParams.get('orderId') || '');
  const [existingReport, setExistingReport] = useState(null);
  const [form, setForm] = useState({
    clinical_indication: '',
    technique: DEFAULT_TECHNIQUE,
    findings: '',
    impression: '',
    recommendations: '',
  });
  const [saving, setSaving] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [resendDialogOpen, setResendDialogOpen] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  // Custom Saved Templates + Side-by-Side Split CT Viewer
  const [customTemplates, setCustomTemplates] = useState([]);
  const [templatesDialogOpen, setTemplatesDialogOpen] = useState(false);
  const [templateSeedDraft, setTemplateSeedDraft] = useState(null);
  const [showSplitViewer, setShowSplitViewer] = useState(false);
  const [splitStudyDetail, setSplitStudyDetail] = useState(null);
  const [loadingSplitStudy, setLoadingSplitStudy] = useState(false);

  const loadCustomTemplates = useCallback(async () => {
    try {
      const res = await api.get('/reports/templates');
      setCustomTemplates(res.data.templates || []);
    } catch {
      // Ignore quietly
    }
  }, []);

  useEffect(() => {
    loadCustomTemplates();
  }, [loadCustomTemplates]);

  useEffect(() => {
    api.get('/patients/orders').then((res) => {
      const list = res.data.orders || [];
      setOrders(list);
      if (!selectedOrderId && list.length > 0) setSelectedOrderId(String(list[0].id));
    });
  }, [selectedOrderId]);

  const selectedOrder = orders.find((o) => String(o.id) === String(selectedOrderId)) || null;

  useEffect(() => {
    if (!selectedOrderId) return;
    api.get(`/reports/by-order/${selectedOrderId}`).then((res) => {
      const rep = res.data.report;
      setExistingReport(rep);
      if (rep) {
        setForm({
          clinical_indication: rep.clinical_indication || '',
          technique: rep.technique || '',
          findings: rep.findings || '',
          impression: rep.impression || '',
          recommendations: rep.recommendations || '',
        });
      } else {
        setForm({
          clinical_indication: selectedOrder?.clinical_history || '',
          technique: DEFAULT_TECHNIQUE,
          findings: '',
          impression: '',
          recommendations: '',
        });
      }
    });
  }, [selectedOrderId, selectedOrder?.clinical_history]);

  // Load linked CT DICOM study automatically when Split CT Viewer is toggled on
  useEffect(() => {
    if (!showSplitViewer || !selectedOrder?.study_db_id) {
      setSplitStudyDetail(null);
      return undefined;
    }
    let active = true;
    setLoadingSplitStudy(true);
    api
      .get(`/dicom/studies/${selectedOrder.study_db_id}`)
      .then((res) => {
        if (active) setSplitStudyDetail(res.data);
      })
      .finally(() => {
        if (active) setLoadingSplitStudy(false);
      });
    return () => {
      active = false;
    };
  }, [showSplitViewer, selectedOrder?.study_db_id]);

  const applyCustomTemplate = (tpl) => {
    setForm((prev) => ({
      ...prev,
      technique: tpl.technique && stripHtmlToText(tpl.technique) ? tpl.technique : prev.technique,
      findings: tpl.findings_html || prev.findings,
      impression: tpl.impression_html && stripHtmlToText(tpl.impression_html) ? tpl.impression_html : prev.impression,
      recommendations:
        tpl.recommendations_html && stripHtmlToText(tpl.recommendations_html)
          ? tpl.recommendations_html
          : prev.recommendations,
    }));
    setSnackbar({ open: true, message: `Applied custom template "${tpl.title}".`, severity: 'info' });
  };

  const handleSave = async (status) => {
    if (!selectedOrderId) return;
    if (status === 'Finalized' && (!stripHtmlToText(form.findings) || !stripHtmlToText(form.impression))) {
      setConfirmFinalize(false);
      setSnackbar({
        open: true,
        message: 'Radiological Findings and Impression are required before finalizing the report.',
        severity: 'warning',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/reports/save', {
        order_db_id: Number(selectedOrderId),
        study_db_id: selectedOrder?.study_db_id || null,
        ...form,
        status,
      });
      setExistingReport(res.data.report);
      setConfirmFinalize(false);
      setSnackbar({ open: true, message: res.data.message, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || 'Save failed.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const isFinalized = existingReport?.status === 'Finalized';
  const splitActive = Boolean(showSplitViewer && selectedOrder?.study_db_id);

  const previewReportData = selectedOrder
    ? {
        ...(existingReport || {}),
        report_id: existingReport?.report_id || 'DRAFT-PREVIEW',
        status: existingReport?.status || 'Draft',
        order_id: existingReport?.order_id || selectedOrder.order_id || '',
        receipt_number: existingReport?.receipt_number || selectedOrder.receipt_number || '',
        accession_number: existingReport?.accession_number || selectedOrder.accession_number || '',
        patient_id: existingReport?.patient_id || selectedOrder.patient_id || '',
        patient_name: existingReport?.patient_name || selectedOrder.patient_name || '',
        guardian_relation: existingReport?.guardian_relation || selectedOrder.guardian_relation || '',
        guardian_name: existingReport?.guardian_name || selectedOrder.guardian_name || '',
        age: existingReport?.age || selectedOrder.age || '',
        gender: existingReport?.gender || selectedOrder.gender || '',
        phone: existingReport?.phone || selectedOrder.phone || '',
        cnic_or_id: existingReport?.cnic_or_id || selectedOrder.cnic_or_id || '',
        address: existingReport?.address || selectedOrder.address || '',
        referred_by: existingReport?.referred_by || selectedOrder.referred_by || '',
        clinical_history: existingReport?.clinical_history || selectedOrder.clinical_history || '',
        test_id_snapshot: existingReport?.test_id_snapshot || selectedOrder.test_id_snapshot || '',
        test_title_snapshot: existingReport?.test_title_snapshot || selectedOrder.test_title_snapshot || '',
        ordered_tests: existingReport?.ordered_tests?.length ? existingReport.ordered_tests : selectedOrder.ordered_tests || [],
        radiologist_name: existingReport?.radiologist_name || user?.full_name || 'Consultant Radiologist',
        clinical_indication: form.clinical_indication,
        technique: form.technique,
        findings: form.findings,
        impression: form.impression,
        recommendations: form.recommendations,
        scan_completed_at: existingReport?.scan_completed_at || selectedOrder.scan_completed_at || null,
        order_created_at: existingReport?.order_created_at || selectedOrder.created_at || null,
        finalized_at: existingReport?.finalized_at || null,
        updated_at: existingReport?.updated_at || new Date().toISOString(),
      }
    : null;

  return (
    <Box>
      <PageHeader
        title="Radiology Report Editor"
        subtitle="Author draft findings with Voice Dictation & Custom CT Templates, or inspect scans side-by-side"
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
            <Button
              variant="contained"
              startIcon={<PreviewIcon />}
              disabled={!selectedOrder}
              onClick={() => setPreviewOpen(true)}
              sx={{ borderRadius: 0, fontWeight: 700 }}
            >
              Preview Report
            </Button>
            {selectedOrder && (
              <Button
                variant="outlined"
                color="warning"
                startIcon={<ReplayIcon />}
                onClick={() => setResendDialogOpen(true)}
                sx={{ borderRadius: 0, fontWeight: 700 }}
              >
                Request Resend DICOM
              </Button>
            )}
            {selectedOrder?.study_db_id && (
              <Button
                variant={splitActive ? 'contained' : 'outlined'}
                color="info"
                startIcon={<VerticalSplitIcon />}
                onClick={() => setShowSplitViewer((v) => !v)}
              >
                {splitActive ? 'Hide Split CT Viewer' : 'Split CT Viewer'}
              </Button>
            )}
            <Button
              variant="outlined"
              startIcon={<BookmarkAddIcon />}
              disabled={!stripHtmlToText(form.findings)}
              onClick={() => {
                setTemplateSeedDraft({
                  title: selectedOrder?.test_title_snapshot ? `${selectedOrder.test_title_snapshot} Template` : '',
                  ...form,
                });
                setTemplatesDialogOpen(true);
              }}
            >
              Save as Template
            </Button>
            <Button
              variant="outlined"
              startIcon={<LibraryBooksIcon />}
              onClick={() => {
                setTemplateSeedDraft(null);
                setTemplatesDialogOpen(true);
              }}
            >
              Templates ({customTemplates.length})
            </Button>
          </Stack>
        }
      />

      <Grid container spacing={2}>
        {splitActive && (
          <Grid size={{ xs: 12, lg: 6 }}>
            <Box sx={{ position: { lg: 'sticky' }, top: { lg: 12 } }}>
              <Cornerstone3DViewer
                studyDetail={splitStudyDetail}
                loading={loadingSplitStudy}
                compactMode
                containerHeight="calc(100vh - 120px)"
              />
            </Box>
          </Grid>
        )}

        <Grid size={{ xs: 12, lg: splitActive ? 6 : 12 }}>
          <Card>
            <CardContent>
              <Grid container spacing={2.5}>
                <Grid size={{ xs: 12, sm: splitActive ? 12 : 6 }}>
                  <SearchableSelect
                    size="medium"
                    label="Select Patient & Scan Order"
                    placeholder="Search order #, patient name, or test..."
                    value={selectedOrderId}
                    onChange={(val) => setSelectedOrderId(String(val))}
                    options={orders.map((o) => ({
                      value: String(o.id),
                      label: `${o.order_id} — ${o.patient_name}${o.guardian_name ? ` (${[o.guardian_relation, o.guardian_name].filter(Boolean).join(' ')})` : ''} (${o.patient_id})`,
                      sublabel: o.test_title_snapshot,
                    }))}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: splitActive ? 12 : 6 }}>
                  {selectedOrder && (
                    <Box sx={{ p: 1.5, bgcolor: '#f8fafc', borderRadius: 0, border: '1px solid #e2e8f0' }}>
                      <Typography variant="body2" sx={{ mb: 0.5 }}>
                        <strong>{selectedOrder.patient_name}</strong>
                        {selectedOrder.guardian_name && (
                          <Box component="span" sx={{ color: 'text.secondary', ml: 0.5 }}>
                            ({[selectedOrder.guardian_relation, selectedOrder.guardian_name].filter(Boolean).join(' ')})
                          </Box>
                        )}{' '}
                        ({selectedOrder.age}y / {selectedOrder.gender}) ·{' '}
                        <StatusChip status={existingReport?.status || selectedOrder.scan_status} />
                      </Typography>
                      <OrderedTestsList
                        orderedTests={selectedOrder.ordered_tests}
                        fallbackTitle={selectedOrder.test_title_snapshot}
                        fallbackIds={selectedOrder.test_id_snapshot}
                      />
                    </Box>
                  )}
                </Grid>
                {isFinalized && (
                  <Grid size={{ xs: 12 }}>
                    <Alert severity="info">
                      Report <strong>{existingReport.report_id}</strong> is currently <strong>Finalized</strong>. You can edit any section below and click <strong>Save &amp; Update Finalized Report</strong> (or save as Draft).
                    </Alert>
                  </Grid>
                )}
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`${selectedOrderId}-indication`}
                    compact
                    minHeight={72}
                    label="Clinical Indication"
                    placeholder="Enter clinical history, symptoms, or reason for scan..."
                    value={form.clinical_indication}
                    onChange={(val) => setForm((prev) => ({ ...prev, clinical_indication: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`${selectedOrderId}-technique`}
                    compact
                    minHeight={72}
                    label="Imaging Technique (Hitachi CT)"
                    placeholder="Enter CT acquisition protocol, contrast details, and reconstructions..."
                    value={form.technique}
                    onChange={(val) => setForm((prev) => ({ ...prev, technique: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`${selectedOrderId}-findings`}
                    required
                    minHeight={splitActive ? 190 : 230}
                    label="Radiological Findings"
                    helperText="Click Voice Dictate to speak findings, paste directly from Microsoft Word, or insert a CT Template"
                    placeholder="Document detailed anatomical findings, measurements, and observations..."
                    templates={CT_FINDINGS_TEMPLATES}
                    customTemplates={customTemplates}
                    onApplyFullTemplate={applyCustomTemplate}
                    onManageTemplates={() => {
                      setTemplateSeedDraft(null);
                      setTemplatesDialogOpen(true);
                    }}
                    value={form.findings}
                    onChange={(val) => setForm((prev) => ({ ...prev, findings: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`${selectedOrderId}-impression`}
                    required
                    minHeight={125}
                    label="Impression / Conclusion"
                    helperText="Summarize key diagnostic conclusions clearly (Voice Dictation enabled)"
                    placeholder="Enter numbered or bulleted final diagnostic impression..."
                    value={form.impression}
                    onChange={(val) => setForm((prev) => ({ ...prev, impression: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <RichTextEditor
                    key={`${selectedOrderId}-recommendations`}
                    compact
                    minHeight={85}
                    label="Recommendations"
                    placeholder="Optional follow-up imaging, clinical correlation, or specialist referral notes..."
                    value={form.recommendations}
                    onChange={(val) => setForm((prev) => ({ ...prev, recommendations: val }))}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                    <Button
                      variant="outlined"
                      color="primary"
                      startIcon={<PreviewIcon />}
                      disabled={!selectedOrder}
                      onClick={() => setPreviewOpen(true)}
                      sx={{ borderRadius: 0 }}
                    >
                      Preview A4 Report
                    </Button>
                    <Button
                      variant="outlined"
                      startIcon={<SaveIcon />}
                      disabled={saving || !selectedOrderId}
                      onClick={() => handleSave('Draft')}
                    >
                      {isFinalized ? 'Reopen as Draft' : 'Save as Draft'}
                    </Button>
                    <Button
                      variant="contained"
                      color="success"
                      startIcon={<CheckCircleIcon />}
                      disabled={saving || !selectedOrderId}
                      onClick={() => {
                        if (!stripHtmlToText(form.findings) || !stripHtmlToText(form.impression)) {
                          setSnackbar({
                            open: true,
                            message: 'Radiological Findings and Impression are required before saving a finalized report.',
                            severity: 'warning',
                          });
                          return;
                        }
                        setConfirmFinalize(true);
                      }}
                    >
                      {isFinalized ? 'Save & Update Finalized Report' : 'Finalize & Release Report'}
                    </Button>
                  </Stack>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <RadiologyReportPreviewDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        isDraft={!isFinalized}
        report={previewReportData}
      />

      <RequestResendDicomDialog
        open={resendDialogOpen}
        order={selectedOrder}
        onClose={() => setResendDialogOpen(false)}
        onSubmitted={(msg) => {
          setSnackbar({ open: true, message: msg, severity: 'success' });
          api.get('/patients/orders').then((res) => setOrders(res.data.orders || []));
        }}
      />

      <ReportTemplatesDialog
        open={templatesDialogOpen}
        onClose={() => setTemplatesDialogOpen(false)}
        templates={customTemplates}
        onRefresh={loadCustomTemplates}
        onApplyTemplate={applyCustomTemplate}
        initialDraft={templateSeedDraft}
      />

      <ConfirmDialog
        open={confirmFinalize}
        loading={saving}
        title={isFinalized ? 'Save Updated Finalized Report?' : 'Finalize Radiology Report?'}
        message={
          isFinalized
            ? 'This will save your changes to the finalized radiology report and immediately update it across Reception, Technologist, and Doctor portals.'
            : 'Finalizing signs this report and releases it immediately to Reception for printing and collection. You can still open and edit it later if needed.'
        }
        confirmLabel={isFinalized ? 'Save Changes' : 'Sign & Finalize'}
        confirmColor="success"
        onCancel={() => setConfirmFinalize(false)}
        onConfirm={() => handleSave('Finalized')}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export function RadiologistReportsListPage({ mode = 'history' }) {
  const router = useRouter();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [previewReport, setPreviewReport] = useState(null);
  const [menuAnchorEl, setMenuAnchorEl] = useState(null);
  const [menuReport, setMenuReport] = useState(null);
  const [resendOrder, setResendOrder] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [prefetchSnap, setPrefetchSnap] = useState(() => studyPrefetchManager.getSnapshot());
  const radiant = useRadiantLauncher();

  useEffect(() => {
    const unsub = studyPrefetchManager.subscribe((snap) => setPrefetchSnap(snap));
    studyPrefetchManager.hydrateFromIndexedDb();
    return unsub;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const params = {};
      if (mode === 'draft') params.status = 'Draft';
      if (mode === 'finalized') params.status = 'Finalized';
      const res = await api.get('/reports', { params });
      setReports(res.data.reports || []);
    } catch (err) {
      setLoadError(err?.response?.data?.message || 'Failed to load radiology reports.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    load();
  }, [load]);

  const handleOpenActionsMenu = (event, reportRow) => {
    setMenuAnchorEl(event.currentTarget);
    setMenuReport(reportRow);
  };

  const handleCloseActionsMenu = () => {
    setMenuAnchorEl(null);
    setMenuReport(null);
  };

  const titles = {
    draft: ['Draft Reports', 'In-progress radiology reports awaiting final sign-off'],
    finalized: ['Finalized Reports', 'Signed diagnostic reports released to Reception — preview, edit, open in RadiAnt, or download DICOM ZIP'],
    history: ['Report History', 'Complete clinical reporting archive'],
  };
  const [title, subtitle] = titles[mode] || titles.history;
  const filteredReports = filterPatientRecords(
    reports,
    { search, dateFrom, dateTo, selects: { status: statusFilter } },
    { getDateValue: (r) => r.updated_at || r.finalized_at || r.created_at }
  );

  const activeDownloads = Object.values(prefetchSnap?.byStudyId || {}).filter(
    (s) => s.status === 'fetching' || s.status === 'downloading'
  );
  const notif = prefetchSnap?.notification;

  const menuStudyId = menuReport?.study_db_id ? Number(menuReport.study_db_id) : null;
  const menuStudyPurged = menuReport?.study_storage_status === 'Purged';
  const menuCacheSt = menuStudyId ? prefetchSnap.byStudyId?.[menuStudyId] : null;
  const menuIsCached = menuCacheSt?.status === 'ready';
  const menuIsDownloading = menuCacheSt?.status === 'fetching' || menuCacheSt?.status === 'downloading';
  const menuDlPct =
    menuIsDownloading && menuCacheSt?.total > 0
      ? Math.min(100, Math.round(((menuCacheSt.completed || 0) / menuCacheSt.total) * 100))
      : null;

  return (
    <Box>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <Button
            size="small"
            variant="outlined"
            startIcon={<RefreshIcon />}
            disabled={loading}
            onClick={load}
            sx={{ borderRadius: 0 }}
          >
            {loading ? 'Loading...' : 'Refresh'}
          </Button>
        }
      />

      {loadError && (
        <Alert severity="error" onClose={() => setLoadError('')} sx={{ mb: 2, borderRadius: 0 }}>
          {loadError}
        </Alert>
      )}

      <RadiantLaunchBanner
        protocolUrl={radiant.radiantProtocolUrl}
        patientLabel={radiant.radiantPatientLabel}
        error={radiant.radiantError}
        onDismiss={radiant.dismissRadiant}
      />

      {(notif || activeDownloads.length > 0) && (
        <Box sx={{ mb: 2 }}>
          {notif && (
            <Alert
              severity={notif.type === 'error' ? 'error' : notif.type === 'success' ? 'success' : 'info'}
              onClose={() => studyPrefetchManager.clearNotification()}
              sx={{ mb: activeDownloads.length > 0 ? 1.25 : 0, borderRadius: 0 }}
            >
              {notif.message}
            </Alert>
          )}
          {activeDownloads.map((st) => {
            const pct = st.total > 0 ? Math.min(100, Math.round(((st.completed || 0) / st.total) * 100)) : 0;
            return (
              <Alert
                key={st.studyId}
                severity="info"
                sx={{ mb: 1, borderRadius: 0, alignItems: 'center' }}
                action={
                  <Button
                    size="small"
                    color="inherit"
                    variant="outlined"
                    onClick={() => studyPrefetchManager.cancelStudy(st.studyId)}
                    sx={{ borderRadius: 0 }}
                  >
                    Stop
                  </Button>
                }
              >
                <Box sx={{ width: '100%', minWidth: { xs: 200, sm: 340 } }}>
                  <Typography variant="body2" fontWeight={700}>
                    {st.status === 'fetching'
                      ? `Preparing DICOM study — ${st.patientLabel}...`
                      : `Downloading DICOM ZIP — ${st.patientLabel} (${st.completed}/${st.total} slices · ${pct}% · ${formatBytes(st.bytes || 0)})`}
                  </Typography>
                  <LinearProgress
                    variant={st.status === 'fetching' ? 'indeterminate' : 'determinate'}
                    value={pct}
                    sx={{ mt: 0.75, height: 6, borderRadius: 0 }}
                  />
                </Box>
              </Alert>
            );
          })}
        </Box>
      )}

      <Card sx={{ position: 'relative', overflow: 'hidden' }}>
        {loading && (
          <LinearProgress
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 3,
              borderRadius: 0,
            }}
          />
        )}
        <CardContent>
          <PatientFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient name, Patient ID, Report ID, Order ID, or test..."
            selectFilters={
              mode === 'history'
                ? [
                    {
                      key: 'status',
                      label: 'Report Status',
                      value: statusFilter,
                      onChange: setStatusFilter,
                      options: [
                        { value: 'All', label: 'All Statuses' },
                        { value: 'Draft', label: 'Draft' },
                        { value: 'Finalized', label: 'Finalized' },
                      ],
                    },
                  ]
                : []
            }
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            totalCount={reports.length}
            filteredCount={filteredReports.length}
          />
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Report ID</TableCell>
                  <TableCell>Patient</TableCell>
                  <TableCell>Test</TableCell>
                  <TableCell>Impression</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Updated</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading
                  ? Array.from({ length: 6 }).map((_, idx) => (
                      <TableRow key={`report-skeleton-${idx}`}>
                        <TableCell>
                          <Skeleton animation="wave" variant="text" width={108} height={20} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="text" width={155} height={20} />
                          <Skeleton animation="wave" variant="text" width={120} height={14} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="text" width={185} height={20} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="text" width={210} height={18} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="rectangular" width={78} height={22} sx={{ borderRadius: 0 }} />
                        </TableCell>
                        <TableCell>
                          <Skeleton animation="wave" variant="text" width={118} height={18} />
                        </TableCell>
                        <TableCell align="right">
                          <Skeleton
                            animation="wave"
                            variant="rectangular"
                            width={106}
                            height={30}
                            sx={{ borderRadius: 0, ml: 'auto' }}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  : filteredReports.map((r) => {
                      const studyId = r.study_db_id ? Number(r.study_db_id) : null;
                      const cacheSt = studyId ? prefetchSnap.byStudyId?.[studyId] : null;
                      const isCached = cacheSt?.status === 'ready';
                      const isDownloading = cacheSt?.status === 'fetching' || cacheSt?.status === 'downloading';
                      const dlPct =
                        isDownloading && cacheSt?.total > 0
                          ? Math.min(100, Math.round(((cacheSt.completed || 0) / cacheSt.total) * 100))
                          : null;
                      const isLaunchingRadiant = Boolean(studyId) && radiant.launchingStudyId === studyId;

                      return (
                        <TableRow key={r.id} hover>
                          <TableCell><strong>{r.report_id}</strong></TableCell>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>{r.patient_name}</Typography>
                            <Typography variant="caption" display="block" color="text.secondary">
                              {r.guardian_name ? `${[r.guardian_relation, r.guardian_name].filter(Boolean).join(' ')} · ` : ''}
                              {r.patient_id}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <OrderedTestsList
                              orderedTests={r.ordered_tests}
                              fallbackTitle={r.test_title_snapshot}
                              compact
                            />
                          </TableCell>
                          <TableCell sx={{ maxWidth: 260 }}>
                            <Typography variant="caption" noWrap display="block">
                              {stripHtmlToText(r.impression) || '—'}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap>
                              <StatusChip status={r.status} />
                              {r.study_verification_status === 'Rejected' && <StatusChip status="Rejected" />}
                              {isCached && (
                                <Tooltip title="DICOM study cached on this machine for instant reopen">
                                  <Chip
                                    size="small"
                                    icon={<CloudDoneIcon sx={{ fontSize: 13 }} />}
                                    label="Cached"
                                    color="success"
                                    variant="outlined"
                                    sx={{ height: 20, fontSize: '0.67rem', fontWeight: 700, borderRadius: 0 }}
                                  />
                                </Tooltip>
                              )}
                            </Stack>
                          </TableCell>
                          <TableCell>{formatDateTime(r.updated_at)}</TableCell>
                          <TableCell align="right">
                            <Button
                              size="small"
                              variant="contained"
                              color={isDownloading ? 'info' : 'primary'}
                              endIcon={<KeyboardArrowDownIcon />}
                              onClick={(e) => handleOpenActionsMenu(e, r)}
                              sx={{ borderRadius: 0, fontWeight: 700, whiteSpace: 'nowrap' }}
                            >
                              {isLaunchingRadiant
                                ? 'Opening...'
                                : isDownloading
                                  ? dlPct !== null
                                    ? `ZIP ${dlPct}%`
                                    : 'Preparing...'
                                  : 'Actions'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                {!loading && filteredReports.length === 0 && (
                  <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4 }}>No reports matching filter.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      {/* Single Compact Actions Dropdown Menu for Report & DICOM Actions */}
      <Menu
        anchorEl={menuAnchorEl}
        open={Boolean(menuAnchorEl && menuReport)}
        onClose={handleCloseActionsMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { borderRadius: 0, minWidth: 235, border: '1px solid #cbd5e1' } }}
      >
        <MenuItem
          onClick={() => {
            const target = menuReport;
            handleCloseActionsMenu();
            if (target) setPreviewReport(target);
          }}
        >
          <ListItemIcon><PreviewIcon fontSize="small" color="primary" /></ListItemIcon>
          <ListItemText
            primary="Preview Report"
            secondary="Official A4 preview, PDF & print"
            primaryTypographyProps={{ variant: 'body2', fontWeight: 600 }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <MenuItem
          onClick={() => {
            const orderId = menuReport?.order_db_id;
            handleCloseActionsMenu();
            if (orderId) router.push(`/radiologist/report-editor?orderId=${orderId}`);
          }}
        >
          <ListItemIcon><EditNoteIcon fontSize="small" color="primary" /></ListItemIcon>
          <ListItemText
            primary={menuReport?.status === 'Draft' ? 'Continue Draft' : 'Edit Report'}
            secondary="Open in Radiology Report Editor"
            primaryTypographyProps={{ variant: 'body2', fontWeight: 600 }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <Divider sx={{ my: 0.5 }} />

        <MenuItem
          disabled={!menuStudyId || menuStudyPurged || radiant.launchingStudyId === menuStudyId}
          onClick={() => {
            const sid = menuStudyId;
            const label = menuReport ? `${menuReport.patient_name} (${menuReport.order_id})` : '';
            handleCloseActionsMenu();
            if (sid) radiant.openInRadiant(sid, label);
          }}
        >
          <ListItemIcon><OpenInNewIcon fontSize="small" color="primary" /></ListItemIcon>
          <ListItemText
            primary="Open in RadiAnt"
            secondary={
              !menuStudyId
                ? 'No DICOM study linked'
                : menuStudyPurged
                  ? 'Purged after retention window'
                  : 'Reuses local PC cache (no re-download)'
            }
            primaryTypographyProps={{ variant: 'body2', fontWeight: 600 }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <MenuItem
          disabled={!menuStudyId || menuStudyPurged}
          onClick={() => {
            const sid = menuStudyId;
            const label = menuReport ? `${menuReport.patient_name} (${menuReport.order_id})` : '';
            handleCloseActionsMenu();
            if (sid) studyPrefetchManager.downloadOrSaveStudy(sid, label);
          }}
        >
          <ListItemIcon>
            {menuIsCached ? (
              <BoltIcon fontSize="small" color="success" />
            ) : (
              <DownloadIcon fontSize="small" color="primary" />
            )}
          </ListItemIcon>
          <ListItemText
            primary={
              menuIsCached
                ? 'Instant DICOM ZIP'
                : menuIsDownloading
                  ? menuDlPct !== null
                    ? `Downloading ZIP (${menuDlPct}%)`
                    : 'Preparing DICOM ZIP...'
                  : 'Download DICOM ZIP'
            }
            secondary={
              !menuStudyId
                ? 'No DICOM study linked'
                : menuStudyPurged
                  ? 'Purged after retention window'
                  : menuIsCached
                    ? `Cached locally (${formatBytes(menuCacheSt?.totalBytes || 0)})`
                    : 'Stores locally for instant reopen'
            }
            primaryTypographyProps={{
              variant: 'body2',
              fontWeight: 600,
              color: menuIsCached ? 'success.main' : 'text.primary',
            }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>

        <Divider sx={{ my: 0.5 }} />

        <MenuItem
          disabled={!menuReport?.order_db_id}
          onClick={() => {
            const target = menuReport ? { ...menuReport, id: menuReport.order_db_id } : null;
            handleCloseActionsMenu();
            if (target) setResendOrder(target);
          }}
        >
          <ListItemIcon><ReplayIcon fontSize="small" color="warning" /></ListItemIcon>
          <ListItemText
            primary="Request Resend DICOM"
            secondary="Ask Technologist to resend with comment"
            primaryTypographyProps={{ variant: 'body2', fontWeight: 700, color: 'warning.dark' }}
            secondaryTypographyProps={{ variant: 'caption' }}
          />
        </MenuItem>
      </Menu>

      <RadiologyReportPreviewDialog
        open={Boolean(previewReport)}
        onClose={() => setPreviewReport(null)}
        isDraft={previewReport?.status !== 'Finalized'}
        report={previewReport}
      />

      <RequestResendDicomDialog
        open={Boolean(resendOrder)}
        order={resendOrder}
        onClose={() => setResendOrder(null)}
        onSubmitted={(msg) => {
          setSnackbar({ open: true, message: msg, severity: 'success' });
          load();
        }}
      />

      <Snackbar open={snackbar.open} autoHideDuration={4500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} variant="filled" sx={{ borderRadius: 0 }}>{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}
