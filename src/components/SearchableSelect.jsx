'use client';

import React, { useMemo } from 'react';
import { Autocomplete, Box, TextField, Typography } from '@mui/material';

/**
 * Reusable filterable/searchable dropdown built on Material UI Autocomplete.
 * Supports typing to filter across option labels and optional sublabels,
 * keyboard navigation, auto-highlighting, and string/number value matching.
 */
export default function SearchableSelect({
  label,
  options = [],
  value = '',
  onChange,
  required = false,
  disabled = false,
  size = 'small',
  fullWidth = true,
  placeholder,
  helperText,
  clearable = false,
  noOptionsText = 'No matching options',
  sx,
}) {
  const normalizedOptions = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'string' || typeof opt === 'number'
          ? { value: opt, label: String(opt) }
          : { value: opt.value, label: String(opt.label ?? ''), sublabel: opt.sublabel || '' }
      ),
    [options]
  );

  const selectedOption = useMemo(() => {
    if (value === null || value === undefined || value === '') {
      return normalizedOptions.find((o) => o.value === '') || null;
    }
    return normalizedOptions.find((o) => String(o.value) === String(value)) || null;
  }, [normalizedOptions, value]);

  return (
    <Autocomplete
      size={size}
      fullWidth={fullWidth}
      disabled={disabled}
      autoHighlight
      openOnFocus
      disableClearable={!clearable}
      options={normalizedOptions}
      value={selectedOption}
      noOptionsText={noOptionsText}
      getOptionLabel={(opt) => (opt ? opt.label : '')}
      isOptionEqualToValue={(opt, val) => String(opt.value) === String(val.value)}
      filterOptions={(opts, state) => {
        const q = state.inputValue.trim().toLowerCase();
        if (!q) return opts;
        return opts.filter(
          (o) =>
            o.label.toLowerCase().includes(q) ||
            (o.sublabel && o.sublabel.toLowerCase().includes(q)) ||
            String(o.value).toLowerCase().includes(q)
        );
      }}
      onChange={(_, newOption) => {
        if (!newOption) {
          onChange('');
        } else {
          onChange(newOption.value);
        }
      }}
      renderOption={(props, option) => {
        const { key, ...rest } = props;
        return (
          <Box component="li" key={key ?? String(option.value)} {...rest}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap>
                {option.label}
              </Typography>
              {option.sublabel && (
                <Typography variant="caption" color="text.secondary" noWrap display="block">
                  {option.sublabel}
                </Typography>
              )}
            </Box>
          </Box>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required={required}
          placeholder={placeholder}
          helperText={helperText}
        />
      )}
      sx={sx}
    />
  );
}
