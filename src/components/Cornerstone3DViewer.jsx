'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  IconButton,
  LinearProgress,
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
import CropSquareIcon from '@mui/icons-material/CropSquare';
import CallMadeIcon from '@mui/icons-material/CallMade';
import SearchIcon from '@mui/icons-material/Search';
import ContrastIcon from '@mui/icons-material/Contrast';
import RotateLeftIcon from '@mui/icons-material/RotateLeft';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import FlipIcon from '@mui/icons-material/Flip';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PauseIcon from '@mui/icons-material/Pause';
import ViewInArIcon from '@mui/icons-material/ViewInAr';
import GridViewIcon from '@mui/icons-material/GridView';
import LayersIcon from '@mui/icons-material/Layers';
import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomize';
import GpsFixedIcon from '@mui/icons-material/GpsFixed';
import ThreeDRotationIcon from '@mui/icons-material/ThreeDRotation';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import AutoFixOffIcon from '@mui/icons-material/AutoFixOff';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import ViewSidebarIcon from '@mui/icons-material/ViewSidebar';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import DownloadIcon from '@mui/icons-material/Download';
import FolderZipIcon from '@mui/icons-material/FolderZip';
import LaunchIcon from '@mui/icons-material/Launch';
import api, { getAuthFileUrl } from '@/services/api';
import { useBranding } from '@/context/BrandingContext';
import { formatBytes, formatDateTime } from '@/utils/format';
import {
  CS_3D_VR_PRESETS,
  CS_CT_WINDOW_PRESETS,
  ensureCornerstoneReady,
} from '@/lib/dicom/cornerstoneSetup';
import { downloadStudyAsClientZip } from '@/lib/dicom/clientZipDownloader';

const VIEW_MODES = [
  { id: 'stack', label: '2D Stack', icon: LayersIcon, desc: 'Fast GPU 16-bit CT slice viewer' },
  { id: 'mpr', label: 'MPR (3-Plane)', icon: GridViewIcon, desc: 'Axial + Sagittal + Coronal with Crosshairs & MIP' },
  { id: 'mpr3d', label: 'MPR + 3D', icon: DashboardCustomizeIcon, desc: '2×2 Quad: Axial, Coronal, Sagittal & 3D Volume' },
  { id: 'vr3d', label: '3D Volume', icon: ViewInArIcon, desc: 'Interactive 360° 3D CT Volume Rendering' },
];

const BLEND_MODES = [
  { id: 'COMPOSITE', label: 'Normal (Composite)' },
  { id: 'MAXIMUM_INTENSITY_BLEND', label: 'MIP (Max Intensity)' },
  { id: 'MINIMUM_INTENSITY_BLEND', label: 'MinIP (Min Intensity)' },
  { id: 'AVERAGE_INTENSITY_BLEND', label: 'AIP (Average)' },
];

function getFileUrl(file) {
  if (!file) return '';
  return file.signed_url || getAuthFileUrl(`/dicom/files/${file.id}`);
}

function getAbsoluteUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (typeof window !== 'undefined') return `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`;
  return url;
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
            px: label ? 0.95 : 0.65,
            py: 0.6,
            minWidth: 30,
            height: 30,
            gap: 0.45,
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
            <Typography
              component="span"
              sx={{ fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.01em', display: { xs: 'none', xl: 'inline' } }}
            >
              {label}
            </Typography>
          )}
        </IconButton>
      </span>
    </Tooltip>
  );
}

/**
 * Cornerstone3D / OHIF-Grade GPU CT PACS Workstation.
 * Supports 2D GPU 16-bit Stack, 3-Plane MPR (Axial/Sagittal/Coronal) with synchronized Crosshairs,
 * MIP / MinIP / Average Thick Slab, interactive 360° 3D Volume Rendering, and all RadiAnt CT windows (F2-F10).
 */
