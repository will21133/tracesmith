// End-to-end: an MCP client digitizes a chart the way an AI assistant would.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { chart, disc, label, polyline } from '../core/synth.ts';
import { encodePng } from '../app/image.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let dir: string;
let client: Client;
let pngPath: string;
let jpgPath: string;
const f = (x: number) => 3 + 40 * Math.exp(-x / 3); // the red curve
const scatter = [1, 2, 3, 4, 5, 6, 7, 8].map((x) => [x, 10 + 3 * x] as const);

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tracesmith-mcp-'));
  const s = chart({ w: 700, h: 500, xr: [0, 10], yr: [0, 50] });
  for (let k = 0; k <= 5; k++) {
    label(s.img, String(k * 2), s.px(k * 2), s.plot.y1 + 20);
    label(s.img, String(k * 10), s.plot.x0 - 26, s.py(k * 10));
  }
  const pts: [number, number][] = [];
  for (let x = 0; x <= 10; x += 0.02) pts.push([s.px(x), s.py(f(x))]);
  polyline(s.img, pts, '#D62728', 2.5);
  for (const [x, y] of scatter) disc(s.img, s.px(x), s.py(y), 5, '#1F77B4');
  pngPath = join(dir, 'figure.png');
  writeFileSync(pngPath, encodePng(s.img));
  jpgPath = join(dir, 'not-an-image.jpg');
  writeFileSync(jpgPath, 'hello');
  client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(ROOT, 'mcp', 'main.ts')],
      env: { ...process.env, TRACESMITH_DATA_DIR: join(dir, 'data'), TRACESMITH_EXPORT_DIR: join(dir, 'exports') } as Record<string, string>,
      stderr: 'pipe',
    }),
  );
});
after(async () => {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown>) {
  const r: any = await client.callTool({ name, arguments: args });
  const text = r.content?.find((c: any) => c.type === 'text')?.text ?? '';
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* plain text */
  }
  return { isError: !!r.isError, data, text, content: r.content as any[] };
}

test('tools are listed with descriptions and schemas', async () => {
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  for (const n of ['create_project', 'load_image', 'view', 'detect_axes', 'set_calibration', 'list_colors', 'auto_extract', 'add_points', 'remove_points', 'get_data', 'export_csv'])
    assert.ok(names.includes(n), n);
  for (const t of tools) assert.ok((t.description ?? '').length > 20, t.name);
});

test('an assistant digitizes a curve and a scatter series accurately', async () => {
  const c = await call('create_project', { name: 'Paper fig 2', source: 'Test et al. 2026, Fig. 2' });
  const id = c.data.id;
  const load = await call('load_image', { project_id: id, path: pngPath });
  assert.ok(!load.isError, load.text);
  assert.ok(load.content.some((x) => x.type === 'image'));
  assert.equal(load.data.width, 700);
  const axes = await call('detect_axes', { project_id: id });
  assert.equal(axes.data.found, true);
  const xt: number[] = axes.data.x_tick_pixels;
  const yt: number[] = axes.data.y_tick_pixels;
  assert.equal(xt.length, 6);
  assert.equal(yt.length, 6);
  // The assistant reads labels 0 and 10 under the first and last x ticks, 0 and 50 beside the y ticks
  const cal = await call('set_calibration', {
    project_id: id,
    x1: { px: xt[0], py: axes.data.x_axis_row, value: 0 },
    x2: { px: xt[5], py: axes.data.x_axis_row, value: 10 },
    y1: { px: axes.data.y_axis_column, py: yt[5], value: 0 },
    y2: { px: axes.data.y_axis_column, py: yt[0], value: 50 },
  });
  assert.ok(!cal.isError, cal.text);
  assert.ok(Math.abs(cal.data.angle_between_axes_degrees - 90) < 0.5);
  assert.ok(Math.abs(cal.data.image_tilt_degrees) < 0.5);

  const colors = await call('list_colors', { project_id: id });
  const red = colors.data.find((x: any) => !x.neutral && parseInt(x.color.slice(1, 3), 16) > 150 && parseInt(x.color.slice(5, 7), 16) < 120);
  const blue = colors.data.find((x: any) => !x.neutral && parseInt(x.color.slice(5, 7), 16) > 150);
  assert.ok(red && blue, JSON.stringify(colors.data));

  const curve = await call('auto_extract', { project_id: id, dataset: 'Decay', mode: 'curve', color: red.color, step: 4 });
  assert.ok(!curve.isError, curve.text);
  const markers = await call('auto_extract', { project_id: id, dataset: 'Points', mode: 'markers', color: blue.color });
  assert.equal(markers.data.dataset.points, 8);

  const data = { data: table((await call('get_data', { project_id: id })).text) };
  const decay = data.data.find((d: any) => d.dataset === 'Decay')!.points as [number, number][];
  assert.ok(decay.length > 100);
  const worst = Math.max(...decay.map(([x, y]) => Math.abs(y - f(x))));
  assert.ok(worst < 0.5, `curve error ${worst} (1 % of the 0–50 range)`);
  const pts = data.data.find((d: any) => d.dataset === 'Points')!.points as [number, number][];
  for (const [x, y] of scatter) assert.ok(pts.some(([a, b]) => Math.abs(a - x) < 0.05 && Math.abs(b - y) < 0.15), `point ${x},${y}`);

  const view = await call('view', { project_id: id, crop: { x: 0, y: 380, w: 200, h: 120 } });
  assert.ok(!view.isError, view.text);
  assert.equal(view.content[0].type, 'image');
  assert.equal(view.data.shown_region.x, 0);

  const out = join(dir, 'out', 'fig2.csv');
  const e = await call('export_csv', { project_id: id, path: out });
  assert.ok(!e.isError, e.text);
  const csv = readFileSync(out, 'utf8');
  assert.match(csv.split('\n')[0], /^Decay x,Decay y,Points x,Points y$/);
  const again = await call('export_csv', { project_id: id, path: out });
  assert.ok(again.isError);
  assert.match(again.text, /overwrite/);
});

