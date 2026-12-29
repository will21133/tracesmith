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

// ---------- Bars ----------

export interface BarResult {
  /** The end of each bar, in the middle of its width */
  points: { px: number; py: number }[];
  /** Small boxes with a label beside them: legend entries */
  legend: { px: number; py: number }[];
  orient: 'v' | 'h';
  /** Bars that do not start at the common line: parts of stacked bars, read at their far end */
  floating: number;
}

const transpose = (img: RGBA): RGBA => {
  const { width: W, height: H } = img;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) data[(x * H + y) * 4 + k] = img.data[(y * W + x) * 4 + k];
  return { width: H, height: W, data };
};
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

interface Bar {
  x0: number;
  x1: number;
  /** First and last coloured row, median over the width; x1 and bottom are exclusive */
  top: number;
  bottom: number;
}

/** Filled boxes of one colour. Touching boxes of different height (a histogram) are told apart by their steps. */
function boxes(img: RGBA, hex: string, tol: number, r: Rect): { bars: Bar[]; blob: Blob }[] {
  const W = img.width;
  const m = colorMask(img, hex, tol, r);
  // Thin lines across a bar (grid lines on top of it) do not cut it
  for (let x = r.x; x < r.x + r.w; x++) {
    let last = -1;
    for (let y = r.y; y < r.y + r.h; y++) {
      if (!m[y * W + x]) continue;
      if (last >= 0 && y - last > 1 && y - last <= 4) for (let k = last + 1; k < y; k++) m[k * W + x] = 1;
      last = y;
    }
  }
  const seen = new Uint8Array(m.length);
  const out: { bars: Bar[]; blob: Blob }[] = [];
  const stack: number[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const top = new Map<number, number>();
    const bottom = new Map<number, number>();
    let n = 0;
    stack.push(s);
    seen[s] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % W;
      const y = (j - x) / W;
      n++;
      if (y < (top.get(x) ?? Infinity)) top.set(x, y);
      if (y + 1 > (bottom.get(x) ?? -1)) bottom.set(x, y + 1);
      for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W])
        if (k >= 0 && k < m.length && m[k] && !seen[k]) (seen[k] = 1), stack.push(k);
    }
    const xs = [...top.keys()].sort((a, b) => a - b);
    const [x0, x1] = [xs[0], xs.at(-1)! + 1];
    if (x1 - x0 < 3 || n < 6) continue;
    // Runs of columns with the same top and bottom
    type Run = { x0: number; x1: number; t: number[]; b: number[] };
    let runs: Run[] = [];
    for (const x of xs) {
      const [t, b] = [top.get(x)!, bottom.get(x)!];
      const p = runs.at(-1);
      if (p && Math.abs(median(p.t) - t) <= 1.5 && Math.abs(median(p.b) - b) <= 1.5) p.t.push(t), p.b.push(b), (p.x1 = x + 1);
      else runs.push({ x0: x, x1: x + 1, t: [t], b: [b] });
    }
    const wide = Math.max(...runs.map((q) => q.x1 - q.x0));
    // The stem of an error bar hides a few columns; the soft edge of a bar is a column or two
    const thin = (q: Run) => q.x1 - q.x0 <= Math.max(2, Math.min(8, wide * 0.3));
    const near = (a: Run, b: Run) => Math.abs(median(a.t) - median(b.t)) <= 1.5 && Math.abs(median(a.b) - median(b.b)) <= 1.5;
    // The cap of an error bar inside a bar hides the strip above it: ink, where a lower neighbour in a histogram has paper
    const ink = (q: Run, from: number, to: number) => {
      let n = 0;
      let k = 0;
      for (let y = Math.round(from); y < Math.round(to); y++)
        for (let x = q.x0; x < q.x1; x++) {
          const i = (y * W + x) * 4;
          n++;
          if (Math.min(img.data[i], img.data[i + 1], img.data[i + 2]) < 215) k++;
        }
      return n > 0 && k / n > 0.7;
    };
    for (let i = 1; i + 1 < runs.length; i++) {
      const a = runs[i - 1];
      const c = runs.slice(i + 1).find((q) => near(a, q));
      const q = runs[i];
      if (!c || c.x0 - a.x1 > (c.x1 - a.x0) * 0.7) continue;
      const [t, b] = [median(q.t), median(q.b)];
      const hidden = (t > median(a.t) + 1 && ink(q, median(a.t), t)) || (b < median(a.b) - 1 && ink(q, b, median(a.b)));
      if (!hidden) continue;
      a.x1 = q.x1;
      runs.splice(i--, 1);
    }
    const solid = runs.filter((q) => !thin(q));
    runs = [];
    for (const q of solid) {
      const p = runs.at(-1);
      if (p && near(p, q) && q.x0 - p.x1 <= 8) p.t.push(...q.t), p.b.push(...q.b), (p.x1 = q.x1);
      else runs.push(q);
    }
    if (!runs.length) continue;
    runs[0].x0 = Math.min(runs[0].x0, runs[0].x0 - x0 <= 2 ? x0 : runs[0].x0);
    if (x1 - runs.at(-1)!.x1 <= 2) runs.at(-1)!.x1 = x1;
    // Neighbours of the same height in a histogram form one wide step: as many bars as the narrowest fits in
    const unit = Math.min(...runs.map((q) => q.x1 - q.x0));
    const bars = runs.flatMap((q) => {
      const k = Math.round((q.x1 - q.x0) / unit);
      const parts = runs.length > 1 && unit >= 4 && k > 1 && Math.abs((q.x1 - q.x0) / unit - k) <= 0.12 * k ? k : 1;
      const w = (q.x1 - q.x0) / parts;
      return Array.from({ length: parts }, (_, i): Bar => ({ x0: q.x0 + i * w, x1: q.x0 + (i + 1) * w, top: median(q.t), bottom: median(q.b) }));
    });
    const [t, b] = [Math.min(...top.values()), Math.max(...bottom.values())];
    out.push({ bars, blob: { px: (x0 + x1) / 2, py: (t + b) / 2, area: n, x0, x1: x1 - 1, y0: t, y1: b - 1 } });
  }
  return out;
}

