// Image analysis on RGBA pixels: colour masks, dominant colours, axis lines,
// and automatic extraction of curves and markers. Pure code, shared by the
// interface (canvas pixels) and the MCP server (decoded PNG/JPEG).

export interface RGBA {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}
export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Euclidean distance in RGB, weighted towards perceived difference. */
export function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) / 3;
}

function clampRect(img: RGBA, r: Rect | null | undefined): Rect {
  if (!r) return { x: 0, y: 0, w: img.width, h: img.height };
  const x = Math.max(0, Math.floor(r.x));
  const y = Math.max(0, Math.floor(r.y));
  const x2 = Math.min(img.width, Math.ceil(r.x + r.w));
  const y2 = Math.min(img.height, Math.ceil(r.y + r.h));
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
}

/** 1 where the pixel is within `tol` of the colour (alpha-blended over white). */
export function colorMask(img: RGBA, hex: string, tol: number, region?: Rect | null): Uint8Array {
  const [tr, tg, tb] = hexToRgb(hex);
  const m = new Uint8Array(img.width * img.height);
  const r = clampRect(img, region);
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const i = (y * img.width + x) * 4;
      const a = img.data[i + 3] / 255;
      const pr = img.data[i] * a + 255 * (1 - a);
      const pg = img.data[i + 1] * a + 255 * (1 - a);
      const pb = img.data[i + 2] * a + 255 * (1 - a);
      if (colorDistance(pr, pg, pb, tr, tg, tb) <= tol) m[y * img.width + x] = 1;
    }
  }
  return m;
}

export interface ColorCount {
  color: string;
  count: number;
  /** True for black, grey and near-white: usually axes, text and background */
  neutral: boolean;
}

/** Most common colours, merged into buckets; background white is left out. */
export function dominantColors(img: RGBA, max = 8, region?: Rect | null): ColorCount[] {
  const r = clampRect(img, region);
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const step = Math.max(1, Math.floor(Math.sqrt((r.w * r.h) / 400_000)));
  for (let y = r.y; y < r.y + r.h; y += step) {
    for (let x = r.x; x < r.x + r.w; x += step) {
      const i = (y * img.width + x) * 4;
      const a = img.data[i + 3] / 255;
      const pr = img.data[i] * a + 255 * (1 - a);
      const pg = img.data[i + 1] * a + 255 * (1 - a);
      const pb = img.data[i + 2] * a + 255 * (1 - a);
      if (pr > 235 && pg > 235 && pb > 235) continue;
      const key = ((pr >> 4) << 8) | ((pg >> 4) << 4) | (pb >> 4);
      const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      e.n++;
      e.r += pr;
      e.g += pg;
      e.b += pb;
      buckets.set(key, e);
    }
  }
  const raw = [...buckets.values()].map((e) => ({ r: e.r / e.n, g: e.g / e.n, b: e.b / e.n, n: e.n })).sort((a, b) => b.n - a.n);
  // Merge buckets that are visually the same colour (anti-aliasing produces many shades)
  const merged: { r: number; g: number; b: number; n: number }[] = [];
  for (const c of raw) {
    const m = merged.find((x) => colorDistance(x.r, x.g, x.b, c.r, c.g, c.b) < 40);
    if (m) m.n += c.n;
    else merged.push({ ...c });
  }
  const total = merged.reduce((s, c) => s + c.n, 0) || 1;
  return merged
    .sort((a, b) => b.n - a.n)
    .filter((c) => c.n / total > 0.002)
    .slice(0, max)
    .map((c) => {
      const sat = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
      return { color: rgbToHex(c.r, c.g, c.b), count: c.n * step * step, neutral: sat < 30 };
    });
}

export interface AxisGuess {
  /** Pixel row of the horizontal axis line (bottom of the plot) */
  xAxisY: number;
  /** Pixel column of the vertical axis line (left of the plot) */
  yAxisX: number;
  /** Extent of the axes: the plot box */
  plot: Rect;
  /** Positions of tick marks found along each axis (pixels) */
  xTicks: number[];
  yTicks: number[];
}