/** get_data returns "# name (n points)" blocks of tab-separated x, y lines. */
function table(text: string): { dataset: string; points: [number, number][] }[] {
  return text.split(/\n\n/).map((block) => {
    const lines = block.split('\n');
    const dataset = lines[0].replace(/^# /, '').replace(/ \(\d+ points\)$/, '');
    return { dataset, points: lines.slice(2).map((l) => l.split('\t').map(Number) as [number, number]) };
  });
}

test('manual points by value, removal and dataset edits', async () => {
  const c = await call('create_project', { name: 'Manual' });
  const id = c.data.id;
  await call('load_image', { project_id: id, path: pngPath });
  let r = await call('add_points', { project_id: id, dataset: 'Hand', values: [{ x: 1, y: 2 }] });
  assert.ok(r.isError, 'needs calibration first');
  await call('set_calibration', { project_id: id, x1: { px: 80, py: 440, value: 0 }, x2: { px: 670, py: 440, value: 10 }, y1: { px: 80, py: 440, value: 0 }, y2: { px: 80, py: 30, value: 50 } });
  r = await call('add_points', { project_id: id, dataset: 'Hand', values: [{ x: 1, y: 2 }, { x: 5, y: 25 }], pixels: [{ px: 375, py: 235 }] });
  assert.equal(r.data.dataset.points, 3);
  const d = { data: table((await call('get_data', { project_id: id, dataset: 'Hand' })).text) };
  assert.deepEqual(d.data[0].points.slice(0, 2), [[1, 2], [5, 25]]);
  r = await call('remove_points', { project_id: id, dataset: 'Hand', indices: [0] });
  assert.equal(r.data.removed, 1);
  r = await call('update_dataset', { project_id: id, dataset: 'Hand', new_name: 'Manual', color: '#123456' });
  assert.equal(r.data.dataset.name, 'Manual');
  r = await call('update_dataset', { project_id: id, dataset: 'Manual', delete: true });
  assert.equal(r.data.deleted, 'Manual');
});

test('mistakes give clear errors', async () => {
  const c = await call('create_project', { name: 'Errors' });
  const id = c.data.id;
  let r = await call('load_image', { project_id: id, path: join(dir, 'missing.png') });
  assert.ok(r.isError && /not found/.test(r.text));
  r = await call('load_image', { project_id: id, path: jpgPath });
  assert.ok(r.isError && /PNG and JPEG/.test(r.text));
  r = await call('view', { project_id: id });
  assert.ok(r.isError && /no image/.test(r.text));
  await call('load_image', { project_id: id, path: pngPath });
  r = await call('set_calibration', { project_id: id, x1: { px: 80, py: 440, value: 0 }, x2: { px: 81, py: 440, value: 10 }, y1: { px: 80, py: 440, value: 0 }, y2: { px: 80, py: 30, value: 50 } });
  assert.ok(r.isError && /too close/.test(r.text));
  r = await call('auto_extract', { project_id: id, dataset: 'x', mode: 'curve', color: '#00FF00', tolerance: 5 });
  assert.ok(r.isError && /No pixels/.test(r.text));
  r = await call('get_data', { project_id: id, dataset: 'nope' });
  assert.ok(r.isError);
  r = await call('export_csv', { project_id: id, path: join(dir, 'x.csv') });
  assert.ok(r.isError);
  assert.ok(!existsSync(join(dir, 'x.csv')));
});

test('example project through MCP', async () => {
  const c = await call('create_project', { name: 'Demo', example: true });
  assert.equal(c.data.calibrated, true);
  const d = { data: table((await call('get_data', { project_id: c.data.id })).text) };
  assert.ok(d.data[0].points.length > 50);
});
