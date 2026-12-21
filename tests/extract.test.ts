import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapper, skewDegrees } from '../core/calibrate.ts';
import { colorMask, detectAxes, dominantColors, extractCurve, extractMarkers } from '../core/extract.ts';
import type { Calibration } from '../core/model.ts';
import { chart, disc, polyline } from '../core/synth.ts';

const cal = (c: Partial<Calibration> & Pick<Calibration, 'x1' | 'x2' | 'y1' | 'y2'>): Calibration => ({ xLog: false, yLog: false, ...c });

test('calibration maps reference points exactly and inverts', () => {
  const m = mapper(cal({ x1: { px: 100, py: 400, value: 0 }, x2: { px: 500, py: 400, value: 10 }, y1: { px: 100, py: 400, value: 0 }, y2: { px: 100, py: 50, value: 70 } }));
  const o = m.toData(100, 400);
  assert.ok(Math.abs(o.x) < 1e-12 && Math.abs(o.y) < 1e-12);
  const d = m.toData(300, 225);
  assert.ok(Math.abs(d.x - 5) < 1e-12 && Math.abs(d.y - 35) < 1e-12);
  const p = m.toPixel(7.5, 14);
  assert.ok(Math.abs(p.px - 400) < 1e-9 && Math.abs(p.py - 330) < 1e-9);
});

test('calibration handles a rotated scan', () => {
  // Image rotated by 3 degrees around (0,0)
  const a = (3 * Math.PI) / 180;
  const rot = (x: number, y: number) => ({ px: x * Math.cos(a) - y * Math.sin(a), py: x * Math.sin(a) + y * Math.cos(a) });
  const P = (x: number, y: number) => rot(100 + x * 40, 400 - y * 5); // 40 px per x unit, 5 px per y unit
  const m = mapper(cal({ x1: { ...P(0, 0), value: 0 }, x2: { ...P(10, 0), value: 10 }, y1: { ...P(0, 0), value: 0 }, y2: { ...P(0, 70), value: 70 } }));
  const q = P(6.3, 41.2);
  const d = m.toData(q.px, q.py);
  assert.ok(Math.abs(d.x - 6.3) < 1e-9 && Math.abs(d.y - 41.2) < 1e-9, JSON.stringify(d));
  assert.ok(Math.abs(skewDegrees(cal({ x1: { ...P(0, 0), value: 0 }, x2: { ...P(10, 0), value: 10 }, y1: { ...P(0, 0), value: 0 }, y2: { ...P(0, 70), value: 70 } })) + 90) < 1e-6);
});

test('log axes are linear in log space', () => {
  const m = mapper(cal({ x1: { px: 0, py: 300, value: 1 }, x2: { px: 300, py: 300, value: 1000 }, y1: { px: 0, py: 300, value: 0.01 }, y2: { px: 0, py: 0, value: 100 }, xLog: true, yLog: true }));
  const d = m.toData(100, 150);
  assert.ok(Math.abs(d.x - 10) < 1e-9 && Math.abs(d.y - 1) < 1e-9);
  assert.throws(() => mapper(cal({ x1: { px: 0, py: 300, value: 0 }, x2: { px: 300, py: 300, value: 1000 }, y1: { px: 0, py: 300, value: 1 }, y2: { px: 0, py: 0, value: 100 }, xLog: true })), /positive/);
});

test('bad calibrations give clear errors', () => {
  const ok = { x1: { px: 0, py: 100, value: 0 }, x2: { px: 100, py: 100, value: 1 }, y1: { px: 0, py: 100, value: 0 }, y2: { px: 0, py: 0, value: 1 } };
  assert.throws(() => mapper(cal({ ...ok, x2: { px: 1, py: 100, value: 1 } })), /too close/);
  assert.throws(() => mapper(cal({ ...ok, x2: { ...ok.x2, value: 0 } })), /different values/);
  assert.throws(() => mapper(cal({ ...ok, y2: { px: 100, py: 100, value: 1 }, y1: { px: 50, py: 100, value: 0 } })), /same line/);
});

