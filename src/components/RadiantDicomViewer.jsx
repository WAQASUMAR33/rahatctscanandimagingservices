'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Slider,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import TuneIcon from '@mui/icons-material/Tune';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import PanToolIcon from '@mui/icons-material/PanTool';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import StraightenIcon from '@mui/icons-material/Straighten';
import ArchitectureIcon from '@mui/icons-material/Architecture';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import CallMadeIcon from '@mui/icons-material/CallMade';
import SearchIcon from '@mui/icons-material/Search';
import ContrastIcon from '@mui/icons-material/Contrast';
import RotateLeftIcon from '@mui/icons-material/RotateLeft';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import FlipIcon from '@mui/icons-material/Flip';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PauseIcon from '@mui/icons-material/Pause';
import GridViewIcon from '@mui/icons-material/GridView';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import DownloadIcon from '@mui/icons-material/Download';
import FolderZipIcon from '@mui/icons-material/FolderZip';
import LinkIcon from '@mui/icons-material/Link';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import ViewSidebarIcon from '@mui/icons-material/ViewSidebar';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import HdIcon from '@mui/icons-material/Hd';
import LaunchIcon from '@mui/icons-material/Launch';
import api, { getAuthFileUrl } from '@/services/api';
import { useBranding } from '@/context/BrandingContext';
import { formatBytes, formatDateTime } from '@/utils/format';
import {
  computeEllipseHuStats,
  parseDicomArrayBuffer,
  renderHuToCanvas,
  sampleHuAt,
} from '@/lib/dicom/dcmParser';
import { downloadStudyAsClientZip } from '@/lib/dicom/clientZipDownloader';

const CT_WINDOW_PRESETS = [
  { id: 'default', key: 'F2', label: 'Default / Auto', shortLabel: 'Auto', ww: 400, wl: 40, brightness: 100, contrast: 110 },
  { id: 'brain', key: 'F3', label: 'Brain Parenchyma', shortLabel: 'Brain', ww: 80, wl: 40, brightness: 108, contrast: 165 },
  { id: 'subdural', key: 'F4', label: 'Subdural / Stroke', shortLabel: 'Subdural', ww: 160, wl: 70, brightness: 96, contrast: 145 },
  { id: 'bone', key: 'F5', label: 'Bone Window', shortLabel: 'Bone', ww: 2000, wl: 400, brightness: 82, contrast: 195 },
  { id: 'lung', key: 'F6', label: 'Lung Window', shortLabel: 'Lung', ww: 1500, wl: -600, brightness: 132, contrast: 135 },
  { id: 'mediastinum', key: 'F7', label: 'Soft Tissue / Mediastinum', shortLabel: 'Soft Tissue', ww: 350, wl: 50, brightness: 102, contrast: 130 },
  { id: 'abdomen', key: 'F8', label: 'Abdomen / Liver', shortLabel: 'Abdomen', ww: 400, wl: 40, brightness: 106, contrast: 140 },
  { id: 'angio', key: 'F9', label: 'CT Angio / Contrast', shortLabel: 'Angio', ww: 600, wl: 170, brightness: 92, contrast: 170 },
  { id: 'sinus', key: 'F10', label: 'Temporal Bone / Sinus', shortLabel: 'Sinus/Bone+', ww: 3000, wl: 500, brightness: 78, contrast: 210 },
];

const LAYOUT_OPTIONS = [
  { id: '1x1', label: '1 × 1 (Single)', cols: 1, rows: 1, count: 1 },
  { id: '1x2', label: '1 × 2 (Side by Side)', cols: 2, rows: 1, count: 2 },
  { id: '2x1', label: '2 × 1 (Stacked)', cols: 1, rows: 2, count: 2 },
  { id: '2x2', label: '2 × 2 (Quad Compare)', cols: 2, rows: 2, count: 4 },
];

const FOV_PRESETS = [
  { label: 'Head / Brain (240 mm)', mm: 240 },
  { label: 'C-Spine / Neck (200 mm)', mm: 200 },
  { label: 'Chest / HRCT (350 mm)', mm: 350 },
  { label: 'Abdomen / Pelvis (400 mm)', mm: 400 },
];

const THUMBS_PER_CHUNK = 24;

function createDefaultViewport(sliceIndex = 0) {
  return {
    sliceIndex,
    brightness: 100,
    contrast: 110,
    preset: 'default',
    ww: 400,
    wl: 40,
    zoom: 1,
    panX: 0,
    panY: 0,
    rotation: 0,
    flipH: false,
    flipV: false,
    invert: false,
  };
}

function getFileUrl(file) {
  if (!file) return '';
  return file.signed_url || getAuthFileUrl(`/dicom/files/${file.id}`);
}

function formatDistance(mm) {
  if (mm >= 100) return `${(mm / 10).toFixed(2)} cm`;
  return `${mm.toFixed(1)} mm`;
}

function formatArea(mm2) {
  if (mm2 >= 100) return `${(mm2 / 100).toFixed(2)} cm²`;
  return `${mm2.toFixed(1)} mm²`;
}