const isDark = (img: RGBA, x: number, y: number) => {
  const i = (y * img.width + x) * 4;
  const a = img.data[i + 3] / 255;
  const v = (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3;
  return v * a + 255 * (1 - a) < 110;
};

/**
 * Find the plot axes: the longest dark horizontal run in the lower part of the image
 * and the longest dark vertical run in the left part, plus tick marks along them.
 */
export function detectAxes(img: RGBA): AxisGuess | null {
  const W = img.width;
  const H = img.height;
  // An axis is a thin line: a few pixels away on both sides it is not dark. This rejects
  // the black borders and filled corners of scanned or rotated images.
  const thinH = (y: number, x0: number, len: number) => {
    let thick = 0;
    let n = 0;
    for (let x = x0; x < x0 + len; x += Math.max(1, Math.floor(len / 24))) {
      n++;
      if (y - 4 < 0 || y + 4 >= H || (isDark(img, x, y - 4) && isDark(img, x, y + 4))) thick++;
    }
    return thick <= n * 0.3;
  };
  const thinV = (x: number, y0: number, len: number) => {
    let thick = 0;
    let n = 0;
    for (let y = y0; y < y0 + len; y += Math.max(1, Math.floor(len / 24))) {
      n++;
      if (x - 4 < 0 || x + 4 >= W || (isDark(img, x - 4, y) && isDark(img, x + 4, y))) thick++;
    }
    return thick <= n * 0.3;
  };
  let best = { y: -1, len: 0, x0: 0 };
  for (let y = Math.floor(H * 0.3); y < H - 2; y++) {
    let run = 0;
    let start = 0;
    for (let x = 0; x <= W; x++) {
      if (x < W && isDark(img, x, y)) {
        if (!run) start = x;
        run++;
      } else {
        if ((run > best.len || (run >= best.len * 0.98 && y > best.y && run > 0 && Math.abs(run - best.len) < 3)) && run >= W * 0.25 && thinH(y, start, run)) best = { y, len: run, x0: start };
        run = 0;
      }
    }
  }
  let bestV = { x: -1, len: 0, y0: 0 };
  for (let x = 2; x < Math.floor(W * 0.7); x++) {
    let run = 0;
    let start = 0;
    for (let y = 0; y <= H; y++) {
      if (y < H && isDark(img, x, y)) {
        if (!run) start = y;
        run++;
      } else {
        if ((run > bestV.len || (run >= bestV.len * 0.98 && x < bestV.x && Math.abs(run - bestV.len) < 3)) && run >= H * 0.25 && thinV(x, start, run)) bestV = { x, len: run, y0: start };
        run = 0;
      }
    }
  }
  if (best.len < W * 0.25 || bestV.len < H * 0.25) return null;
  // The two lines should meet (or nearly) at the bottom-left corner of the plot
  if (Math.abs(bestV.y0 + bestV.len - best.y) > Math.max(12, H * 0.04) || Math.abs(best.x0 - bestV.x) > Math.max(12, W * 0.04)) return null;
  const xAxisY = best.y;
  const yAxisX = bestV.x;
  const plot = { x: yAxisX, y: bestV.y0, w: best.x0 + best.len - yAxisX, h: xAxisY - bestV.y0 };
  // Tick marks: short dark runs perpendicular to the axis, just outside or inside it
  // Ticks pointing outwards are preferred: inside the plot, data touching the axis looks like a tick
  const xOut: number[] = [];
  const xIn: number[] = [];
  // Include the corner: the first tick often sits exactly at the origin
  for (let x = Math.max(0, yAxisX - 2); x < best.x0 + best.len; x++) {
    let below = 0;
    for (let d = 2; d < 12 && xAxisY + d < H; d++) if (isDark(img, x, xAxisY + d)) below++;
    let above = 0;
    for (let d = 2; d < 12 && xAxisY - d > 0; d++) if (isDark(img, x, xAxisY - d)) above++;
    if (below >= 3) xOut.push(x);
    if (above >= 3) xIn.push(x);
  }
  const yOut: number[] = [];
  const yIn: number[] = [];
  for (let y = bestV.y0; y <= Math.min(H - 1, xAxisY + 2); y++) {
    let left = 0;
    for (let d = 2; d < 12 && yAxisX - d >= 0; d++) if (isDark(img, yAxisX - d, y)) left++;
    let right = 0;
    for (let d = 2; d < 12 && yAxisX + d < W; d++) if (isDark(img, yAxisX + d, y)) right++;
    if (left >= 3) yOut.push(y);
    if (right >= 3) yIn.push(y);
  }
  const pick = (out: number[], inn: number[]) => {
    const a = groupRuns(out);
    return a.length >= 2 ? a : groupRuns(inn);
  };
  return { xAxisY, yAxisX, plot, xTicks: pick(xOut, xIn), yTicks: pick(yOut, yIn) };
}

/** Collapse consecutive pixel positions into their centres. */
function groupRuns(v: number[]): number[] {
  const out: number[] = [];
  let s = 0;
  for (let i = 1; i <= v.length; i++) {
    if (i === v.length || v[i] !== v[i - 1] + 1) {
      if (i - s <= 6) out.push((v[s] + v[i - 1]) / 2);
      s = i;
    }
  }
  return out;
}

/**
 * Trace a curve of one colour: scan columns every `step` pixels, find runs of
 * matching pixels, and follow the run closest to the previous point.
 */
export function extractCurve(img: RGBA, hex: string, tol: number, step = 5, region?: Rect | null): { px: number; py: number }[] {
  const r = clampRect(img, region);
  const m = colorMask(img, hex, tol, r);
  const W = img.width;
  const out: { px: number; py: number }[] = [];
  let prev: number | null = null;
  for (let x = r.x; x < r.x + r.w; x += step) {
    // Average a few neighbouring columns for stability
    // Pixel i covers [i, i+1): centres are at i + 0.5
    const cols = Math.max(1, Math.min(step, 3, r.x + r.w - x));
    const runs: { mid: number; len: number }[] = [];
    let start = -1;
    for (let y = r.y; y <= r.y + r.h; y++) {
      let on = false;
      if (y < r.y + r.h) for (let dx = 0; dx < cols; dx++) on ||= m[y * W + x + dx] === 1;
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        runs.push({ mid: (start + y) / 2, len: y - start });
        start = -1;
      }
    }
    if (!runs.length) continue;
    const pick: { mid: number; len: number } = prev === null ? runs.reduce((a, b) => (b.len > a.len ? b : a)) : runs.reduce((a, b) => (Math.abs(b.mid - prev!) < Math.abs(a.mid - prev!) ? b : a));
    // A sudden jump far from the last point is probably another curve or text
    if (prev !== null && Math.abs(pick.mid - prev) > r.h * 0.35) continue;
    prev = pick.mid;
    out.push({ px: x + cols / 2, py: pick.mid });
  }
  return out;
}

