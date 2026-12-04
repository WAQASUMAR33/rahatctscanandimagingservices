'use client';

import React from 'react';
import { Box, Card, CardContent, Typography } from '@mui/material';

const ACCENT_MAP = {
  'primary.main': { bar: 'linear-gradient(90deg, #0b5574, #0e7490)', iconBg: 'rgba(11, 85, 116, 0.1)', glow: 'rgba(11, 85, 116, 0.14)' },
  'secondary.main': { bar: 'linear-gradient(90deg, #0d9488, #14b8a6)', iconBg: 'rgba(13, 148, 136, 0.1)', glow: 'rgba(13, 148, 136, 0.14)' },
  'success.main': { bar: 'linear-gradient(90deg, #16a34a, #22c55e)', iconBg: 'rgba(22, 163, 74, 0.1)', glow: 'rgba(22, 163, 74, 0.14)' },
  'info.main': { bar: 'linear-gradient(90deg, #0284c7, #38bdf8)', iconBg: 'rgba(2, 132, 199, 0.1)', glow: 'rgba(2, 132, 199, 0.14)' },
  'warning.main': { bar: 'linear-gradient(90deg, #d97706, #f59e0b)', iconBg: 'rgba(217, 119, 6, 0.1)', glow: 'rgba(217, 119, 6, 0.14)' },
  'error.main': { bar: 'linear-gradient(90deg, #dc2626, #f87171)', iconBg: 'rgba(220, 38, 38, 0.1)', glow: 'rgba(220, 38, 38, 0.14)' },
};

export default function StatCard({ title, value, subtitle, icon, color = 'primary.main', onClick }) {
  const accent = ACCENT_MAP[color] || ACCENT_MAP['primary.main'];
  const clickable = typeof onClick === 'function';

  return (
    <Card
      onClick={onClick}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
      sx={{
        height: '100%',
        position: 'relative',
        cursor: clickable ? 'pointer' : 'default',
        '&::before': {
          content: '""',
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 3.5,
          background: accent.bar,
        },
        '&:hover': {
          transform: 'translateY(-3px)',
          boxShadow: `0 12px 26px ${accent.glow}, 0 2px 6px rgba(15, 23, 42, 0.05)`,
          borderColor: 'rgba(11, 85, 116, 0.22)',
          '& .stat-icon-box': {
            transform: 'scale(1.07)',
          },
        },
      }}
    >
      <CardContent
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 1.5,
          pt: { xs: 2.2, sm: 2.5 },
          pb: { xs: 1.9, sm: 2.2 },
          px: { xs: 2, sm: 2.4 },
          '&:last-child': { pb: { xs: 1.9, sm: 2.2 } },
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            fontWeight={700}
            sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.7rem' }}
          >
            {title}
          </Typography>
          <Typography
            variant="h4"
            sx={{
              mt: 0.65,
              color: 'text.primary',
              fontWeight: 800,
              fontSize: { xs: '1.4rem', sm: '1.8rem', md: '2rem' },
              lineHeight: 1.15,
              fontVariantNumeric: 'tabular-nums',
              wordBreak: 'break-word',
            }}
          >
            {value}
          </Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.6, display: 'block', fontWeight: 500 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {icon && (
          <Box
            className="stat-icon-box"
            sx={{
              p: { xs: 1.1, sm: 1.3 },
              borderRadius: 0,
              bgcolor: accent.iconBg,
              color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {icon}
          </Box>
        )}
      </CardContent>
    </Card>
  );
}
