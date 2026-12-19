/**
 * Client-side image utilities (3D Realistic Frozen Aurora Edition):
 * 1. Downscale uploaded photos to max 1080px JPEG DataURL (prevents localStorage overflow).
 * 2. Composite Single Shot or 4-Cut Photo Strip onto an HTML5 Canvas using the pre-baked
 *    transparent PNG frames (/baked/photobooth-frame-single.png & /baked/photobooth-frame-4cut.png)
 *    aligned strictly to photo_windows from public/baked/manifest.json, with canvas fallback.
 * 3. Generate Frozen Aurora Mock Studio Camera canvases when a device has no webcam.
 */

export interface PhotoWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BakedPhotoboothSpec {
  mode: 'single' | '4cut';
  objectUrl: string;
  width: number;
  height: number;
  stampText: string;
  photoWindows: PhotoWindowRect[];
}

export const PHOTOBOOTH_STAMP_TEXT = 'คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน';

/** Exact cutout coordinates mirrored from public/baked/manifest.json */
export const BAKED_PHOTOBOOTH_SPECS: Record<'single' | '4cut', BakedPhotoboothSpec> = {
  single: {
    mode: 'single',
    objectUrl: '/baked/photobooth-frame-single.png',
    width: 920,
    height: 740,
    stampText: PHOTOBOOTH_STAMP_TEXT,
    photoWindows: [{ x: 44, y: 42, width: 832, height: 556 }],
  },
  '4cut': {
    mode: '4cut',
    objectUrl: '/baked/photobooth-frame-4cut.png',
    width: 480,
    height: 1080,
    stampText: PHOTOBOOTH_STAMP_TEXT,
    photoWindows: [
      { x: 34, y: 34, width: 412, height: 204 },
      { x: 34, y: 256, width: 412, height: 204 },
      { x: 34, y: 478, width: 412, height: 204 },
      { x: 34, y: 700, width: 412, height: 204 },
    ],
  },
};

const frameOverlayCache: Partial<Record<'single' | '4cut', HTMLImageElement>> = {};

export async function downscaleImageFile(
  file: File,
  maxDimension = 1080,
  quality = 0.78
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });

  return downscaleDataUrl(dataUrl, maxDimension, quality);
}

export async function downscaleDataUrl(
  dataUrl: string,
  maxDimension = 1080,
  quality = 0.78
): Promise<string> {
  const img = await loadImage(dataUrl);
  const { width, height } = img;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไม่สามารถโหลดรูปภาพได้'));
    img.src = src;
  });
}

export async function loadBakedPhotoboothFrame(
  mode: 'single' | '4cut'
): Promise<HTMLImageElement | null> {
  const cached = frameOverlayCache[mode];
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  try {
    const img = await loadImage(BAKED_PHOTOBOOTH_SPECS[mode].objectUrl);
    frameOverlayCache[mode] = img;
    return img;
  } catch {
    return null;
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  radius = 12
) {
  const sw =
    source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const sh =
    source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (!sw || !sh) return;

  const srcRatio = sw / sh;
  const dstRatio = dw / dh;

  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;

  if (srcRatio > dstRatio) {
    sWidth = sh * dstRatio;
    sx = (sw - sWidth) / 2;
  } else {
    sHeight = sw / dstRatio;
    sy = (sh - sHeight) / 2;
  }

  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(dx, dy, dw, dh, radius);
  } else {
    ctx.rect(dx, dy, dw, dh);
  }
  ctx.clip();
  ctx.drawImage(source, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
  ctx.restore();
}

function drawFrozenAuroraFallbackFrame(
  ctx: CanvasRenderingContext2D,
  spec: BakedPhotoboothSpec,
  photographerName?: string
) {
  const { width: w, height: h } = spec;
  ctx.save();

  // Outer specular ice bevel
  ctx.strokeStyle = 'rgba(230, 247, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Subtle aurora emerald inner hairline
  ctx.strokeStyle = 'rgba(46, 216, 163, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Specular border around each photo window
  for (const win of spec.photoWindows) {
    ctx.strokeStyle = 'rgba(230, 247, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(win.x, win.y, win.width, win.height);
  }

  // Fairy gold divider
  const footerY = spec.mode === '4cut' ? h - 122 : h - 102;
  ctx.strokeStyle = 'rgba(246, 196, 83, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, footerY);
  ctx.lineTo(w * 0.86, footerY);
  ctx.stroke();

  // Locked Thai stamp copy
  ctx.fillStyle = '#F7FBFF';
  ctx.font = spec.mode === '4cut' ? '700 20px sans-serif' : '700 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(spec.stampText, w / 2, footerY + (spec.mode === '4cut' ? 42 : 44));

  ctx.fillStyle = '#2ED8A3';
  ctx.font = spec.mode === '4cut' ? '600 13px sans-serif' : '600 16px sans-serif';
  ctx.fillText(
    photographerName
      ? `PHOTO BY ${photographerName.toUpperCase()}  •  25 DEC 2026`
      : 'FROZEN AURORA EDITION  •  25 DEC 2026',
    w / 2,
    footerY + (spec.mode === '4cut' ? 76 : 78)
  );
  ctx.restore();
}

/**
 * Composites photos into exact `photo_windows` from manifest.json and layers the
 * pre-baked transparent PNG frame on top when supplied (or falls back to canvas drawing).
 */
export function renderPhotoboothFrame(
  sources: (HTMLImageElement | HTMLCanvasElement)[],
  mode: 'single' | '4cut',
  photographerName?: string,
  bakedFrameOverlay?: HTMLImageElement | null
): string {
  const spec = BAKED_PHOTOBOOTH_SPECS[mode];
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Deep Midnight Navy base behind transparent windows
  const bgGrad = ctx.createLinearGradient(0, 0, 0, spec.height);
  bgGrad.addColorStop(0, '#051326');
  bgGrad.addColorStop(0.55, '#08182E');
  bgGrad.addColorStop(1, '#0C233F');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, spec.width, spec.height);

  // Draw photos into manifest cutout windows (with 2px bleed under the PNG frame edges)
  spec.photoWindows.forEach((win, idx) => {
    const src = sources[idx] ?? sources[sources.length - 1];
    ctx.fillStyle = '#0C233F';
    ctx.fillRect(win.x, win.y, win.width, win.height);
    if (src) {
      drawCoverImage(ctx, src, win.x - 1, win.y - 1, win.width + 2, win.height + 2, 10);
    }
  });

  const overlay = bakedFrameOverlay ?? frameOverlayCache[mode] ?? null;
  if (overlay && overlay.complete && overlay.naturalWidth > 0) {
    // Composite pre-baked transparent PNG frame directly over the photo windows
    ctx.drawImage(overlay, 0, 0, spec.width, spec.height);

    // Optional crisp photographer metadata caption pinned safely along bottom edge
    if (photographerName) {
      ctx.save();
      ctx.fillStyle = 'rgba(184, 227, 242, 0.88)';
      ctx.font = mode === '4cut' ? '600 12px sans-serif' : '600 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `PHOTO BY ${photographerName.toUpperCase()} • 25 DEC 2026`,
        spec.width / 2,
        spec.height - (mode === '4cut' ? 20 : 18)
      );
      ctx.restore();
    }
  } else {
    drawFrozenAuroraFallbackFrame(ctx, spec, photographerName);
  }

  return canvas.toDataURL('image/jpeg', 0.84);
}

