'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import FormatBoldIcon from '@mui/icons-material/FormatBold';
import FormatItalicIcon from '@mui/icons-material/FormatItalic';
import FormatUnderlinedIcon from '@mui/icons-material/FormatUnderlined';
import StrikethroughSIcon from '@mui/icons-material/StrikethroughS';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import FormatAlignLeftIcon from '@mui/icons-material/FormatAlignLeft';
import FormatAlignCenterIcon from '@mui/icons-material/FormatAlignCenter';
import FormatAlignRightIcon from '@mui/icons-material/FormatAlignRight';
import FormatAlignJustifyIcon from '@mui/icons-material/FormatAlignJustify';
import FormatIndentIncreaseIcon from '@mui/icons-material/FormatIndentIncrease';
import FormatIndentDecreaseIcon from '@mui/icons-material/FormatIndentDecrease';
import UndoIcon from '@mui/icons-material/Undo';
import RedoIcon from '@mui/icons-material/Redo';
import FormatClearIcon from '@mui/icons-material/FormatClear';
import HorizontalRuleIcon from '@mui/icons-material/HorizontalRule';
import FormatColorTextIcon from '@mui/icons-material/FormatColorText';
import PostAddIcon from '@mui/icons-material/PostAdd';
import TitleIcon from '@mui/icons-material/Title';
import SubscriptIcon from '@mui/icons-material/Subscript';
import SuperscriptIcon from '@mui/icons-material/Superscript';
import { sanitizeRichHtml, stripHtmlToText, toEditorHtml } from '@/lib/utils/richText';

const TEXT_COLORS = [
  { label: 'Default Black', color: '#0f172a' },
  { label: 'Clinical Teal', color: '#0b5574' },
  { label: 'Critical Red', color: '#dc2626' },
  { label: 'Normal Green', color: '#047857' },
  { label: 'Muted Slate', color: '#475569' },
];

const BLOCK_FORMATS = [
  { label: 'Normal Paragraph', tag: 'P' },
  { label: 'Section Heading', tag: 'H3' },
  { label: 'Subheading', tag: 'H4' },
];

