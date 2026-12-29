import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeImage } from '../app/image.ts';
import { emptyProject } from '../core/model.ts';
import { values, zeroPixel } from '../core/ops.ts';
import { detectAxes, findBars, hexToRgb, type RGBA } from '../core/extract.ts';
import { chart, label, polyline } from '../core/synth.ts';

/** A filled box with exact edges: border pixels are covered in part. */
function box(img: RGBA, x0: number, y0: number, x1: number, y1: number, hex: string) {
  const rgb = hexToRgb(hex);
  for (let y = Math.floor(Math.min(y0, y1)); y < Math.max(y0, y1); y++)
    for (let x = Math.floor(x0); x < x1; x++) {
      const a = Math.max(0, Math.min(x + 1, x1) - Math.max(x, x0)) * Math.max(0, Math.min(y + 1, Math.max(y0, y1)) - Math.max(y, Math.min(y0, y1)));
      const i = (y * img.width + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k] * (1 - a) + rgb[k] * a);
    }
}
const outline = (img: RGBA, x0: number, y0: number, x1: number, y1: number, w: number) => polyline(img, [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], '#000000', w);
const area = (s: ReturnType<typeof chart>) => ({ x: s.plot.x0 + 3, y: s.plot.y0, w: s.plot.x1 - s.plot.x0 - 3, h: s.plot.y1 - s.plot.y0 - 3 });
const near = (got: { px: number; py: number }[], want: [number, number][], tol = 0.35) => {
  assert.equal(got.length, want.length, JSON.stringify(got));
  got.forEach((g, i) => assert.ok(Math.abs(g.px - want[i][0]) <= Math.max(tol, 0.8) && Math.abs(g.py - want[i][1]) <= tol, `${i}: ${g.px.toFixed(2)},${g.py.toFixed(2)} wanted ${want[i].map((v) => v.toFixed(2))}`));
};
const V = [23.4, 61.7, 48.05, 88.8, 5.3];