/** Centroids of blobs of one colour (scatter markers). */
export interface MarkerResult {
  points: { px: number; py: number }[];
  /** Markers with a text label just to their right: probably legend entries, not data */
  legend: { px: number; py: number }[];
}

/** Centroids of blobs of one colour (scatter markers); legend symbols are reported apart. */
export function findMarkers(img: RGBA, hex: string, tol: number, region?: Rect | null, minArea = 4, maxArea = 4000): MarkerResult {
  const r = clampRect(img, region);
  const blobs = markerBlobs(img, hex, tol, r, minArea, maxArea);
  const points: MarkerResult['points'] = [];
  const legend: MarkerResult['legend'] = [];
  for (const b of blobs) (labelledOnRight(img, b) ? legend : points).push({ px: b.px, py: b.py });
  return { points, legend };
}

/** A text label starts a few pixels to the right of the blob, after a clear gap, as in a legend. */
function labelledOnRight(img: RGBA, b: Blob): boolean {
  const W = img.width;
  const H = img.height;
  const y0 = Math.max(0, b.y0 - 2);
  const y1 = Math.min(H - 1, b.y1 + 2);
  const gapEnd = b.x1 + 3;
  if (gapEnd >= W) return false;
  // Clear gap right next to the marker (error bars and lines touch it)
  for (let x = b.x1 + 1; x <= gapEnd; x++) for (let y = y0; y <= y1; y++) if (isDark(img, x, y)) return false;
  const reach = Math.min(W - 1, gapEnd + Math.max(30, (b.x1 - b.x0 + 1) * 5));
  const rows = new Set<number>();
  const colsHit = new Set<number>();
  let first = -1;
  for (let x = gapEnd + 1; x <= reach; x++) {
    for (let y = y0; y <= y1; y++) {
      if (!isDark(img, x, y)) continue;
      if (first < 0) first = x;
      rows.add(y);
      colsHit.add(x);
    }
  }
  // Text: begins within a short distance and covers several rows and columns
  return first >= 0 && first - b.x1 <= Math.max(16, (b.x1 - b.x0 + 1) * 2.5) && rows.size >= 4 && colsHit.size >= 4;
}

interface Blob {
  px: number;
  py: number;
  area: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Centroids of blobs of one colour (scatter markers). */
export function extractMarkers(img: RGBA, hex: string, tol: number, region?: Rect | null, minArea = 4, maxArea = 4000): { px: number; py: number }[] {
  return markerBlobs(img, hex, tol, clampRect(img, region), minArea, maxArea).map(({ px, py }) => ({ px, py }));
}

function markerBlobs(img: RGBA, hex: string, tol: number, r: Rect, minArea: number, maxArea: number): Blob[] {
  const m = colorMask(img, hex, tol, r);
  const W = img.width;
  const seen = new Uint8Array(m.length);
  const out: Blob[] = [];
  const stack: number[] = [];
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const i = y * W + x;
      if (!m[i] || seen[i]) continue;
      let sx = 0;
      let sy = 0;
      let n = 0;
      let bx0 = x;
      let bx1 = x;
      let by0 = y;
      let by1 = y;
      stack.push(i);
      seen[i] = 1;
      while (stack.length) {
        const j = stack.pop()!;
        const jx = j % W;
        const jy = (j - jx) / W;
        sx += jx;
        sy += jy;
        n++;
        if (jx < bx0) bx0 = jx;
        if (jx > bx1) bx1 = jx;
        if (jy < by0) by0 = jy;
        if (jy > by1) by1 = jy;
        for (const k of [j - 1, j + 1, j - W, j + W]) {
          if (k < 0 || k >= m.length || seen[k] || !m[k]) continue;
          const kx = k % W;
          if (Math.abs(kx - jx) > 1) continue;
          seen[k] = 1;
          stack.push(k);
        }
      }
      if (n >= minArea && n <= maxArea) out.push({ px: sx / n + 0.5, py: sy / n + 0.5, area: n, x0: bx0, x1: bx1, y0: by0, y1: by1 });
    }
  }
  // Ignore blobs much bigger than the typical marker (legend swatches, text)
  if (out.length >= 3) {
    const areas = out.map((o) => o.area).sort((a, b) => a - b);
    const med = areas[Math.floor(areas.length / 2)];
    return out.filter((o) => o.area <= med * 4);
  }
  return out;
}
