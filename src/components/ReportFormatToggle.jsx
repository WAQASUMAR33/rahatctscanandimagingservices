'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, Tooltip } from '@mui/material';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import NotesIcon from '@mui/icons-material/Notes';

const STORAGE_KEY = 'rahat_report_paragraph_mode_v2';

export function useReportParagraphMode(defaultValue = true) {
  const [paragraphMode, setParagraphModeState] = useState(defaultValue);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'true') setParagraphModeState(true);
      else if (saved === 'false') setParagraphModeState(false);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const setParagraphMode = useCallback((nextVal) => {
    const boolVal = Boolean(nextVal);
    setParagraphModeState(boolVal);
    try {
      window.localStorage.setItem(STORAGE_KEY, boolVal ? 'true' : 'false');
    } catch {
      // Ignore storage access errors
    }
  }, []);

  return [paragraphMode, setParagraphMode];
}

/**
 * Clean segmented switch for Report Views:
 * toggles between Original formatted layout and Paragraph view (removes lists, preserves simple & bold text).
 */
export default function ReportFormatToggle({ paragraphMode = false, onChange, size = 'small' }) {
  return (
    <Tooltip
      title="Paragraph View converts bulleted/numbered lists into a clean flowing paragraph while keeping original simple and bold text"
      arrow
    >
      <Box
        className="no-print"
        sx={{
          display: 'inline-flex',
          border: '1px solid #0b5574',
          bgcolor: '#ffffff',
          flexShrink: 0,
        }}
      >
        <Button
          size={size}
          variant={!paragraphMode ? 'contained' : 'text'}
          startIcon={<FormatListBulletedIcon sx={{ fontSize: 16 }} />}
          onClick={() => onChange?.(false)}
          sx={{
            borderRadius: 0,
            fontWeight: 700,
            fontSize: '0.74rem',
            px: 1.15,
            py: 0.45,
            textTransform: 'none',
            color: !paragraphMode ? '#ffffff' : '#0b5574',
            whiteSpace: 'nowrap',
          }}
        >
          Original Format
        </Button>
        <Button
          size={size}
          variant={paragraphMode ? 'contained' : 'text'}
          startIcon={<NotesIcon sx={{ fontSize: 16 }} />}
          onClick={() => onChange?.(true)}
          sx={{
            borderRadius: 0,
            fontWeight: 700,
            fontSize: '0.74rem',
            px: 1.15,
            py: 0.45,
            textTransform: 'none',
            borderLeft: '1px solid #0b5574',
            color: paragraphMode ? '#ffffff' : '#0b5574',
            whiteSpace: 'nowrap',
          }}
        >
          Paragraph View
        </Button>
      </Box>
    </Tooltip>
  );
}