/**
 * Async helper that ensures the pre-baked transparent PNG frame is loaded before compositing.
 */
export async function renderPhotoboothFrameAsync(
  sources: (HTMLImageElement | HTMLCanvasElement)[],
  mode: 'single' | '4cut',
  photographerName?: string
): Promise<string> {
  const overlay = await loadBakedPhotoboothFrame(mode);
  return renderPhotoboothFrame(sources, mode, photographerName, overlay);
}

/**
 * Generates a Frozen Aurora studio-lit mock shot when no webcam is attached.
 */
export function createMockStudioCanvas(
  participantName: string,
  shotIndex: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const themes = [
    { bgA: '#0C233F', bgB: '#051326', accent: '#2ED8A3', badge: 'POSE 01', pose: 'ยิ้มหวานใต้แสงออโรร่า' },
    { bgA: '#2A1422', bgB: '#08182E', accent: '#F6C453', badge: 'POSE 02', pose: 'ชูสองนิ้วรับของขวัญปีใหม่' },
    { bgA: '#0E2E47', bgB: '#051326', accent: '#B8E3F2', badge: 'POSE 03', pose: 'ทำหน้าตลกสุดพลังประจำแก๊ง' },
    { bgA: '#162845', bgB: '#051326', accent: '#2ED8A3', badge: 'POSE 04', pose: 'หัวใจดวงโตให้เพื่อนทุกคน' },
  ];
  const theme = themes[shotIndex % themes.length];

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, theme.bgA);
  grad.addColorStop(1, theme.bgB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Volumetric emerald aurora ribbon & fairy gold bokeh
  ctx.fillStyle = 'rgba(46, 216, 163, 0.16)';
  ctx.beginPath();
  ctx.arc(140, 120, 96, 0, Math.PI * 2);
  ctx.arc(570, 150, 118, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(246, 196, 83, 0.15)';
  ctx.beginPath();
  ctx.arc(540, 430, 80, 0, Math.PI * 2);
  ctx.fill();

  // Ice-rim viewfinder brackets
  ctx.strokeStyle = 'rgba(230, 247, 255, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

  // Crystal monogram medallion
  ctx.fillStyle = 'rgba(230, 247, 255, 0.1)';
  ctx.beginPath();
  ctx.arc(canvas.width / 2, 210, 68, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#E6F7FF';
  ctx.font = '700 54px sans-serif';
  ctx.fillText(participantName.charAt(0) || '★', canvas.width / 2, 230);

  ctx.fillStyle = theme.accent;
  ctx.font = '700 16px sans-serif';
  ctx.fillText(`${theme.badge}  •  FROZEN AURORA MOCK CAMERA`, canvas.width / 2, 102);

  ctx.fillStyle = '#F7FBFF';
  ctx.font = '700 36px sans-serif';
  ctx.fillText(participantName, canvas.width / 2, 342);

  ctx.fillStyle = '#F6C453';
  ctx.font = '600 24px sans-serif';
  ctx.fillText(theme.pose, canvas.width / 2, 392);

  ctx.fillStyle = 'rgba(184, 227, 242, 0.8)';
  ctx.font = '500 16px sans-serif';
  ctx.fillText('25 DEC 2026 • คืนแห่งความทรงจำ', canvas.width / 2, 456);

  return canvas;
}
