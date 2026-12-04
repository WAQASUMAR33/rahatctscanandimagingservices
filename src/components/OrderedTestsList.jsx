'use client';

import React from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import { formatCurrency } from '@/utils/format';

/**
 * Cleanly renders single or multiple ordered diagnostic tests across all dashboards.
 */
export default function OrderedTestsList({
  orderedTests = [],
  fallbackTitle = '—',
  fallbackIds = '',
  showFees = false,
  compact = false,
}) {
  if (!Array.isArray(orderedTests) || orderedTests.length <= 1) {
    const first = orderedTests?.[0];
    const title = first?.test_title_snapshot || fallbackTitle;
    const code = first?.test_id_snapshot || fallbackIds;
    return (
      <Box>
        <Typography variant="body2" fontWeight={600}>
          {title}
        </Typography>
        {code && !compact && (
          <Typography variant="caption" color="text.secondary" display="block">
            {code}
            {showFees && first?.test_fee_snapshot !== undefined ? ` · ${formatCurrency(first.test_fee_snapshot)}` : ''}
          </Typography>
        )}
      </Box>
    );
  }

  return (
    <Box>
      <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.4 }}>
        <Chip size="small" color="primary" variant="outlined" label={`${orderedTests.length} Tests`} />
      </Stack>
      <Stack spacing={0.25}>
        {orderedTests.map((t, idx) => (
          <Typography key={t.id || `${t.test_id_snapshot}-${idx}`} variant="caption" display="block" sx={{ lineHeight: 1.35 }}>
            <strong>{idx + 1}.</strong> {t.test_title_snapshot}
            {t.test_id_snapshot ? ` (${t.test_id_snapshot})` : ''}
            {showFees && t.test_fee_snapshot !== undefined ? ` — ${formatCurrency(t.test_fee_snapshot)}` : ''}
          </Typography>
        ))}
      </Stack>
    </Box>
  );
}