/** Where a bar really ends, to a fraction of a pixel; with an outline, in the middle of its line. `dir` −1 looks up from the top, 1 down from the bottom. */
function sharpEnd(img: RGBA, hex: string, bar: Bar, dir: -1 | 1): number {
  const at = dir < 0 ? bar.top : bar.bottom;
  const inner = dir < 0 ? Math.round(at) : Math.round(at) - 1;
  const rgb = (x: number, y: number): [number, number, number] => {
    if (y < 0 || y >= img.height) return [255, 255, 255];
    const i = (y * img.width + x) * 4;
    const a = img.data[i + 3] / 255;
    return [0, 1, 2].map((k) => img.data[i + k] * a + 255 * (1 - a)) as [number, number, number];
  };
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const target = hexToRgb(hex);
  const w = bar.x1 - bar.x0;
  const ends: number[] = [];
  const lines: number[] = [];
  for (let k = 0; k < 9; k++) {
    const x = Math.floor(bar.x0 + (w * (k + 1)) / 10);
    const paper = rgb(x, inner + dir * 11);
    const span = dist(target, paper);
    if (span < 30) continue;
    // Something dark and thin between the colour and the paper is an outline
    let dark = 0;
    let n = 0;
    while (n < 11 && dist(rgb(x, inner + dir * (n + 1)), paper) > 25) {
      const p = rgb(x, inner + dir * (n + 1));
      if ((p[0] + p[1] + p[2]) / 3 < Math.min(110, (target[0] + target[1] + target[2]) / 3 - 25)) dark++;
      n++;
    }
    if (n >= 11) continue;
    if (dark) lines.push(n);
    else {
      // The share of each soft pixel that belongs to the bar
      let share = 0;
      for (let q = -2; q <= Math.max(2, n); q++) {
        const p = rgb(x, inner + dir * q);
        share += Math.max(0, Math.min(1, [0, 1, 2].reduce((s, i) => s + (p[i] - paper[i]) * (target[i] - paper[i]), 0) / span ** 2));
      }
      ends.push(inner + (dir < 0 ? 1 : 0) + dir * (share - 2));
    }
  }
  if (lines.length > ends.length) return at + (dir * median(lines)) / 2;
  if (ends.length >= 3) {
    const e = median(ends);
    if (Math.abs(e - at) <= 2) return e;
  }
  return at;
}

