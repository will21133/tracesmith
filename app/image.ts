// Decode PNG and JPEG files to RGBA, and draw an overlay (calibration and points)
// for the MCP server, which returns it so an AI assistant can check its work.
import { createRequire } from 'node:module';
import { UserError, type Project } from '../core/model.ts';
import { mapper } from '../core/calibrate.ts';
import { hexToRgb, type RGBA } from '../core/extract.ts';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as typeof import('pngjs');
const jpeg = require('jpeg-js') as { decode: (b: Buffer, o: object) => { width: number; height: number; data: Uint8Array } };

export const MAX_PIXELS = 60_000_000;

export function sniffMime(buf: Buffer): 'image/png' | 'image/jpeg' | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

export function decodeImage(buf: Buffer): RGBA & { mime: 'image/png' | 'image/jpeg' } {
  const mime = sniffMime(buf);
  if (!mime) throw new UserError('Only PNG and JPEG images are supported. Take a screenshot of the figure, or export the PDF page as PNG.', '只支持 PNG 和 JPEG 图片。可以截图，或把 PDF 页面导出为 PNG。');
  try {
    if (mime === 'image/png') {
      const png = PNG.sync.read(buf);
      if (png.width * png.height > MAX_PIXELS) throw new UserError('The image is too large.', '图片太大。');
      return { width: png.width, height: png.height, data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length), mime };
    }
    const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 1024 });
    return { width: j.width, height: j.height, data: j.data, mime };
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError('The image file is damaged or uses an unsupported variant.', '图片文件已损坏，或格式不受支持。');
  }
}

export function encodePng(img: RGBA): Buffer {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length);
  return PNG.sync.write(png);
}

/** Nearest-neighbour downscale so the longest side is at most `max` pixels. */
export function downscale(img: RGBA, max: number): { img: RGBA; scale: number } {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  if (s >= 1) return { img, scale: 1 };
  const w = Math.max(1, Math.round(img.width * s));
  const h = Math.max(1, Math.round(img.height * s));
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / s));
      const sy = Math.min(img.height - 1, Math.floor(y / s));
      const i = (sy * img.width + sx) * 4;
      data.set(img.data.subarray(i, i + 4), (y * w + x) * 4);
    }
  return { img: { width: w, height: h, data }, scale: s };
}

function plot(img: RGBA, x: number, y: number, rgb: [number, number, number]) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = rgb[0];
  img.data[i + 1] = rgb[1];
  img.data[i + 2] = rgb[2];
  img.data[i + 3] = 255;
}

function ring(img: RGBA, cx: number, cy: number, r: number, rgb: [number, number, number], fill = false) {
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (fill ? d <= r : Math.abs(d - r) < 0.8) plot(img, x, y, rgb);
    }
}

function line(img: RGBA, x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number], dash = 0) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let k = 0; k <= n; k++) {
    if (dash && Math.floor(k / dash) % 2 === 1) continue;
    plot(img, x0 + ((x1 - x0) * k) / Math.max(1, n), y0 + ((y1 - y0) * k) / Math.max(1, n), rgb);
  }
}

/**
 * The image with the calibration points (magenta crosshairs), a dashed grid at
 * round data values, and each dataset's points in its colour.
 */
export function overlay(base: RGBA, p: Project, maxSide = 1400): RGBA {
  const { img: small, scale } = downscale(base, maxSide);
  const img: RGBA = { width: small.width, height: small.height, data: new Uint8Array(small.data) };
  const S = (v: number) => v * scale;
  const mag: [number, number, number] = [220, 0, 180];
  if (p.calibration) {
    const c = p.calibration;
    for (const q of [c.x1, c.x2, c.y1, c.y2]) {
      ring(img, S(q.px), S(q.py), 7, mag);
      line(img, S(q.px) - 11, S(q.py), S(q.px) + 11, S(q.py), mag);
      line(img, S(q.px), S(q.py) - 11, S(q.px), S(q.py) + 11, mag);
    }
    // Lines through the reference values show whether the calibration lines up with the ticks
    try {
      const m = mapper(c);
      const gx = [c.x1.value, c.x2.value];
      const gy = [c.y1.value, c.y2.value];
      const yr = gy.slice().sort((a, b) => a - b);
      const xr = gx.slice().sort((a, b) => a - b);
      for (const x of gx) {
        const a = m.toPixel(x, yr[0]);
        const b = m.toPixel(x, yr[1]);
        line(img, S(a.px), S(a.py), S(b.px), S(b.py), mag, 4);
      }
      for (const y of gy) {
        const a = m.toPixel(xr[0], y);
        const b = m.toPixel(xr[1], y);
        line(img, S(a.px), S(a.py), S(b.px), S(b.py), mag, 4);
      }
    } catch {
      /* an invalid calibration just draws the points */
    }
  }
  for (const d of p.datasets) {
    const rgb = hexToRgb(d.color);
    for (const q of d.points) {
      ring(img, S(q.px), S(q.py), 3.2, [255, 255, 255], true);
      ring(img, S(q.px), S(q.py), 2.2, rgb, true);
    }
  }
  return img;
}
