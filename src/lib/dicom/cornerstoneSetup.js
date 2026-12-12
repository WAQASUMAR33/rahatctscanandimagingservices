'use client';

/**
 * Singleton client-only initializer for Cornerstone3D (v2.x) + DICOM Image Loader + Clinical Tools.
 * Runs GPU WebGL2 16-bit CT rendering, MPR, MIP/MinIP, and 3D Volume Rendering directly in the browser
 * without requiring SharedArrayBuffer/COEP headers that would block cross-origin storage thumbnails.
 */

export const CS_CT_WINDOW_PRESETS = [
  { id: 'default', key: 'F2', label: 'Default / Auto (Native)', shortLabel: 'Auto', ww: null, wl: null },
  { id: 'brain', key: 'F3', label: 'Brain Parenchyma', shortLabel: 'Brain', ww: 80, wl: 40 },
  { id: 'subdural', key: 'F4', label: 'Subdural / Stroke', shortLabel: 'Subdural', ww: 160, wl: 70 },
  { id: 'bone', key: 'F5', label: 'Bone Window', shortLabel: 'Bone', ww: 2000, wl: 400 },
  { id: 'lung', key: 'F6', label: 'Lung Window', shortLabel: 'Lung', ww: 1500, wl: -600 },
  { id: 'mediastinum', key: 'F7', label: 'Soft Tissue / Mediastinum', shortLabel: 'Soft Tissue', ww: 350, wl: 50 },
  { id: 'abdomen', key: 'F8', label: 'Abdomen / Liver', shortLabel: 'Abdomen', ww: 400, wl: 40 },
  { id: 'angio', key: 'F9', label: 'CT Angio / Contrast', shortLabel: 'Angio', ww: 600, wl: 170 },
  { id: 'sinus', key: 'F10', label: 'Temporal Bone / Sinus', shortLabel: 'Sinus / Bone+', ww: 3000, wl: 500 },
];

export const CS_3D_VR_PRESETS = [
  { id: 'CT-Bone', label: '3D Bone / Skull / Spine' },
  { id: 'CT-AAA', label: '3D CT Angio / Vessels' },
  { id: 'CT-Chest-Contrast-Enhanced', label: '3D Chest & Vessels' },
  { id: 'CT-Muscle', label: '3D Muscle & Soft Tissue' },
  { id: 'CT-Soft-Tissue', label: '3D Soft Tissue Surface' },
  { id: 'CT-Lung', label: '3D Lung / Airways' },
  { id: 'CT-MIP', label: '3D Maximum Intensity (MIP)' },
];

let initPromise = null;
let cachedModules = null;

export async function ensureCornerstoneReady() {
  if (cachedModules) return cachedModules;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const [core, tools, dicomImageLoaderMod] = await Promise.all([
      import('@cornerstonejs/core'),
      import('@cornerstonejs/tools'),
      import('@cornerstonejs/dicom-image-loader'),
    ]);

    const dicomImageLoader = dicomImageLoaderMod.default || dicomImageLoaderMod;

    // 1. Initialize Core Rendering Engine (relax strict Z-spacing so tilted/variable-gap CT scans still build MPR/3D)
    if (!core.isCornerstoneInitialized()) {
      await core.init({
        rendering: {
          useCPURendering: false,
          strictZSpacingForVolumeViewport: false,
        },
      });
    }

    // 2. Register Streaming Image Volume Loader for MPR & 3D VR
    try {
      core.volumeLoader.registerUnknownVolumeLoader(core.cornerstoneStreamingImageVolumeLoader);
      core.volumeLoader.registerVolumeLoader(
        'cornerstoneStreamingImageVolume',
        core.cornerstoneStreamingImageVolumeLoader
      );
    } catch {
      // Already registered
    }

    // 3. Initialize DICOM Image Loader & Web Workers (decodes uncompressed + JPEG/J2K/RLE .dcm files)
    const workerCount =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? Math.min(4, Math.max(1, Math.floor(navigator.hardwareConcurrency / 2)))
        : 2;

    if (typeof dicomImageLoader.init === 'function') {
      dicomImageLoader.init({
        maxWebWorkers: workerCount,
        strict: false,
      });
    }

    // 4. Initialize Tools & register all clinical radiology tools once
    try {
      tools.init();
    } catch {
      // Already initialized
    }

    const toolClasses = [
      tools.WindowLevelTool,
      tools.ZoomTool,
      tools.PanTool,
      tools.StackScrollTool,
      tools.LengthTool,
      tools.AngleTool,
      tools.CobbAngleTool,
      tools.BidirectionalTool,
      tools.EllipticalROITool,
      tools.RectangleROITool,
      tools.ArrowAnnotateTool,
      tools.ProbeTool,
      tools.MagnifyTool,
      tools.CrosshairsTool,
      tools.TrackballRotateTool,
      tools.EraserTool,
    ].filter(Boolean);

    for (const ToolClass of toolClasses) {
      try {
        tools.addTool(ToolClass);
      } catch {
        // Ignore if already registered
      }
    }

    cachedModules = { core, tools, dicomImageLoader };
    return cachedModules;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}
