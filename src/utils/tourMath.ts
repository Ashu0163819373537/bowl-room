import { MINIMAP_CROP, MINIMAP_PATH, WIDE_CROP } from '../data/tourData';

export const FRAME_ASPECT = 16 / 9;
export const WIDE_FRAME_LEFT = -WIDE_CROP.x0 / (WIDE_CROP.x1 - WIDE_CROP.x0);
export const WIDE_FRAME_RIGHT = (1 - WIDE_CROP.x0) / (WIDE_CROP.x1 - WIDE_CROP.x0);
export const WIDE_FRAME_TOP = -WIDE_CROP.y0 / (WIDE_CROP.y1 - WIDE_CROP.y0);
export const WIDE_FRAME_BOTTOM = (1 - WIDE_CROP.y0) / (WIDE_CROP.y1 - WIDE_CROP.y0);

export interface FrameMetrics {
  viewW: number;
  viewH: number;
  frameW: number;
  frameH: number;
  shiftX: number; // fraction of frameW
  maxLook: number; // max absolute look offset in frame widths
}

export interface SetupItem {
  id: string;
  title: string;
  price: number;
  qty: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function quadInOut01(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/** mix(quadratic in-out, smoothstep, 0.55) */
export function easeTrip(t: number): number {
  return lerp(quadInOut01(t), smoothstep01(t), 0.55);
}

/** One hop takes 3.5s; longer trips take min(6.5, 2.1 * hops + 0.9) seconds. */
export function tripDuration(fromPos: number, toPos: number): number {
  const hops = Math.abs(toPos - fromPos);
  if (hops < 0.001) return 0;
  if (hops <= 1.01) return 3.5 * Math.max(0.25, hops);
  return Math.min(6.5, 2.1 * hops + 0.9);
}

export function resizerUrl(photoUrl: string, width: number, quality = 86): string {
  return `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent(photoUrl)}&w=${width}&q=${quality}`;
}

export function photoTargetWidth(viewportW: number, viewportH: number): number {
  const minDim = Math.min(viewportW, viewportH);
  if (minDim < 700) return 1600;
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1.5;
  const coverW = Math.max(viewportW, viewportH * FRAME_ASPECT) * dpr;
  if (coverW <= 1920) return 1920;
  if (coverW <= 2560) return 2560;
  return 3072;
}

/** Linear interpolation across 17-point clip playback table */
export function samplePlaybackTable(table: readonly number[], progress: number): number {
  const t = clamp(progress, 0, 1);
  if (table.length < 2) return t;
  const maxIdx = table.length - 1;
  const f = t * maxIdx;
  const i = Math.min(maxIdx - 1, Math.floor(f));
  const frac = f - i;
  return lerp(table[i], table[i + 1], frac);
}

/**
 * Filter raw frame indices to drop repeated frames (e.g. 24, 49, 74, 99, 129)
 * so walking playback stays completely hitch-free.
 */
export function buildValidFrameIndices(totalRawFrames: number, skipFrames: readonly number[]): number[] {
  const skipSet = new Set(skipFrames);
  const out: number[] = [];
  for (let i = 0; i < totalRawFrames; i++) {
    if (!skipSet.has(i)) out.push(i);
  }
  return out;
}

export function sampleMinimapPath(pos: number, look: number): {
  svgX: number;
  svgY: number;
  headingDeg: number;
  photoX: number;
  photoY: number;
} {
  const p = clamp(pos, MINIMAP_PATH[0].pos, MINIMAP_PATH[MINIMAP_PATH.length - 1].pos);
  let i = 0;
  while (i < MINIMAP_PATH.length - 2 && p > MINIMAP_PATH[i + 1].pos) {
    i++;
  }
  const a = MINIMAP_PATH[i];
  const b = MINIMAP_PATH[i + 1];
  const span = Math.max(0.0001, b.pos - a.pos);
  const t = clamp((p - a.pos) / span, 0, 1);

  const photoX = lerp(a.x, b.x, t);
  const photoY = lerp(a.y, b.y, t);
  const headingDeg = lerp(a.heading, b.heading, t) + look * 110;

  const svgX = ((photoX - MINIMAP_CROP.x) / MINIMAP_CROP.w) * 300;
  const svgY = ((photoY - MINIMAP_CROP.y) / MINIMAP_CROP.h) * 200;

  return { svgX, svgY, headingDeg, photoX, photoY };
}

/**
 * Computes frame size, desktop interface shift, and max look range for a given position.
 * - Frame width on screen: cover = max(W, H * 16/9)
 * - Plan (node 0) is drawn at 90% of cover
 * - On tall or narrow windows nodes 0 and 1 shrink: min(cover, W / 0.66) up to 820px wide, W / 0.8 above
 * - On desktop (> 820px) model views shift right: camera centre moves by -0.045 at node 1 and -0.05 at node 0, easing to 0 at node 2
 */
export function computeFrameMetrics(viewW: number, viewH: number, pos: number): FrameMetrics {
  const isMobile = viewW <= 820;
  const cover = Math.max(viewW, viewH * FRAME_ASPECT);

  const w0 = Math.min(cover * 0.9, isMobile ? viewW / 0.66 : viewW / 0.8);
  const w1 = Math.min(cover, isMobile ? viewW / 0.66 : viewW / 0.8);
  const w2 = cover;

  let frameW: number;
  if (pos <= 1) {
    frameW = lerp(w0, w1, smoothstep01(pos));
  } else if (pos <= 2) {
    frameW = lerp(w1, w2, smoothstep01(pos - 1));
  } else {
    frameW = w2;
  }

  const frameH = frameW / FRAME_ASPECT;

  let shiftX = 0;
  if (!isMobile) {
    if (pos <= 1) {
      shiftX = lerp(-0.05, -0.045, smoothstep01(pos));
    } else if (pos <= 2) {
      shiftX = lerp(-0.045, 0, smoothstep01(pos - 1));
    }
  }

  const visW = viewW / Math.max(1, frameW);
  const wideHalfSpan = (WIDE_FRAME_RIGHT - 0.5);
  const isRoom = pos > 1.5;
  const maxLook = isRoom ? Math.max(0, wideHalfSpan - visW * 0.5) : 0;

  return { viewW, viewH, frameW, frameH, shiftX, maxLook };
}

export function projectFrameToScreen(
  fx: number,
  fy: number,
  metrics: FrameMetrics,
  camOffsetX: number,
  camOffsetY: number
): { x: number; y: number } {
  const x = metrics.viewW * 0.5 + (fx - (0.5 + camOffsetX)) * metrics.frameW;
  const y = metrics.viewH * 0.5 + (fy - (0.5 + camOffsetY)) * metrics.frameH;
  return { x, y };
}

export function computePinCardPlacement(
  screenX: number,
  screenY: number,
  viewW: number,
  viewH: number
): { alignX: 'left' | 'right' | 'center'; alignY: 'up' | 'down' } {
  if (viewW <= 820) {
    return {
      alignX: 'center',
      alignY: screenY < viewH * 0.36 ? 'down' : 'up',
    };
  }
  return {
    alignX: screenX > viewW * 0.62 ? 'left' : 'right',
    alignY: screenY < viewH * 0.36 ? 'down' : 'up',
  };
}

export function headingBottomUnits(visibleSwitchCount: number): number {
  return 142 + 42 * visibleSwitchCount;
}

export function formatEuro(amount: number): string {
  return `€${amount.toFixed(2)}`;
}

export function calculateSetupTotal(items: readonly SetupItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

export function calculateSetupCount(items: readonly SetupItem[]): number {
  return items.reduce((sum, item) => sum + item.qty, 0);
}

export function supportsVideoDecode(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  return typeof (window as unknown as { VideoDecoder?: unknown }).VideoDecoder === 'function' &&
    typeof (window as unknown as { OffscreenCanvas?: unknown }).OffscreenCanvas === 'function' &&
    typeof Worker === 'function';
}
