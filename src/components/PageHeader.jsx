'use client';

import React from 'react';
import { Box, Typography } from '@mui/material';

export default function PageHeader({ title, subtitle, actions }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        justifyContent: 'space-between',
        alignItems: { xs: 'stretch', sm: 'center' },
        gap: { xs: 1.5, sm: 2 },
        mb: { xs: 2.2, sm: 3 },
        px: { xs: 2, sm: 2.6 },
        py: { xs: 1.8, sm: 2.2 },
        borderRadius: 3.5,
        background: 'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(240,249,255,0.75) 100%)',
        border: '1px solid rgba(11, 85, 116, 0.1)',
        boxShadow: '0 2px 12px rgba(15, 23, 42, 0.035)',
        position: 'relative',
        overflow: 'hidden',
        '&::before': {
          content: '""',
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
          background: 'linear-gradient(180deg, #0b5574 0%, #0d9488 100%)',
        },
      }}
    >
      <Box sx={{ minWidth: 0, pl: 0.5 }}>
        <Typography
          variant="h5"
          color="text.primary"
          sx={{ wordBreak: 'break-word', fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontWeight: 400 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && (
        <Box
          sx={{
            display: 'flex',
            gap: 1,
            flexWrap: 'wrap',
            justifyContent: { xs: 'flex-start', sm: 'flex-end' },
            flexShrink: 0,
          }}
        >
          {actions}
        </Box>
      )}
    </Box>
  );
}
