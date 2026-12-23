'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  ListSubheader,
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
import MicIcon from '@mui/icons-material/Mic';
import MicOffIcon from '@mui/icons-material/MicOff';
import TuneIcon from '@mui/icons-material/Tune';
import { cleanWordPastedHtml, stripHtmlToText, toEditorHtml } from '@/lib/utils/richText';

/**
 * Translates spoken clinical dictation phrases into clean punctuation/line breaks.
 */
function formatClinicalSpeech(rawText = '') {
  let out = String(rawText || '').trim();
  if (!out) return { text: '', htmlBreak: '' };

  if (/^(new paragraph|next paragraph)$/i.test(out)) {
    return { text: '', htmlBreak: '<p><br /></p>' };
  }
  if (/^(new line|next line)$/i.test(out)) {
    return { text: '', htmlBreak: '<br />' };
  }

  out = out
    .replace(/\b(new paragraph|next paragraph)\b/gi, '\n\n')
    .replace(/\b(new line|next line)\b/gi, '\n')
    .replace(/\s*\b(full stop|period)\b/gi, '.')
    .replace(/\s*\bcomma\b/gi, ',')
    .replace(/\s*\bcolon\b/gi, ':')
    .replace(/\s*\bsemicolon\b/gi, ';')
    .replace(/\s*\bquestion mark\b/gi, '?')
    .replace(/\bopen bracket\b\s*/gi, '(')
    .replace(/\s*\bclose bracket\b/gi, ')')
    .replace(/\s+([.,:;?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return { text: out, htmlBreak: '' };
}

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
  customTemplates = [],
  onApplyFullTemplate = null,
  onManageTemplates = null,
  enableVoice = true,
  helperText = '',
}) {
  const editorRef = useRef(null);
  const lastEmittedRef = useRef(null);
  const recognitionRef = useRef(null);
  const keepListeningRef = useRef(false);
  const [focused, setFocused] = useState(false);
  const [activeFormats, setActiveFormats] = useState({});
  const [colorAnchor, setColorAnchor] = useState(null);
  const [headingAnchor, setHeadingAnchor] = useState(null);
  const [templateAnchor, setTemplateAnchor] = useState(null);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setVoiceSupported(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    }
    return () => {
      keepListeningRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  useEffect(() => {
    if (disabled && isListening) {
      keepListeningRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setIsListening(false);
      setInterimTranscript('');
    }
  }, [disabled, isListening]);

  // Sync external value changes (switching patient order, loading saved report) without jumping caret while typing
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value === lastEmittedRef.current && el.innerHTML !== '') return;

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
    const el = editorRef.current;
    if (!el) return;
    const htmlData = e.clipboardData?.getData('text/html') || '';
    const textData = e.clipboardData?.getData('text/plain') || '';
    const safeHtml = cleanWordPastedHtml(htmlData, textData);
    if (!safeHtml) return;

    if (!stripHtmlToText(el.innerHTML)) {
      // Setting innerHTML directly when empty prevents Chrome from unwrapping Word <ul>/<ol>/<table> elements
      el.innerHTML = safeHtml;
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    } else {
      document.execCommand('insertHTML', false, safeHtml);
    }
    emitChange();
    refreshActiveFormats();
  };

  const insertDictatedChunk = useCallback(
    (rawTranscript) => {
      const { text, htmlBreak } = formatClinicalSpeech(rawTranscript);
      if (!text && !htmlBreak) return;

      const el = editorRef.current;
      if (!el) return;

      el.focus();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
        // Place caret at end if editor wasn't focused
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);
      }

      if (htmlBreak) {
        document.execCommand('insertHTML', false, htmlBreak);
      } else {
        const escaped = text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\n\n/g, '</p><p>')
          .replace(/\n/g, '<br />');
        const needsLeadSpace = stripHtmlToText(el.innerHTML).length > 0 && !/^[.,:;?)]/.test(text);
        document.execCommand('insertHTML', false, `${needsLeadSpace ? ' ' : ''}${escaped}`);
      }
      emitChange();
      refreshActiveFormats();
    },
    [emitChange, refreshActiveFormats]
  );

  const toggleVoiceDictation = useCallback(() => {
    if (disabled) return;
    setVoiceError('');

    if (isListening) {
      keepListeningRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setIsListening(false);
      setInterimTranscript('');
      return;
    }

    const SpeechRec =
      typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
    if (!SpeechRec) {
      setVoiceError('Voice dictation requires Google Chrome or Microsoft Edge.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
        setVoiceError('');
      };

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            insertDictatedChunk(text);
          } else {
            interim += text;
          }
        }
        setInterimTranscript(interim.trim());
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('Microphone access denied. Allow microphone permission in browser settings.');
          keepListeningRef.current = false;
          setIsListening(false);
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setVoiceError(`Dictation error: ${event.error}`);
        }
      };

      rec.onend = () => {
        setInterimTranscript('');
        if (keepListeningRef.current) {
          try {
            rec.start();
          } catch {
            keepListeningRef.current = false;
            setIsListening(false);
          }
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = rec;
      keepListeningRef.current = true;
      editorRef.current?.focus();
      rec.start();
    } catch (err) {
      setVoiceError(err.message || 'Unable to start microphone dictation.');
      setIsListening(false);
    }
  }, [disabled, insertDictatedChunk, isListening]);

  const handleInsertTemplate = (tpl) => {
    setTemplateAnchor(null);
    if (disabled) return;
    if (tpl?.isCustom && onApplyFullTemplate) {
      onApplyFullTemplate(tpl);
      return;
    }
    const html = tpl?.html || tpl?.findings_html || '';
    if (!html) return;
    const el = editorRef.current;
    if (!el) return;
    const existingPlain = stripHtmlToText(el.innerHTML);
    const nextHtml = existingPlain ? `${el.innerHTML}<p><br /></p>${html}` : html;
    el.innerHTML = nextHtml;
    el.focus();
    emitChange();
    refreshActiveFormats();
  };

  const hasTemplatesMenu = templates.length > 0 || customTemplates.length > 0 || Boolean(onManageTemplates);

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

            {/* Inline Styles, Lists, Alignment, Colors, Undo/Redo */}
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

            {/* Voice-to-Text Clinical Dictation */}
            {enableVoice && (
              <>
                <Divider orientation="vertical" flexItem sx={{ mx: 0.35, my: 0.4 }} />
                <Tooltip
                  title={
                    !voiceSupported
                      ? 'Voice dictation is supported in Chrome / Edge'
                      : isListening
                        ? 'Stop Voice Dictation (Listening...)'
                        : 'Start Voice-to-Text Clinical Dictation (supports "period", "comma", "new line", "new paragraph")'
                  }
                  arrow
                >
                  <span>
                    <Button
                      size="small"
                      variant={isListening ? 'contained' : 'outlined'}
                      color={isListening ? 'error' : 'primary'}
                      startIcon={isListening ? <MicOffIcon sx={{ fontSize: 16 }} /> : <MicIcon sx={{ fontSize: 16 }} />}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={toggleVoiceDictation}
                      sx={{
                        borderRadius: 0,
                        py: 0.25,
                        px: 1,
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        textTransform: 'none',
                        minWidth: 'auto',
                        ...(isListening
                          ? {
                              animation: 'pulseDictate 1.4s infinite',
                              '@keyframes pulseDictate': {
                                '0%': { boxShadow: '0 0 0 0 rgba(220,38,38,0.45)' },
                                '70%': { boxShadow: '0 0 0 6px rgba(220,38,38,0)' },
                                '100%': { boxShadow: '0 0 0 0 rgba(220,38,38,0)' },
                              },
                            }
                          : {
                              borderColor: '#cbd5e1',
                              color: '#0f172a',
                              '&:hover': { borderColor: '#0b5574', color: '#0b5574', bgcolor: 'rgba(11,85,116,0.06)' },
                            }),
                      }}
                    >
                      {isListening ? 'Stop Mic' : compact ? 'Dictate' : 'Voice Dictate'}
                    </Button>
                  </span>
                </Tooltip>
              </>
            )}

            {/* Optional 1-Click Clinical Templates (Custom Saved + Standard Built-in) */}
            {hasTemplatesMenu && (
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
                  PaperProps={{ sx: { borderRadius: 0, minWidth: 270, maxHeight: 380 } }}
                >
                  {customTemplates.length > 0 && (
                    <ListSubheader sx={{ fontSize: '0.7rem', fontWeight: 800, lineHeight: '28px', bgcolor: '#f1f5f9', color: '#0b5574' }}>
                      SAVED CUSTOM TEMPLATES ({customTemplates.length})
                    </ListSubheader>
                  )}
                  {customTemplates.map((ct) => (
                    <MenuItem
                      key={`custom-${ct.id}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertTemplate({ ...ct, isCustom: true, html: ct.findings_html })}
                      sx={{ fontSize: '0.83rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: 1.5 }}
                    >
                      <span>{ct.title}</span>
                      <Chip
                        size="small"
                        label={ct.category || 'Custom'}
                        sx={{ height: 18, fontSize: '0.65rem', borderRadius: 0, bgcolor: '#e0f2fe', color: '#075985' }}
                      />
                    </MenuItem>
                  ))}
                  {customTemplates.length > 0 && templates.length > 0 && <Divider />}
                  {templates.length > 0 && (
                    <ListSubheader sx={{ fontSize: '0.7rem', fontWeight: 800, lineHeight: '28px', bgcolor: '#f8fafc', color: '#475569' }}>
                      STANDARD CT TEMPLATES
                    </ListSubheader>
                  )}
                  {templates.map((tpl) => (
                    <MenuItem
                      key={tpl.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertTemplate(tpl)}
                      sx={{ fontSize: '0.83rem', fontWeight: 500 }}
                    >
                      {tpl.label}
                    </MenuItem>
                  ))}
                  {onManageTemplates && (
                    <>
                      <Divider />
                      <MenuItem
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setTemplateAnchor(null);
                          onManageTemplates();
                        }}
                        sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#0b5574', gap: 1 }}
                      >
                        <TuneIcon sx={{ fontSize: 16 }} />
                        Manage / Create Custom Templates...
                      </MenuItem>
                    </>
                  )}
                </Menu>
              </>
            )}
          </Box>
        )}

        {/* Live Voice Dictation Banner */}
        {(isListening || voiceError) && !disabled && (
          <Box
            sx={{
              px: 1.5,
              py: 0.65,
              bgcolor: voiceError ? '#fef2f2' : '#fff1f2',
              borderBottom: '1px solid #fecdd3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            {voiceError ? (
              <Typography variant="caption" sx={{ color: '#b91c1c', fontWeight: 600 }}>
                {voiceError}
              </Typography>
            ) : (
              <Typography variant="caption" sx={{ color: '#be123c', fontWeight: 600 }}>
                ● Listening... {interimTranscript ? `"${interimTranscript}"` : 'Speak findings clearly (say "period", "comma", "new line", "new paragraph")'}
              </Typography>
            )}
            {isListening && (
              <Button size="small" color="error" onClick={toggleVoiceDictation} sx={{ py: 0, minWidth: 'auto', fontSize: '0.7rem', borderRadius: 0 }}>
                Stop
              </Button>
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
              '& h1, & h2': { fontSize: '1.12rem', fontWeight: 700, color: '#07364a', margin: '0.45em 0 0.35em 0' },
              '& h3': { fontSize: '1.05rem', fontWeight: 700, color: '#07364a', margin: '0.4em 0 0.35em 0' },
              '& h4': { fontSize: '0.95rem', fontWeight: 700, color: '#0b5574', margin: '0.35em 0 0.3em 0' },
              '& ul, & ol': { margin: '0.35em 0 0.6em 0', paddingLeft: '1.5em' },
              '& li': { marginBottom: '0.25em' },
              '& hr': { border: 0, borderTop: '1px solid #cbd5e1', margin: '0.75em 0' },
              '& table': { borderCollapse: 'collapse', width: '100%', margin: '0.5em 0' },
              '& th, & td': { border: '1px solid #cbd5e1', padding: '4px 8px', textAlign: 'left' },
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
              {disabled
                ? 'Finalized (Read-Only)'
                : 'Rich Text Enabled · Paste formatted text & lists from Word · Ctrl+B Bold · Ctrl+I Italic · Ctrl+U Underline'}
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
