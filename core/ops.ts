// Values from points, CSV output, and summaries shared by the interface and MCP.
import { mapper } from './calibrate.ts';
import { UserError, type Dataset, type Project } from './model.ts';

export interface Value {
  x: number;
  y: number;
}

export function values(p: Project, d: Dataset, sort = false): Value[] {
  if (!p.calibration) throw new UserError('Calibrate the axes first.', '请先校准坐标轴。');
  const m = mapper(p.calibration);
  const v = d.points.map((q) => m.toData(q.px, q.py));
  const bars = d.auto?.mode === 'bars' ? d.auto : null;
  const along = bars?.orient === 'h' ? 'y' : 'x';
  if (bars?.whole) for (const q of v) q[along] = Math.round(q[along]);
  return sort ? v.sort((a, b) => a[along] - b[along]) : v;
}

/** The pixel of the origin, where bars start; null without a calibration or with a logarithmic axis */
export function zeroPixel(p: Project): { px: number; py: number } | null {
  if (!p.calibration || p.calibration.xLog || p.calibration.yLog) return null;
  return mapper(p.calibration).toPixel(0, 0);
}

/** Significant digits that match the image resolution: about 1/10 pixel of the axis range. */
export function precisionFor(p: Project): { x: number; y: number } {
  if (!p.calibration || !p.image) return { x: 6, y: 6 };
  const c = p.calibration;
  const span = (a: number, b: number, log: boolean) => (log ? Math.abs(Math.log10(b) - Math.log10(a)) : Math.abs(b - a));
  const pxX = Math.hypot(c.x2.px - c.x1.px, c.x2.py - c.x1.py);
  const pxY = Math.hypot(c.y2.px - c.y1.px, c.y2.py - c.y1.py);
  const digits = (range: number, px: number, ref: number, log: boolean) => {
    if (log) return 4;
    const res = range / Math.max(1, px) / 10;
    const mag = Math.max(Math.abs(ref), range);
    return Math.max(3, Math.min(10, Math.ceil(Math.log10(mag / res))));
  };
  return {
    x: digits(span(c.x1.value, c.x2.value, c.xLog), pxX, Math.max(Math.abs(c.x1.value), Math.abs(c.x2.value)), c.xLog),
    y: digits(span(c.y1.value, c.y2.value, c.yLog), pxY, Math.max(Math.abs(c.y1.value), Math.abs(c.y2.value)), c.yLog),
  };
}

export function fmt(v: number, sig: number): string {
  if (!Number.isFinite(v)) return '';
  if (v === 0) return '0';
  const s = Number(v.toPrecision(sig));
  return Math.abs(s) >= 1e7 || Math.abs(s) < 1e-5 ? s.toExponential(sig - 1).replace(/\.?0+e/, 'e') : String(s);
}

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV of the chosen datasets. "pairs": one x/y column pair per dataset side by side.
 * "long": columns dataset, x, y.
 */
export function toCsv(p: Project, ids: string[] | null, layout: 'pairs' | 'long' = 'pairs', sort = true): string {
  const sets = ids ? p.datasets.filter((d) => ids.includes(d.id)) : p.datasets;
  if (!sets.length) throw new UserError('There are no datasets to export.', '没有可以导出的数据集。');
  const prec = precisionFor(p);
  const vals = sets.map((d) => values(p, d, sort));
  const xh = p.axes?.x.trim() || 'x';
  const yh = p.axes?.y.trim() || 'y';
  if (layout === 'long') {
    const lines = [['dataset', xh, yh].map(csvCell).join(',')];
    sets.forEach((d, i) => vals[i].forEach((v) => lines.push(`${csvCell(d.name)},${fmt(v.x, prec.x)},${fmt(v.y, prec.y)}`)));
    return lines.join('\n') + '\n';
  }
  const head = sets.flatMap((d) => [csvCell(`${d.name} ${xh}`), csvCell(`${d.name} ${yh}`)]).join(',');
  const n = Math.max(...vals.map((v) => v.length));
  const lines = [head];
  for (let r = 0; r < n; r++) lines.push(vals.map((v) => (v[r] ? `${fmt(v[r].x, prec.x)},${fmt(v[r].y, prec.y)}` : ',')).join(','));
  return lines.join('\n') + '\n';
}

export function outline(p: Project) {
  return {
    name: p.name,
    source: p.source,
    image: p.image ? { name: p.image.name, width: p.image.width, height: p.image.height } : null,
    calibrated: !!p.calibration,
    calibration: p.calibration,
    datasets: p.datasets.map((d) => ({ id: d.id, name: d.name, color: d.color, points: d.points.length, auto: d.auto })),
  };
}