test('plain bars: heights to a third of a pixel', () => {
  const s = chart({ xr: [0, 6], yr: [0, 100] });
  V.forEach((v, i) => box(s.img, s.px(i + 0.65), s.py(v), s.px(i + 1.35), s.py(0), '#0072B2'));
  const r = findBars(s.img, '#0072B2', 40, area(s));
  assert.equal(r.orient, 'v');
  near(r.points, V.map((v, i) => [s.px(i + 1), s.py(v)]));
});
test('outlines and error bars do not shift the height', () => {
  for (const w of [1, 2, 3]) {
    const s = chart({ xr: [0, 6], yr: [0, 100] });
    V.forEach((v, i) => {
      box(s.img, s.px(i + 0.65), s.py(v), s.px(i + 1.35), s.py(0), '#E69F00');
      outline(s.img, s.px(i + 0.65), s.py(v), s.px(i + 1.35), s.py(0), w);
      polyline(s.img, [[s.px(i + 1), s.py(v - 4)], [s.px(i + 1), s.py(v + 4)]], '#000000', 1.5);
      for (const e of [-4, 4]) polyline(s.img, [[s.px(i + 0.85), s.py(v + e)], [s.px(i + 1.15), s.py(v + e)]], '#000000', 1.5);
    });
    near(findBars(s.img, '#E69F00', 40, area(s)).points, V.map((v, i) => [s.px(i + 1), s.py(v)]), 0.7);
  }
});
test('groups of two colours touching each other, with a legend', () => {
  const s = chart({ xr: [0, 6], yr: [0, 100] });
  V.forEach((v, i) => {
    box(s.img, s.px(i + 0.6), s.py(v), s.px(i + 1), s.py(0), '#0072B2');
    box(s.img, s.px(i + 1), s.py(100 - v), s.px(i + 1.4), s.py(0), '#D55E00');
  });
  box(s.img, 472, 40, 486, 50, '#0072B2');
  label(s.img, '24', 503, 45);
  const a = findBars(s.img, '#0072B2', 40, area(s));
  near(a.points, V.map((v, i) => [s.px(i + 0.8), s.py(v)]));
  assert.equal(a.legend.length, 1);
  near(findBars(s.img, '#D55E00', 40, area(s)).points, V.map((v, i) => [s.px(i + 1.2), s.py(100 - v)]));
});
test('negative values hang below zero', () => {
  const s = chart({ xr: [0, 6], yr: [-50, 50] });
  const v = [20, -35.5, 12.2, -8, 44];
  v.forEach((y, i) => box(s.img, s.px(i + 0.65), s.py(Math.max(0, y)), s.px(i + 1.35), s.py(Math.min(0, y)), '#009E73'));
  const want = v.map((y, i): [number, number] => [s.px(i + 1), s.py(y)]);
  near(findBars(s.img, '#009E73', 40, area(s)).points, want);
  near(findBars(s.img, '#009E73', 40, area(s), { zero: { px: s.px(0), py: s.py(0) } }).points, want);
});
test('lying bars are recognised', () => {
  const s = chart({ xr: [0, 100], yr: [0, 6] });
  V.forEach((v, i) => box(s.img, s.px(0), s.py(i + 1.35), s.px(v), s.py(i + 0.65), '#CC79A7'));
  const r = findBars(s.img, '#CC79A7', 40, area(s));
  assert.equal(r.orient, 'h');
  const want = V.map((v, i): [number, number] => [s.px(v), s.py(i + 1)]).sort((a, b) => a[1] - b[1]);
  assert.equal(r.points.length, 5);
  r.points.forEach((p, i) => assert.ok(Math.abs(p.px - want[i][0]) <= 0.35 && Math.abs(p.py - want[i][1]) <= 0.8));
});
test('a histogram without gaps: every bin, also two of the same height', () => {
  const s = chart({ xr: [0, 10], yr: [0, 30] });
  const n = [2, 5, 11, 11, 24, 18, 9, 9, 9, 1];
  n.forEach((v, i) => box(s.img, s.px(i), s.py(v), s.px(i + 1), s.py(0), '#56B4E9'));
  near(findBars(s.img, '#56B4E9', 40, { ...area(s), x: s.plot.x0, w: s.plot.x1 - s.plot.x0 }).points, n.map((v, i) => [s.px(i + 0.5), s.py(v)]), 0.4);
});
test('stacked bars are read at their far end, and said to be so', () => {
  const s = chart({ xr: [0, 6], yr: [0, 100] });
  V.forEach((v, i) => {
    box(s.img, s.px(i + 0.65), s.py(20 + i), s.px(i + 1.35), s.py(0), '#0072B2');
    box(s.img, s.px(i + 0.65), s.py(20 + i + v * 0.7), s.px(i + 1.35), s.py(20 + i), '#E69F00');
  });
  const low = findBars(s.img, '#0072B2', 40, area(s));
  assert.equal(low.floating, 0);
  near(low.points, V.map((_, i) => [s.px(i + 1), s.py(20 + i)]), 1);
  const high = findBars(s.img, '#E69F00', 40, area(s), { zero: { px: s.px(0), py: s.py(0) } });
  assert.equal(high.floating, 5);
  near(high.points, V.map((v, i) => [s.px(i + 1), s.py(20 + i + v * 0.7)]));
});
test('a chart drawn by another program, with outlines, error bars and a legend, as PNG and JPEG', () => {
  // Drawn by Plotsmith at 150 dpi; 0 is at row 319.8 and 100 at row 16.9
  const real: Record<string, number[]> = { '#0072B2': [31, 50.5, 88, 12.3], '#D55E00': [25, 47.2, 79.4, 64] };
  for (const name of ['bars.png', 'bars.jpg']) {
    const img = decodeImage(readFileSync(join(import.meta.dirname, 'fixtures', name)));
    const ax = detectAxes(img)!;
    for (const [color, want] of Object.entries(real)) {
      const r = findBars(img, color, 40, { x: ax.plot.x + 3, y: ax.plot.y, w: ax.plot.w - 3, h: ax.plot.h - 3 });
      assert.deepEqual([r.points.length, r.legend.length, r.floating], [4, 1, 0], `${name} ${color}`);
      r.points.forEach((p, i) => assert.ok(Math.abs(((319.8 - p.py) / 302.9) * 100 - want[i]) < 1, `${name} ${color} ${i}: ${((319.8 - p.py) / 302.9) * 100}`));
    }
  }
});
test('category positions are rounded only when asked', () => {
  const auto = { mode: 'bars' as const, target: '#0072B2', tolerance: 40, step: 5, region: null };
  const at = (v: number) => ({ px: 0, py: 0, value: v });
  const p = { ...emptyProject(), calibration: { x1: { ...at(1), px: 100, py: 300 }, x2: { ...at(4), px: 400, py: 300 }, y1: { ...at(0), px: 50, py: 300 }, y2: { ...at(10), px: 50, py: 100 }, xLog: false, yLog: false } };
  const d = { id: 'a', name: 'A', color: '#0072B2', points: [{ px: 285, py: 200 }, { px: 85, py: 100 }], auto: { ...auto, orient: 'v' as const, whole: true } };
  assert.deepEqual(values(p, d, true), [{ x: 1, y: 10 }, { x: 3, y: 5 }]);
  assert.equal(values(p, { ...d, auto: { ...d.auto, whole: false } })[0].x, 2.85);
  assert.ok(Math.abs(zeroPixel(p)!.px) < 1e-9 && zeroPixel(p)!.py === 300);
});
