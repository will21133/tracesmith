// Issues found when an AI assistant digitized real chart images through MCP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeImage } from '../app/image.ts';
import { detectAxes, dominantColors, findMarkers } from '../core/extract.ts';
import { tiltDegrees } from '../core/calibrate.ts';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const scatter = decodeImage(readFileSync(join(FIX, 'plotsmith-scatter.png')));
const scan = decodeImage(readFileSync(join(FIX, 'rotated-scan.jpg')));

test('legend symbols are reported apart from data markers', () => {
  const a = detectAxes(scatter);
  assert.ok(a, 'axes found on a clean chart');
  const region = { x: a!.plot.x + 3, y: a!.plot.y, w: a!.plot.w - 3, h: a!.plot.h - 3 };
  for (const color of ['#0072B2', '#D55E00']) {
    const r = findMarkers(scatter, color, 50, region);
    assert.equal(r.points.length, 10, `${color}: data markers`);
    assert.equal(r.legend.length, 1, `${color}: legend symbol`);
    // The legend sits top-left, above every data point of its series
    assert.ok(r.legend[0].px < Math.min(...r.points.map((p) => p.px)));
  }
});

test('the black border of a rotated scan is not taken for the axes', () => {
  assert.equal(detectAxes(scan), null);
});

test('colours come most common first', () => {
  const c = dominantColors(scatter, 10);
  for (let i = 1; i < c.length; i++) assert.ok(c[i - 1].count >= c[i].count, JSON.stringify(c));
});

test('tilt is reported as the turn of the X axis', () => {
  const p = (px: number, py: number, value: number) => ({ px, py, value });
  const c = { x1: p(100, 400, 0), x2: p(500, 386, 10), y1: p(100, 400, 0), y2: p(86, 0, 10), xLog: false, yLog: false };
  assert.ok(Math.abs(tiltDegrees(c) - 2.0) < 0.05);
});
