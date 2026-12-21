// Draw synthetic charts with known data, to measure extraction accuracy.
import type { RGBA } from './extract.ts';
import { hexToRgb } from './extract.ts';

export interface Synth {
  img: RGBA;
  /** Pixel ↔ data mapping used to draw */
  px: (x: number) => number;
  py: (y: number) => number;
  plot: { x0: number; y0: number; x1: number; y1: number };
}

export function canvas(w: number, h: number): RGBA {
  const data = new Uint8Array(w * h * 4).fill(255);
  return { width: w, height: h, data };
}

function blend(img: RGBA, x: number, y: number, rgb: [number, number, number], a: number) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height || a <= 0) return;
  const i = (y * img.width + x) * 4;
  for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k] * (1 - a) + rgb[k] * a);
}

/** Anti-aliased thick polyline. */
export function polyline(img: RGBA, pts: [number, number][], hex: string, width: number) {
  const rgb = hexToRgb(hex);
  const half = width / 2;
  for (let s = 1; s < pts.length; s++) {
    const [ax, ay] = pts[s - 1];
    const [bx, by] = pts[s];
    const minX = Math.floor(Math.min(ax, bx) - half - 1);
    const maxX = Math.ceil(Math.max(ax, bx) + half + 1);
    const minY = Math.floor(Math.min(ay, by) - half - 1);
    const maxY = Math.ceil(Math.max(ay, by) + half + 1);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / len2));
        const d = Math.hypot(x + 0.5 - (ax + t * dx), y + 0.5 - (ay + t * dy));
        const cover = Math.max(0, Math.min(1, half + 0.5 - d));
        if (cover > 0) blend(img, x, y, rgb, cover);
      }
  }
}

export function disc(img: RGBA, cx: number, cy: number, r: number, hex: string) {
  const rgb = hexToRgb(hex);
  for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++)
    for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      blend(img, x, y, rgb, Math.max(0, Math.min(1, r + 0.5 - d)));
    }
}

/** A chart: axes with ticks from (x0,y0)-(x1,y1) data ranges, linear or log. */
export function chart(opts: { w?: number; h?: number; xr: [number, number]; yr: [number, number]; xLog?: boolean; yLog?: boolean }): Synth {
  const w = opts.w ?? 640;
  const h = opts.h ?? 480;
  const img = canvas(w, h);
  const plot = { x0: 80, y0: 30, x1: w - 30, y1: h - 60 };
  const tx = (v: number) => (opts.xLog ? Math.log10(v) : v);
  const ty = (v: number) => (opts.yLog ? Math.log10(v) : v);
  const [xa, xb] = opts.xr.map(tx);
  const [ya, yb] = opts.yr.map(ty);
  const px = (x: number) => plot.x0 + ((tx(x) - xa) / (xb - xa)) * (plot.x1 - plot.x0);
  const py = (y: number) => plot.y1 - ((ty(y) - ya) / (yb - ya)) * (plot.y1 - plot.y0);
  // Axes and ticks
  polyline(img, [[plot.x0, plot.y1], [plot.x1, plot.y1]], '#000000', 2);
  polyline(img, [[plot.x0, plot.y1], [plot.x0, plot.y0]], '#000000', 2);
  for (let k = 0; k <= 5; k++) {
    const x = plot.x0 + (k / 5) * (plot.x1 - plot.x0);
    polyline(img, [[x, plot.y1], [x, plot.y1 + 7]], '#000000', 1.5);
    const y = plot.y1 - (k / 5) * (plot.y1 - plot.y0);
    polyline(img, [[plot.x0, y], [plot.x0 - 7, y]], '#000000', 1.5);
  }
  return { img, px, py, plot };
}

// 5×7 bitmap digits for tick labels in generated images
const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
};

/** Draw a number with the bitmap font; (x, y) is the centre of the text. */
export function label(img: RGBA, text: string, x: number, y: number, scale = 2, hex = '#222222') {
  const rgb = hexToRgb(hex);
  const w = text.length * 6 * scale - scale;
  let cx = Math.round(x - w / 2);
  const top = Math.round(y - 3.5 * scale);
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g)
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 5; c++)
          if (g[r][c] === '1')
            for (let dy = 0; dy < scale; dy++)
              for (let dx = 0; dx < scale; dx++) {
                const px = cx + c * scale + dx;
                const py = top + r * scale + dy;
                if (px >= 0 && py >= 0 && px < img.width && py < img.height) {
                  const i = (py * img.width + px) * 4;
                  img.data[i] = rgb[0];
                  img.data[i + 1] = rgb[1];
                  img.data[i + 2] = rgb[2];
                }
              }
    cx += 6 * scale;
  }
}
