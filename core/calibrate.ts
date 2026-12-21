// Axis calibration: four reference points (two on each axis) define an affine map
// from image pixels to data values. Works for rotated or skewed scans, and for
// logarithmic axes (the map is linear in log10 space).
import { UserError, type Calibration } from './model.ts';

type V = { x: number; y: number };
const cross = (a: V, b: V) => a.x * b.y - a.y * b.x;

function axisValue(v: number, log: boolean, which: string): number {
  if (!log) return v;
  if (!(v > 0)) throw new UserError(`The ${which} value must be positive on a log axis.`, `对数轴上 ${which} 的值必须大于 0。`);
  return Math.log10(v);
}

export interface Mapper {
  toData(px: number, py: number): { x: number; y: number };
  toPixel(x: number, y: number): { px: number; py: number };
}

/** Check a calibration and build the pixel ↔ data mapping. */
export function mapper(c: Calibration): Mapper {
  const X1 = { x: c.x1.px, y: c.x1.py };
  const X2 = { x: c.x2.px, y: c.x2.py };
  const Y1 = { x: c.y1.px, y: c.y1.py };
  const Y2 = { x: c.y2.px, y: c.y2.py };
  const u = { x: X2.x - X1.x, y: X2.y - X1.y };
  const v = { x: Y2.x - Y1.x, y: Y2.y - Y1.y };
  if (Math.hypot(u.x, u.y) < 2) throw new UserError('The two X reference points are too close together.', '两个 X 参考点离得太近。');
  if (Math.hypot(v.x, v.y) < 2) throw new UserError('The two Y reference points are too close together.', '两个 Y 参考点离得太近。');
  const det = cross(u, v);
  if (Math.abs(det) < 1e-6 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) * 1e3) throw new UserError('The X and Y reference points lie on the same line.', 'X 和 Y 的参考点在同一条直线上。');
  const x1 = axisValue(c.x1.value, c.xLog, 'X1');
  const x2 = axisValue(c.x2.value, c.xLog, 'X2');
  const y1 = axisValue(c.y1.value, c.yLog, 'Y1');
  const y2 = axisValue(c.y2.value, c.yLog, 'Y2');
  if (x1 === x2) throw new UserError('X1 and X2 must have different values.', 'X1 和 X2 的值不能相同。');
  if (y1 === y2) throw new UserError('Y1 and Y2 must have different values.', 'Y1 和 Y2 的值不能相同。');
  // x changes only across the y-axis direction v; y only across the x-axis direction u
  const kx = (x2 - x1) / cross(u, v);
  const ky = (y2 - y1) / cross(v, u);
  const toData = (px: number, py: number) => {
    const lx = x1 + kx * cross({ x: px - X1.x, y: py - X1.y }, v);
    const ly = y1 + ky * cross({ x: px - Y1.x, y: py - Y1.y }, u);
    return { x: c.xLog ? 10 ** lx : lx, y: c.yLog ? 10 ** ly : ly };
  };
  // Inverse: solve the 2×2 linear system for the pixel
  // lx = kx·(px·v.y − py·v.x) + b1,  ly = ky·(px·u.y − py·u.x) + b2
  const a11 = kx * v.y;
  const a12 = -kx * v.x;
  const a21 = ky * u.y;
  const a22 = -ky * u.x;
  const b1 = x1 - kx * cross(X1, v);
  const b2 = y1 - ky * cross(Y1, u);
  const d = a11 * a22 - a12 * a21;
  const toPixel = (x: number, y: number) => {
    const lx = c.xLog ? Math.log10(x) : x;
    const ly = c.yLog ? Math.log10(y) : y;
    const r1 = lx - b1;
    const r2 = ly - b2;
    return { px: (r1 * a22 - a12 * r2) / d, py: (a11 * r2 - a21 * r1) / d };
  };
  return { toData, toPixel };
}

/** How far the X axis is turned from horizontal, in degrees (positive = rising to the right on screen). */
export function tiltDegrees(c: Calibration): number {
  return (-Math.atan2(c.x2.py - c.x1.py, c.x2.px - c.x1.px) * 180) / Math.PI;
}

/** Angle between the X and Y axes in degrees (−90 for an upright image); used to warn about skew. */
export function skewDegrees(c: Calibration): number {
  const ax = Math.atan2(c.x2.py - c.x1.py, c.x2.px - c.x1.px);
  const ay = Math.atan2(c.y2.py - c.y1.py, c.y2.px - c.y1.px);
  return ((ay - ax) * 180) / Math.PI;
}