function computeAngleDeg(p1, vertex, p3) {
  const v1x = p1.x - vertex.x;
  const v1y = p1.y - vertex.y;
  const v2x = p3.x - vertex.x;
  const v2y = p3.y - vertex.y;
  const dot = v1x * v2x + v1y * v2y;
  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (!mag1 || !mag2) return 0;
  const cos = Math.max(-1, Math.min(1, dot / (mag1 * mag2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function ToolBtn({ title, active = false, disabled = false, onClick, children, label }) {
  return (
    <Tooltip title={title} arrow enterDelay={250}>
      <span>
        <IconButton
          size="small"
          disabled={disabled}
          onClick={onClick}
          sx={{
            borderRadius: 0,
            px: label ? 1 : 0.7,
            py: 0.65,
            minWidth: 32,
            height: 32,
            gap: 0.5,
            color: active ? '#38bdf8' : disabled ? '#475569' : '#cbd5e1',
            bgcolor: active ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
            border: active ? '1px solid rgba(56, 189, 248, 0.55)' : '1px solid transparent',
            '&:hover': {
              bgcolor: active ? 'rgba(56, 189, 248, 0.24)' : 'rgba(148, 163, 184, 0.12)',
              color: '#f8fafc',
            },
          }}
        >
          {children}
          {label && (
            <Typography component="span" sx={{ fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.01em', display: { xs: 'none', xl: 'inline' } }}>
              {label}
            </Typography>
          )}
        </IconButton>
      </span>
    </Tooltip>
  );
}

/**
 * RadiAnt DICOM Viewer-inspired PACS diagnostic workstation component.
 * Supports multi-viewport hanging protocols (1x1..2x2), mouse-driven W/L, Zoom, Pan, Stack Scroll,
 * clinical CT window presets (F2-F9), Length/Angle/Ellipse/Arrow measurements, Magnifier Loupe,
 * Cine playback, Sync Series, Thumbnail Filmstrip, 4-corner DICOM HUD, and Fullscreen mode.
 */
export default function RadiantDicomViewer({
  studyDetail,
  headerLeft = null,
  headerRight = null,
  loading = false,
  compactMode = false,
  containerHeight = null,
  onSwitchCornerstone = null,
}) {
  const { branding } = useBranding();
  const containerRef = useRef(null);
  const preloadedUrlsRef = useRef(new Set());
  const huCacheRef = useRef(new Map()); // fileId -> parsed DICOM object (LRU up to 64 slices)
  const huInflightRef = useRef(new Map()); // fileId -> Promise<parsed> to deduplicate parallel fetches

  const study = studyDetail?.study || null;
  const allFiles = useMemo(() => studyDetail?.files || [], [studyDetail]);
  const archives = useMemo(() => studyDetail?.archives || [], [studyDetail]);

  const imageFiles = useMemo(
    () => allFiles.filter((f) => (f.mime_type || '').startsWith('image/')),
    [allFiles]
  );
  const dcmFiles = useMemo(
    () => allFiles.filter((f) => !(f.mime_type || '').startsWith('image/')),
    [allFiles]
  );
  const baseFiles = imageFiles.length > 0 ? imageFiles : allFiles;

  // Build CT Series list (from series_uid / series_number / series_description metadata)
  const seriesList = useMemo(() => {
    const map = new Map();
    for (const f of baseFiles) {
      const key = f.series_uid || (f.series_number != null ? `num_${f.series_number}` : null);
      if (!key) continue;
      if (!map.has(key)) {
        const sNum = f.series_number != null ? `S${f.series_number}` : `S${map.size + 1}`;
        const desc = (f.series_description || '').trim();
        map.set(key, {
          key,
          seriesNumber: f.series_number ?? map.size + 1,
          label: desc ? `${sNum}: ${desc}` : `${sNum}: CT Series`,
          shortLabel: desc || `Series ${f.series_number ?? map.size + 1}`,
          count: 0,
        });
      }
      map.get(key).count += 1;
    }
    return Array.from(map.values()).sort((a, b) => a.seriesNumber - b.seriesNumber);
  }, [baseFiles]);

  const [selectedSeriesKey, setSelectedSeriesKey] = useState('ALL');
  const [huMode, setHuMode] = useState(true);
  const [fovCalibrated, setFovCalibrated] = useState(false);
  const [preparingZip, setPreparingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState(null);
  const zipAbortRef = useRef(null);
  const [zipError, setZipError] = useState('');
  const [launchingRadiant, setLaunchingRadiant] = useState(false);
  const [radiantNotice, setRadiantNotice] = useState('');
  const [radiantProtocolUrl, setRadiantProtocolUrl] = useState('');

  const files = useMemo(() => {
    if (selectedSeriesKey === 'ALL' || seriesList.length <= 1) return baseFiles;
    return baseFiles.filter((f) => {
      const key = f.series_uid || (f.series_number != null ? `num_${f.series_number}` : null);
      return key === selectedSeriesKey;
    });
  }, [baseFiles, selectedSeriesKey, seriesList.length]);

  // Map raw .dcm slices by SOP UID or base name so Radiologist can download raw DICOM or inspect true 16-bit HU
  const dcmLookup = useMemo(() => {
    const bySop = new Map();
    const byBase = new Map();
    for (const d of dcmFiles) {
      if (d.sop_instance_uid) bySop.set(d.sop_instance_uid, d);
      const base = (d.original_name || d.file_name || '').replace(/\.[^.]+$/, '').toLowerCase();
      if (base) byBase.set(base, d);
    }
    return { bySop, byBase };
  }, [dcmFiles]);

  const resolveDcmForFile = useCallback(
    (file) => {
      if (!file) return null;
      if (!(file.mime_type || '').startsWith('image/')) return file;
      if (file.sop_instance_uid && dcmLookup.bySop.has(file.sop_instance_uid)) {
        return dcmLookup.bySop.get(file.sop_instance_uid);
      }
      const base = (file.original_name || file.file_name || '').replace(/\.[^.]+$/, '').toLowerCase();
      return dcmLookup.byBase.get(base) || null;
    },
    [dcmLookup]
  );

  // Synchronous cache getter so cached slices render in 0ms with zero flicker
  const getCachedDcm = useCallback((dcmFile) => {
    if (!dcmFile) return null;
    const cacheKey = dcmFile.id || dcmFile.file_path;
    return huCacheRef.current.get(cacheKey) || null;
  }, []);

  // Cached & deduplicated 16-bit DICOM (.dcm) fetcher & parser
  const loadParsedDcm = useCallback(async (dcmFile) => {
    if (!dcmFile) return null;
    const cacheKey = dcmFile.id || dcmFile.file_path;
    if (huCacheRef.current.has(cacheKey)) {
      const existing = huCacheRef.current.get(cacheKey);
      // Refresh LRU position
      huCacheRef.current.delete(cacheKey);
      huCacheRef.current.set(cacheKey, existing);
      return existing;
    }
    if (huInflightRef.current.has(cacheKey)) {
      return huInflightRef.current.get(cacheKey);
    }

    const url = getFileUrl(dcmFile);
    if (!url) return null;

    const promise = (async () => {
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const parsed = parseDicomArrayBuffer(buf);
        if (huCacheRef.current.size >= 64) {
          const oldestKey = huCacheRef.current.keys().next().value;
          huCacheRef.current.delete(oldestKey);
        }
        huCacheRef.current.set(cacheKey, parsed);
        return parsed;
      } catch (err) {
        return { supported: false, reason: `DICOM fetch failed (${err.message || 'network'})` };
      } finally {
        huInflightRef.current.delete(cacheKey);
      }
    })();

    huInflightRef.current.set(cacheKey, promise);
    return promise;
  }, []);

  const [tool, setTool] = useState('wl'); // stack | wl | zoom | pan | length | angle | ellipse | arrow | magnifier
  const [layoutId, setLayoutId] = useState('1x1');
  const [activePane, setActivePane] = useState(0);
  const [viewports, setViewports] = useState([
    createDefaultViewport(0),
    createDefaultViewport(1),
    createDefaultViewport(2),
    createDefaultViewport(3),
  ]);
  const [syncSlices, setSyncSlices] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showSidebar, setShowSidebar] = useState(!compactMode);
  const [fovMm, setFovMm] = useState(240);
  const [cinePlaying, setCinePlaying] = useState(false);
  const [cineFps, setCineFps] = useState(10);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [thumbChunk, setThumbChunk] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Per-slice annotations map: { [sliceIndex]: Annotation[] }
  const [annotationsBySlice, setAnnotationsBySlice] = useState({});
  const [draftAnnotation, setDraftAnnotation] = useState(null); // { paneIdx, sliceIndex, type, points }
  const [magnifier, setMagnifier] = useState(null); // { paneIdx, vx, vy, nx, ny }

  // Toolbar dropdown menus
  const [presetAnchor, setPresetAnchor] = useState(null);
  const [layoutAnchor, setLayoutAnchor] = useState(null);
  const [fovAnchor, setFovAnchor] = useState(null);
  const [fpsAnchor, setFpsAnchor] = useState(null);

  const layout = LAYOUT_OPTIONS.find((l) => l.id === layoutId) || LAYOUT_OPTIONS[0];
  const activeVp = viewports[activePane] || viewports[0];
  const activeSliceIndex = Math.min(activeVp.sliceIndex, Math.max(0, files.length - 1));
  const activeFile = files[activeSliceIndex] || null;
  const totalThumbChunks = Math.max(1, Math.ceil(files.length / THUMBS_PER_CHUNK));

  // Reset viewports, series selection, and annotations when study changes
  useEffect(() => {
    setSelectedSeriesKey('ALL');
    setFovCalibrated(false);
    setZipError('');
    setRadiantNotice('');
    setRadiantProtocolUrl('');
    huCacheRef.current.clear();
    huInflightRef.current.clear();
  }, [study?.id]);

  // Reset viewports when active study or selected series changes
  useEffect(() => {
    const maxIdx = Math.max(0, files.length - 1);
    // If viewing ALL series and Series 1 is a single-image Scout/Localizer, start on the first axial CT slice (index 1)
    const firstSeriesIsScout =
      selectedSeriesKey === 'ALL' && seriesList.length > 1 && seriesList[0]?.count === 1 && files.length > 1;
    const startIdx = firstSeriesIsScout ? 1 : 0;

    setViewports([
      createDefaultViewport(Math.min(startIdx, maxIdx)),
      createDefaultViewport(Math.min(startIdx + 1, maxIdx)),
      createDefaultViewport(Math.min(startIdx + 2, maxIdx)),
      createDefaultViewport(Math.min(startIdx + 3, maxIdx)),
    ]);
    setActivePane(0);
    setAnnotationsBySlice({});
    setDraftAnnotation(null);
    setCinePlaying(false);
    setThumbChunk(Math.floor(startIdx / THUMBS_PER_CHUNK));
    preloadedUrlsRef.current.clear();

    // Auto-pick realistic CT FOV based on study description (overridden automatically when 16-Bit HU PixelSpacing is read)
    const desc = `${study?.test_title_snapshot || ''} ${study?.study_description || ''}`.toLowerCase();
    if (desc.includes('abdomen') || desc.includes('pelvis') || desc.includes('kub')) {
      setFovMm(400);
    } else if (desc.includes('chest') || desc.includes('hrct') || desc.includes('thorax')) {
      setFovMm(350);
    } else if (desc.includes('neck') || desc.includes('spine') || desc.includes('sinus') || desc.includes('pns')) {
      setFovMm(200);
    } else {
      setFovMm(240);
    }
  }, [study?.id, selectedSeriesKey, files.length, seriesList, study?.study_description, study?.test_title_snapshot]);

  // Keep thumbnail strip page synced with active slice
  useEffect(() => {
    const neededChunk = Math.floor(activeSliceIndex / THUMBS_PER_CHUNK);
    setThumbChunk((prev) => (prev === neededChunk ? prev : neededChunk));
  }, [activeSliceIndex]);

  // Smart background preloader for ±4 slices around active slice (preloads both PNG previews and 16-bit .dcm slices)
  useEffect(() => {
    if (files.length === 0 || study?.storage_status === 'Purged') return;
    const offsets = [1, -1, 2, -2, 3, -3, 4];
    for (const offset of offsets) {
      const idx = activeSliceIndex + offset;
      if (idx < 0 || idx >= files.length) continue;
      const f = files[idx];
      if (!f) continue;

      if ((f.mime_type || '').startsWith('image/')) {
        const url = getFileUrl(f);
        if (url && !preloadedUrlsRef.current.has(url)) {
          preloadedUrlsRef.current.add(url);
          const img = new window.Image();
          img.src = url;
        }
      }

      if (huMode) {
        const dcm = resolveDcmForFile(f);
        if (dcm) {
          const ck = dcm.id || dcm.file_path;
          if (!huCacheRef.current.has(ck) && !huInflightRef.current.has(ck)) {
            loadParsedDcm(dcm);
          }
        }
      }
    }
  }, [activeSliceIndex, files, huMode, loadParsedDcm, resolveDcmForFile, study?.storage_status]);

  // Helper to update a specific viewport or all synced viewports
  const updateViewport = useCallback((paneIdx, updater) => {
    setViewports((prev) =>
      prev.map((vp, idx) => (idx === paneIdx ? (typeof updater === 'function' ? updater(vp) : { ...vp, ...updater }) : vp))
    );
  }, []);

  const stepSlice = useCallback(
    (paneIdx, delta) => {
      if (files.length <= 1) return;
      const maxIdx = files.length - 1;
      setViewports((prev) =>
        prev.map((vp, idx) => {
          if (syncSlices || idx === paneIdx) {
            const next = Math.max(0, Math.min(maxIdx, vp.sliceIndex + delta));
            return { ...vp, sliceIndex: next };
          }
          return vp;
        })
      );
    },
    [files.length, syncSlices]
  );

  const jumpToSlice = useCallback(
    (paneIdx, targetIndex) => {
      if (files.length === 0) return;
      const clamped = Math.max(0, Math.min(files.length - 1, targetIndex));
      setViewports((prev) => {
        const delta = clamped - (prev[paneIdx]?.sliceIndex ?? 0);
        return prev.map((vp, idx) => {
          if (idx === paneIdx) return { ...vp, sliceIndex: clamped };
          if (syncSlices) {
            return { ...vp, sliceIndex: Math.max(0, Math.min(files.length - 1, vp.sliceIndex + delta)) };
          }
          return vp;
        });
      });
    },
    [files.length, syncSlices]
  );

  const applyPreset = useCallback(
    (preset) => {
      // Automatically engage True 16-Bit CT HU Mode whenever raw .dcm slices exist so Bone/Soft/Brain/Lung windows are clinically exact
      if (dcmFiles.length > 0 && !huMode) {
        setHuMode(true);
      }
      updateViewport(activePane, {
        preset: preset.id,
        brightness: preset.brightness,
        contrast: preset.contrast,
        ww: preset.ww,
        wl: preset.wl,
      });
    },
    [activePane, dcmFiles.length, huMode, updateViewport]
  );

  const resetActiveViewport = useCallback(() => {
    updateViewport(activePane, (vp) => ({
      ...createDefaultViewport(vp.sliceIndex),
    }));
  }, [activePane, updateViewport]);

  // Cine loop timer
  useEffect(() => {
    if (!cinePlaying || files.length <= 1) return undefined;
    const intervalMs = Math.max(30, Math.round(1000 / cineFps));
    const timer = window.setInterval(() => {
      setViewports((prev) =>
        prev.map((vp, idx) => {
          if (syncSlices || idx === activePane) {
            return { ...vp, sliceIndex: (vp.sliceIndex + 1) % files.length };
          }
          return vp;
        })
      );
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [cinePlaying, cineFps, files.length, activePane, syncSlices]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser restricts fullscreen
    }
  };

  // RadiAnt Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;

      // Preset keys F2..F10
      if (e.key.startsWith('F') && (e.key.length === 2 || e.key === 'F10')) {
        const preset = CT_WINDOW_PRESETS.find((p) => p.key === e.key);
        if (preset) {
          e.preventDefault();
          applyPreset(preset);
          return;
        }
      }

      switch (e.key) {
        case 'ArrowUp':
        case 'ArrowLeft':
          e.preventDefault();
          stepSlice(activePane, -1);
          break;
        case 'ArrowDown':
        case 'ArrowRight':
          e.preventDefault();
          stepSlice(activePane, 1);
          break;
        case 'PageUp':
          e.preventDefault();
          stepSlice(activePane, -10);
          break;
        case 'PageDown':
          e.preventDefault();
          stepSlice(activePane, 10);
          break;
        case 'Home':
          e.preventDefault();
          jumpToSlice(activePane, 0);
          break;
        case 'End':
          e.preventDefault();
          jumpToSlice(activePane, files.length - 1);
          break;
        case ' ':
          e.preventDefault();
          if (files.length > 1) setCinePlaying((p) => !p);
          break;
        case 'Escape':
          setDraftAnnotation(null);
          setMagnifier(null);
          break;
        default: {
          const lower = e.key.toLowerCase();
          if (lower === 'w') setTool('wl');
          else if (lower === 'z') setTool('zoom');
          else if (lower === 'p') setTool('pan');
          else if (lower === 'b') setTool('stack');
          else if (lower === 'l') setTool('length');
          else if (lower === 'a') setTool('angle');
          else if (lower === 'e') setTool('ellipse');
          else if (lower === 't') setTool('arrow');
          else if (lower === 'm') setTool('magnifier');
          else if (lower === 'i') updateViewport(activePane, (vp) => ({ ...vp, invert: !vp.invert }));
          else if (lower === 'o') setShowOverlay((s) => !s);
          else if (lower === 'r') resetActiveViewport();
          break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activePane, applyPreset, files.length, jumpToSlice, resetActiveViewport, stepSlice, updateViewport]);

  // Resolve matching raw .dcm download URL for active slice
  const activeDcmFile = useMemo(() => resolveDcmForFile(activeFile), [activeFile, resolveDcmForFile]);

  // Auto-enable 16-bit HU mode by default whenever a study has raw .dcm files (and disable if none)
  useEffect(() => {
    setHuMode(dcmFiles.length > 0);
  }, [study?.id, dcmFiles.length]);

  const handleCalibratedFov = useCallback((mm) => {
    if (Number.isFinite(mm) && mm >= 40 && mm <= 900) {
      setFovMm(Math.round(mm));
      setFovCalibrated(true);
    }
  }, []);

  const latestArchive = archives.find((a) => a.storage_status !== 'Purged') || null;
  const activePresetObj = CT_WINDOW_PRESETS.find((p) => p.id === activeVp.preset) || null;

  const handleOpenInRadiant = async () => {
    if (!study?.id || study.storage_status === 'Purged' || launchingRadiant) return;
    setLaunchingRadiant(true);
    setRadiantNotice('');
    setRadiantProtocolUrl('');
    setZipError('');
    try {
      const res = await api.post(`/dicom/studies/${study.id}/radiant-link`);
      const protocolUrl = res.data?.protocolUrl;
      if (protocolUrl) {
        setRadiantProtocolUrl(protocolUrl);
        // Trigger registered Windows protocol handler (rahatradiant://) to open study in RadiAnt Desktop
        window.location.assign(protocolUrl);
        setRadiantNotice(
          'Launching RadiAnt DICOM Viewer Desktop... If nothing opens on this PC, click "Download Launcher Setup" (one-time install), then click "Launch RadiAnt Now".'
        );
      } else {
        setZipError('Could not generate RadiAnt launch link.');
      }
    } catch (err) {
      setZipError(err.response?.data?.message || 'Failed to prepare study for RadiAnt Desktop.');
    } finally {
      setLaunchingRadiant(false);
    }
  };

  const handleDownloadStudyZip = async () => {
    if (!study?.id || study.storage_status === 'Purged' || preparingZip) return;
    setZipError('');

    // If an active ZIP archive already exists on Hostinger, download it immediately
    if (latestArchive?.id && latestArchive.storage_status !== 'Purged') {
      window.location.href = getAuthFileUrl(`/dicom/archives/${latestArchive.id}/download`);
      return;
    }

    // Stream pure .dcm slices directly from Hostinger into a local ZIP (never times out even on 1GB+ studies!)
    const sourceFiles = dcmFiles.length > 0 ? dcmFiles : allFiles;
    if (sourceFiles.length === 0) {
      setZipError('No DICOM files available to download.');
      return;
    }

    const safePatient = String(study.patient_name || study.patient_name_dicom || `Study_${study.id}`)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 42) || 'CT_STUDY';
    const zipFileName = `${safePatient}_CT_DICOM.zip`;
    const seenNames = new Map();
    const items = sourceFiles.map((f, idx) => {
      const serPrefix = f.series_number != null ? `S${String(f.series_number).padStart(2, '0')}_` : '';
      const rawBase = (f.original_name || `slice_${String(idx + 1).padStart(4, '0')}.dcm`).replace(/[^a-zA-Z0-9._-]/g, '_');
      const withExt = /\.dcm$/i.test(rawBase) || (f.mime_type || '').startsWith('image/') ? rawBase : `${rawBase}.dcm`;
      const base = `${serPrefix}${String(idx + 1).padStart(4, '0')}_${withExt}`;
      const count = seenNames.get(base) || 0;
      seenNames.set(base, count + 1);
      const uniqueName = count > 0 ? base.replace(/(\.[^.]+)?$/, `_${count}$1`) : base;
      const url = getFileUrl(f);
      const absUrl = /^https?:\/\//i.test(url) ? url : `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`;
      return { name: uniqueName, size: Number(f.file_size || 0), url: absUrl };
    });

    const controller = new AbortController();
    zipAbortRef.current = controller;
    setPreparingZip(true);
    setZipProgress({ completed: 0, total: items.length, bytes: 0, totalBytes: items.reduce((s, it) => s + it.size, 0) });

    try {
      await downloadStudyAsClientZip({
        zipFileName,
        items,
        concurrency: 6,
        signal: controller.signal,
        onProgress: (p) => setZipProgress(p),
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setZipError(err?.message || 'Failed to package study ZIP archive.');
      }
    } finally {
      zipAbortRef.current = null;
      setPreparingZip(false);
      setZipProgress(null);
    }
  };

  // Slice chunk for left thumbnail strip
  const chunkStart = thumbChunk * THUMBS_PER_CHUNK;
  const chunkFiles = files.slice(chunkStart, chunkStart + THUMBS_PER_CHUNK);

  const activeSliceAnnotations = annotationsBySlice[activeSliceIndex] || [];
  const totalAnnotationsCount = useMemo(
    () => Object.values(annotationsBySlice).reduce((acc, arr) => acc + arr.length, 0),
    [annotationsBySlice]
  );

  return (
    <Box
      ref={containerRef}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        bgcolor: '#05080f',
        color: '#e2e8f0',
        border: '1px solid #1e293b',
        borderRadius: 0,
        height: isFullscreen ? '100vh' : containerHeight || { xs: 'auto', md: 'calc(100vh - 108px)' },
        minHeight: compactMode ? 580 : { xs: 620, md: 660 },
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Top Study Bar (Study Selector + Brand Badge + Report Editor CTA) */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          px: 1.5,
          py: 1,
          bgcolor: '#0b1220',
          borderBottom: '1px solid #1e293b',
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', flex: 1, minWidth: 260 }}>
          <Box
            sx={{
              px: 1,
              py: 0.45,
              bgcolor: '#0b5574',
              border: '1px solid #38bdf8',
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
            }}
          >
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.08em', color: '#f0f9ff' }}>
              CT PACS VIEWER
            </Typography>
          </Box>
          {headerLeft}
        </Stack>
        <Stack direction="row" spacing={1} alignItems="center">
          {onSwitchCornerstone && (
            <Button
              size="small"
              variant="contained"
              onClick={onSwitchCornerstone}
              sx={{
                borderRadius: 0,
                fontSize: '0.73rem',
                fontWeight: 800,
                color: '#04121d',
                bgcolor: '#34d399',
                '&:hover': { bgcolor: '#10b981' },
              }}
            >
              Cornerstone 3D / MPR
            </Button>
          )}
          {activeDcmFile && study?.storage_status !== 'Purged' && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
              href={getFileUrl(activeDcmFile)}
              target="_blank"
              rel="noopener noreferrer"
              sx={{
                borderRadius: 0,
                fontSize: '0.75rem',
                color: '#cbd5e1',
                borderColor: '#334155',
                '&:hover': { borderColor: '#38bdf8', color: '#f8fafc', bgcolor: 'rgba(56,189,248,0.1)' },
              }}
            >
              Raw .DCM
            </Button>
          )}
          {study && allFiles.length > 0 && study.storage_status !== 'Purged' && (
            <Tooltip
              title="Open pure 16-bit CT .dcm series directly in RadiAnt DICOM Viewer Desktop (3D / MPR / VR)"
              arrow
            >
              <span>
                <Button
                  size="small"
                  variant="contained"
                  disabled={launchingRadiant}
                  startIcon={
                    launchingRadiant ? (
                      <CircularProgress size={14} sx={{ color: '#0f172a' }} />
                    ) : (
                      <LaunchIcon sx={{ fontSize: 16 }} />
                    )
                  }
                  onClick={handleOpenInRadiant}
                  sx={{
                    borderRadius: 0,
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    color: '#04121d',
                    bgcolor: '#facc15',
                    '&:hover': { bgcolor: '#eab308' },
                    '&.Mui-disabled': { color: '#475569', bgcolor: '#1e293b' },
                  }}
                >
                  {launchingRadiant ? 'Preparing RadiAnt...' : 'Open in RadiAnt'}
                </Button>
              </span>
            </Tooltip>
          )}
          {study && allFiles.length > 0 && study.storage_status !== 'Purged' && (
            <Tooltip
              title={
                zipError
                  ? zipError
                  : latestArchive
                    ? `Download complete scan ZIP (${latestArchive.file_count || allFiles.length} files${latestArchive.file_size ? ` · ${formatBytes(latestArchive.file_size)}` : ''})`
                    : `Package and download all ${allFiles.length} study files (.dcm + images) as a ZIP archive`
              }
              arrow
            >
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={preparingZip}
                  startIcon={
                    preparingZip ? (
                      <CircularProgress size={14} sx={{ color: '#38bdf8' }} />
                    ) : (
                      <FolderZipIcon sx={{ fontSize: 16 }} />
                    )
                  }
                  onClick={handleDownloadStudyZip}
                  sx={{
                    borderRadius: 0,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: zipError ? '#fca5a5' : '#38bdf8',
                    borderColor: zipError ? '#ef4444' : 'rgba(56, 189, 248, 0.55)',
                    bgcolor: 'rgba(56, 189, 248, 0.08)',
                    '&:hover': { borderColor: '#38bdf8', color: '#f8fafc', bgcolor: 'rgba(56,189,248,0.18)' },
                    '&.Mui-disabled': { color: '#94a3b8', borderColor: '#334155' },
                  }}
                >
                  {preparingZip && zipProgress
                    ? `ZIP ${Math.round((zipProgress.completed / Math.max(1, zipProgress.total)) * 100)}%`
                    : 'Download ZIP'}
                </Button>
              </span>
            </Tooltip>
          )}
          {headerRight}
        </Stack>
      </Box>

      {/* Optional RadiAnt Launch Helper Notice */}
      {radiantNotice && (
        <Box
          sx={{
            px: 1.5,
            py: 0.65,
            bgcolor: 'rgba(250, 204, 21, 0.12)',
            borderBottom: '1px solid rgba(250, 204, 21, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Typography sx={{ fontSize: '0.74rem', color: '#fde68a', fontWeight: 600 }}>
            {radiantNotice}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
            {radiantProtocolUrl && (
              <Button
                size="small"
                variant="contained"
                component="a"
                href={radiantProtocolUrl}
                startIcon={<LaunchIcon sx={{ fontSize: 14 }} />}
                sx={{
                  py: 0.2,
                  px: 1,
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  borderRadius: 0,
                  color: '#04121d',
                  bgcolor: '#facc15',
                  '&:hover': { bgcolor: '#eab308' },
                }}
              >
                Launch RadiAnt Now
              </Button>
            )}
            <Button
              size="small"
              variant="outlined"
              component="a"
              href="/downloads/RahatCTScan-Desktop-Setup.zip?v=2.2"
              download="RahatCTScan-Desktop-Setup-v2.2.zip"
              startIcon={<DownloadIcon sx={{ fontSize: 14 }} />}
              sx={{
                py: 0.2,
                px: 1,
                fontSize: '0.72rem',
                fontWeight: 700,
                borderRadius: 0,
                color: '#fde68a',
                borderColor: 'rgba(250, 204, 21, 0.55)',
                '&:hover': { borderColor: '#facc15', bgcolor: 'rgba(250, 204, 21, 0.14)' },
              }}
            >
              Download Launcher Setup
            </Button>
            <Button
              size="small"
              onClick={() => {
                setRadiantNotice('');
                setRadiantProtocolUrl('');
              }}
              sx={{ minWidth: 'auto', py: 0, px: 0.8, color: '#fde68a', fontSize: '0.7rem', borderRadius: 0 }}
            >
              Dismiss
            </Button>
          </Stack>
        </Box>
      )}

      {/* RadiAnt-Style Primary PACS Diagnostic Toolbar */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 0.4,
          px: 1,
          py: 0.55,
          bgcolor: '#0f172a',
          borderBottom: '1px solid #1e293b',
        }}
      >
        {/* Sidebar toggle */}
        <ToolBtn
          title={showSidebar ? 'Hide Series & Slice Strip' : 'Show Series & Slice Strip'}
          active={showSidebar}
          onClick={() => setShowSidebar((s) => !s)}
        >
          <ViewSidebarIcon sx={{ fontSize: 18 }} />
        </ToolBtn>

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.4 }} />

        {/* Navigation / Manipulation Tools */}
        <ToolBtn title="Stack Scroll (B) — Drag up/down or use Mouse Wheel" active={tool === 'stack'} onClick={() => setTool('stack')} label="Scroll">
          <SwapVertIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn title="Window / Level (W) — Drag Horizontal = Contrast, Vertical = Brightness (Right-click drag works anytime)" active={tool === 'wl'} onClick={() => setTool('wl')} label="W/L">
          <TuneIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn title="Zoom (Z) — Drag up/down to zoom 25%–600%" active={tool === 'zoom'} onClick={() => setTool('zoom')} label="Zoom">
          <ZoomInIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn title="Pan (P) — Drag to reposition image" active={tool === 'pan'} onClick={() => setTool('pan')} label="Pan">
          <PanToolIcon sx={{ fontSize: 16 }} />
        </ToolBtn>
        <ToolBtn title="Magnifier Loupe (M) — Hold & move over image for 2.5× lens" active={tool === 'magnifier'} onClick={() => setTool('magnifier')}>
          <SearchIcon sx={{ fontSize: 18 }} />
        </ToolBtn>

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.4 }} />

        {/* Clinical Measurement & Annotation Tools */}
        <ToolBtn title="Length Ruler (L) — Click & drag to measure distance (mm/cm)" active={tool === 'length'} onClick={() => setTool('length')} label="Length">
          <StraightenIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn title="Angle Measurement (A) — Click 3 points (Start → Vertex → End)" active={tool === 'angle'} onClick={() => setTool('angle')} label="Angle">
          <ArchitectureIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn title="Ellipse ROI (E) — Drag to measure area & dimensions" active={tool === 'ellipse'} onClick={() => setTool('ellipse')} label="ROI">
          <RadioButtonUncheckedIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Arrow Pointer Annotation (T) — Drag from tip to label" active={tool === 'arrow'} onClick={() => setTool('arrow')}>
          <CallMadeIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn
          title={
            activeSliceAnnotations.length > 0
              ? `Clear ${activeSliceAnnotations.length} annotation(s) on this slice`
              : totalAnnotationsCount > 0
                ? `Clear all ${totalAnnotationsCount} annotations`
                : 'No annotations to clear'
          }
          disabled={totalAnnotationsCount === 0}
          onClick={() => {
            if (activeSliceAnnotations.length > 0) {
              setAnnotationsBySlice((prev) => ({ ...prev, [activeSliceIndex]: [] }));
            } else {
              setAnnotationsBySlice({});
            }
            setDraftAnnotation(null);
          }}
        >
          <DeleteSweepIcon sx={{ fontSize: 18 }} />
        </ToolBtn>

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.4 }} />

        {/* True 16-Bit CT Hounsfield Unit (.dcm) Toggle */}
        <Tooltip
          title={
            dcmFiles.length > 0
              ? huMode
                ? '16-Bit CT Hounsfield Unit Mode ACTIVE — Live cursor HU, true WW/WL, auto PixelSpacing calibration (Click for fast PNG mode)'
                : 'Enable True 16-Bit CT Hounsfield Unit (.dcm) Mode for real HU values & clinical windowing'
              : 'No raw .dcm files attached to this study'
          }
          arrow
        >
          <span>
            <Button
              size="small"
              variant={huMode ? 'contained' : 'outlined'}
              disabled={dcmFiles.length === 0 || study?.storage_status === 'Purged'}
              startIcon={<HdIcon sx={{ fontSize: 16 }} />}
              onClick={() => setHuMode((v) => !v)}
              sx={{
                borderRadius: 0,
                height: 30,
                px: 1.1,
                fontSize: '0.72rem',
                fontWeight: 700,
                textTransform: 'none',
                color: huMode ? '#04121d' : '#34d399',
                bgcolor: huMode ? '#34d399' : 'rgba(52, 211, 153, 0.08)',
                borderColor: huMode ? '#34d399' : 'rgba(52, 211, 153, 0.45)',
                '&:hover': {
                  bgcolor: huMode ? '#10b981' : 'rgba(52, 211, 153, 0.18)',
                  borderColor: '#34d399',
                },
                '&.Mui-disabled': { color: '#475569', borderColor: '#1e293b' },
              }}
            >
              {huMode ? '16-Bit HU ON' : '16-Bit HU'}
            </Button>
          </span>
        </Tooltip>

        {/* CT Window Presets (F2-F10) */}
        <Button
          size="small"
          variant="outlined"
          onClick={(e) => setPresetAnchor(e.currentTarget)}
          sx={{
            borderRadius: 0,
            height: 30,
            px: 1.1,
            fontSize: '0.73rem',
            fontWeight: 700,
            textTransform: 'none',
            color: '#facc15',
            borderColor: 'rgba(250, 204, 21, 0.4)',
            bgcolor: 'rgba(250, 204, 21, 0.06)',
            '&:hover': { borderColor: '#facc15', bgcolor: 'rgba(250, 204, 21, 0.14)' },
          }}
        >
          WL: {activePresetObj ? activePresetObj.shortLabel : `Custom (${Math.round(activeVp.ww)}/${Math.round(activeVp.wl)})`}
        </Button>
        <Menu
          anchorEl={presetAnchor}
          open={Boolean(presetAnchor)}
          onClose={() => setPresetAnchor(null)}
          PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', minWidth: 265 } }}
        >
          {CT_WINDOW_PRESETS.map((p) => (
            <MenuItem
              key={p.id}
              selected={activeVp.preset === p.id}
              onClick={() => {
                setPresetAnchor(null);
                applyPreset(p);
              }}
              sx={{
                fontSize: '0.8rem',
                display: 'flex',
                justifyContent: 'space-between',
                gap: 2,
                '&.Mui-selected': { bgcolor: 'rgba(56, 189, 248, 0.18)', color: '#38bdf8' },
              }}
            >
              <span>{p.label}</span>
              <Typography component="span" sx={{ fontSize: '0.72rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                {p.key} · {p.id === 'default' ? 'Native' : `${p.ww}/${p.wl}`}
              </Typography>
            </MenuItem>
          ))}
        </Menu>

        {/* Invert & Transforms */}
        <ToolBtn
          title="Invert Grayscale (I)"
          active={activeVp.invert}
          onClick={() => updateViewport(activePane, (vp) => ({ ...vp, invert: !vp.invert }))}
        >
          <ContrastIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn
          title="Rotate 90° Counter-Clockwise"
          onClick={() => updateViewport(activePane, (vp) => ({ ...vp, rotation: (vp.rotation + 270) % 360 }))}
        >
          <RotateLeftIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn
          title="Rotate 90° Clockwise"
          onClick={() => updateViewport(activePane, (vp) => ({ ...vp, rotation: (vp.rotation + 90) % 360 }))}
        >
          <RotateRightIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn
          title="Flip Horizontal"
          active={activeVp.flipH}
          onClick={() => updateViewport(activePane, (vp) => ({ ...vp, flipH: !vp.flipH }))}
        >
          <FlipIcon sx={{ fontSize: 18 }} />
        </ToolBtn>
        <ToolBtn
          title="Flip Vertical"
          active={activeVp.flipV}
          onClick={() => updateViewport(activePane, (vp) => ({ ...vp, flipV: !vp.flipV }))}
        >
          <FlipIcon sx={{ fontSize: 18, transform: 'rotate(90deg)' }} />
        </ToolBtn>
        <ToolBtn title="Reset Active Viewport (R)" onClick={resetActiveViewport}>
          <RestartAltIcon sx={{ fontSize: 18 }} />
        </ToolBtn>

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.4 }} />

        {/* Multi-Viewport Layout & Sync */}
        <ToolBtn title={`Hanging Protocol Layout (${layout.id})`} active={layoutId !== '1x1'} onClick={(e) => setLayoutAnchor(e.currentTarget)} label={layout.id}>
          <GridViewIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <Menu
          anchorEl={layoutAnchor}
          open={Boolean(layoutAnchor)}
          onClose={() => setLayoutAnchor(null)}
          PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155' } }}
        >
          {LAYOUT_OPTIONS.map((opt) => (
            <MenuItem
              key={opt.id}
              selected={layoutId === opt.id}
              onClick={() => {
                setLayoutAnchor(null);
                setLayoutId(opt.id);
                if (activePane >= opt.count) setActivePane(0);
              }}
              sx={{ fontSize: '0.8rem', '&.Mui-selected': { bgcolor: 'rgba(56, 189, 248, 0.18)', color: '#38bdf8' } }}
            >
              {opt.label}
            </MenuItem>
          ))}
        </Menu>

        {layout.count > 1 && (
          <ToolBtn
            title={syncSlices ? 'Viewport Scroll Sync ON (Click to unsync)' : 'Sync Slice Scrolling Across Viewports'}
            active={syncSlices}
            onClick={() => setSyncSlices((s) => !s)}
          >
            {syncSlices ? <LinkIcon sx={{ fontSize: 18 }} /> : <LinkOffIcon sx={{ fontSize: 18 }} />}
          </ToolBtn>
        )}

        {/* Cine Loop Player */}
        <ToolBtn
          title={cinePlaying ? 'Pause Cine Playback (Space)' : 'Play Cine Stack Loop (Space)'}
          active={cinePlaying}
          disabled={files.length <= 1}
          onClick={() => setCinePlaying((p) => !p)}
        >
          {cinePlaying ? <PauseIcon sx={{ fontSize: 18 }} /> : <PlayArrowIcon sx={{ fontSize: 18 }} />}
        </ToolBtn>
        <Button
          size="small"
          variant="text"
          disabled={files.length <= 1}
          onClick={(e) => setFpsAnchor(e.currentTarget)}
          sx={{
            borderRadius: 0,
            minWidth: 44,
            px: 0.6,
            height: 28,
            fontSize: '0.72rem',
            fontFamily: 'monospace',
            color: cinePlaying ? '#38bdf8' : '#94a3b8',
          }}
        >
          {cineFps}fps
        </Button>
        <Menu
          anchorEl={fpsAnchor}
          open={Boolean(fpsAnchor)}
          onClose={() => setFpsAnchor(null)}
          PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155' } }}
        >
          {[5, 10, 15, 24].map((fps) => (
            <MenuItem
              key={fps}
              selected={cineFps === fps}
              onClick={() => {
                setFpsAnchor(null);
                setCineFps(fps);
              }}
              sx={{ fontSize: '0.8rem' }}
            >
              {fps} FPS
            </MenuItem>
          ))}
        </Menu>

        <Box sx={{ flexGrow: 1 }} />

        {/* FOV Calibration Selector */}
        <Button
          size="small"
          variant="text"
          onClick={(e) => setFovAnchor(e.currentTarget)}
          sx={{
            borderRadius: 0,
            px: 0.8,
            height: 28,
            fontSize: '0.72rem',
            fontFamily: 'monospace',
            color: '#94a3b8',
            '&:hover': { color: '#f8fafc', bgcolor: 'rgba(148,163,184,0.12)' },
          }}
        >
          FOV: {fovMm}mm
        </Button>
        <Menu
          anchorEl={fovAnchor}
          open={Boolean(fovAnchor)}
          onClose={() => setFovAnchor(null)}
          PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155' } }}
        >
          {FOV_PRESETS.map((fp) => (
            <MenuItem
              key={fp.mm}
              selected={fovMm === fp.mm}
              onClick={() => {
                setFovAnchor(null);
                setFovMm(fp.mm);
              }}
              sx={{ fontSize: '0.8rem' }}
            >
              {fp.label}
            </MenuItem>
          ))}
        </Menu>

        <ToolBtn title={showOverlay ? 'Hide DICOM HUD Overlay (O)' : 'Show DICOM HUD Overlay (O)'} active={showOverlay} onClick={() => setShowOverlay((s) => !s)}>
          {showOverlay ? <VisibilityIcon sx={{ fontSize: 17 }} /> : <VisibilityOffIcon sx={{ fontSize: 17 }} />}
        </ToolBtn>
        <ToolBtn title="Keyboard & Mouse Shortcuts" active={showShortcuts} onClick={() => setShowShortcuts((s) => !s)}>
          <KeyboardIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title={isFullscreen ? 'Exit Fullscreen' : 'Diagnostic Fullscreen'} active={isFullscreen} onClick={toggleFullscreen}>
          {isFullscreen ? <FullscreenExitIcon sx={{ fontSize: 19 }} /> : <FullscreenIcon sx={{ fontSize: 19 }} />}
        </ToolBtn>
      </Box>

      {/* Main Workspace Area: Left Filmstrip + Right Viewport Grid */}
      <Box sx={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Left Series / Slice Filmstrip */}
        {showSidebar && (
          <Box
            sx={{
              width: { xs: 132, md: 176 },
              flexShrink: 0,
              bgcolor: '#080d18',
              borderRight: '1px solid #1e293b',
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
            }}
          >
            {/* Study Info Header */}
            <Box sx={{ p: 1.1, borderBottom: '1px solid #1e293b', bgcolor: '#0b1220' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.4 }}>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#38bdf8', letterSpacing: '0.06em' }}>
                  {study?.modality || 'CT'} SERIES
                </Typography>
                <Typography sx={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#94a3b8' }}>
                  {files.length} imgs
                </Typography>
              </Stack>
              <Typography noWrap sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#f1f5f9' }}>
                {study?.patient_name || study?.patient_name_dicom || 'No Study Loaded'}
              </Typography>
              <Typography noWrap sx={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                {study?.test_title_snapshot || study?.study_description || '—'}
              </Typography>
            </Box>

            {/* CT Series Selector Tabs (when study contains multiple CT series: Scout / Axial / Thin / Bone) */}
            {seriesList.length > 1 && (
              <Box sx={{ p: 0.7, borderBottom: '1px solid #1e293b', bgcolor: '#0a101d' }}>
                <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b', mb: 0.45, letterSpacing: '0.05em' }}>
                  CT SERIES ({seriesList.length})
                </Typography>
                <Stack spacing={0.4} sx={{ maxHeight: 118, overflowY: 'auto' }}>
                  <Box
                    onClick={() => setSelectedSeriesKey('ALL')}
                    sx={{
                      px: 0.75,
                      py: 0.4,
                      cursor: 'pointer',
                      fontSize: '0.68rem',
                      fontWeight: selectedSeriesKey === 'ALL' ? 700 : 500,
                      color: selectedSeriesKey === 'ALL' ? '#f8fafc' : '#94a3b8',
                      bgcolor: selectedSeriesKey === 'ALL' ? '#0b5574' : '#0f172a',
                      border: selectedSeriesKey === 'ALL' ? '1px solid #38bdf8' : '1px solid #1e293b',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>All Series</span>
                    <span style={{ fontFamily: 'monospace' }}>{baseFiles.length}</span>
                  </Box>
                  {seriesList.map((s) => {
                    const active = selectedSeriesKey === s.key;
                    return (
                      <Box
                        key={s.key}
                        onClick={() => setSelectedSeriesKey(s.key)}
                        title={s.label}
                        sx={{
                          px: 0.75,
                          py: 0.4,
                          cursor: 'pointer',
                          fontSize: '0.66rem',
                          fontWeight: active ? 700 : 500,
                          color: active ? '#f8fafc' : '#cbd5e1',
                          bgcolor: active ? '#0b5574' : '#0f172a',
                          border: active ? '1px solid #38bdf8' : '1px solid #1e293b',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 0.5,
                        }}
                      >
                        <Typography noWrap sx={{ fontSize: '0.66rem', fontWeight: 'inherit', color: 'inherit', flex: 1 }}>
                          {s.label}
                        </Typography>
                        <Typography sx={{ fontSize: '0.64rem', fontFamily: 'monospace', color: active ? '#bae6fd' : '#64748b' }}>
                          {s.count}
                        </Typography>
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            )}

            {/* Chunk pagination for large CT studies (avoids loading 360 thumbnails simultaneously) */}
            {totalThumbChunks > 1 && (
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                sx={{ px: 0.6, py: 0.45, borderBottom: '1px solid #1e293b', bgcolor: '#0f172a' }}
              >
                <IconButton
                  size="small"
                  disabled={thumbChunk === 0}
                  onClick={() => setThumbChunk((c) => Math.max(0, c - 1))}
                  sx={{ p: 0.3, color: '#94a3b8', borderRadius: 0 }}
                >
                  <NavigateBeforeIcon sx={{ fontSize: 16 }} />
                </IconButton>
                <Typography sx={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#cbd5e1' }}>
                  {chunkStart + 1}–{Math.min(files.length, chunkStart + THUMBS_PER_CHUNK)}
                </Typography>
                <IconButton
                  size="small"
                  disabled={thumbChunk >= totalThumbChunks - 1}
                  onClick={() => setThumbChunk((c) => Math.min(totalThumbChunks - 1, c + 1))}
                  sx={{ p: 0.3, color: '#94a3b8', borderRadius: 0 }}
                >
                  <NavigateNextIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Stack>
            )}

            {/* Slice Thumbnail Grid */}
            <Box
              sx={{
                flex: 1,
                overflowY: 'auto',
                p: 0.75,
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 0.7,
                alignContent: 'start',
              }}
            >
              {study?.storage_status !== 'Purged' &&
                chunkFiles.map((f, localIdx) => {
                  const globalIdx = chunkStart + localIdx;
                  const isCurrent = globalIdx === activeSliceIndex;
                  const isImg = (f.mime_type || '').startsWith('image/');
                  const hasAnn = (annotationsBySlice[globalIdx] || []).length > 0;

                  return (
                    <Box
                      key={f.id || globalIdx}
                      onClick={() => jumpToSlice(activePane, globalIdx)}
                      sx={{
                        position: 'relative',
                        aspectRatio: '1 / 1',
                        bgcolor: '#000',
                        border: isCurrent ? '2px solid #38bdf8' : '1px solid #1e293b',
                        cursor: 'pointer',
                        overflow: 'hidden',
                        '&:hover': { borderColor: isCurrent ? '#38bdf8' : '#64748b' },
                      }}
                    >
                      {isImg ? (
                        <Box
                          component="img"
                          src={getFileUrl(f)}
                          alt={`Slice ${globalIdx + 1}`}
                          loading="lazy"
                          sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <Box sx={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Typography sx={{ fontSize: '0.62rem', color: '#38bdf8', fontFamily: 'monospace' }}>DCM</Typography>
                        </Box>
                      )}
                      <Box
                        sx={{
                          position: 'absolute',
                          bottom: 0,
                          left: 0,
                          right: 0,
                          px: 0.4,
                          py: 0.1,
                          bgcolor: isCurrent ? 'rgba(11, 85, 116, 0.9)' : 'rgba(0, 0, 0, 0.72)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <Typography sx={{ fontSize: '0.62rem', fontFamily: 'monospace', fontWeight: 700, color: '#f8fafc' }}>
                          #{globalIdx + 1}
                        </Typography>
                        {hasAnn && <Box sx={{ width: 6, height: 6, bgcolor: '#facc15' }} />}
                      </Box>
                    </Box>
                  );
                })}
            </Box>

            {/* Quick W/L Sliders at bottom of sidebar (switches automatically between HU WW/WL and Preview %) */}
            <Box sx={{ p: 1, borderTop: '1px solid #1e293b', bgcolor: '#0b1220' }}>
              {huMode ? (
                <>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography sx={{ fontSize: '0.66rem', color: '#34d399', fontWeight: 700 }}>Level (WL)</Typography>
                    <Typography sx={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#cbd5e1' }}>
                      {Math.round(activeVp.wl)} HU
                    </Typography>
                  </Stack>
                  <Slider
                    size="small"
                    min={-1000}
                    max={1500}
                    value={activeVp.wl}
                    onChange={(_, v) => updateViewport(activePane, { wl: Number(v), preset: 'custom' })}
                    sx={{ py: 0.4, color: '#34d399' }}
                  />
                  <Stack direction="row" justifyContent="space-between">
                    <Typography sx={{ fontSize: '0.66rem', color: '#34d399', fontWeight: 700 }}>Width (WW)</Typography>
                    <Typography sx={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#cbd5e1' }}>
                      {Math.round(activeVp.ww)} HU
                    </Typography>
                  </Stack>
                  <Slider
                    size="small"
                    min={10}
                    max={4000}
                    value={activeVp.ww}
                    onChange={(_, v) => updateViewport(activePane, { ww: Number(v), preset: 'custom' })}
                    sx={{ py: 0.4, color: '#34d399' }}
                  />
                </>
              ) : (
                <>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography sx={{ fontSize: '0.66rem', color: '#94a3b8' }}>Level (B)</Typography>
                    <Typography sx={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#cbd5e1' }}>{Math.round(activeVp.brightness)}%</Typography>
                  </Stack>
                  <Slider
                    size="small"
                    min={20}
                    max={220}
                    value={activeVp.brightness}
                    onChange={(_, v) => updateViewport(activePane, { brightness: v, preset: 'custom' })}
                    sx={{ py: 0.4, color: '#38bdf8' }}
                  />
                  <Stack direction="row" justifyContent="space-between">
                    <Typography sx={{ fontSize: '0.66rem', color: '#94a3b8' }}>Width (C)</Typography>
                    <Typography sx={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#cbd5e1' }}>{Math.round(activeVp.contrast)}%</Typography>
                  </Stack>
                  <Slider
                    size="small"
                    min={20}
                    max={280}
                    value={activeVp.contrast}
                    onChange={(_, v) => updateViewport(activePane, { contrast: v, preset: 'custom' })}
                    sx={{ py: 0.4, color: '#38bdf8' }}
                  />
                </>
              )}
            </Box>
          </Box>
        )}

        {/* Right Viewport Matrix */}
        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, position: 'relative' }}>
          {/* Keyboard shortcuts quick overlay */}
          {showShortcuts && (
            <Box
              sx={{
                position: 'absolute',
                top: 10,
                right: 10,
                zIndex: 30,
                width: 310,
                bgcolor: 'rgba(11, 18, 32, 0.96)',
                border: '1px solid #38bdf8',
                p: 1.5,
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#38bdf8' }}>
                  RadiAnt Shortcuts &amp; Mouse Controls
                </Typography>
                <Button size="small" onClick={() => setShowShortcuts(false)} sx={{ minWidth: 'auto', p: 0.2, color: '#94a3b8', fontSize: '0.72rem' }}>
                  Close
                </Button>
              </Stack>
              <Stack spacing={0.45} sx={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#cbd5e1' }}>
                <div><strong>Mouse Wheel / ↑ ↓</strong> : Scroll CT Slices</div>
                <div><strong>Right-Click Drag</strong> : Instant Window/Level</div>
                <div><strong>Middle-Click Drag</strong> : Instant Pan</div>
                <div><strong>W / Z / P / B / M</strong> : W/L, Zoom, Pan, Scroll, Loupe</div>
                <div><strong>L / A / E / T</strong> : Length, Angle, Ellipse, Arrow</div>
                <div><strong>F2 – F9</strong> : Brain, Bone, Lung, Abdomen Presets</div>
                <div><strong>Space</strong> : Play / Pause Cine Loop</div>
                <div><strong>I / O / R</strong> : Invert, Toggle HUD, Reset View</div>
              </Stack>
            </Box>
          )}

          {/* Purged / Empty / Multi-Pane Viewports */}
          {study?.storage_status === 'Purged' ? (
            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#000', p: 4 }}>
              <Box sx={{ maxWidth: 480, textAlign: 'center', border: '1px solid #854d0e', bgcolor: '#1c1917', p: 3 }}>
                <Typography variant="h6" sx={{ color: '#fbbf24', fontWeight: 700, mb: 1 }}>
                  CT Images Purged (15-Day Retention Policy)
                </Typography>
                <Typography variant="body2" sx={{ color: '#cbd5e1' }}>
                  Image slices for this study were automatically removed after the 15-day storage window to preserve space for new Hitachi CT scans.
                  The patient record and finalized radiology report remain permanently available.
                </Typography>
              </Box>
            </Box>
          ) : loading ? (
            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#000' }}>
              <Typography sx={{ color: '#38bdf8', fontFamily: 'monospace', fontSize: '0.88rem' }}>
                Loading CT Study Slices...
              </Typography>
            </Box>
          ) : files.length === 0 ? (
            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#000' }}>
              <Typography sx={{ color: '#94a3b8', fontSize: '0.9rem' }}>
                Select an imaging study above to open in the CT PACS Viewer.
              </Typography>
            </Box>
          ) : (
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'grid',
                gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
                gap: '2px',
                bgcolor: '#1e293b',
              }}
            >
              {Array.from({ length: layout.count }).map((_, paneIdx) => (
                <DicomViewportPane
                  key={paneIdx}
                  paneIdx={paneIdx}
                  layoutRows={layout.rows}
                  isActive={paneIdx === activePane}
                  vp={viewports[paneIdx]}
                  files={files}
                  study={study}
                  hospitalName={branding.hospital_name || 'Rahat CT Scan & Imaging Services'}
                  tool={tool}
                  showOverlay={showOverlay}
                  fovMm={fovMm}
                  fovCalibrated={fovCalibrated}
                  huMode={huMode}
                  resolveDcmForFile={resolveDcmForFile}
                  getCachedDcm={getCachedDcm}
                  loadParsedDcm={loadParsedDcm}
                  onCalibratedFov={handleCalibratedFov}
                  cinePlaying={cinePlaying && (syncSlices || paneIdx === activePane)}
                  syncSlices={syncSlices && layout.count > 1}
                  annotations={annotationsBySlice[Math.min(viewports[paneIdx].sliceIndex, files.length - 1)] || []}
                  draftAnnotation={draftAnnotation?.paneIdx === paneIdx ? draftAnnotation : null}
                  magnifier={magnifier?.paneIdx === paneIdx ? magnifier : null}
                  onActivate={() => setActivePane(paneIdx)}
                  onUpdateVp={(updater) => updateViewport(paneIdx, updater)}
                  onStepSlice={(delta) => stepSlice(paneIdx, delta)}
                  onJumpSlice={(target) => jumpToSlice(paneIdx, target)}
                  onAddAnnotation={(sliceIdx, ann) => {
                    setAnnotationsBySlice((prev) => ({
                      ...prev,
                      [sliceIdx]: [...(prev[sliceIdx] || []), ann],
                    }));
                  }}
                  onSetDraftAnnotation={setDraftAnnotation}
                  onSetMagnifier={setMagnifier}
                />
              ))}
            </Box>
          )}

          {/* Bottom Active-Viewport Scrubber & Status Bar */}
          {files.length > 0 && study?.storage_status !== 'Purged' && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                px: 1.5,
                py: 0.65,
                bgcolor: '#0b1220',
                borderTop: '1px solid #1e293b',
              }}
            >
              <Button
                size="small"
                variant="outlined"
                disabled={activeSliceIndex === 0}
                onClick={() => stepSlice(activePane, -1)}
                sx={{ borderRadius: 0, minWidth: 56, py: 0.25, fontSize: '0.73rem', color: '#cbd5e1', borderColor: '#334155' }}
              >
                Prev
              </Button>
              <Typography sx={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#38bdf8', minWidth: 88 }}>
                Im {activeSliceIndex + 1} / {files.length}
              </Typography>
              <Slider
                size="small"
                min={0}
                max={Math.max(0, files.length - 1)}
                value={activeSliceIndex}
                onChange={(_, val) => jumpToSlice(activePane, Number(val))}
                sx={{ flex: 1, color: '#38bdf8' }}
              />
              <Button
                size="small"
                variant="outlined"
                disabled={activeSliceIndex >= files.length - 1}
                onClick={() => stepSlice(activePane, 1)}
                sx={{ borderRadius: 0, minWidth: 56, py: 0.25, fontSize: '0.73rem', color: '#cbd5e1', borderColor: '#334155' }}
              >
                Next
              </Button>
              <Typography
                noWrap
                sx={{
                  fontSize: '0.72rem',
                  fontFamily: 'monospace',
                  color: '#94a3b8',
                  maxWidth: 200,
                  display: { xs: 'none', sm: 'block' },
                }}
              >
                {activeFile?.original_name || ''}
              </Typography>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}

/**
 * Individual Interactive Diagnostic Viewport (used in 1x1, 1x2, 2x1, or 2x2 hanging protocols)
 */
function DicomViewportPane({
  paneIdx,
  layoutRows = 1,
  isActive,
  vp,
  files,
  study,
  hospitalName,
  tool,
  showOverlay,
  fovMm,
  fovCalibrated,
  huMode,
  resolveDcmForFile,
  getCachedDcm,
  loadParsedDcm,
  onCalibratedFov,
  cinePlaying,
  syncSlices,
  annotations,
  draftAnnotation,
  magnifier,
  onActivate,
  onUpdateVp,
  onStepSlice,
  onJumpSlice,
  onAddAnnotation,
  onSetDraftAnnotation,
  onSetMagnifier,
}) {
  const paneRef = useRef(null);
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const dragRef = useRef(null);
  const [imgSize, setImgSize] = useState({ w: 512, h: 512 });
  const [parsedDcm, setParsedDcm] = useState(null);
  const [huLoading, setHuLoading] = useState(false);
  const [huFallbackMsg, setHuFallbackMsg] = useState('');
  const [cursorHu, setCursorHu] = useState(null);
  const [loupeCanvasUrl, setLoupeCanvasUrl] = useState('');

  const sliceIndex = Math.min(vp.sliceIndex, Math.max(0, files.length - 1));
  const currentFile = files[sliceIndex] || null;
  const isImage = currentFile && (currentFile.mime_type || '').startsWith('image/');
  const fileUrl = getFileUrl(currentFile);
  const matchingDcm = useMemo(
    () => (currentFile ? resolveDcmForFile(currentFile) : null),
    [currentFile, resolveDcmForFile]
  );

  // Use synchronously cached parsed slice if available for zero-flicker scrolling
  const syncCached = huMode && matchingDcm ? getCachedDcm(matchingDcm) : null;
  const activeParsed = syncCached?.supported ? syncCached : parsedDcm?.supported ? parsedDcm : null;
  const usingHuCanvas = Boolean(huMode && activeParsed?.supported);

  // Effective Hounsfield Unit WW/WL: in "Default / Auto" preset, honor the DICOM slice's own native WW/WL
  const effectiveWW =
    vp.preset === 'default' && activeParsed?.defaultWW ? activeParsed.defaultWW : vp.ww;
  const effectiveWL =
    vp.preset === 'default' && activeParsed?.defaultWL !== null && activeParsed?.defaultWL !== undefined
      ? activeParsed.defaultWL
      : vp.wl;
  const activePresetMeta = CT_WINDOW_PRESETS.find((p) => p.id === vp.preset) || null;

  // Load & parse 16-bit .dcm file whenever huMode is enabled and slice changes
  useEffect(() => {
    if (!huMode || !matchingDcm || study?.storage_status === 'Purged') {
      setParsedDcm(null);
      setHuLoading(false);
      setHuFallbackMsg('');
      setCursorHu(null);
      return undefined;
    }

    const cached = getCachedDcm(matchingDcm);
    if (cached) {
      setHuLoading(false);
      if (cached.supported) {
        setParsedDcm(cached);
        setHuFallbackMsg('');
        setImgSize({ w: cached.cols, h: cached.rows });
        if (cached.pixelSpacing?.[1] && cached.cols) {
          onCalibratedFov(cached.pixelSpacing[1] * cached.cols);
        }
      } else {
        setParsedDcm(null);
        setHuFallbackMsg(cached.reason || 'Compressed DICOM — showing preview');
      }
      return undefined;
    }

    let cancelled = false;
    setHuLoading(true);
    setHuFallbackMsg('');

    loadParsedDcm(matchingDcm).then((res) => {
      if (cancelled) return;
      setHuLoading(false);
      if (res?.supported) {
        setParsedDcm(res);
        setImgSize({ w: res.cols, h: res.rows });
        if (res.pixelSpacing?.[1] && res.cols) {
          onCalibratedFov(res.pixelSpacing[1] * res.cols);
        }
      } else {
        setParsedDcm(null);
        setHuFallbackMsg(res?.reason || 'Compressed DICOM — showing preview');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [huMode, matchingDcm, study?.storage_status, getCachedDcm, loadParsedDcm, onCalibratedFov]);

  // Re-render 16-bit HU pixels onto canvas whenever parsed slice or WW/WL/Invert changes
  useEffect(() => {
    if (!usingHuCanvas || !canvasRef.current || !activeParsed) return;
    renderHuToCanvas(canvasRef.current, activeParsed, {
      ww: effectiveWW,
      wl: effectiveWL,
      invert: vp.invert,
    });
    if (tool === 'magnifier') {
      try {
        setLoupeCanvasUrl(canvasRef.current.toDataURL('image/png'));
      } catch {
        setLoupeCanvasUrl('');
      }
    }
  }, [usingHuCanvas, activeParsed, effectiveWW, effectiveWL, vp.invert, tool]);

  // Convert client pointer position to normalized [0..1] coordinates inside the base image/canvas box
  const clientToNormalized = useCallback(
    (clientX, clientY) => {
      const paneEl = paneRef.current;
      const mediaEl = usingHuCanvas ? canvasRef.current : imgRef.current;
      if (!paneEl || !mediaEl) return { x: 0.5, y: 0.5 };
      const paneRect = paneEl.getBoundingClientRect();
      const baseW = mediaEl.offsetWidth || imgSize.w || 1;
      const baseH = mediaEl.offsetHeight || imgSize.h || 1;

      // Offset relative to viewport center, removing pan and zoom
      let dx = clientX - paneRect.left - paneRect.width / 2 - vp.panX;
      let dy = clientY - paneRect.top - paneRect.height / 2 - vp.panY;
      dx /= vp.zoom || 1;
      dy /= vp.zoom || 1;

      // Inverse rotation
      const rad = (-vp.rotation * Math.PI) / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);

      // Inverse flip
      const fx = vp.flipH ? -rx : rx;
      const fy = vp.flipV ? -ry : ry;

      return {
        x: Math.max(0, Math.min(1, (fx + baseW / 2) / baseW)),
        y: Math.max(0, Math.min(1, (fy + baseH / 2) / baseH)),
      };
    },
    [imgSize.h, imgSize.w, usingHuCanvas, vp.flipH, vp.flipV, vp.panX, vp.panY, vp.rotation, vp.zoom]
  );

  // Non-passive wheel listener so scrolling over the viewport scrubs slices cleanly without scrolling the page
  useEffect(() => {
    const el = paneRef.current;
    if (!el) return undefined;
    const onNativeWheel = (e) => {
      e.preventDefault();
      onActivate();
      const step = e.deltaY > 0 ? 1 : -1;
      onStepSlice(step);
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [onActivate, onStepSlice]);

  const handleMouseDown = (e) => {
    onActivate();
    if (!isImage && !usingHuCanvas) return;

    // Right-click drag anywhere = RadiAnt instant Window/Level
    if (e.button === 2) {
      e.preventDefault();
      dragRef.current = {
        mode: 'wl',
        startX: e.clientX,
        startY: e.clientY,
        startBrightness: vp.brightness,
        startContrast: vp.contrast,
        startWW: effectiveWW,
        startWL: effectiveWL,
      };
      return;
    }

    // Middle-click drag anywhere = Instant Pan
    if (e.button === 1) {
      e.preventDefault();
      dragRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        startPanX: vp.panX,
        startPanY: vp.panY,
      };
      return;
    }

    if (e.button !== 0) return;

    // Angle tool uses 3 clicks (p1 -> vertex -> p3)
    if (tool === 'angle') {
      const pt = clientToNormalized(e.clientX, e.clientY);
      if (!draftAnnotation || draftAnnotation.type !== 'angle' || draftAnnotation.sliceIndex !== sliceIndex) {
        onSetDraftAnnotation({ paneIdx, sliceIndex, type: 'angle', points: [pt, pt] });
      } else if (draftAnnotation.points.length === 2) {
        onSetDraftAnnotation({ paneIdx, sliceIndex, type: 'angle', points: [draftAnnotation.points[0], pt, pt] });
      } else {
        const finalPts = [draftAnnotation.points[0], draftAnnotation.points[1], pt];
        onAddAnnotation(sliceIndex, { id: Date.now(), type: 'angle', points: finalPts });
        onSetDraftAnnotation(null);
      }
      return;
    }

    // Drag-to-draw measurement tools
    if (tool === 'length' || tool === 'ellipse' || tool === 'arrow') {
      const pt = clientToNormalized(e.clientX, e.clientY);
      dragRef.current = { mode: tool, startPt: pt };
      onSetDraftAnnotation({ paneIdx, sliceIndex, type: tool, points: [pt, pt] });
      return;
    }

    if (tool === 'magnifier') {
      if (usingHuCanvas && canvasRef.current) {
        try {
          setLoupeCanvasUrl(canvasRef.current.toDataURL('image/png'));
        } catch {
          // ignore
        }
      }
      const paneRect = paneRef.current?.getBoundingClientRect();
      const pt = clientToNormalized(e.clientX, e.clientY);
      dragRef.current = { mode: 'magnifier' };
      if (paneRect) {
        onSetMagnifier({
          paneIdx,
          vx: e.clientX - paneRect.left,
          vy: e.clientY - paneRect.top,
          nx: pt.x,
          ny: pt.y,
        });
      }
      return;
    }

    // Standard manipulation tools: stack | wl | zoom | pan
    dragRef.current = {
      mode: tool,
      startX: e.clientX,
      startY: e.clientY,
      accumY: 0,
      startBrightness: vp.brightness,
      startContrast: vp.contrast,
      startWW: effectiveWW,
      startWL: effectiveWL,
      startZoom: vp.zoom,
      startPanX: vp.panX,
      startPanY: vp.panY,
    };
  };

  const handleMouseMove = (e) => {
    // Live Hounsfield Unit sampling under mouse cursor in 16-bit HU mode
    if (usingHuCanvas && activeParsed) {
      const pt = clientToNormalized(e.clientX, e.clientY);
      setCursorHu(sampleHuAt(activeParsed, pt.x, pt.y));
    }

    // Live preview for 3-click angle tool
    if (tool === 'angle' && draftAnnotation?.type === 'angle' && draftAnnotation.paneIdx === paneIdx) {
      const pt = clientToNormalized(e.clientX, e.clientY);
      const pts = [...draftAnnotation.points];
      pts[pts.length - 1] = pt;
      onSetDraftAnnotation({ ...draftAnnotation, points: pts });
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.mode === 'wl') {
      if (usingHuCanvas) {
        const nextWW = Math.max(10, Math.min(4000, Math.round((drag.startWW ?? 400) + dx * 3.5)));
        const nextWL = Math.max(-1024, Math.min(2000, Math.round((drag.startWL ?? 40) - dy * 2.5)));
        onUpdateVp({ ww: nextWW, wl: nextWL, preset: 'custom' });
      } else {
        const nextContrast = Math.max(20, Math.min(280, drag.startContrast + dx * 0.65));
        const nextBrightness = Math.max(20, Math.min(220, drag.startBrightness - dy * 0.55));
        onUpdateVp({ brightness: nextBrightness, contrast: nextContrast, preset: 'custom' });
      }
    } else if (drag.mode === 'zoom') {
      const nextZoom = Math.max(0.25, Math.min(6, drag.startZoom * (1 - dy * 0.005)));
      onUpdateVp({ zoom: nextZoom });
    } else if (drag.mode === 'pan') {
      onUpdateVp({ panX: drag.startPanX + dx, panY: drag.startPanY + dy });
    } else if (drag.mode === 'stack') {
      const deltaY = e.clientY - drag.startY;
      const steps = Math.trunc((deltaY - drag.accumY) / 8);
      if (steps !== 0) {
        drag.accumY += steps * 8;
        onStepSlice(steps);
      }
    } else if (drag.mode === 'length' || drag.mode === 'ellipse' || drag.mode === 'arrow') {
      const pt = clientToNormalized(e.clientX, e.clientY);
      onSetDraftAnnotation({ paneIdx, sliceIndex, type: drag.mode, points: [drag.startPt, pt] });
    } else if (drag.mode === 'magnifier') {
      const paneRect = paneRef.current?.getBoundingClientRect();
      const pt = clientToNormalized(e.clientX, e.clientY);
      if (paneRect) {
        onSetMagnifier({
          paneIdx,
          vx: e.clientX - paneRect.left,
          vy: e.clientY - paneRect.top,
          nx: pt.x,
          ny: pt.y,
        });
      }
    }
  };

  const handleMouseUp = (e) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

    if (drag.mode === 'magnifier') {
      onSetMagnifier(null);
      return;
    }

    if (drag.mode === 'length' || drag.mode === 'ellipse' || drag.mode === 'arrow') {
      const endPt = clientToNormalized(e.clientX, e.clientY);
      const dist = Math.hypot(endPt.x - drag.startPt.x, endPt.y - drag.startPt.y);
      if (dist > 0.01) {
        let label = '';
        if (drag.mode === 'arrow') {
          const entered = window.prompt('Optional arrow annotation label (leave blank for arrow only):', '');
          if (entered !== null) label = entered.trim();
        }
        onAddAnnotation(sliceIndex, {
          id: Date.now(),
          type: drag.mode,
          points: [drag.startPt, endPt],
          label,
        });
      }
      onSetDraftAnnotation(null);
    }
  };

  const cursorStyle =
    tool === 'pan'
      ? 'grab'
      : tool === 'zoom'
        ? 'zoom-in'
        : tool === 'stack'
          ? 'ns-resize'
          : tool === 'wl'
            ? 'ew-resize'
            : tool === 'magnifier'
              ? 'crosshair'
              : 'crosshair';

  const cssFilter = `brightness(${vp.brightness}%) contrast(${vp.contrast}%) ${vp.invert ? 'invert(1)' : ''}`;
  const cssTransform = `translate(${vp.panX}px, ${vp.panY}px) scale(${vp.zoom}) rotate(${vp.rotation}deg) scaleX(${vp.flipH ? -1 : 1}) scaleY(${vp.flipV ? -1 : 1})`;

  const visibleAnnotations = draftAnnotation ? [...annotations, draftAnnotation] : annotations;

  return (
    <Box
      ref={paneRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        if (dragRef.current?.mode === 'magnifier') onSetMagnifier(null);
        dragRef.current = null;
        setCursorHu(null);
      }}
      onContextMenu={(e) => e.preventDefault()}
      sx={{
        position: 'relative',
        bgcolor: '#000000',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: cursorStyle,
        border: isActive ? '2px solid #38bdf8' : '2px solid transparent',
        minHeight: 280,
      }}
    >
      {/* Image / 16-Bit HU Canvas + Pixel-Locked SVG Measurements Wrapper */}
      {currentFile ? (
        isImage || usingHuCanvas ? (
          <Box
            sx={{
              position: 'relative',
              display: 'inline-flex',
              maxWidth: '94%',
              maxHeight: '94%',
              transform: cssTransform,
              transformOrigin: 'center center',
              transition: dragRef.current ? 'none' : 'transform 60ms linear',
            }}
          >
            {usingHuCanvas ? (
              <Box
                ref={canvasRef}
                component="canvas"
                sx={{
                  display: 'block',
                  maxWidth: '100%',
                  maxHeight: layoutRows > 1 ? 'calc((100vh - 260px) / 2)' : 'calc(100vh - 230px)',
                  height: layoutRows > 1 ? 'min(calc((100vh - 265px) / 2), 340px)' : 'min(calc(100vh - 240px), 680px)',
                  width: 'auto',
                  aspectRatio: `${imgSize.w} / ${imgSize.h}`,
                  objectFit: 'contain',
                  pointerEvents: 'none',
                  imageRendering: 'auto',
                }}
              />
            ) : (
              <Box
                ref={imgRef}
                component="img"
                src={fileUrl}
                alt={currentFile.original_name}
                draggable={false}
                onLoad={(e) => {
                  setImgSize({
                    w: e.currentTarget.naturalWidth || 512,
                    h: e.currentTarget.naturalHeight || 512,
                  });
                }}
                sx={{
                  display: 'block',
                  maxWidth: '100%',
                  maxHeight: 'calc(100vh - 230px)',
                  objectFit: 'contain',
                  filter: cssFilter,
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* Measurement & Annotation SVG Layer */}
            {visibleAnnotations.length > 0 && (
              <svg
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: 'none',
                  overflow: 'visible',
                }}
              >
                {visibleAnnotations.map((ann, idx) => {
                  const key = ann.id || `draft-${idx}`;
                  if (ann.type === 'length' && ann.points?.length === 2) {
                    const [p1, p2] = ann.points;
                    const x1 = p1.x * 1000;
                    const y1 = p1.y * 1000;
                    const x2 = p2.x * 1000;
                    const y2 = p2.y * 1000;
                    const mm = Math.hypot((p2.x - p1.x) * fovMm, (p2.y - p1.y) * fovMm);
                    const mx = (x1 + x2) / 2;
                    const my = (y1 + y2) / 2 - 14;
                    return (
                      <g key={key}>
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#facc15" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                        <circle cx={x1} cy={y1} r={4} fill="#38bdf8" vectorEffect="non-scaling-stroke" />
                        <circle cx={x2} cy={y2} r={4} fill="#38bdf8" vectorEffect="non-scaling-stroke" />
                        <text
                          x={mx}
                          y={my}
                          fill="#facc15"
                          fontSize="24"
                          fontWeight="700"
                          fontFamily="monospace"
                          textAnchor="middle"
                          style={{ paintOrder: 'stroke', stroke: '#000', strokeWidth: 4 }}
                        >
                          {formatDistance(mm)}
                        </text>
                      </g>
                    );
                  }

                  if (ann.type === 'ellipse' && ann.points?.length === 2) {
                    const [p1, p2] = ann.points;
                    const cx = ((p1.x + p2.x) / 2) * 1000;
                    const cy = ((p1.y + p2.y) / 2) * 1000;
                    const rx = Math.abs(p2.x - p1.x) * 500;
                    const ry = Math.abs(p2.y - p1.y) * 500;
                    const rxMm = (Math.abs(p2.x - p1.x) * fovMm) / 2;
                    const ryMm = (Math.abs(p2.y - p1.y) * fovMm) / 2;
                    const areaMm2 = Math.PI * rxMm * ryMm;
                    const huStats = usingHuCanvas && activeParsed ? computeEllipseHuStats(activeParsed, p1, p2) : null;
                    return (
                      <g key={key}>
                        <ellipse
                          cx={cx}
                          cy={cy}
                          rx={rx}
                          ry={ry}
                          fill="rgba(56, 189, 248, 0.12)"
                          stroke="#38bdf8"
                          strokeWidth={2.2}
                          strokeDasharray="6 4"
                          vectorEffect="non-scaling-stroke"
                        />
                        <text
                          x={cx}
                          y={cy - ry - 12}
                          fill="#38bdf8"
                          fontSize="22"
                          fontWeight="700"
                          fontFamily="monospace"
                          textAnchor="middle"
                          style={{ paintOrder: 'stroke', stroke: '#000', strokeWidth: 4 }}
                        >
                          Area: {formatArea(areaMm2)} ({(rxMm * 2).toFixed(0)}×{(ryMm * 2).toFixed(0)} mm)
                          {huStats ? ` · Mean ${huStats.mean >= 0 ? '+' : ''}${huStats.mean} HU (SD ${huStats.sd})` : ''}
                        </text>
                      </g>
                    );
                  }

                  if (ann.type === 'angle' && ann.points?.length >= 2) {
                    const [p1, p2, p3] = ann.points;
                    const deg = p3 ? computeAngleDeg(p1, p2, p3) : null;
                    return (
                      <g key={key}>
                        <line x1={p1.x * 1000} y1={p1.y * 1000} x2={p2.x * 1000} y2={p2.y * 1000} stroke="#22c55e" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                        {p3 && (
                          <line x1={p2.x * 1000} y1={p2.y * 1000} x2={p3.x * 1000} y2={p3.y * 1000} stroke="#22c55e" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                        )}
                        <circle cx={p1.x * 1000} cy={p1.y * 1000} r={4} fill="#facc15" />
                        <circle cx={p2.x * 1000} cy={p2.y * 1000} r={4.5} fill="#22c55e" />
                        {p3 && <circle cx={p3.x * 1000} cy={p3.y * 1000} r={4} fill="#facc15" />}
                        {deg !== null && (
                          <text
                            x={p2.x * 1000 + 18}
                            y={p2.y * 1000 - 12}
                            fill="#4ade80"
                            fontSize="25"
                            fontWeight="700"
                            fontFamily="monospace"
                            style={{ paintOrder: 'stroke', stroke: '#000', strokeWidth: 4 }}
                          >
                            {deg.toFixed(1)}°
                          </text>
                        )}
                      </g>
                    );
                  }

                  if (ann.type === 'arrow' && ann.points?.length === 2) {
                    const [tip, tail] = ann.points;
                    const x1 = tail.x * 1000;
                    const y1 = tail.y * 1000;
                    const x2 = tip.x * 1000;
                    const y2 = tip.y * 1000;
                    const angle = Math.atan2(y2 - y1, x2 - x1);
                    const headLen = 28;
                    const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
                    const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
                    const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
                    const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
                    return (
                      <g key={key}>
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fb923c" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                        <polygon points={`${x2},${y2} ${ax1},${ay1} ${ax2},${ay2}`} fill="#fb923c" />
                        {ann.label && (
                          <text
                            x={x1}
                            y={y1 - 10}
                            fill="#fdba74"
                            fontSize="24"
                            fontWeight="700"
                            fontFamily="monospace"
                            style={{ paintOrder: 'stroke', stroke: '#000', strokeWidth: 4 }}
                          >
                            {ann.label}
                          </text>
                        )}
                      </g>
                    );
                  }
                  return null;
                })}
              </svg>
            )}
          </Box>
        ) : (
          <Box sx={{ textAlign: 'center', p: 3 }}>
            <Typography variant="subtitle1" sx={{ color: '#38bdf8', fontWeight: 700, mb: 0.5 }}>
              Raw DICOM File (.dcm)
            </Typography>
            <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', mb: 1.5 }}>
              {currentFile.original_name} ({formatBytes(currentFile.file_size)})
            </Typography>
            <Button size="small" variant="contained" startIcon={<DownloadIcon />} href={fileUrl}>
              Download DICOM File
            </Button>
          </Box>
        )
      ) : null}

      {/* RadiAnt Magnifier Loupe (2.5x Lens — uses live 16-bit HU canvas when active) */}
      {magnifier && (usingHuCanvas || isImage) && (
        <Box
          sx={{
            position: 'absolute',
            left: Math.max(8, magnifier.vx - 85),
            top: Math.max(8, magnifier.vy - 85),
            width: 170,
            height: 170,
            border: '2px solid #38bdf8',
            boxShadow: '0 8px 28px rgba(0,0,0,0.85)',
            bgcolor: '#000',
            pointerEvents: 'none',
            zIndex: 25,
            backgroundImage: `url("${usingHuCanvas && loupeCanvasUrl ? loupeCanvasUrl : fileUrl}")`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: `${Math.round(520 * vp.zoom * 2.2)}px`,
            backgroundPosition: `${magnifier.nx * 100}% ${magnifier.ny * 100}%`,
            filter: usingHuCanvas ? 'none' : cssFilter,
          }}
        >
          <Box sx={{ position: 'absolute', top: '50%', left: 0, right: 0, height: '1px', bgcolor: 'rgba(56,189,248,0.45)' }} />
          <Box sx={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: '1px', bgcolor: 'rgba(56,189,248,0.45)' }} />
        </Box>
      )}

      {/* Authentic RadiAnt 4-Corner Clinical DICOM HUD Overlay */}
      {showOverlay && (
        <>
          {/* Top-Left: Patient Demographics */}
          <Box
            sx={{
              position: 'absolute',
              top: 8,
              left: 10,
              pointerEvents: 'none',
              fontFamily: 'monospace',
              fontSize: '0.72rem',
              lineHeight: 1.38,
              color: '#e2e8f0',
              textShadow: '0 1px 3px #000',
            }}
          >
            <Box sx={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.78rem' }}>
              {study?.patient_name || study?.patient_name_dicom || 'UNMATCHED PATIENT'}
            </Box>
            <Box>
              ID: {study?.patient_id || study?.patient_id_dicom || '—'}
              {study?.age ? ` · ${study.age}Y` : ''}
              {study?.gender ? ` / ${study.gender[0]}` : ''}
            </Box>
            <Box sx={{ color: '#94a3b8' }}>
              Ord: {study?.order_id || 'Unlinked'} · Acc: {study?.accession_number || study?.order_accession || '—'}
            </Box>
          </Box>

          {/* Top-Right: Institution & Modality */}
          <Box
            sx={{
              position: 'absolute',
              top: 8,
              right: 20,
              textAlign: 'right',
              pointerEvents: 'none',
              fontFamily: 'monospace',
              fontSize: '0.72rem',
              lineHeight: 1.38,
              color: '#cbd5e1',
              textShadow: '0 1px 3px #000',
            }}
          >
            <Box sx={{ fontWeight: 700, color: '#38bdf8' }}>{hospitalName}</Box>
            <Box>
              {study?.manufacturer || 'Hitachi'} {study?.machine_model || 'CT'} ({study?.modality || 'CT'})
            </Box>
            <Box sx={{ color: '#94a3b8' }}>
              {study?.test_title_snapshot || study?.study_description || 'CT Study'}
            </Box>
            <Box sx={{ color: '#94a3b8' }}>
              {study?.study_date || formatDateTime(study?.created_at)}
            </Box>
          </Box>

          {/* Bottom-Left: Slice, Window/Level, Zoom, Live HU, Transform */}
          <Box
            sx={{
              position: 'absolute',
              bottom: 8,
              left: 10,
              pointerEvents: 'none',
              fontFamily: 'monospace',
              fontSize: '0.72rem',
              lineHeight: 1.38,
              color: '#facc15',
              textShadow: '0 1px 3px #000',
            }}
          >
            <Box sx={{ fontWeight: 700, color: '#38bdf8' }}>
              Im: {sliceIndex + 1} / {files.length}
              {currentFile?.series_description ? ` · ${currentFile.series_description}` : ''}
              {cinePlaying ? ' [CINE]' : ''}
              {syncSlices ? ' [SYNC]' : ''}
            </Box>
            {usingHuCanvas ? (
              <>
                <Box sx={{ color: '#34d399', fontWeight: 700 }}>
                  16-Bit HU{activePresetMeta ? ` · ${activePresetMeta.label}` : ''} · WW: {Math.round(effectiveWW)} / WL: {Math.round(effectiveWL)}
                  {vp.invert ? ' [INV]' : ''}
                </Box>
                {cursorHu && (
                  <Box sx={{ color: '#facc15', fontWeight: 700 }}>
                    Cursor: {cursorHu.hu >= 0 ? `+${cursorHu.hu}` : cursorHu.hu} HU (x:{cursorHu.x}, y:{cursorHu.y})
                  </Box>
                )}
              </>
            ) : (
              <Box>
                W/L: {Math.round(vp.contrast)}% / {Math.round(vp.brightness)}%
                {vp.invert ? ' [INV]' : ''}
                {huLoading ? ' · Loading 16-bit .dcm...' : ''}
                {!huLoading && huMode && huFallbackMsg ? ` · ${huFallbackMsg}` : ''}
              </Box>
            )}
            <Box sx={{ color: '#cbd5e1' }}>
              Zoom: {Math.round(vp.zoom * 100)}%
              {activeParsed?.sliceThickness ? ` · ST: ${activeParsed.sliceThickness}mm` : ''}
              {activeParsed?.sliceLocation !== null && activeParsed?.sliceLocation !== undefined ? ` · Loc: ${activeParsed.sliceLocation.toFixed(1)}` : ''}
              {activeParsed?.kvp ? ` · ${activeParsed.kvp}kVp` : ''}
              {vp.rotation ? ` · Rot: ${vp.rotation}°` : ''}
              {vp.flipH ? ' · FlipH' : ''}
              {vp.flipV ? ' · FlipV' : ''}
            </Box>
          </Box>

          {/* Bottom-Right: Calibration & Active Tool */}
          <Box
            sx={{
              position: 'absolute',
              bottom: 8,
              right: 20,
              textAlign: 'right',
              pointerEvents: 'none',
              fontFamily: 'monospace',
              fontSize: '0.7rem',
              lineHeight: 1.38,
              color: '#94a3b8',
              textShadow: '0 1px 3px #000',
            }}
          >
            <Box sx={{ color: fovCalibrated ? '#34d399' : '#cbd5e1' }}>
              FOV: {fovMm} mm{fovCalibrated ? ' [Calibrated]' : ''}
            </Box>
            <Box>Tool: {tool.toUpperCase()} · R-Drag: W/L</Box>
          </Box>

          {/* Axial Anatomical Orientation Markers (A / P / R / L) */}
          <Typography sx={{ position: 'absolute', top: 6, left: '50%', transform: 'translateX(-50%)', fontSize: '0.7rem', fontWeight: 700, fontFamily: 'monospace', color: '#64748b', pointerEvents: 'none' }}>
            A
          </Typography>
          <Typography sx={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)', fontSize: '0.7rem', fontWeight: 700, fontFamily: 'monospace', color: '#64748b', pointerEvents: 'none' }}>
            P
          </Typography>
          <Typography sx={{ position: 'absolute', left: 6, top: '50%', transform: 'translateY(-50%)', fontSize: '0.7rem', fontWeight: 700, fontFamily: 'monospace', color: '#64748b', pointerEvents: 'none' }}>
            {vp.flipH ? 'L' : 'R'}
          </Typography>
          <Typography sx={{ position: 'absolute', right: 18, top: '50%', transform: 'translateY(-50%)', fontSize: '0.7rem', fontWeight: 700, fontFamily: 'monospace', color: '#64748b', pointerEvents: 'none' }}>
            {vp.flipH ? 'R' : 'L'}
          </Typography>
        </>
      )}

      {/* RadiAnt Thin Right-Edge Interactive Slice Track */}
      {files.length > 1 && (
        <Box
          onMouseDown={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
            onJumpSlice(Math.round(ratio * (files.length - 1)));
          }}
          sx={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            width: 10,
            bgcolor: 'rgba(15, 23, 42, 0.75)',
            borderLeft: '1px solid #1e293b',
            cursor: 'pointer',
            zIndex: 15,
          }}
        >
          <Box
            sx={{
              position: 'absolute',
              left: 1,
              right: 1,
              top: `${(sliceIndex / Math.max(1, files.length - 1)) * 94}%`,
              height: '6%',
              minHeight: 14,
              bgcolor: isActive ? '#38bdf8' : '#64748b',
            }}
          />
        </Box>
      )}
    </Box>
  );
}