test('curve extraction recovers a sine wave within 0.7 % of the range', () => {
  const s = chart({ xr: [0, 10], yr: [-1.5, 1.5] });
  const f = (x: number) => Math.sin(x) + 0.1 * x;
  const pts: [number, number][] = [];
  for (let x = 0; x <= 10; x += 0.02) pts.push([s.px(x), s.py(f(x))]);
  polyline(s.img, pts, '#0072B2', 2.5);
  const m = mapper(cal({ x1: { px: s.px(0), py: s.py(0), value: 0 }, x2: { px: s.px(10), py: s.py(0), value: 10 }, y1: { px: s.px(0), py: s.py(-1.5), value: -1.5 }, y2: { px: s.px(0), py: s.py(1.5), value: 1.5 } }));
  const got = extractCurve(s.img, '#0072B2', 40, 4, { x: s.plot.x0 + 3, y: s.plot.y0, w: s.plot.x1 - s.plot.x0 - 3, h: s.plot.y1 - s.plot.y0 - 3 });
  assert.ok(got.length > 100, `only ${got.length} points`);
  let worst = 0;
  for (const p of got) {
    const d = m.toData(p.px, p.py);
    worst = Math.max(worst, Math.abs(d.y - f(d.x)));
  }
  assert.ok(worst < 0.021, `max error ${worst}`);
});

test('curve extraction follows the right curve where two colours cross', () => {
  const s = chart({ xr: [0, 10], yr: [0, 10] });
  const a: [number, number][] = [];
  const b: [number, number][] = [];
  for (let x = 0; x <= 10; x += 0.05) {
    a.push([s.px(x), s.py(x)]);
    b.push([s.px(x), s.py(10 - x)]);
  }
  polyline(s.img, a, '#D55E00', 2);
  polyline(s.img, b, '#009E73', 2);
  const got = extractCurve(s.img, '#D55E00', 40, 5, { x: s.plot.x0 + 3, y: s.plot.y0, w: s.plot.x1 - s.plot.x0 - 3, h: s.plot.y1 - s.plot.y0 - 3 });
  // y should increase monotonically (the orange line goes up)
  let ok = 0;
  for (let i = 1; i < got.length; i++) if (got[i].py <= got[i - 1].py + 1) ok++;
  assert.ok(ok / (got.length - 1) > 0.97);
});

test('marker extraction finds every scatter point', () => {
  const s = chart({ xr: [0, 100], yr: [0, 50] });
  const data = Array.from({ length: 25 }, (_, i) => [i * 4 + 2, 5 + ((i * 37) % 40)] as const);
  for (const [x, y] of data) disc(s.img, s.px(x), s.py(y), 4, '#CC79A7');
  // A legend swatch that must be ignored (much bigger than a marker)
  for (let k = 0; k < 6; k++) polyline(s.img, [[500, 40 + k * 2], [560, 40 + k * 2]], '#CC79A7', 2);
  const m = mapper(cal({ x1: { px: s.px(0), py: s.py(0), value: 0 }, x2: { px: s.px(100), py: s.py(0), value: 100 }, y1: { px: s.px(0), py: s.py(0), value: 0 }, y2: { px: s.px(0), py: s.py(50), value: 50 } }));
  const got = extractMarkers(s.img, '#CC79A7', 50).map((p) => m.toData(p.px, p.py));
  assert.equal(got.length, 25);
  for (const [x, y] of data) {
    const near = got.find((g) => Math.abs(g.x - x) < 0.5 && Math.abs(g.y - y) < 0.5);
    assert.ok(near, `missing point ${x},${y}`);
  }
});

test('axis detection finds the plot box and tick marks', () => {
  const s = chart({ xr: [0, 10], yr: [0, 10] });
  const a = detectAxes(s.img)!;
  assert.ok(a);
  assert.ok(Math.abs(a.xAxisY - s.plot.y1) <= 1.5, `x axis at ${a.xAxisY}`);
  assert.ok(Math.abs(a.yAxisX - s.plot.x0) <= 1.5, `y axis at ${a.yAxisX}`);
  assert.ok(a.xTicks.length >= 5, `x ticks ${a.xTicks}`);
  assert.ok(a.yTicks.length >= 5, `y ticks ${a.yTicks}`);
});

test('dominant colours list the series colours and flag neutrals', () => {
  const s = chart({ xr: [0, 10], yr: [0, 10] });
  polyline(s.img, [[100, 100], [500, 300]], '#D55E00', 3);
  polyline(s.img, [[100, 300], [500, 100]], '#0072B2', 3);
  const c = dominantColors(s.img);
  const colored = c.filter((x) => !x.neutral);
  assert.ok(colored.length >= 2);
  assert.ok(c.some((x) => x.neutral));
  const m = colorMask(s.img, '#D55E00', 30);
  assert.ok(m.reduce((a, b) => a + b, 0) > 400);
});
