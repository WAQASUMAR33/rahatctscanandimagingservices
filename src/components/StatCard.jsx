'use client';

import React from 'react';
import { Box, Card, CardContent, Typography } from '@mui/material';

export default function StatCard({ title, value, subtitle, icon, color = 'primary.main' }) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 1.5,
          p: { xs: 1.8, sm: 2.2 },
          '&:last-child': { pb: { xs: 1.8, sm: 2.2 } },
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ textTransform: 'uppercase' }}>
            {title}
          </Typography>
          <Typography
            variant="h4"
            sx={{
              mt: 0.5,
              color: 'text.primary',
              fontSize: { xs: '1.35rem', sm: '1.75rem', md: '2rem' },
              wordBreak: 'break-word',
            }}
          >
            {value}
          </Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.4, display: 'block' }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {icon && (
          <Box
            sx={{
              p: { xs: 1, sm: 1.2 },
              borderRadius: 2.5,
              bgcolor: 'rgba(11, 79, 108, 0.08)',
              color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
        )}
      </CardContent>
    </Card>
  );
}