/**
 * Read filled bars of one colour: the middle and the end of each. `zero` is the pixel where the bars start
 * (a row for upright bars, a column for lying ones), when it is known from the calibration.
 */
export function findBars(img: RGBA, hex: string, tol: number, region?: Rect | null, opts: { orient?: 'auto' | 'v' | 'h'; zero?: { px: number; py: number } | null } = {}): BarResult {
  const r = clampRect(img, region);
  const flip = (q: Rect): Rect => ({ x: q.y, y: q.x, w: q.h, h: q.w });
  let orient = opts.orient ?? 'auto';
  if (orient === 'auto') {
    // Bars stand on a common line: which side do most of them share?
    const l = markerBlobs(img, hex, tol, r, 12, Infinity).filter((b) => b.x1 - b.x0 >= 2 || b.y1 - b.y0 >= 2);
    const shared = (v: number[]) => Math.max(0, ...v.map((a) => v.filter((b) => Math.abs(a - b) <= 2).length));
    const [v, h] = [Math.max(shared(l.map((b) => b.y1)), shared(l.map((b) => b.y0))), Math.max(shared(l.map((b) => b.x0)), shared(l.map((b) => b.x1)))];
    const touch = (f: (b: Blob) => number, edge: number) => l.filter((b) => Math.abs(f(b) - edge) <= 6).length;
    orient = h > v || (h === v && touch((b) => b.x0, r.x) > touch((b) => b.y1, r.y + r.h - 1)) ? 'h' : 'v';
  }
  const lying = orient === 'h';
  // A lying bar turned over the diagonal of the image stands upright, hanging from the top when it grows to the right
  const [pic, area, zero] = lying ? [transpose(img), flip(r), opts.zero?.px] : [img, r, opts.zero?.py];
  const found = boxes(pic, hex, tol, area);
  const all = found.flatMap((f) => f.bars);
  const line = zero ?? commonLine(all, lying);
  const points: BarResult['points'] = [];
  const legend: BarResult['legend'] = [];
  let floating = 0;
  for (const { bars, blob } of found) {
    const b: Blob = lying ? { ...blob, px: blob.py, py: blob.px, x0: blob.y0, x1: blob.y1, y0: blob.x0, y1: blob.x1 } : blob;
    // The outline or the axis may hide a few pixels between a bar and its line
    const stands = bars.some((q) => Math.min(Math.abs(q.top - line), Math.abs(q.bottom - line)) <= 6 || (q.top < line && q.bottom > line));
    // Parts of stacked bars are all as wide as each other; the box of a legend is not
    const alike = all.filter((q) => !bars.includes(q) && Math.abs(q.x1 - q.x0 - (bars[0].x1 - bars[0].x0)) <= 1.5).length;
    // Past the outline of the box, if it has one
    let edge = b.x1;
    while (edge < b.x1 + 5 && edge + 1 < img.width && isDark(img, edge + 1, Math.round(b.py))) edge++;
    if (!stands && !alike && labelledOnRight(img, { ...b, x1: edge })) {
      legend.push({ px: b.px, py: b.py });
      continue;
    }
    if (!stands) floating += bars.length;
    for (const q of bars) {
      const up = line - q.top >= q.bottom - line;
      const end = sharpEnd(pic, hex, q, up ? -1 : 1);
      const mid = (q.x0 + q.x1) / 2;
      points.push(lying ? { px: end, py: mid } : { px: mid, py: end });
    }
  }
  points.sort((a, b) => (lying ? a.py - b.py : a.px - b.px));
  return { points, legend, orient, floating };
}

/** The edge most bars share: where they start. Without any, the lower (or left) side. */
function commonLine(bars: Bar[], lying: boolean): number {
  if (!bars.length) return 0;
  const edges = [...bars.map((b) => (lying ? b.top : b.bottom)), ...bars.map((b) => (lying ? b.bottom : b.top))];
  let best = edges[0];
  let top = 0;
  for (const e of edges) {
    const n = edges.filter((f) => Math.abs(e - f) <= 2).length;
    if (n > top) (top = n), (best = e);
  }
  return best;
}
