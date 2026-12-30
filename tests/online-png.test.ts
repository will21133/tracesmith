// The online version reads PNG files with its own code. It must see the same pixels as the package of the desktop version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import pngjs from 'pngjs';
import own from '../online/png.ts';

function make(w: number, h: number, depth: number, type: number, extra: [string, Buffer][] = []) {
  const ch = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as any)[type], len = Math.ceil((w * ch * depth) / 8);
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.from([y % 5, ...Array.from({ length: len }, (_, i) => (type === 3 && depth === 8 ? (i * 7 + y) % 16 : (i * 37 + y * 91 + i * y) & 255))])));
  const chunk = (n: string, d: Buffer) => { const b = Buffer.concat([Buffer.alloc(4), Buffer.from(n), d, Buffer.alloc(4)]); b.writeUInt32BE(d.length, 0); b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = depth; head[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...extra.map(([n, d]) => chunk(n, d)), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

test('every kind of PNG gives the same pixels', () => {
  const pal: [string, Buffer] = ['PLTE', Buffer.from(Array.from({ length: 768 }, (_, i) => (i * 53) & 255))];
  const cases: [number, number, [string, Buffer][]][] = [];
  for (const d of [1, 2, 4, 8, 16]) cases.push([d, 0, []]);
  for (const d of [8, 16]) cases.push([d, 2, []], [d, 4, []], [d, 6, []]);
  for (const d of [1, 2, 4]) cases.push([d, 3, [pal]], [d, 3, [pal, ['tRNS', Buffer.from([0, 128])]]]);
  for (const [d, t, x] of cases) {
    const f = make(13, 9, d, t, x), a = pngjs.PNG.sync.read(f), b = own.PNG.sync.read(f);
    assert.equal(b.width, a.width);
    const far = Math.max(...a.data.map((v, i) => Math.abs(v - b.data[i])));
    assert.ok(far <= 1, `depth ${d}, type ${t}: ${far}`);
  }
});

test('write and read back, also with the other reader', () => {
  const p = new own.PNG({ width: 5, height: 3 });
  p.data.forEach((_, i) => (p.data[i] = (i * 41) & 255));
  const f = own.PNG.sync.write(p);
  assert.deepEqual([...pngjs.PNG.sync.read(f).data], [...p.data]);
  assert.deepEqual([...own.PNG.sync.read(f).data], [...p.data]);
});

test('a damaged file is refused', () => {
  const f = make(13, 9, 8, 6);
  for (const n of [20, 60, f.length - 30]) assert.throws(() => own.PNG.sync.read(f.subarray(0, n)));
});
