'use client';

import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { convertToParagraphHtml, sanitizeRichHtml, stripHtmlToText } from '@/lib/utils/richText';

/**
 * Safely renders clinical rich-text HTML (or legacy plain-text reports)
 * with consistent screen & print typography.
 * When paragraphMode is true, removes lists/extra formatting and renders as a clean paragraph
 * while keeping original simple and bold text.
 */
export default function RichTextDisplay({
  content = '',
  emptyText = '—',
  bold = false,
  paragraphMode = false,
  sx = {},
}) {
  const { isEmpty, safeHtml } = useMemo(() => {
    const plain = stripHtmlToText(content);
    if (!plain) return { isEmpty: true, safeHtml: '' };
    return {
      isEmpty: false,
      safeHtml: paragraphMode ? convertToParagraphHtml(content) : sanitizeRichHtml(content),
    };
  }, [content, paragraphMode]);

  if (isEmpty) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, ...sx }}>
        {emptyText}
      </Typography>
    );
  }

  return (
    <Box
      sx={{
        mb: 1.5,
        fontSize: '0.875rem',
        lineHeight: 1.65,
        fontWeight: bold ? 700 : 400,
        color: '#0f172a',
        wordBreak: 'break-word',
        ...(paragraphMode ? { textAlign: 'justify', textJustify: 'inter-word' } : {}),
        '& p': { margin: '0 0 0.45em 0' },
        '& p:last-child': { marginBottom: 0 },
        '& h3': { fontSize: '1rem', fontWeight: 700, color: '#07364a', margin: '0.4em 0 0.3em 0' },
        '& h4': { fontSize: '0.92rem', fontWeight: 700, color: '#0b5574', margin: '0.35em 0 0.25em 0' },
        '& ul, & ol': { margin: '0.3em 0 0.55em 0', paddingLeft: '1.5em' },
        '& li': { marginBottom: '0.2em' },
        '& hr': { border: 0, borderTop: '1px solid #cbd5e1', margin: '0.7em 0' },
        '& blockquote': {
          borderLeft: '3px solid #0b5574',
          margin: '0.45em 0',
          paddingLeft: '0.8em',
          color: '#334155',
        },
        ...sx,
      }}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
