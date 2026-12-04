'use client';

import React, { useMemo } from 'react';
import { Autocomplete, Box, Checkbox, Chip, TextField, Typography } from '@mui/material';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import CheckBoxIcon from '@mui/icons-material/CheckBox';

const icon = <CheckBoxOutlineBlankIcon fontSize="small" />;
const checkedIcon = <CheckBoxIcon fontSize="small" />;

/**
 * Filterable multi-select dropdown with checkboxes and removable chips.
 */
export default function SearchableMultiSelect({
  label,
  options = [],
  values = [],
  onChange,
  placeholder = 'Type to search and select multiple...',
  helperText,
  size = 'small',
  disabled = false,
  noOptionsText = 'No matching options',
  sx,
}) {
  const normalizedOptions = useMemo(
    () =>
      options.map((opt) => ({
        value: opt.value,
        label: String(opt.label ?? ''),
        sublabel: opt.sublabel || '',
        badge: opt.badge || '',
      })),
    [options]
  );

  const selectedOptions = useMemo(() => {
    const set = new Set((values || []).map((v) => String(v)));
    return normalizedOptions.filter((o) => set.has(String(o.value)));
  }, [normalizedOptions, values]);

  return (
    <Autocomplete
      multiple
      disableCloseOnSelect
      size={size}
      fullWidth
      disabled={disabled}
      options={normalizedOptions}
      value={selectedOptions}
      noOptionsText={noOptionsText}
      getOptionLabel={(opt) => opt.label}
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
      onChange={(_, newSelected) => {
        onChange(newSelected.map((o) => o.value));
      }}
      renderOption={(props, option, { selected }) => {
        const { key, ...rest } = props;
        return (
          <Box component="li" key={key ?? String(option.value)} {...rest} sx={{ alignItems: 'flex-start', py: 0.8 }}>
            <Checkbox icon={icon} checkedIcon={checkedIcon} checked={selected} sx={{ mr: 1, p: 0.3 }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Typography variant="body2" fontWeight={selected ? 700 : 500} noWrap>
                  {option.label}
                </Typography>
                {option.badge && (
                  <Typography variant="body2" fontWeight={700} color="primary.main" sx={{ flexShrink: 0 }}>
                    {option.badge}
                  </Typography>
                )}
              </Box>
              {option.sublabel && (
                <Typography variant="caption" color="text.secondary" noWrap display="block">
                  {option.sublabel}
                </Typography>
              )}
            </Box>
          </Box>
        );
      }}
      renderTags={(tagValue, getTagProps) =>
        tagValue.map((option, index) => {
          const { key, ...tagProps } = getTagProps({ index });
          return (
            <Chip
              key={key ?? String(option.value)}
              label={option.label}
              size="small"
              color="primary"
              variant="outlined"
              {...tagProps}
            />
          );
        })
      }
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={selectedOptions.length === 0 ? placeholder : 'Add another test...'}
          helperText={helperText}
        />
      )}
      sx={sx}
    />
  );
}
