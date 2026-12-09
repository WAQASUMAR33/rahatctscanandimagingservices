'use client';

import React from 'react';
import {
  Box,
  Button,
  Chip,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import FilterListOffIcon from '@mui/icons-material/FilterListOff';
import SearchableSelect from '@/components/SearchableSelect';

function formatLocalYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function extractDateYmd(value) {
  if (!value) return '';
  if (typeof value === 'string') {
    const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  return formatLocalYmd(dt);
}

/**
 * Reusable client-side filter engine for patient/order/study/report/receipt tables.
 */
export function filterPatientRecords(
  rows,
  { search = '', dateFrom = '', dateTo = '', selects = {} },
  {
    getSearchText,
    getDateValue = (r) => r.created_at || r.received_at || r.waiting_since || r.finalized_at || r.storage_date,
    selectGetters = {},
  } = {}
) {
  if (!Array.isArray(rows)) return [];
  const q = String(search || '').trim().toLowerCase();

  return rows.filter((row) => {
    // 1. Free-text search across patient, order, test, accession, receipt, phone, etc.
    if (q) {
      let haystack = '';
      if (typeof getSearchText === 'function') {
        haystack = String(getSearchText(row) || '').toLowerCase();
      } else {
        const testTitles = Array.isArray(row.ordered_tests)
          ? row.ordered_tests.map((t) => `${t.test_id_snapshot || ''} ${t.test_title_snapshot || ''}`).join(' ')
          : '';
        haystack = [
          row.patient_name,
          row.full_name,
          row.guardian_name,
          row.guardian_relation,
          row.cnic_or_id,
          row.patient_name_dicom,
          row.patient_id,
          row.patient_id_dicom,
          row.phone,
          row.order_id,
          row.accession_number,
          row.receipt_number,
          row.report_id,
          row.archive_id,
          row.study_uid,
          row.test_title_snapshot,
          row.test_id_snapshot,
          row.study_description,
          row.referred_by,
          row.radiologist_name,
          row.technician_name,
          row.username_snapshot,
          row.module,
          row.action,
          row.entity_id,
          testTitles,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
      }
      if (!haystack.includes(q)) return false;
    }

    // 2. Dropdown filters
    for (const [key, selectedVal] of Object.entries(selects || {})) {
      if (!selectedVal || selectedVal === 'All') continue;
      const getter = selectGetters[key];
      const rowVal = typeof getter === 'function' ? getter(row) : row[key];
      if (String(rowVal || '').trim().toLowerCase() !== String(selectedVal).trim().toLowerCase()) {
        return false;
      }
    }

    // 3. Date range filter (YYYY-MM-DD inclusive)
    if (dateFrom || dateTo) {
      const ymd = extractDateYmd(getDateValue(row));
      if (!ymd) return false;
      if (dateFrom && ymd < dateFrom) return false;
      if (dateTo && ymd > dateTo) return false;
    }

    return true;
  });
}

export function buildUniqueOptions(rows, getter, allLabel = 'All') {
  const seen = new Map();
  for (const r of rows || []) {
    const raw = typeof getter === 'function' ? getter(r) : r?.[getter];
    const clean = String(raw || '').trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.set(clean.toLowerCase(), clean);
    }
  }
  return [
    { value: 'All', label: allLabel },
    ...Array.from(seen.values())
      .sort((a, b) => a.localeCompare(b))
      .map((v) => ({ value: v, label: v })),
  ];
}

/**
 * Unified responsive patient filter bar used across Admin, Cashier/Reception,
 * Technician, Radiologist, and Reference Doctor dashboards & list pages.
 */
export default function PatientFilterBar({
  search = '',
  onSearchChange,
  searchPlaceholder = 'Search patient name, ID, phone, order, accession, or test...',
  selectFilters = [],
  dateFrom = '',
  dateTo = '',
  onDateFromChange,
  onDateToChange,
  showDateRange = true,
  totalCount = 0,
  filteredCount = 0,
  onReset,
}) {
  const applyPreset = (daysBack) => {
    if (!onDateFromChange || !onDateToChange) return;
    if (daysBack === null) {
      onDateFromChange('');
      onDateToChange('');
      return;
    }
    const now = new Date();
    const to = formatLocalYmd(now);
    const start = new Date(now);
    if (daysBack === 'month') {
      start.setDate(1);
    } else {
      start.setDate(start.getDate() - daysBack);
    }
    onDateFromChange(formatLocalYmd(start));
    onDateToChange(to);
  };

  const activeCount =
    (String(search || '').trim() ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0) +
    selectFilters.filter((f) => f.value && f.value !== 'All').length;

  const handleReset = () => {
    if (typeof onReset === 'function') {
      onReset();
      return;
    }
    onSearchChange?.('');
    onDateFromChange?.('');
    onDateToChange?.('');
    for (const f of selectFilters) {
      f.onChange?.('All');
    }
  };

  return (
    <Box
      sx={{
        p: { xs: 1.5, sm: 1.8 },
        mb: 2,
        bgcolor: '#f8fafc',
        border: '1px solid rgba(15, 23, 42, 0.08)',
      }}
    >
      <Grid container spacing={1.4} alignItems="center">
        <Grid size={{ xs: 12, md: selectFilters.length >= 2 ? 4 : 5 }}>
          <TextField
            fullWidth
            size="small"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => onSearchChange?.(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" color="action" />
                </InputAdornment>
              ),
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label="Clear search" onClick={() => onSearchChange?.('')}>
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : null,
            }}
          />
        </Grid>

        {selectFilters.map((f) => (
          <Grid key={f.key || f.label} size={{ xs: 12, sm: 6, md: f.md || 2.5 }}>
            <SearchableSelect
              label={f.label}
              value={f.value || 'All'}
              onChange={(val) => f.onChange?.(val || 'All')}
              options={f.options || [{ value: 'All', label: 'All' }]}
            />
          </Grid>
        ))}

        {showDateRange && onDateFromChange && onDateToChange && (
          <>
            <Grid size={{ xs: 6, sm: 4, md: 2 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="From Date"
                value={dateFrom}
                onChange={(e) => onDateFromChange(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 2 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="To Date"
                value={dateTo}
                onChange={(e) => onDateToChange(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          </>
        )}
      </Grid>

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={1}
        sx={{ mt: 1.2 }}
      >
        <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
          {showDateRange && onDateFromChange && onDateToChange && (
            <>
              <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ mr: 0.4 }}>
                Quick Date:
              </Typography>
              <Chip size="small" label="All" variant={!dateFrom && !dateTo ? 'filled' : 'outlined'} color={!dateFrom && !dateTo ? 'primary' : 'default'} onClick={() => applyPreset(null)} />
              <Chip size="small" label="Today" variant="outlined" onClick={() => applyPreset(0)} />
              <Chip size="small" label="7 Days" variant="outlined" onClick={() => applyPreset(6)} />
              <Chip size="small" label="15 Days" variant="outlined" onClick={() => applyPreset(14)} />
              <Chip size="small" label="This Month" variant="outlined" onClick={() => applyPreset('month')} />
            </>
          )}
        </Stack>

        <Stack direction="row" spacing={1.2} alignItems="center">
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            Showing <strong>{filteredCount}</strong> of <strong>{totalCount}</strong>
          </Typography>
          {activeCount > 0 && (
            <Button size="small" color="inherit" startIcon={<FilterListOffIcon />} onClick={handleReset}>
              Clear ({activeCount})
            </Button>
          )}
        </Stack>
      </Stack>
    </Box>
  );
}
