// Example project: a generated chart with two curves and a scatter series,
// already calibrated, with one series extracted so the result is visible.
import { chart, disc, label, polyline } from '../core/synth.ts';
import { extractCurve } from '../core/extract.ts';
import { emptyProject, newId, SERIES_COLORS, type Project } from '../core/model.ts';
import { encodePng } from './image.ts';

export function exampleProject(lang: 'en' | 'zh' = 'en'): Project {
  const s = chart({ w: 800, h: 560, xr: [0, 10], yr: [0, 100] });
  // Tick labels
  for (let k = 0; k <= 5; k++) {
    label(s.img, String(k * 2), s.px(k * 2), s.plot.y1 + 22);
    label(s.img, String(k * 20), s.plot.x0 - 30, s.py(k * 20));
  }
  const curve = (f: (x: number) => number, color: string) => {
    const pts: [number, number][] = [];
    for (let x = 0; x <= 10; x += 0.02) pts.push([s.px(x), s.py(f(x))]);
    polyline(s.img, pts, color, 2.5);
  };
  curve((x) => 90 * Math.exp(-0.3 * x) + 5, '#0072B2');
  curve((x) => 100 / (1 + Math.exp(-(x - 5) * 1.2)), '#D55E00');
  for (let i = 0; i < 12; i++) {
    const x = 0.5 + i * 0.8;
    disc(s.img, s.px(x), s.py(20 + 5 * x + 6 * Math.sin(i * 1.7)), 5, '#009E73');
  }
  const p = emptyProject(lang === 'zh' ? '示例：从图中提取数据' : 'Example: extract data from a chart');
  p.image = { name: 'example-chart.png', mime: 'image/png', width: s.img.width, height: s.img.height, data: encodePng(s.img).toString('base64') };
  p.calibration = {
    x1: { px: s.px(0), py: s.py(0), value: 0 },
    x2: { px: s.px(10), py: s.py(0), value: 10 },
    y1: { px: s.px(0), py: s.py(0), value: 0 },
    y2: { px: s.px(0), py: s.py(100), value: 100 },
    xLog: false,
    yLog: false,
  };
  const region = { x: s.plot.x0 + 3, y: s.plot.y0, w: s.plot.x1 - s.plot.x0 - 3, h: s.plot.y1 - s.plot.y0 - 3 };
  p.datasets.push({
    id: newId('ds'),
    name: lang === 'zh' ? '衰减' : 'Decay',
    color: SERIES_COLORS[1],
    points: extractCurve(s.img, '#0072B2', 40, 8, region),
    auto: { mode: 'curve', target: '#0072B2', tolerance: 40, step: 8, region },
  });
  return p;
}