export default function Cornerstone3DViewer({
  studyDetail,
  headerLeft = null,
  headerRight = null,
  loading = false,
  compactMode = false,
  containerHeight = null,
  onSwitchClassic = null,
}) {
  const { branding } = useBranding();
  const containerRef = useRef(null);
  const instanceIdRef = useRef(`cs_${Math.random().toString(36).slice(2, 9)}`);
  const engineSeqRef = useRef(0);
  const activeEngineIdsRef = useRef({ engineId: '', stackTgId: '', mprTgId: '', vr3dTgId: '' });
  const zipAbortRef = useRef(null);

  // DOM refs for viewports
  const stackElRef = useRef(null);
  const axialElRef = useRef(null);
  const sagittalElRef = useRef(null);
  const coronalElRef = useRef(null);
  const vr3dElRef = useRef(null);

  // Cornerstone runtime refs
  const csRef = useRef(null);
  const engineRef = useRef(null);
  const activeVolumeIdRef = useRef(null);

  const study = studyDetail?.study || null;
  const allFiles = useMemo(() => studyDetail?.files || [], [studyDetail]);
  const archives = useMemo(() => studyDetail?.archives || [], [studyDetail]);

  const dcmFiles = useMemo(
    () => allFiles.filter((f) => !(f.mime_type || '').startsWith('image/') || /\.dcm$/i.test(f.original_name || f.file_name || '')),
    [allFiles]
  );

  // Map PNG thumbnails by SOP UID or basename so left sidebar shows crisp fast thumbnails
  const pngByKey = useMemo(() => {
    const bySop = new Map();
    const byBase = new Map();
    for (const f of allFiles) {
      if (!(f.mime_type || '').startsWith('image/')) continue;
      if (f.sop_instance_uid) bySop.set(f.sop_instance_uid, f);
      const base = (f.original_name || f.file_name || '').replace(/\.[^.]+$/, '').toLowerCase();
      if (base) byBase.set(base, f);
    }
    return { bySop, byBase };
  }, [allFiles]);

  // Group .dcm files into uniform CT Series (crucial for MPR & 3D volume reconstruction)
  const seriesList = useMemo(() => {
    const map = new Map();
    for (const f of dcmFiles) {
      const key = f.series_uid || (f.series_number != null ? `num_${f.series_number}` : 'default_series');
      if (!map.has(key)) {
        const sNum = f.series_number != null ? `S${f.series_number}` : `S${map.size + 1}`;
        const rawDesc = (f.series_description || '').trim();
        // Clean garbled Shift-JIS / non-printable Hitachi Japanese descriptions if present
        const cleanDesc = rawDesc && /^[\x20-\x7E]+$/.test(rawDesc) ? rawDesc : '';
        map.set(key, {
          key,
          seriesNumber: f.series_number ?? map.size + 1,
          label: cleanDesc ? `${sNum}: ${cleanDesc}` : `${sNum}: CT Series`,
          files: [],
        });
      }
      map.get(key).files.push(f);
    }
    const list = Array.from(map.values()).sort((a, b) => a.seriesNumber - b.seriesNumber);
    // Attach representative thumbnail URL for each series
    for (const ser of list) {
      const mid = ser.files[Math.floor(ser.files.length / 2)] || ser.files[0];
      const thumbFile =
        (mid?.sop_instance_uid && pngByKey.bySop.get(mid.sop_instance_uid)) ||
        pngByKey.byBase.get((mid?.original_name || mid?.file_name || '').replace(/\.[^.]+$/, '').toLowerCase()) ||
        null;
      ser.thumbUrl = thumbFile ? getFileUrl(thumbFile) : '';
    }
    return list;
  }, [dcmFiles, pngByKey]);

  // Pick best default series (prefer first multi-slice axial series over 1-slice scout/localizer)
  const defaultSeriesKey = useMemo(() => {
    if (seriesList.length === 0) return '';
    const multiSlice = seriesList.find((s) => s.files.length >= 10) || seriesList.find((s) => s.files.length >= 3);
    return (multiSlice || seriesList[0]).key;
  }, [seriesList]);

  const [selectedSeriesKey, setSelectedSeriesKey] = useState('');
  const [viewMode, setViewMode] = useState('stack'); // stack | mpr | mpr3d | vr3d
  const [activeTool, setActiveTool] = useState('wl'); // wl | scroll | zoom | pan | crosshairs | rotate3d | length | angle | cobb | bidir | ellipse | rect | probe | arrow | magnify | eraser
  const [activePresetId, setActivePresetId] = useState('default');
  const [vrPresetId, setVrPresetId] = useState('CT-Bone');
  const [blendMode, setBlendMode] = useState('COMPOSITE');
  const [slabThickness, setSlabThickness] = useState(0);
  const [wwVal, setWwVal] = useState(400);
  const [wlVal, setWlVal] = useState(40);
  const [invertOn, setInvertOn] = useState(false);

  const [currentSliceIdx, setCurrentSliceIdx] = useState(0);
  const [showSidebar, setShowSidebar] = useState(!compactMode);
  const [showOverlay, setShowOverlay] = useState(true);
  const [cinePlaying, setCinePlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Loading & error state
  const [engineReady, setEngineReady] = useState(false);
  const [viewportLoading, setViewportLoading] = useState(false);
  const [volumeProgress, setVolumeProgress] = useState(null); // { loaded, total }
  const [viewerError, setViewerError] = useState('');

  // Menus
  const [presetAnchor, setPresetAnchor] = useState(null);
  const [vrPresetAnchor, setVrPresetAnchor] = useState(null);
  const [blendAnchor, setBlendAnchor] = useState(null);
  const [zipMenuAnchor, setZipMenuAnchor] = useState(null);

  // RadiAnt Launch & Streaming ZIP state
  const [launchingRadiant, setLaunchingRadiant] = useState(false);
  const [radiantNotice, setRadiantNotice] = useState('');
  const [radiantProtocolUrl, setRadiantProtocolUrl] = useState('');
  const [preparingZip, setPreparingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState(null); // { completed, total, bytes, totalBytes, label }
  const [zipError, setZipError] = useState('');

  // Reset per-study transient UI state when study changes
  useEffect(() => {
    setSelectedSeriesKey('');
    setViewMode('stack');
    setActivePresetId('default');
    setCurrentSliceIdx(0);
    setInvertOn(false);
    setBlendMode('COMPOSITE');
    setSlabThickness(0);
    setCinePlaying(false);
    setViewerError('');
    setZipError('');
    setRadiantNotice('');
    setRadiantProtocolUrl('');
  }, [study?.id]);

  // Synchronously resolve effective series key so switching studies never triggers a stale-series double-init race
  const effectiveSeriesKey = useMemo(() => {
    if (selectedSeriesKey && seriesList.some((s) => s.key === selectedSeriesKey)) {
      return selectedSeriesKey;
    }
    return defaultSeriesKey;
  }, [selectedSeriesKey, seriesList, defaultSeriesKey]);

  const activeSeries = useMemo(
    () => seriesList.find((s) => s.key === effectiveSeriesKey) || seriesList[0] || null,
    [seriesList, effectiveSeriesKey]
  );

  const seriesFiles = useMemo(() => activeSeries?.files || [], [activeSeries]);
  const seriesImageIds = useMemo(
    () => seriesFiles.map((f) => `wadouri:${getAbsoluteUrl(getFileUrl(f))}`),
    [seriesFiles]
  );

  const activeFile = seriesFiles[Math.min(currentSliceIdx, Math.max(0, seriesFiles.length - 1))] || null;
  const activePresetObj = CS_CT_WINDOW_PRESETS.find((p) => p.id === activePresetId) || CS_CT_WINDOW_PRESETS[0];

  // Initialize Cornerstone3D singleton once
  useEffect(() => {
    let mounted = true;
    ensureCornerstoneReady()
      .then((mods) => {
        if (!mounted) return;
        csRef.current = mods;
        setEngineReady(true);
      })
      .catch((err) => {
        if (!mounted) return;
        console.error('[Cornerstone3D] Init error:', err);
        setViewerError(`WebGL2 / Cornerstone3D initialization failed: ${err?.message || 'Unsupported browser'}`);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Helper: map UI tool key -> Cornerstone toolName
  const getCornerstoneToolName = useCallback((toolKey, tools) => {
    const map = {
      wl: tools.WindowLevelTool.toolName,
      scroll: tools.StackScrollTool.toolName,
      zoom: tools.ZoomTool.toolName,
      pan: tools.PanTool.toolName,
      magnify: tools.MagnifyTool.toolName,
      crosshairs: tools.CrosshairsTool.toolName,
      rotate3d: tools.TrackballRotateTool.toolName,
      length: tools.LengthTool.toolName,
      angle: tools.AngleTool.toolName,
      cobb: tools.CobbAngleTool.toolName,
      bidir: tools.BidirectionalTool.toolName,
      ellipse: tools.EllipticalROITool.toolName,
      rect: tools.RectangleROITool.toolName,
      probe: tools.ProbeTool.toolName,
      arrow: tools.ArrowAnnotateTool.toolName,
      eraser: tools.EraserTool.toolName,
    };
    return map[toolKey] || tools.WindowLevelTool.toolName;
  }, []);

  // Apply selected primary tool to active Cornerstone toolGroups
  const syncActiveToolToGroups = useCallback(
    (toolKey) => {
      const mods = csRef.current;
      if (!mods) return;
      const { tools } = mods;
      const { ToolGroupManager, Enums: ToolEnums } = tools;
      const primaryBtn = ToolEnums.MouseBindings.Primary;
      const { stackTgId, mprTgId } = activeEngineIdsRef.current;
      const tgIds = [stackTgId, mprTgId].filter(Boolean);
      const allPrimaryCandidates = [
        tools.WindowLevelTool.toolName,
        tools.StackScrollTool.toolName,
        tools.ZoomTool.toolName,
        tools.PanTool.toolName,
        tools.MagnifyTool.toolName,
        tools.CrosshairsTool.toolName,
        tools.LengthTool.toolName,
        tools.AngleTool.toolName,
        tools.CobbAngleTool.toolName,
        tools.BidirectionalTool.toolName,
        tools.EllipticalROITool.toolName,
        tools.RectangleROITool.toolName,
        tools.ProbeTool.toolName,
        tools.ArrowAnnotateTool.toolName,
        tools.EraserTool.toolName,
      ];

      for (const tgId of tgIds) {
        const tg = ToolGroupManager.getToolGroup(tgId);
        if (!tg) continue;
        const isMpr = tgId.endsWith('_mpr');
        let targetToolName = getCornerstoneToolName(toolKey, tools);
        if (!isMpr && (toolKey === 'crosshairs' || toolKey === 'rotate3d')) {
          targetToolName = tools.WindowLevelTool.toolName;
        }
        if (isMpr && toolKey === 'rotate3d') {
          targetToolName = tools.CrosshairsTool.toolName;
        }

        for (const name of allPrimaryCandidates) {
          if (!tg.hasTool(name)) continue;
          if (name === targetToolName) continue;
          // Keep annotations visible/passive, keep Crosshairs passive in MPR so reference lines remain visible
          if (
            [
              tools.LengthTool.toolName,
              tools.AngleTool.toolName,
              tools.CobbAngleTool.toolName,
              tools.BidirectionalTool.toolName,
              tools.EllipticalROITool.toolName,
              tools.RectangleROITool.toolName,
              tools.ProbeTool.toolName,
              tools.ArrowAnnotateTool.toolName,
              tools.CrosshairsTool.toolName,
            ].includes(name)
          ) {
            tg.setToolPassive(name);
          } else if (
            name !== tools.WindowLevelTool.toolName &&
            name !== tools.PanTool.toolName &&
            name !== tools.StackScrollTool.toolName
          ) {
            tg.setToolDisabled(name);
          } else {
            // Re-bind secondary / auxiliary / wheel helpers cleanly
            tg.setToolPassive(name);
          }
        }

        // Always keep RadiAnt-style Right-click W/L, Middle-click Pan, and Mouse Wheel Scroll active!
        if (tg.hasTool(tools.WindowLevelTool.toolName)) {
          tg.setToolActive(tools.WindowLevelTool.toolName, {
            bindings: [
              ...(targetToolName === tools.WindowLevelTool.toolName ? [{ mouseButton: primaryBtn }] : []),
              { mouseButton: ToolEnums.MouseBindings.Secondary },
            ],
          });
        }
        if (tg.hasTool(tools.PanTool.toolName)) {
          tg.setToolActive(tools.PanTool.toolName, {
            bindings: [
              ...(targetToolName === tools.PanTool.toolName ? [{ mouseButton: primaryBtn }] : []),
              { mouseButton: ToolEnums.MouseBindings.Auxiliary },
            ],
          });
        }
        if (tg.hasTool(tools.StackScrollTool.toolName)) {
          tg.setToolActive(tools.StackScrollTool.toolName, {
            bindings: [
              ...(targetToolName === tools.StackScrollTool.toolName ? [{ mouseButton: primaryBtn }] : []),
              { mouseButton: ToolEnums.MouseBindings.Wheel },
            ],
          });
        }

        if (
          tg.hasTool(targetToolName) &&
          targetToolName !== tools.WindowLevelTool.toolName &&
          targetToolName !== tools.PanTool.toolName &&
          targetToolName !== tools.StackScrollTool.toolName
        ) {
          tg.setToolActive(targetToolName, {
            bindings: [{ mouseButton: primaryBtn }],
          });
        }
      }
    },
    [getCornerstoneToolName]
  );

  // Apply CT Window / Level (WW / WL) across active 2D/MPR viewports
  const applyWindowPreset = useCallback((preset) => {
    const mods = csRef.current;
    const engine = engineRef.current;
    setActivePresetId(preset.id);
    if (preset.ww !== null && preset.wl !== null) {
      setWwVal(preset.ww);
      setWlVal(preset.wl);
    }
    if (!mods || !engine) return;
    const { core } = mods;
    const viewports = engine.getViewports();
    for (const vp of viewports) {
      if (vp.type === core.Enums.ViewportType.VOLUME_3D) continue;
      try {
        if (preset.id === 'default' || preset.ww === null) {
          vp.resetProperties();
          const props = vp.getProperties?.();
          if (props?.voiRange) {
            const { windowWidth, windowCenter } = core.utilities.windowLevel.toWindowLevel(
              props.voiRange.lower,
              props.voiRange.upper
            );
            if (Number.isFinite(windowWidth) && Number.isFinite(windowCenter)) {
              setWwVal(Math.round(windowWidth));
              setWlVal(Math.round(windowCenter));
            }
          }
        } else {
          const voiRange = core.utilities.windowLevel.toLowHighRange(preset.ww, preset.wl);
          vp.setProperties({ voiRange });
        }
        vp.render();
      } catch {
        // Viewport may not have loaded first frame yet
      }
    }
  }, []);

  const applyCustomWWWL = useCallback((nextWW, nextWL) => {
    const safeWW = Math.max(10, Math.min(4000, Math.round(nextWW)));
    const safeWL = Math.max(-1024, Math.min(2000, Math.round(nextWL)));
    setWwVal(safeWW);
    setWlVal(safeWL);
    setActivePresetId('custom');
    const mods = csRef.current;
    const engine = engineRef.current;
    if (!mods || !engine) return;
    const { core } = mods;
    const voiRange = core.utilities.windowLevel.toLowHighRange(safeWW, safeWL);
    for (const vp of engine.getViewports()) {
      if (vp.type === core.Enums.ViewportType.VOLUME_3D) continue;
      try {
        vp.setProperties({ voiRange });
        vp.render();
      } catch {
        // ignore
      }
    }
  }, []);

  const apply3DPreset = useCallback((presetName) => {
    setVrPresetId(presetName);
    const mods = csRef.current;
    const engine = engineRef.current;
    if (!mods || !engine) return;
    const { core } = mods;
    for (const vp of engine.getViewports()) {
      if (vp.type === core.Enums.ViewportType.VOLUME_3D) {
        try {
          vp.setProperties({ preset: presetName });
          vp.render();
        } catch {
          // ignore
        }
      }
    }
  }, []);

  const applyBlendAndSlab = useCallback((nextBlend, nextSlab) => {
    setBlendMode(nextBlend);
    setSlabThickness(nextSlab);
    const mods = csRef.current;
    const engine = engineRef.current;
    if (!mods || !engine) return;
    const { core } = mods;
    const blendEnum = core.Enums.BlendModes[nextBlend] ?? core.Enums.BlendModes.COMPOSITE;
    for (const vp of engine.getViewports()) {
      if (vp.type !== core.Enums.ViewportType.ORTHOGRAPHIC) continue;
      try {
        if (nextBlend === 'COMPOSITE' && nextSlab <= 0) {
          vp.setBlendMode(core.Enums.BlendModes.COMPOSITE);
          vp.setSlabThickness(0.1);
        } else {
          vp.setBlendMode(blendEnum);
          vp.setSlabThickness(Math.max(1, nextSlab || 5));
        }
        vp.render();
      } catch {
        // ignore
      }
    }
  }, []);

  // Main Cornerstone3D Rendering Engine & Viewport Lifecycle Effect
  useEffect(() => {
    if (!engineReady || !csRef.current || !study || study.storage_status === 'Purged' || seriesImageIds.length === 0) {
      return undefined;
    }

    const isVolumeMode = viewMode === 'mpr' || viewMode === 'mpr3d' || viewMode === 'vr3d';
    if (isVolumeMode && seriesImageIds.length < 3) {
      setViewerError('MPR and 3D Volume Rendering require a CT series with at least 3 axial slices. Please select an axial CT series on the left.');
      return undefined;
    }

    let cancelled = false;
    const { core, tools } = csRef.current;
    const { RenderingEngine, Enums, volumeLoader, setVolumesForViewports, cache, EVENTS } = core;
    const { ToolGroupManager, Enums: ToolEnums } = tools;

    const baseId = instanceIdRef.current;
    const seq = ++engineSeqRef.current;
    const engineId = `${baseId}_engine_${seq}`;
    const stackTgId = `${baseId}_stack_${seq}`;
    const mprTgId = `${baseId}_mpr_${seq}`;
    const vr3dTgId = `${baseId}_vr3d_${seq}`;
    activeEngineIdsRef.current = { engineId, stackTgId, mprTgId, vr3dTgId };

    const cleanupEngine = () => {
      try {
        ToolGroupManager.destroyToolGroup(stackTgId);
      } catch {
        // ignore
      }
      try {
        ToolGroupManager.destroyToolGroup(mprTgId);
      } catch {
        // ignore
      }
      try {
        ToolGroupManager.destroyToolGroup(vr3dTgId);
      } catch {
        // ignore
      }
      if (engineRef.current && engineRef.current.id === engineId) {
        try {
          engineRef.current.destroy();
        } catch {
          // ignore
        }
        engineRef.current = null;
      }
    };

    if (engineRef.current) {
      try {
        engineRef.current.destroy();
      } catch {
        // ignore
      }
      engineRef.current = null;
    }
    setViewerError('');
    setViewportLoading(true);
    setVolumeProgress(null);

    const resizeObserver = new ResizeObserver(() => {
      if (engineRef.current && !cancelled) {
        try {
          engineRef.current.resize(true, false);
        } catch {
          // ignore
        }
      }
    });

    const onVoiModified = (evt) => {
      const range = evt?.detail?.range;
      if (!range) return;
      try {
        const { windowWidth, windowCenter } = core.utilities.windowLevel.toWindowLevel(range.lower, range.upper);
        if (Number.isFinite(windowWidth) && Number.isFinite(windowCenter)) {
          setWwVal(Math.round(windowWidth));
          setWlVal(Math.round(windowCenter));
        }
      } catch {
        // ignore
      }
    };

    const onStackNewImage = (evt) => {
      const idx = evt?.detail?.imageIdIndex;
      if (typeof idx === 'number') setCurrentSliceIdx(idx);
    };

    (async () => {
      try {
        // Wait one animation frame so conditional viewport DOM containers are mounted & sized
        await new Promise((r) => requestAnimationFrame(r));
        if (cancelled) return;

        const engine = new RenderingEngine(engineId);
        engineRef.current = engine;

        if (viewMode === 'stack') {
          const el = stackElRef.current;
          if (!el) return;
          resizeObserver.observe(el);
          el.addEventListener(EVENTS.VOI_MODIFIED, onVoiModified);
          el.addEventListener(EVENTS.STACK_NEW_IMAGE, onStackNewImage);

          const vpId = `${baseId}_vp_stack`;
          engine.enableElement({
            viewportId: vpId,
            type: Enums.ViewportType.STACK,
            element: el,
            defaultOptions: { background: [0, 0, 0] },
          });

          const tg = ToolGroupManager.createToolGroup(stackTgId);
          const stackTools = [
            tools.WindowLevelTool,
            tools.StackScrollTool,
            tools.ZoomTool,
            tools.PanTool,
            tools.MagnifyTool,
            tools.LengthTool,
            tools.AngleTool,
            tools.CobbAngleTool,
            tools.BidirectionalTool,
            tools.EllipticalROITool,
            tools.RectangleROITool,
            tools.ProbeTool,
            tools.ArrowAnnotateTool,
            tools.EraserTool,
          ].filter(Boolean);

          for (const T of stackTools) {
            tg.addTool(T.toolName);
          }
          tg.addViewport(vpId, engineId);
          syncActiveToolToGroups(activeTool);

          const viewport = engine.getViewport(vpId);
          const startIdx = Math.min(currentSliceIdx, Math.max(0, seriesImageIds.length - 1));
          await viewport.setStack(seriesImageIds, startIdx);
          if (cancelled) return;

          // Apply selected window preset (or read native DICOM window)
          const preset = CS_CT_WINDOW_PRESETS.find((p) => p.id === activePresetId);
          if (preset && preset.ww !== null && preset.wl !== null) {
            viewport.setProperties({
              voiRange: core.utilities.windowLevel.toLowHighRange(preset.ww, preset.wl),
              invert: invertOn,
            });
          } else {
            const props = viewport.getProperties?.();
            if (props?.voiRange) {
              const { windowWidth, windowCenter } = core.utilities.windowLevel.toWindowLevel(
                props.voiRange.lower,
                props.voiRange.upper
              );
              if (Number.isFinite(windowWidth) && Number.isFinite(windowCenter)) {
                setWwVal(Math.round(windowWidth));
                setWlVal(Math.round(windowCenter));
              }
            }
          }
          viewport.render();
          setViewportLoading(false);
          return;
        }

        // Volume Modes: mpr | mpr3d | vr3d
        const viewportInputs = [];
        const mprIds = [];
        const vr3dIds = [];

        if (viewMode === 'mpr' || viewMode === 'mpr3d') {
          if (axialElRef.current) {
            const id = `${baseId}_vp_axial`;
            resizeObserver.observe(axialElRef.current);
            axialElRef.current.addEventListener(EVENTS.VOI_MODIFIED, onVoiModified);
            viewportInputs.push({
              viewportId: id,
              type: Enums.ViewportType.ORTHOGRAPHIC,
              element: axialElRef.current,
              defaultOptions: { orientation: Enums.OrientationAxis.AXIAL, background: [0, 0, 0] },
            });
            mprIds.push(id);
          }
          if (coronalElRef.current) {
            const id = `${baseId}_vp_coronal`;
            resizeObserver.observe(coronalElRef.current);
            viewportInputs.push({
              viewportId: id,
              type: Enums.ViewportType.ORTHOGRAPHIC,
              element: coronalElRef.current,
              defaultOptions: { orientation: Enums.OrientationAxis.CORONAL, background: [0, 0, 0] },
            });
            mprIds.push(id);
          }
          if (sagittalElRef.current) {
            const id = `${baseId}_vp_sagittal`;
            resizeObserver.observe(sagittalElRef.current);
            viewportInputs.push({
              viewportId: id,
              type: Enums.ViewportType.ORTHOGRAPHIC,
              element: sagittalElRef.current,
              defaultOptions: { orientation: Enums.OrientationAxis.SAGITTAL, background: [0, 0, 0] },
            });
            mprIds.push(id);
          }
        }

        if ((viewMode === 'mpr3d' || viewMode === 'vr3d') && vr3dElRef.current) {
          const id = `${baseId}_vp_3d`;
          resizeObserver.observe(vr3dElRef.current);
          viewportInputs.push({
            viewportId: id,
            type: Enums.ViewportType.VOLUME_3D,
            element: vr3dElRef.current,
            defaultOptions: { orientation: Enums.OrientationAxis.CORONAL, background: [0.02, 0.04, 0.08] },
          });
          vr3dIds.push(id);
        }

        if (viewportInputs.length === 0) return;
        engine.setViewports(viewportInputs);

        // Configure MPR ToolGroup (with synchronized Crosshairs)
        if (mprIds.length > 0) {
          const mprTg = ToolGroupManager.createToolGroup(mprTgId);
          const colorMap = {
            [`${baseId}_vp_axial`]: 'rgb(56, 189, 248)',
            [`${baseId}_vp_coronal`]: 'rgb(52, 211, 153)',
            [`${baseId}_vp_sagittal`]: 'rgb(250, 204, 21)',
          };
          const mprTools = [
            tools.WindowLevelTool,
            tools.StackScrollTool,
            tools.ZoomTool,
            tools.PanTool,
            tools.LengthTool,
            tools.AngleTool,
            tools.CobbAngleTool,
            tools.BidirectionalTool,
            tools.EllipticalROITool,
            tools.RectangleROITool,
            tools.ProbeTool,
            tools.ArrowAnnotateTool,
            tools.EraserTool,
          ].filter(Boolean);

          for (const T of mprTools) mprTg.addTool(T.toolName);
          if (tools.CrosshairsTool) {
            mprTg.addTool(tools.CrosshairsTool.toolName, {
              getReferenceLineColor: (vpId) => colorMap[vpId] || 'rgb(56, 189, 248)',
              getReferenceLineControllable: () => true,
              getReferenceLineDraggableRotatable: () => true,
              getReferenceLineSlabThicknessControlsOn: () => true,
            });
          }
          for (const id of mprIds) mprTg.addViewport(id, engineId);
          syncActiveToolToGroups(activeTool);
        }

        // Configure 3D Volume ToolGroup (Trackball 360° Rotate + Zoom + Pan)
        if (vr3dIds.length > 0) {
          const vrTg = ToolGroupManager.createToolGroup(vr3dTgId);
          vrTg.addTool(tools.TrackballRotateTool.toolName);
          vrTg.addTool(tools.ZoomTool.toolName);
          vrTg.addTool(tools.PanTool.toolName);
          vrTg.setToolActive(tools.TrackballRotateTool.toolName, {
            bindings: [{ mouseButton: ToolEnums.MouseBindings.Primary }],
          });
          vrTg.setToolActive(tools.ZoomTool.toolName, {
            bindings: [
              { mouseButton: ToolEnums.MouseBindings.Secondary },
              { mouseButton: ToolEnums.MouseBindings.Wheel },
            ],
          });
          vrTg.setToolActive(tools.PanTool.toolName, {
            bindings: [{ mouseButton: ToolEnums.MouseBindings.Auxiliary }],
          });
          for (const id of vr3dIds) vrTg.addViewport(id, engineId);
        }

        // Build or reuse cached Cornerstone3D Streaming Volume for this CT series
        const volumeId = `cornerstoneStreamingImageVolume:study_${study.id}_ser_${activeSeries?.key || '0'}`;
        activeVolumeIdRef.current = volumeId;

        let volume = cache.getVolume(volumeId);
        if (!volume) {
          setVolumeProgress({ loaded: 0, total: seriesImageIds.length });
          volume = await volumeLoader.createAndCacheVolume(volumeId, {
            imageIds: seriesImageIds,
          });
          if (cancelled) return;
        }

        // Start progressive streaming of slices into GPU volume
        let loadedFrames = 0;
        if (!volume.loadStatus?.loaded) {
          volume.load((evt) => {
            if (cancelled) return;
            loadedFrames += 1;
            const total = evt?.total || seriesImageIds.length;
            const loaded = Math.min(total, evt?.framesLoaded ?? loadedFrames);
            setVolumeProgress({ loaded, total });
            if (loaded >= total) {
              setVolumeProgress(null);
            }
          });
        }

        const allIds = [...mprIds, ...vr3dIds];
        await setVolumesForViewports(engine, [{ volumeId }], allIds);
        if (cancelled) return;

        // Apply active CT Window preset to MPR viewports
        const preset = CS_CT_WINDOW_PRESETS.find((p) => p.id === activePresetId);
        for (const id of mprIds) {
          const vp = engine.getViewport(id);
          if (!vp) continue;
          if (preset && preset.ww !== null && preset.wl !== null) {
            vp.setProperties({
              voiRange: core.utilities.windowLevel.toLowHighRange(preset.ww, preset.wl),
              invert: invertOn,
            });
          }
          if (blendMode !== 'COMPOSITE' || slabThickness > 0) {
            const blendEnum = Enums.BlendModes[blendMode] ?? Enums.BlendModes.COMPOSITE;
            vp.setBlendMode(blendEnum);
            vp.setSlabThickness(Math.max(1, slabThickness || 5));
          }
        }

        // Apply selected 3D Volume Rendering transfer preset (CT-Bone, CT-AAA, etc.)
        for (const id of vr3dIds) {
          const vp3d = engine.getViewport(id);
          if (!vp3d) continue;
          try {
            vp3d.setProperties({ preset: vrPresetId });
          } catch {
            // fallback
          }
        }

        engine.renderViewports(allIds);
        setViewportLoading(false);
      } catch (err) {
        if (cancelled) return;
        console.error('[Cornerstone3D] Viewport load error:', err);
        setViewerError(
          err?.message ||
            'Unable to build 3D/MPR volume for this series. Try selecting a uniform axial CT series on the left or switching to 2D Stack.'
        );
        setViewportLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      if (stackElRef.current) {
        stackElRef.current.removeEventListener(EVENTS.VOI_MODIFIED, onVoiModified);
        stackElRef.current.removeEventListener(EVENTS.STACK_NEW_IMAGE, onStackNewImage);
      }
      if (axialElRef.current) {
        axialElRef.current.removeEventListener(EVENTS.VOI_MODIFIED, onVoiModified);
      }
      cleanupEngine();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineReady, study?.id, study?.storage_status, effectiveSeriesKey, viewMode, seriesImageIds]);

  // Sync active tool changes cleanly without rebuilding viewports
  useEffect(() => {
    syncActiveToolToGroups(activeTool);
  }, [activeTool, syncActiveToolToGroups]);

  // Jump slice helper for 2D Stack slider / Prev / Next / Cine
  const jumpStackSlice = useCallback(
    (targetIdx) => {
      if (viewMode !== 'stack' || seriesImageIds.length === 0) return;
      const clamped = Math.max(0, Math.min(seriesImageIds.length - 1, targetIdx));
      setCurrentSliceIdx(clamped);
      const engine = engineRef.current;
      if (!engine) return;
      const vp = engine.getViewport(`${instanceIdRef.current}_vp_stack`);
      if (vp && typeof vp.setImageIdIndex === 'function') {
        vp.setImageIdIndex(clamped);
      }
    },
    [seriesImageIds.length, viewMode]
  );

  // Cine playback loop for 2D Stack
  useEffect(() => {
    if (!cinePlaying || viewMode !== 'stack' || seriesImageIds.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setCurrentSliceIdx((prev) => {
        const next = (prev + 1) % seriesImageIds.length;
        const engine = engineRef.current;
        const vp = engine?.getViewport(`${instanceIdRef.current}_vp_stack`);
        if (vp && typeof vp.setImageIdIndex === 'function') {
          vp.setImageIdIndex(next);
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [cinePlaying, seriesImageIds.length, viewMode]);

  // Transforms: Invert, Rotate, Flip, Reset, Clear Annotations
  const toggleInvert = useCallback(() => {
    setInvertOn((prev) => {
      const next = !prev;
      const engine = engineRef.current;
      const mods = csRef.current;
      if (engine && mods) {
        for (const vp of engine.getViewports()) {
          if (vp.type === mods.core.Enums.ViewportType.VOLUME_3D) continue;
          try {
            vp.setProperties({ invert: next });
            vp.render();
          } catch {
            // ignore
          }
        }
      }
      return next;
    });
  }, []);

  const rotateViewports = useCallback((deltaDeg) => {
    const engine = engineRef.current;
    const mods = csRef.current;
    if (!engine || !mods) return;
    for (const vp of engine.getViewports()) {
      if (vp.type === mods.core.Enums.ViewportType.VOLUME_3D) continue;
      try {
        const cur = vp.getProperties?.()?.rotation || 0;
        vp.setProperties({ rotation: (cur + deltaDeg + 360) % 360 });
        vp.render();
      } catch {
        // ignore
      }
    }
  }, []);

  const flipViewports = useCallback((axis) => {
    const engine = engineRef.current;
    const mods = csRef.current;
    if (!engine || !mods) return;
    for (const vp of engine.getViewports()) {
      if (vp.type === mods.core.Enums.ViewportType.VOLUME_3D) continue;
      try {
        const cam = vp.getCamera();
        vp.setCamera({
          ...cam,
          flipHorizontal: axis === 'H' ? !cam.flipHorizontal : cam.flipHorizontal,
          flipVertical: axis === 'V' ? !cam.flipVertical : cam.flipVertical,
        });
        vp.render();
      } catch {
        // ignore
      }
    }
  }, []);

  const resetAllViewports = useCallback(() => {
    setActivePresetId('default');
    setInvertOn(false);
    setBlendMode('COMPOSITE');
    setSlabThickness(0);
    const engine = engineRef.current;
    const mods = csRef.current;
    if (!engine || !mods) return;
    for (const vp of engine.getViewports()) {
      try {
        vp.resetCamera();
        if (vp.type === mods.core.Enums.ViewportType.VOLUME_3D) {
          vp.setProperties({ preset: vrPresetId });
        } else {
          vp.resetProperties();
          if (vp.type === mods.core.Enums.ViewportType.ORTHOGRAPHIC) {
            vp.setBlendMode(mods.core.Enums.BlendModes.COMPOSITE);
            vp.setSlabThickness(0.1);
          }
        }
        vp.render();
      } catch {
        // ignore
      }
    }
  }, [vrPresetId]);

  const clearAllAnnotations = useCallback(() => {
    const mods = csRef.current;
    const engine = engineRef.current;
    if (!mods) return;
    try {
      mods.tools.annotation.state.removeAllAnnotations();
      if (engine) engine.render();
    } catch {
      // ignore
    }
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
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
      // ignore
    }
  };

  // Keyboard shortcuts (RadiAnt F2-F10 presets + clinical tools)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;

      if (e.key.startsWith('F') && (e.key.length === 2 || e.key === 'F10')) {
        const preset = CS_CT_WINDOW_PRESETS.find((p) => p.key === e.key);
        if (preset) {
          e.preventDefault();
          applyWindowPreset(preset);
          return;
        }
      }

      if (viewMode === 'stack') {
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          jumpStackSlice(currentSliceIdx - 1);
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          e.preventDefault();
          jumpStackSlice(currentSliceIdx + 1);
          return;
        }
        if (e.key === ' ') {
          e.preventDefault();
          setCinePlaying((p) => !p);
          return;
        }
      }

      const lower = e.key.toLowerCase();
      if (lower === 'w') setActiveTool('wl');
      else if (lower === 'b') setActiveTool('scroll');
      else if (lower === 'z') setActiveTool('zoom');
      else if (lower === 'p') setActiveTool('pan');
      else if (lower === 'c' && (viewMode === 'mpr' || viewMode === 'mpr3d')) setActiveTool('crosshairs');
      else if (lower === 'l') setActiveTool('length');
      else if (lower === 'a') setActiveTool('angle');
      else if (lower === 'e') setActiveTool('ellipse');
      else if (lower === 't') setActiveTool('arrow');
      else if (lower === 'm') setActiveTool('magnify');
      else if (lower === 'i') toggleInvert();
      else if (lower === 'o') setShowOverlay((s) => !s);
      else if (lower === 'r') resetAllViewports();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyWindowPreset, currentSliceIdx, jumpStackSlice, resetAllViewports, toggleInvert, viewMode]);

  // 1-Click Open in RadiAnt Desktop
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

  // Streaming Client-Side Direct ZIP Downloader (6x parallel direct from Hostinger — zero server timeout, works for 1GB+ studies!)
  const handleDownloadStreamingZip = async (scope = 'full') => {
    setZipMenuAnchor(null);
    if (!study?.id || study.storage_status === 'Purged' || preparingZip) return;
    setZipError('');

    const sourceFiles = scope === 'series' && seriesFiles.length > 0 ? seriesFiles : dcmFiles.length > 0 ? dcmFiles : allFiles;
    if (sourceFiles.length === 0) {
      setZipError('No DICOM slices available to download.');
      return;
    }

    const safePatient = String(study.patient_name || study.patient_name_dicom || `Study_${study.id}`)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 42) || 'CT_STUDY';
    const suffix = scope === 'series' && activeSeries ? `_S${activeSeries.seriesNumber}` : '_ALL_DCM';
    const zipFileName = `${safePatient}${suffix}.zip`;

    const seenNames = new Map();
    const items = sourceFiles.map((f, idx) => {
      const serPrefix = f.series_number != null ? `S${String(f.series_number).padStart(2, '0')}_` : '';
      const rawBase = (f.original_name || `slice_${String(idx + 1).padStart(4, '0')}.dcm`).replace(/[^a-zA-Z0-9._-]/g, '_');
      const withExt = /\.dcm$/i.test(rawBase) || (f.mime_type || '').startsWith('image/') ? rawBase : `${rawBase}.dcm`;
      const base = `${serPrefix}${String(idx + 1).padStart(4, '0')}_${withExt}`;
      const count = seenNames.get(base) || 0;
      seenNames.set(base, count + 1);
      const uniqueName = count > 0 ? base.replace(/(\.[^.]+)?$/, `_${count}$1`) : base;
      return {
        name: uniqueName,
        size: Number(f.file_size || 0),
        url: getAbsoluteUrl(getFileUrl(f)),
      };
    });

    const controller = new AbortController();
    zipAbortRef.current = controller;
    setPreparingZip(true);
    setZipProgress({
      completed: 0,
      total: items.length,
      bytes: 0,
      totalBytes: items.reduce((s, it) => s + it.size, 0),
      label: zipFileName,
    });

    try {
      const res = await downloadStudyAsClientZip({
        zipFileName,
        items,
        concurrency: 6,
        signal: controller.signal,
        onProgress: (p) => setZipProgress({ ...p, label: zipFileName }),
      });
      if (!res?.cancelled && res?.failed > 0) {
        setZipError(`Downloaded ${res.completed} of ${items.length} slices (${res.failed} slice(s) could not be fetched).`);
      }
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

  const renderViewportHud = (paneTitle, accentColor = '#38bdf8', showSliceInfo = false) =>
    showOverlay ? (
      <>
        <Box
          sx={{
            position: 'absolute',
            top: 8,
            left: 10,
            pointerEvents: 'none',
            fontFamily: 'monospace',
            fontSize: '0.7rem',
            lineHeight: 1.35,
            color: '#e2e8f0',
            textShadow: '0 1px 3px #000',
            zIndex: 5,
          }}
        >
          <Box sx={{ fontWeight: 800, color: accentColor, letterSpacing: '0.04em' }}>{paneTitle}</Box>
          <Box sx={{ fontWeight: 700, color: '#f8fafc' }}>
            {study?.patient_name || study?.patient_name_dicom || 'UNMATCHED PATIENT'}
          </Box>
          <Box sx={{ color: '#cbd5e1' }}>
            ID: {study?.patient_id || study?.patient_id_dicom || '—'}
            {study?.age ? ` · ${study.age}Y` : ''}
            {study?.gender ? ` / ${study.gender[0]}` : ''}
          </Box>
        </Box>

        <Box
          sx={{
            position: 'absolute',
            top: 8,
            right: 10,
            textAlign: 'right',
            pointerEvents: 'none',
            fontFamily: 'monospace',
            fontSize: '0.68rem',
            lineHeight: 1.35,
            color: '#cbd5e1',
            textShadow: '0 1px 3px #000',
            zIndex: 5,
          }}
        >
          <Box sx={{ fontWeight: 700, color: '#38bdf8' }}>
            {branding.hospital_name || 'Rahat CT Scan & Imaging Services'}
          </Box>
          <Box>{study?.test_title_snapshot || study?.study_description || 'CT Study'}</Box>
          <Box sx={{ color: '#94a3b8' }}>{study?.study_date || formatDateTime(study?.created_at)}</Box>
        </Box>

        <Box
          sx={{
            position: 'absolute',
            bottom: 8,
            left: 10,
            pointerEvents: 'none',
            fontFamily: 'monospace',
            fontSize: '0.7rem',
            lineHeight: 1.35,
            color: '#34d399',
            textShadow: '0 1px 3px #000',
            zIndex: 5,
          }}
        >
          {showSliceInfo && (
            <Box sx={{ fontWeight: 700, color: '#38bdf8' }}>
              Im: {currentSliceIdx + 1} / {seriesImageIds.length}
              {cinePlaying ? ' [CINE]' : ''}
            </Box>
          )}
          {paneTitle.includes('3D') ? (
            <Box sx={{ fontWeight: 700, color: '#facc15' }}>
              3D VR · {vrPresetId} · Drag to Rotate 360°
            </Box>
          ) : (
            <Box sx={{ fontWeight: 700 }}>
              GPU 16-Bit HU · {activePresetObj?.shortLabel || 'Custom'} · WW: {Math.round(wwVal)} / WL: {Math.round(wlVal)}
              {invertOn ? ' [INV]' : ''}
              {blendMode !== 'COMPOSITE' ? ` · ${blendMode.split('_')[0]} (${slabThickness || 5}mm)` : ''}
            </Box>
          )}
        </Box>
      </>
    ) : null;

  const isMprActive = viewMode === 'mpr' || viewMode === 'mpr3d';
  const is3DActive = viewMode === 'mpr3d' || viewMode === 'vr3d';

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
        minHeight: compactMode ? 580 : { xs: 620, md: 680 },
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Top Study Bar */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.2,
          px: 1.5,
          py: 0.9,
          bgcolor: '#0b1220',
          borderBottom: '1px solid #1e293b',
        }}
      >
        <Stack direction="row" spacing={1.2} alignItems="center" sx={{ flexWrap: 'wrap', flex: 1, minWidth: 240 }}>
          <Box
            sx={{
              px: 1,
              py: 0.4,
              bgcolor: '#064e3b',
              border: '1px solid #34d399',
              display: 'flex',
              alignItems: 'center',
              gap: 0.6,
            }}
          >
            <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.07em', color: '#ecfdf5' }}>
              CORNERSTONE 3D PACS
            </Typography>
          </Box>
          {headerLeft}
        </Stack>

        <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
          {onSwitchClassic && (
            <Tooltip title="Switch to Classic 2D PNG/HU Viewer" arrow>
              <Button
                size="small"
                variant="outlined"
                onClick={onSwitchClassic}
                sx={{
                  borderRadius: 0,
                  fontSize: '0.72rem',
                  color: '#94a3b8',
                  borderColor: '#334155',
                  '&:hover': { borderColor: '#38bdf8', color: '#f8fafc' },
                }}
              >
                Classic 2D
              </Button>
            </Tooltip>
          )}
          {activeFile && study?.storage_status !== 'Purged' && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<DownloadIcon sx={{ fontSize: 15 }} />}
              href={getFileUrl(activeFile)}
              target="_blank"
              rel="noopener noreferrer"
              sx={{
                borderRadius: 0,
                fontSize: '0.73rem',
                color: '#cbd5e1',
                borderColor: '#334155',
                '&:hover': { borderColor: '#38bdf8', color: '#f8fafc', bgcolor: 'rgba(56,189,248,0.1)' },
              }}
            >
              Raw .DCM
            </Button>
          )}
          {study && allFiles.length > 0 && study.storage_status !== 'Purged' && (
            <Button
              size="small"
              variant="contained"
              disabled={launchingRadiant}
              startIcon={
                launchingRadiant ? (
                  <CircularProgress size={13} sx={{ color: '#0f172a' }} />
                ) : (
                  <LaunchIcon sx={{ fontSize: 15 }} />
                )
              }
              onClick={handleOpenInRadiant}
              sx={{
                borderRadius: 0,
                fontSize: '0.73rem',
                fontWeight: 800,
                color: '#04121d',
                bgcolor: '#facc15',
                '&:hover': { bgcolor: '#eab308' },
                '&.Mui-disabled': { color: '#475569', bgcolor: '#1e293b' },
              }}
            >
              {launchingRadiant ? 'Preparing...' : 'Open in RadiAnt'}
            </Button>
          )}
          {study && allFiles.length > 0 && study.storage_status !== 'Purged' && (
            <>
              <Button
                size="small"
                variant="outlined"
                disabled={preparingZip}
                startIcon={
                  preparingZip ? (
                    <CircularProgress size={13} sx={{ color: '#38bdf8' }} />
                  ) : (
                    <FolderZipIcon sx={{ fontSize: 15 }} />
                  )
                }
                onClick={(e) => setZipMenuAnchor(e.currentTarget)}
                sx={{
                  borderRadius: 0,
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  color: zipError ? '#fca5a5' : '#38bdf8',
                  borderColor: zipError ? '#ef4444' : 'rgba(56, 189, 248, 0.55)',
                  bgcolor: 'rgba(56, 189, 248, 0.08)',
                  '&:hover': { borderColor: '#38bdf8', color: '#f8fafc', bgcolor: 'rgba(56,189,248,0.18)' },
                }}
              >
                {preparingZip && zipProgress
                  ? `ZIP ${Math.round((zipProgress.completed / Math.max(1, zipProgress.total)) * 100)}%`
                  : 'Download ZIP'}
              </Button>
              <Menu
                anchorEl={zipMenuAnchor}
                open={Boolean(zipMenuAnchor)}
                onClose={() => setZipMenuAnchor(null)}
                PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', minWidth: 270 } }}
              >
                {activeSeries && seriesFiles.length > 0 && (
                  <MenuItem
                    onClick={() => handleDownloadStreamingZip('series')}
                    sx={{ fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', gap: 2 }}
                  >
                    <span>Current Series ({activeSeries.label})</span>
                    <Typography component="span" sx={{ fontSize: '0.72rem', color: '#34d399', fontFamily: 'monospace' }}>
                      {seriesFiles.length} .dcm
                    </Typography>
                  </MenuItem>
                )}
                <MenuItem
                  onClick={() => handleDownloadStreamingZip('full')}
                  sx={{ fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', gap: 2 }}
                >
                  <span>Full Study (All Pure .DCM)</span>
                  <Typography component="span" sx={{ fontSize: '0.72rem', color: '#38bdf8', fontFamily: 'monospace' }}>
                    {dcmFiles.length || allFiles.length} files
                  </Typography>
                </MenuItem>
              </Menu>
            </>
          )}
          {headerRight}
        </Stack>
      </Box>

      {/* RadiAnt Launch Notice */}
      {radiantNotice && (
        <Box
          sx={{
            px: 1.5,
            py: 0.6,
            bgcolor: 'rgba(250, 204, 21, 0.12)',
            borderBottom: '1px solid rgba(250, 204, 21, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Typography sx={{ fontSize: '0.73rem', color: '#fde68a', fontWeight: 600 }}>{radiantNotice}</Typography>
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
                  fontSize: '0.71rem',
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
                fontSize: '0.71rem',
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

      {/* Streaming ZIP Download Progress Banner */}
      {zipProgress && (
        <Box sx={{ px: 1.5, py: 0.65, bgcolor: '#071a2b', borderBottom: '1px solid #0284c7' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 0.4 }}>
            <Typography sx={{ fontSize: '0.72rem', color: '#7dd3fc', fontWeight: 700, fontFamily: 'monospace' }}>
              Packaging {zipProgress.label}: {zipProgress.completed} / {zipProgress.total} slices ({formatBytes(zipProgress.bytes)} / {formatBytes(zipProgress.totalBytes)})
            </Typography>
            <Button
              size="small"
              color="error"
              onClick={() => zipAbortRef.current?.abort()}
              sx={{ minWidth: 'auto', py: 0, px: 0.8, fontSize: '0.7rem', borderRadius: 0 }}
            >
              Cancel
            </Button>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={Math.min(100, Math.round((zipProgress.completed / Math.max(1, zipProgress.total)) * 100))}
            sx={{ height: 5, borderRadius: 0, bgcolor: '#0f172a', '& .MuiLinearProgress-bar': { bgcolor: '#38bdf8' } }}
          />
        </Box>
      )}

      {/* Visible Error Bar for ZIP / Launch Errors */}
      {zipError && (
        <Box
          sx={{
            px: 1.5,
            py: 0.55,
            bgcolor: 'rgba(239, 68, 68, 0.14)',
            borderBottom: '1px solid rgba(239, 68, 68, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography sx={{ fontSize: '0.73rem', color: '#fca5a5', fontWeight: 600 }}>{zipError}</Typography>
          <Button size="small" onClick={() => setZipError('')} sx={{ minWidth: 'auto', py: 0, px: 0.8, color: '#fca5a5', fontSize: '0.7rem' }}>
            Dismiss
          </Button>
        </Box>
      )}

      {/* Cornerstone3D Diagnostic Toolbar */}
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
        <ToolBtn
          title={showSidebar ? 'Hide Series Panel' : 'Show Series Panel'}
          active={showSidebar}
          onClick={() => setShowSidebar((s) => !s)}
        >
          <ViewSidebarIcon sx={{ fontSize: 17 }} />
        </ToolBtn>

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.35 }} />

        {/* View Mode Selector: 2D Stack | MPR | MPR + 3D | 3D VR */}
        <Stack direction="row" spacing={0.35} sx={{ mr: 0.4 }}>
          {VIEW_MODES.map((m) => {
            const Icon = m.icon;
            const selected = viewMode === m.id;
            const disabled = m.id !== 'stack' && seriesImageIds.length < 3;
            return (
              <Tooltip key={m.id} title={disabled ? 'Select a series with 3+ axial slices' : m.desc} arrow>
                <span>
                  <Button
                    size="small"
                    disabled={disabled}
                    variant={selected ? 'contained' : 'outlined'}
                    startIcon={<Icon sx={{ fontSize: 15 }} />}
                    onClick={() => {
                      setViewMode(m.id);
                      if (m.id === 'mpr' || m.id === 'mpr3d') setActiveTool('crosshairs');
                      else if (m.id === 'stack' && activeTool === 'crosshairs') setActiveTool('wl');
                    }}
                    sx={{
                      borderRadius: 0,
                      height: 28,
                      px: 0.9,
                      fontSize: '0.71rem',
                      fontWeight: 700,
                      textTransform: 'none',
                      color: selected ? '#04121d' : '#cbd5e1',
                      bgcolor: selected ? '#38bdf8' : 'rgba(15, 23, 42, 0.6)',
                      borderColor: selected ? '#38bdf8' : '#334155',
                      '&:hover': {
                        bgcolor: selected ? '#0ea5e9' : 'rgba(56, 189, 248, 0.14)',
                        borderColor: '#38bdf8',
                      },
                      '&.Mui-disabled': { color: '#475569', borderColor: '#1e293b' },
                    }}
                  >
                    {m.label}
                  </Button>
                </span>
              </Tooltip>
            );
          })}
        </Stack>

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.35 }} />

        {/* Primary Manipulation Tools */}
        {isMprActive && (
          <ToolBtn
            title="Synchronized Crosshairs (C) — Drag lines to re-slice Axial / Coronal / Sagittal"
            active={activeTool === 'crosshairs'}
            onClick={() => setActiveTool('crosshairs')}
            label="Crosshairs"
          >
            <CenterFocusStrongIcon sx={{ fontSize: 17 }} />
          </ToolBtn>
        )}
        <ToolBtn title="Window / Level (W) — Right-click drag works anytime" active={activeTool === 'wl'} onClick={() => setActiveTool('wl')} label="W/L">
          <TuneIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Stack Scroll (B) — Mouse Wheel scrolls slices anytime" active={activeTool === 'scroll'} onClick={() => setActiveTool('scroll')} label="Scroll">
          <SwapVertIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Zoom (Z)" active={activeTool === 'zoom'} onClick={() => setActiveTool('zoom')} label="Zoom">
          <ZoomInIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Pan (P) — Middle-click drag pans anytime" active={activeTool === 'pan'} onClick={() => setActiveTool('pan')} label="Pan">
          <PanToolIcon sx={{ fontSize: 15 }} />
        </ToolBtn>
        {viewMode === 'stack' && (
          <ToolBtn title="Magnify Loupe (M)" active={activeTool === 'magnify'} onClick={() => setActiveTool('magnify')}>
            <SearchIcon sx={{ fontSize: 17 }} />
          </ToolBtn>
        )}

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.35 }} />

        {/* Clinical Measurements & HU ROI Tools */}
        <ToolBtn title="Length Ruler (L)" active={activeTool === 'length'} onClick={() => setActiveTool('length')} label="Length">
          <StraightenIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Angle (A)" active={activeTool === 'angle'} onClick={() => setActiveTool('angle')} label="Angle">
          <ArchitectureIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Cobb Angle (Spine)" active={activeTool === 'cobb'} onClick={() => setActiveTool('cobb')} label="Cobb">
          <ThreeDRotationIcon sx={{ fontSize: 16 }} />
        </ToolBtn>
        <ToolBtn title="Ellipse ROI — Area & Mean / SD / Max HU (E)" active={activeTool === 'ellipse'} onClick={() => setActiveTool('ellipse')} label="ROI HU">
          <RadioButtonUncheckedIcon sx={{ fontSize: 16 }} />
        </ToolBtn>
        <ToolBtn title="Rectangle ROI (Area & Mean HU)" active={activeTool === 'rect'} onClick={() => setActiveTool('rect')}>
          <CropSquareIcon sx={{ fontSize: 16 }} />
        </ToolBtn>
        <ToolBtn title="Live Pixel HU Probe" active={activeTool === 'probe'} onClick={() => setActiveTool('probe')} label="HU">
          <GpsFixedIcon sx={{ fontSize: 16 }} />
        </ToolBtn>
        <ToolBtn title="Arrow Annotation (T)" active={activeTool === 'arrow'} onClick={() => setActiveTool('arrow')}>
          <CallMadeIcon sx={{ fontSize: 16 }} />
        </ToolBtn>
        <ToolBtn title="Eraser — Click any measurement to remove" active={activeTool === 'eraser'} onClick={() => setActiveTool('eraser')}>
          <AutoFixOffIcon sx={{ fontSize: 16 }} />
        </ToolBtn>
        <ToolBtn title="Clear All Measurements" onClick={clearAllAnnotations}>
          <DeleteSweepIcon sx={{ fontSize: 17 }} />
        </ToolBtn>

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.35 }} />

        {/* CT Clinical Window Presets (F2-F10) */}
        <Button
          size="small"
          variant="outlined"
          onClick={(e) => setPresetAnchor(e.currentTarget)}
          sx={{
            borderRadius: 0,
            height: 28,
            px: 1,
            fontSize: '0.72rem',
            fontWeight: 700,
            textTransform: 'none',
            color: '#facc15',
            borderColor: 'rgba(250, 204, 21, 0.45)',
            bgcolor: 'rgba(250, 204, 21, 0.08)',
            '&:hover': { borderColor: '#facc15', bgcolor: 'rgba(250, 204, 21, 0.16)' },
          }}
        >
          WL: {activePresetObj ? activePresetObj.shortLabel : `Custom (${wwVal}/${wlVal})`}
        </Button>
        <Menu
          anchorEl={presetAnchor}
          open={Boolean(presetAnchor)}
          onClose={() => setPresetAnchor(null)}
          PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', minWidth: 268 } }}
        >
          {CS_CT_WINDOW_PRESETS.map((p) => (
            <MenuItem
              key={p.id}
              selected={activePresetId === p.id}
              onClick={() => {
                setPresetAnchor(null);
                applyWindowPreset(p);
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
                {p.key} · {p.ww === null ? 'Native' : `${p.ww}/${p.wl}`}
              </Typography>
            </MenuItem>
          ))}
        </Menu>

        {/* MPR Projection (MIP / MinIP / Average) */}
        {isMprActive && (
          <>
            <Button
              size="small"
              variant="outlined"
              onClick={(e) => setBlendAnchor(e.currentTarget)}
              sx={{
                borderRadius: 0,
                height: 28,
                px: 0.9,
                fontSize: '0.71rem',
                fontWeight: 700,
                textTransform: 'none',
                color: blendMode !== 'COMPOSITE' ? '#34d399' : '#cbd5e1',
                borderColor: blendMode !== 'COMPOSITE' ? '#34d399' : '#334155',
              }}
            >
              {blendMode === 'COMPOSITE' ? 'Slab: Normal' : `${blendMode.split('_')[0]} (${slabThickness || 5}mm)`}
            </Button>
            <Menu
              anchorEl={blendAnchor}
              open={Boolean(blendAnchor)}
              onClose={() => setBlendAnchor(null)}
              PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', minWidth: 210 } }}
            >
              {BLEND_MODES.map((b) => (
                <MenuItem
                  key={b.id}
                  selected={blendMode === b.id}
                  onClick={() => {
                    setBlendAnchor(null);
                    applyBlendAndSlab(b.id, b.id === 'COMPOSITE' ? 0 : Math.max(5, slabThickness || 10));
                  }}
                  sx={{ fontSize: '0.78rem' }}
                >
                  {b.label}
                </MenuItem>
              ))}
              {blendMode !== 'COMPOSITE' && (
                <Box sx={{ px: 2, py: 1, borderTop: '1px solid #1e293b' }}>
                  <Typography sx={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                    Slab Thickness: {slabThickness || 5} mm
                  </Typography>
                  <Slider
                    size="small"
                    min={1}
                    max={30}
                    value={slabThickness || 5}
                    onChange={(_, v) => applyBlendAndSlab(blendMode, Number(v))}
                    sx={{ color: '#34d399' }}
                  />
                </Box>
              )}
            </Menu>
          </>
        )}

        {/* 3D Volume Rendering Preset Picker */}
        {is3DActive && (
          <>
            <Button
              size="small"
              variant="outlined"
              onClick={(e) => setVrPresetAnchor(e.currentTarget)}
              sx={{
                borderRadius: 0,
                height: 28,
                px: 0.9,
                fontSize: '0.71rem',
                fontWeight: 700,
                textTransform: 'none',
                color: '#34d399',
                borderColor: 'rgba(52, 211, 153, 0.5)',
                bgcolor: 'rgba(52, 211, 153, 0.08)',
              }}
            >
              3D: {vrPresetId}
            </Button>
            <Menu
              anchorEl={vrPresetAnchor}
              open={Boolean(vrPresetAnchor)}
              onClose={() => setVrPresetAnchor(null)}
              PaperProps={{ sx: { borderRadius: 0, bgcolor: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', minWidth: 230 } }}
            >
              {CS_3D_VR_PRESETS.map((p) => (
                <MenuItem
                  key={p.id}
                  selected={vrPresetId === p.id}
                  onClick={() => {
                    setVrPresetAnchor(null);
                    apply3DPreset(p.id);
                  }}
                  sx={{ fontSize: '0.78rem' }}
                >
                  {p.label}
                </MenuItem>
              ))}
            </Menu>
          </>
        )}

        <Divider orientation="vertical" flexItem sx={{ borderColor: '#1e293b', mx: 0.35 }} />

        {/* Transforms & Playback */}
        <ToolBtn title="Invert Grayscale (I)" active={invertOn} onClick={toggleInvert}>
          <ContrastIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Rotate 90° CCW" onClick={() => rotateViewports(-90)}>
          <RotateLeftIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Rotate 90° CW" onClick={() => rotateViewports(90)}>
          <RotateRightIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Flip Horizontal" onClick={() => flipViewports('H')}>
          <FlipIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title="Reset View & Window (R)" onClick={resetAllViewports}>
          <RestartAltIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        {viewMode === 'stack' && (
          <ToolBtn
            title={cinePlaying ? 'Pause Cine (Space)' : 'Play Cine Loop (Space)'}
            active={cinePlaying}
            disabled={seriesImageIds.length <= 1}
            onClick={() => setCinePlaying((p) => !p)}
          >
            {cinePlaying ? <PauseIcon sx={{ fontSize: 17 }} /> : <PlayArrowIcon sx={{ fontSize: 17 }} />}
          </ToolBtn>
        )}

        <Box sx={{ flex: 1 }} />

        <ToolBtn title="Toggle DICOM HUD Overlay (O)" active={showOverlay} onClick={() => setShowOverlay((s) => !s)}>
          {showOverlay ? <VisibilityIcon sx={{ fontSize: 17 }} /> : <VisibilityOffIcon sx={{ fontSize: 17 }} />}
        </ToolBtn>
        <ToolBtn title="Keyboard Shortcuts" active={showShortcuts} onClick={() => setShowShortcuts((s) => !s)}>
          <KeyboardIcon sx={{ fontSize: 17 }} />
        </ToolBtn>
        <ToolBtn title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Workstation'} active={isFullscreen} onClick={toggleFullscreen}>
          {isFullscreen ? <FullscreenExitIcon sx={{ fontSize: 18 }} /> : <FullscreenIcon sx={{ fontSize: 18 }} />}
        </ToolBtn>
      </Box>

      {/* Volume Streaming Progress Bar (shown when building MPR / 3D volume) */}
      {volumeProgress && (
        <Box sx={{ px: 1.5, py: 0.55, bgcolor: '#071a2b', borderBottom: '1px solid #0e7490' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.4 }}>
            <Typography sx={{ fontSize: '0.71rem', color: '#38bdf8', fontWeight: 700, fontFamily: 'monospace' }}>
              Streaming 3D GPU Volume ({activeSeries?.label}): {volumeProgress.loaded} / {volumeProgress.total} slices
            </Typography>
            <Typography sx={{ fontSize: '0.71rem', color: '#34d399', fontWeight: 700, fontFamily: 'monospace' }}>
              {Math.min(100, Math.round((volumeProgress.loaded / Math.max(1, volumeProgress.total)) * 100))}%
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={Math.min(100, Math.round((volumeProgress.loaded / Math.max(1, volumeProgress.total)) * 100))}
            sx={{ height: 5, borderRadius: 0, bgcolor: '#0f172a', '& .MuiLinearProgress-bar': { bgcolor: '#34d399' } }}
          />
        </Box>
      )}

      {/* Main Body: Left CT Series Sidebar + Right Cornerstone3D GPU Viewport Grid */}
      <Box sx={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {showSidebar && (
          <Box
            sx={{
              width: { xs: 145, sm: 178 },
              flexShrink: 0,
              bgcolor: '#080e1a',
              borderRight: '1px solid #1e293b',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <Box sx={{ px: 1.2, py: 0.9, borderBottom: '1px solid #1e293b', bgcolor: '#0b1220' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#38bdf8', letterSpacing: '0.07em' }}>
                  CT SERIES ({seriesList.length})
                </Typography>
                <Typography sx={{ fontSize: '0.66rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                  {dcmFiles.length} .dcm
                </Typography>
              </Stack>
              <Typography noWrap sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#f8fafc', mt: 0.25 }}>
                {study?.patient_name || study?.patient_name_dicom || 'No Study Loaded'}
              </Typography>
              <Typography noWrap sx={{ fontSize: '0.66rem', color: '#94a3b8' }}>
                {study?.test_title_snapshot || study?.study_description || '—'}
              </Typography>
            </Box>

            {/* Series Cards */}
            <Box sx={{ flex: 1, overflowY: 'auto', p: 0.8, display: 'flex', flexDirection: 'column', gap: 0.8 }}>
              {seriesList.map((ser) => {
                const isSelected = activeSeries?.key === ser.key;
                return (
                  <Box
                    key={ser.key}
                    onClick={() => {
                      setSelectedSeriesKey(ser.key);
                      setCurrentSliceIdx(0);
                    }}
                    sx={{
                      cursor: 'pointer',
                      border: isSelected ? '2px solid #38bdf8' : '1px solid #1e293b',
                      bgcolor: isSelected ? 'rgba(56, 189, 248, 0.12)' : '#0b1220',
                      overflow: 'hidden',
                      '&:hover': { borderColor: '#38bdf8' },
                    }}
                  >
                    <Box
                      sx={{
                        height: 82,
                        bgcolor: '#000',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative',
                      }}
                    >
                      {ser.thumbUrl ? (
                        <Box
                          component="img"
                          src={ser.thumbUrl}
                          alt={ser.label}
                          loading="lazy"
                          sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        />
                      ) : (
                        <Typography sx={{ fontSize: '0.68rem', color: '#38bdf8', fontFamily: 'monospace' }}>
                          CT DICOM
                        </Typography>
                      )}
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 4,
                          right: 4,
                          px: 0.5,
                          py: 0.1,
                          bgcolor: 'rgba(2, 6, 23, 0.82)',
                          border: '1px solid #334155',
                          fontSize: '0.62rem',
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          color: '#34d399',
                        }}
                      >
                        {ser.files.length} img
                      </Box>
                    </Box>
                    <Box sx={{ px: 0.75, py: 0.5 }}>
                      <Typography noWrap sx={{ fontSize: '0.7rem', fontWeight: 700, color: isSelected ? '#38bdf8' : '#e2e8f0' }}>
                        {ser.label}
                      </Typography>
                      <Typography sx={{ fontSize: '0.62rem', color: '#94a3b8' }}>
                        {ser.files.length >= 3 ? '2D · MPR · 3D Ready' : '2D Scout / Localizer'}
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
            </Box>

            {/* Live GPU 16-Bit HU WW/WL Sliders */}
            <Box sx={{ p: 1, borderTop: '1px solid #1e293b', bgcolor: '#0b1220' }}>
              <Stack direction="row" justifyContent="space-between">
                <Typography sx={{ fontSize: '0.66rem', color: '#34d399', fontWeight: 700 }}>Level (WL)</Typography>
                <Typography sx={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#cbd5e1' }}>
                  {Math.round(wlVal)} HU
                </Typography>
              </Stack>
              <Slider
                size="small"
                min={-1000}
                max={1500}
                value={Math.max(-1000, Math.min(1500, wlVal))}
                onChange={(_, v) => applyCustomWWWL(wwVal, Number(v))}
                sx={{ py: 0.4, color: '#34d399' }}
              />
              <Stack direction="row" justifyContent="space-between">
                <Typography sx={{ fontSize: '0.66rem', color: '#34d399', fontWeight: 700 }}>Width (WW)</Typography>
                <Typography sx={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#cbd5e1' }}>
                  {Math.round(wwVal)} HU
                </Typography>
              </Stack>
              <Slider
                size="small"
                min={10}
                max={4000}
                value={Math.max(10, Math.min(4000, wwVal))}
                onChange={(_, v) => applyCustomWWWL(Number(v), wlVal)}
                sx={{ py: 0.4, color: '#34d399' }}
              />
            </Box>
          </Box>
        )}

        {/* Right Viewport Canvas Matrix */}
        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, position: 'relative', bgcolor: '#000' }}>
          {showShortcuts && (
            <Box
              sx={{
                position: 'absolute',
                top: 10,
                right: 10,
                zIndex: 30,
                width: 320,
                bgcolor: 'rgba(11, 18, 32, 0.96)',
                border: '1px solid #38bdf8',
                p: 1.5,
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#38bdf8' }}>
                  Cornerstone3D Shortcuts &amp; Controls
                </Typography>
                <Button size="small" onClick={() => setShowShortcuts(false)} sx={{ minWidth: 'auto', p: 0.2, color: '#94a3b8', fontSize: '0.72rem' }}>
                  Close
                </Button>
              </Stack>
              <Stack spacing={0.45} sx={{ fontSize: '0.71rem', fontFamily: 'monospace', color: '#cbd5e1' }}>
                <div><strong>Mouse Wheel / ↑ ↓</strong> : Scroll CT Slices</div>
                <div><strong>Right-Click Drag</strong> : Instant 16-bit W/L</div>
                <div><strong>Middle-Click Drag</strong> : Instant Pan</div>
                <div><strong>F2–F10</strong> : Auto, Brain, Subdural, Bone, Lung, Soft, Abd, Angio, Sinus</div>
                <div><strong>W / B / Z / P / C</strong> : W/L, Scroll, Zoom, Pan, Crosshairs</div>
                <div><strong>L / A / E / T / M</strong> : Length, Angle, ROI HU, Arrow, Magnify</div>
                <div><strong>3D Pane Left-Drag</strong> : Rotate 360° Volume</div>
                <div><strong>Space / I / O / R</strong> : Cine, Invert, HUD, Reset</div>
              </Stack>
            </Box>
          )}

          {study?.storage_status === 'Purged' ? (
            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 4 }}>
              <Box sx={{ maxWidth: 480, textAlign: 'center', border: '1px solid #854d0e', bgcolor: '#1c1917', p: 3 }}>
                <Typography variant="h6" sx={{ color: '#fbbf24', fontWeight: 700, mb: 1 }}>
                  CT Images Purged (15-Day Retention Policy)
                </Typography>
                <Typography variant="body2" sx={{ color: '#cbd5e1' }}>
                  Image slices were removed after the 15-day storage window. The patient record and finalized radiology report remain permanently available.
                </Typography>
              </Box>
            </Box>
          ) : loading ? (
            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
              <CircularProgress size={22} sx={{ color: '#38bdf8' }} />
              <Typography sx={{ color: '#38bdf8', fontFamily: 'monospace', fontSize: '0.86rem' }}>
                Loading CT Study...
              </Typography>
            </Box>
          ) : viewerError ? (
            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3 }}>
              <Stack spacing={2} sx={{ maxWidth: 520 }}>
                <Alert severity="warning" sx={{ borderRadius: 0 }}>
                  {viewerError}
                </Alert>
                <Stack direction="row" spacing={1.2}>
                  {viewMode !== 'stack' && (
                    <Button variant="contained" size="small" onClick={() => setViewMode('stack')} sx={{ borderRadius: 0 }}>
                      Switch to 2D Stack
                    </Button>
                  )}
                  {onSwitchClassic && (
                    <Button variant="outlined" size="small" onClick={onSwitchClassic} sx={{ borderRadius: 0, color: '#38bdf8', borderColor: '#38bdf8' }}>
                      Open Classic 2D Viewer
                    </Button>
                  )}
                </Stack>
              </Stack>
            </Box>
          ) : seriesImageIds.length === 0 ? (
            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Typography sx={{ color: '#94a3b8', fontSize: '0.9rem' }}>
                Select an imaging study above to open in Cornerstone3D PACS Viewer.
              </Typography>
            </Box>
          ) : (
            <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }} onContextMenu={(e) => e.preventDefault()}>
              {viewportLoading && (
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 20,
                    bgcolor: 'rgba(2, 6, 23, 0.72)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 1.2,
                  }}
                >
                  <CircularProgress size={28} sx={{ color: '#34d399' }} />
                  <Typography sx={{ fontSize: '0.8rem', fontFamily: 'monospace', color: '#e2e8f0' }}>
                    {viewMode === 'stack' ? 'Loading 16-Bit DICOM Slice...' : 'Reconstructing 3D / MPR CT Volume...'}
                  </Typography>
                </Box>
              )}

              {/* 2D Stack Mode */}
              {viewMode === 'stack' && (
                <Box sx={{ width: '100%', height: '100%', position: 'relative' }}>
                  <Box ref={stackElRef} sx={{ width: '100%', height: '100%', bgcolor: '#000' }} />
                  {renderViewportHud('AXIAL · 2D GPU STACK', '#38bdf8', true)}
                </Box>
              )}

              {/* 3-Plane MPR Mode: Axial (Large Left) + Coronal (Top Right) + Sagittal (Bottom Right) */}
              {viewMode === 'mpr' && (
                <Box
                  sx={{
                    width: '100%',
                    height: '100%',
                    display: 'grid',
                    gridTemplateColumns: '1.3fr 1fr',
                    gridTemplateRows: '1fr 1fr',
                    gap: '2px',
                    bgcolor: '#1e293b',
                  }}
                >
                  <Box sx={{ gridRow: '1 / span 2', position: 'relative', bgcolor: '#000', minHeight: 0 }}>
                    <Box ref={axialElRef} sx={{ width: '100%', height: '100%' }} />
                    {renderViewportHud('AXIAL (MPR)', '#38bdf8')}
                  </Box>
                  <Box sx={{ position: 'relative', bgcolor: '#000', minHeight: 0 }}>
                    <Box ref={coronalElRef} sx={{ width: '100%', height: '100%' }} />
                    {renderViewportHud('CORONAL (MPR)', '#34d399')}
                  </Box>
                  <Box sx={{ position: 'relative', bgcolor: '#000', minHeight: 0 }}>
                    <Box ref={sagittalElRef} sx={{ width: '100%', height: '100%' }} />
                    {renderViewportHud('SAGITTAL (MPR)', '#facc15')}
                  </Box>
                </Box>
              )}

              {/* 2x2 Quad Mode: Axial + Coronal + Sagittal + Interactive 3D Volume Rendering */}
              {viewMode === 'mpr3d' && (
                <Box
                  sx={{
                    width: '100%',
                    height: '100%',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gridTemplateRows: '1fr 1fr',
                    gap: '2px',
                    bgcolor: '#1e293b',
                  }}
                >
                  <Box sx={{ position: 'relative', bgcolor: '#000', minHeight: 0 }}>
                    <Box ref={axialElRef} sx={{ width: '100%', height: '100%' }} />
                    {renderViewportHud('AXIAL (MPR)', '#38bdf8')}
                  </Box>
                  <Box sx={{ position: 'relative', bgcolor: '#000', minHeight: 0 }}>
                    <Box ref={coronalElRef} sx={{ width: '100%', height: '100%' }} />
                    {renderViewportHud('CORONAL (MPR)', '#34d399')}
                  </Box>
                  <Box sx={{ position: 'relative', bgcolor: '#000', minHeight: 0 }}>
                    <Box ref={sagittalElRef} sx={{ width: '100%', height: '100%' }} />
                    {renderViewportHud('SAGITTAL (MPR)', '#facc15')}
                  </Box>
                  <Box sx={{ position: 'relative', bgcolor: '#040914', minHeight: 0 }}>
                    <Box ref={vr3dElRef} sx={{ width: '100%', height: '100%' }} />
                    {renderViewportHud('3D VOLUME RENDERING', '#f472b6')}
                  </Box>
                </Box>
              )}

              {/* Full-Screen 3D Volume Rendering Mode */}
              {viewMode === 'vr3d' && (
                <Box sx={{ width: '100%', height: '100%', position: 'relative', bgcolor: '#040914' }}>
                  <Box ref={vr3dElRef} sx={{ width: '100%', height: '100%' }} />
                  {renderViewportHud('3D VOLUME RENDERING', '#f472b6')}
                </Box>
              )}
            </Box>
          )}

          {/* Bottom Slice Scrubber (in 2D Stack Mode) */}
          {viewMode === 'stack' && seriesImageIds.length > 0 && study?.storage_status !== 'Purged' && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.2,
                px: 1.5,
                py: 0.6,
                bgcolor: '#0b1220',
                borderTop: '1px solid #1e293b',
              }}
            >
              <Button
                size="small"
                variant="outlined"
                disabled={currentSliceIdx <= 0}
                onClick={() => jumpStackSlice(currentSliceIdx - 1)}
                sx={{ borderRadius: 0, minWidth: 52, py: 0.2, fontSize: '0.72rem', color: '#cbd5e1', borderColor: '#334155' }}
              >
                Prev
              </Button>
              <Typography sx={{ fontSize: '0.73rem', fontFamily: 'monospace', color: '#38bdf8', minWidth: 88 }}>
                Im {currentSliceIdx + 1} / {seriesImageIds.length}
              </Typography>
              <Slider
                size="small"
                min={0}
                max={Math.max(0, seriesImageIds.length - 1)}
                value={Math.min(currentSliceIdx, Math.max(0, seriesImageIds.length - 1))}
                onChange={(_, val) => jumpStackSlice(Number(val))}
                sx={{ flex: 1, color: '#38bdf8' }}
              />
              <Button
                size="small"
                variant="outlined"
                disabled={currentSliceIdx >= seriesImageIds.length - 1}
                onClick={() => jumpStackSlice(currentSliceIdx + 1)}
                sx={{ borderRadius: 0, minWidth: 52, py: 0.2, fontSize: '0.72rem', color: '#cbd5e1', borderColor: '#334155' }}
              >
                Next
              </Button>
              <Typography
                noWrap
                sx={{ fontSize: '0.71rem', fontFamily: 'monospace', color: '#94a3b8', maxWidth: 190, display: { xs: 'none', sm: 'block' } }}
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