function ToolbarButton({ title, active, disabled, onClick, children }) {
  return (
    <Tooltip title={title} arrow enterDelay={350}>
      <span>
        <IconButton
          size="small"
          disabled={disabled}
          onMouseDown={(e) => {
            // Keep selection & focus inside contentEditable
            e.preventDefault();
          }}
          onClick={onClick}
          sx={{
            borderRadius: 0,
            width: 30,
            height: 30,
            color: active ? '#0b5574' : '#334155',
            bgcolor: active ? 'rgba(11, 85, 116, 0.12)' : 'transparent',
            border: active ? '1px solid rgba(11, 85, 116, 0.35)' : '1px solid transparent',
            '&:hover': {
              bgcolor: active ? 'rgba(11, 85, 116, 0.18)' : 'rgba(15, 23, 42, 0.06)',
            },
          }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

/**
 * Clinical-grade Rich Text Editor (React 19 native, zero external WYSIWYG dependencies, sharp 0px corners).
 */
export default function RichTextEditor({
  label,
  value = '',
  onChange,
  required = false,
  disabled = false,
  placeholder = 'Start typing formatted clinical notes...',
  minHeight = 140,
  compact = false,
  templates = [],
  helperText = '',
}) {
  const editorRef = useRef(null);
  const lastEmittedRef = useRef(null);
  const [focused, setFocused] = useState(false);
  const [activeFormats, setActiveFormats] = useState({});
  const [colorAnchor, setColorAnchor] = useState(null);
  const [headingAnchor, setHeadingAnchor] = useState(null);
  const [templateAnchor, setTemplateAnchor] = useState(null);

  // Sync external value changes (switching patient order, loading saved report) without jumping caret while typing
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value === lastEmittedRef.current) return;

    const nextHtml = toEditorHtml(value);
    if (el.innerHTML !== nextHtml) {
      el.innerHTML = nextHtml;
    }
    lastEmittedRef.current = value;
  }, [value]);

  const refreshActiveFormats = useCallback(() => {
    if (disabled || typeof document === 'undefined') return;
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;

    try {
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'),
        insertUnorderedList: document.queryCommandState('insertUnorderedList'),
        insertOrderedList: document.queryCommandState('insertOrderedList'),
        justifyLeft: document.queryCommandState('justifyLeft'),
        justifyCenter: document.queryCommandState('justifyCenter'),
        justifyRight: document.queryCommandState('justifyRight'),
        justifyFull: document.queryCommandState('justifyFull'),
        subscript: document.queryCommandState('subscript'),
        superscript: document.queryCommandState('superscript'),
      });
    } catch {
      // Ignore queryCommandState exceptions in edge selection states
    }
  }, [disabled]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onSelectionChange = () => {
      if (focused) refreshActiveFormats();
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [focused, refreshActiveFormats]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el || !onChange) return;
    const rawHtml = el.innerHTML;
    const plain = stripHtmlToText(rawHtml);
    const nextValue = plain ? rawHtml : '';
    lastEmittedRef.current = nextValue;
    onChange(nextValue);
  }, [onChange]);

  const execCmd = useCallback(
    (command, commandValue = null) => {
      if (disabled) return;
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      try {
        document.execCommand(command, false, commandValue);
      } catch {
        // Fallback silently if unsupported
      }
      emitChange();
      refreshActiveFormats();
    },
    [disabled, emitChange, refreshActiveFormats]
  );

  const handlePaste = (e) => {
    if (disabled) return;
    e.preventDefault();
    const htmlData = e.clipboardData?.getData('text/html');
    const textData = e.clipboardData?.getData('text/plain') || '';
    const safeHtml = htmlData ? sanitizeRichHtml(htmlData) : toEditorHtml(textData);
    if (safeHtml) {
      document.execCommand('insertHTML', false, safeHtml);
      emitChange();
      refreshActiveFormats();
    }
  };

  const handleInsertTemplate = (tpl) => {
    setTemplateAnchor(null);
    if (disabled || !tpl?.html) return;
    const el = editorRef.current;
    if (!el) return;
    const existingPlain = stripHtmlToText(el.innerHTML);
    const nextHtml = existingPlain ? `${el.innerHTML}<p><br /></p>${tpl.html}` : tpl.html;
    el.innerHTML = nextHtml;
    el.focus();
    emitChange();
    refreshActiveFormats();
  };

  const plainStats = useMemo(() => {
    const text = stripHtmlToText(value);
    const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
    return { isEmpty: !text, words, chars: text.length };
  }, [value]);

  return (
    <Box sx={{ width: '100%' }}>
      {label && (
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 0.6 }}>
          <Typography
            variant="subtitle2"
            component="label"
            sx={{
              fontWeight: 700,
              fontSize: '0.84rem',
              color: focused ? '#0b5574' : '#1e293b',
              letterSpacing: '0.01em',
            }}
          >
            {label}
            {required && (
              <Box component="span" sx={{ color: '#dc2626', ml: 0.4 }}>
                *
              </Box>
            )}
          </Typography>
          {helperText && (
            <Typography variant="caption" color="text.secondary">
              {helperText}
            </Typography>
          )}
        </Stack>
      )}

      <Box
        sx={{
          border: focused ? '2px solid #0b5574' : '1px solid #cbd5e1',
          borderRadius: 0,
          bgcolor: disabled ? '#f8fafc' : '#ffffff',
          transition: 'border-color 0.15s ease',
          overflow: 'hidden',
        }}
      >
        {/* Formatting Toolbar */}
        {!disabled && (
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 0.35,
              px: 1,
              py: 0.6,
              bgcolor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            {/* Block Style (Paragraph / Headings) */}
            {!compact && (
              <>
                <Tooltip title="Paragraph / Heading Style" arrow enterDelay={350}>
                  <Button
                    size="small"
                    variant="text"
                    startIcon={<TitleIcon sx={{ fontSize: 16 }} />}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => setHeadingAnchor(e.currentTarget)}
                    sx={{
                      borderRadius: 0,
                      minWidth: 'auto',
                      px: 1,
                      py: 0.35,
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: '#334155',
                      textTransform: 'none',
                      '&:hover': { bgcolor: 'rgba(15, 23, 42, 0.06)' },
                    }}
                  >
                    Style
                  </Button>
                </Tooltip>
                <Menu
                  anchorEl={headingAnchor}
                  open={Boolean(headingAnchor)}
                  onClose={() => setHeadingAnchor(null)}
                  PaperProps={{ sx: { borderRadius: 0 } }}
                >
                  {BLOCK_FORMATS.map((fmt) => (
                    <MenuItem
                      key={fmt.tag}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setHeadingAnchor(null);
                        execCmd('formatBlock', fmt.tag);
                      }}
                      sx={{ fontSize: fmt.tag === 'H3' ? '0.95rem' : fmt.tag === 'H4' ? '0.88rem' : '0.82rem', fontWeight: fmt.tag === 'P' ? 400 : 700 }}
                    >
                      {fmt.label}
                    </MenuItem>
                  ))}
                </Menu>
                <Divider orientation="vertical" flexItem sx={{ mx: 0.35, my: 0.4 }} />
              </>
            )}

            {/* Inline Styles */}
            <ToolbarButton title="Bold (Ctrl+B)" active={activeFormats.bold} onClick={() => execCmd('bold')}>
              <FormatBoldIcon sx={{ fontSize: 18 }} />
            </ToolbarButton>
            <ToolbarButton title="Italic (Ctrl+I)" active={activeFormats.italic} onClick={() => execCmd('italic')}>
              <FormatItalicIcon sx={{ fontSize: 18 }} />
            </ToolbarButton>
            <ToolbarButton title="Underline (Ctrl+U)" active={activeFormats.underline} onClick={() => execCmd('underline')}>
              <FormatUnderlinedIcon sx={{ fontSize: 18 }} />
            </ToolbarButton>
            {!compact && (
              <>
                <ToolbarButton title="Strikethrough" active={activeFormats.strikeThrough} onClick={() => execCmd('strikeThrough')}>
                  <StrikethroughSIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
                <ToolbarButton title="Superscript (e.g., cm³)" active={activeFormats.superscript} onClick={() => execCmd('superscript')}>
                  <SuperscriptIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
                <ToolbarButton title="Subscript" active={activeFormats.subscript} onClick={() => execCmd('subscript')}>
                  <SubscriptIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
              </>
            )}

            <Divider orientation="vertical" flexItem sx={{ mx: 0.35, my: 0.4 }} />

            {/* Lists */}
            <ToolbarButton title="Bulleted List" active={activeFormats.insertUnorderedList} onClick={() => execCmd('insertUnorderedList')}>
              <FormatListBulletedIcon sx={{ fontSize: 18 }} />
            </ToolbarButton>
            <ToolbarButton title="Numbered List" active={activeFormats.insertOrderedList} onClick={() => execCmd('insertOrderedList')}>
              <FormatListNumberedIcon sx={{ fontSize: 18 }} />
            </ToolbarButton>

            {!compact && (
              <>
                <Divider orientation="vertical" flexItem sx={{ mx: 0.35, my: 0.4 }} />
                {/* Alignment */}
                <ToolbarButton title="Align Left" active={activeFormats.justifyLeft} onClick={() => execCmd('justifyLeft')}>
                  <FormatAlignLeftIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
                <ToolbarButton title="Align Center" active={activeFormats.justifyCenter} onClick={() => execCmd('justifyCenter')}>
                  <FormatAlignCenterIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
                <ToolbarButton title="Align Right" active={activeFormats.justifyRight} onClick={() => execCmd('justifyRight')}>
                  <FormatAlignRightIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
                <ToolbarButton title="Justify" active={activeFormats.justifyFull} onClick={() => execCmd('justifyFull')}>
                  <FormatAlignJustifyIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
                <ToolbarButton title="Decrease Indent" onClick={() => execCmd('outdent')}>
                  <FormatIndentDecreaseIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
                <ToolbarButton title="Increase Indent" onClick={() => execCmd('indent')}>
                  <FormatIndentIncreaseIcon sx={{ fontSize: 17 }} />
                </ToolbarButton>
              </>
            )}

            <Divider orientation="vertical" flexItem sx={{ mx: 0.35, my: 0.4 }} />

            {/* Text Color */}
            <ToolbarButton title="Text Color" onClick={(e) => setColorAnchor(e.currentTarget)}>
              <FormatColorTextIcon sx={{ fontSize: 17 }} />
            </ToolbarButton>
            <Menu
              anchorEl={colorAnchor}
              open={Boolean(colorAnchor)}
              onClose={() => setColorAnchor(null)}
              PaperProps={{ sx: { borderRadius: 0 } }}
            >
              {TEXT_COLORS.map((c) => (
                <MenuItem
                  key={c.color}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setColorAnchor(null);
                    execCmd('foreColor', c.color);
                  }}
                  sx={{ fontSize: '0.82rem', gap: 1.2 }}
                >
                  <Box sx={{ width: 14, height: 14, bgcolor: c.color, border: '1px solid #cbd5e1' }} />
                  {c.label}
                </MenuItem>
              ))}
            </Menu>

            {!compact && (
              <ToolbarButton title="Insert Horizontal Divider" onClick={() => execCmd('insertHorizontalRule')}>
                <HorizontalRuleIcon sx={{ fontSize: 17 }} />
              </ToolbarButton>
            )}

            <ToolbarButton title="Undo (Ctrl+Z)" onClick={() => execCmd('undo')}>
              <UndoIcon sx={{ fontSize: 17 }} />
            </ToolbarButton>
            <ToolbarButton title="Redo (Ctrl+Y)" onClick={() => execCmd('redo')}>
              <RedoIcon sx={{ fontSize: 17 }} />
            </ToolbarButton>
            <ToolbarButton title="Clear Formatting" onClick={() => execCmd('removeFormat')}>
              <FormatClearIcon sx={{ fontSize: 17 }} />
            </ToolbarButton>

            {/* Optional 1-Click Clinical Templates */}
            {templates.length > 0 && (
              <>
                <Box sx={{ flexGrow: 1 }} />
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<PostAddIcon sx={{ fontSize: 16 }} />}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => setTemplateAnchor(e.currentTarget)}
                  sx={{
                    borderRadius: 0,
                    py: 0.25,
                    px: 1.1,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    textTransform: 'none',
                    borderColor: '#0b5574',
                    color: '#0b5574',
                    '&:hover': { bgcolor: 'rgba(11, 85, 116, 0.08)', borderColor: '#07364a' },
                  }}
                >
                  Insert CT Template
                </Button>
                <Menu
                  anchorEl={templateAnchor}
                  open={Boolean(templateAnchor)}
                  onClose={() => setTemplateAnchor(null)}
                  PaperProps={{ sx: { borderRadius: 0, minWidth: 220 } }}
                >
                  {templates.map((tpl) => (
                    <MenuItem
                      key={tpl.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertTemplate(tpl)}
                      sx={{ fontSize: '0.84rem', fontWeight: 500 }}
                    >
                      {tpl.label}
                    </MenuItem>
                  ))}
                </Menu>
              </>
            )}
          </Box>
        )}

        {/* Editable Rich Content Area */}
        <Box sx={{ position: 'relative' }}>
          {plainStats.isEmpty && !disabled && (
            <Typography
              variant="body2"
              sx={{
                position: 'absolute',
                top: 12,
                left: 14,
                right: 14,
                color: '#94a3b8',
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            >
              {placeholder}
            </Typography>
          )}
          <Box
            ref={editorRef}
            contentEditable={!disabled}
            suppressContentEditableWarning
            onInput={emitChange}
            onPaste={handlePaste}
            onFocus={() => {
              setFocused(true);
              refreshActiveFormats();
            }}
            onBlur={() => {
              setFocused(false);
              emitChange();
            }}
            onKeyUp={refreshActiveFormats}
            onMouseUp={refreshActiveFormats}
            sx={{
              minHeight,
              px: 1.75,
              py: 1.4,
              outline: 'none',
              fontSize: '0.92rem',
              lineHeight: 1.65,
              color: disabled ? '#475569' : '#0f172a',
              wordBreak: 'break-word',
              cursor: disabled ? 'default' : 'text',
              '& p': { margin: '0 0 0.5em 0' },
              '& p:last-child': { marginBottom: 0 },
              '& h3': { fontSize: '1.05rem', fontWeight: 700, color: '#07364a', margin: '0.4em 0 0.35em 0' },
              '& h4': { fontSize: '0.95rem', fontWeight: 700, color: '#0b5574', margin: '0.35em 0 0.3em 0' },
              '& ul, & ol': { margin: '0.35em 0 0.6em 0', paddingLeft: '1.5em' },
              '& li': { marginBottom: '0.25em' },
              '& hr': { border: 0, borderTop: '1px solid #cbd5e1', margin: '0.75em 0' },
              '& blockquote': {
                borderLeft: '3px solid #0b5574',
                margin: '0.5em 0',
                paddingLeft: '0.85em',
                color: '#334155',
              },
            }}
          />
        </Box>

        {/* Subtle Footer Status Bar */}
        {!compact && (
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              px: 1.5,
              py: 0.45,
              bgcolor: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.72rem' }}>
              {disabled ? 'Finalized (Read-Only)' : 'Rich Text Enabled · Ctrl+B Bold · Ctrl+I Italic · Ctrl+U Underline'}
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.72rem', fontWeight: 600 }}>
              {plainStats.words} {plainStats.words === 1 ? 'word' : 'words'} · {plainStats.chars} chars
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  );
}
