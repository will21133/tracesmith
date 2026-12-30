// PNG files in the online version, in place of the package pngjs, which needs parts of Node. Same interface: PNG.sync.read and write.
import { Buffer } from 'buffer';
import { unzlibSync, zlibSync } from 'fflate';
import { crc32 } from './platform.ts';

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function read(buf: Uint8Array) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let width = 0, height = 0, depth = 0, type = 0, interlaced = 0, palette = new Uint8Array(0), clear: Uint8Array | null = null;
  const parts: Uint8Array[] = [];
  for (let o = 8; o + 12 <= buf.length; ) {
    const n = v.getUint32(o), name = String.fromCharCode(...buf.subarray(o + 4, o + 8)), d = buf.subarray(o + 8, o + 8 + n);
    if (d.length < n) throw new Error('The file ends too early');
    if (name === 'IHDR') { width = v.getUint32(o + 8); height = v.getUint32(o + 12); [depth, type, , , interlaced] = d.subarray(8); }
    else if (name === 'PLTE') palette = new Uint8Array(d);
    else if (name === 'tRNS') clear = new Uint8Array(d);
    else if (name === 'IDAT') parts.push(d);
    else if (name === 'IEND') break;
    o += 12 + n;
  }
  const ch = CHANNELS[type];
  if (!ch || !width || !height || width * height > 100_000_000) throw new Error('Unsupported image');
  const joined = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { joined.set(p, at); at += p.length; }
  const raw = unzlibSync(joined), out = new Uint8Array(width * height * 4), bpp = Math.max(1, (ch * depth) >> 3), top = (1 << Math.min(depth, 8)) - 1;
  const word = (a: Uint8Array, i: number) => (a[i] << 8) | a[i + 1];
  let pos = 0;
  const pass = (x0: number, y0: number, dx: number, dy: number) => {
    const w = Math.ceil((width - x0) / dx), h = Math.ceil((height - y0) / dy);
    if (w <= 0 || h <= 0) return;
    const len = Math.ceil((w * ch * depth) / 8);
    let above = new Uint8Array(len);
    for (let y = 0; y < h; y++) {
      const filter = raw[pos++], row = raw.slice(pos, pos + len);
      if (row.length < len) throw new Error('The file ends too early');
      pos += len;
      for (let i = 0; i < len; i++) {
        const a = i >= bpp ? row[i - bpp] : 0, b = above[i], c = i >= bpp ? above[i - bpp] : 0;
        if (filter === 1) row[i] += a;
        else if (filter === 2) row[i] += b;
        else if (filter === 3) row[i] += (a + b) >> 1;
        else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      }
      for (let x = 0; x < w; x++) {
        const t = ((y0 + y * dy) * width + x0 + x * dx) * 4;
        // One sample of the pixel as 0–255, and as stored
        const stored = (k: number) => { const i = x * ch + k; return depth === 16 ? word(row, i * 2) : depth === 8 ? row[i] : (row[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & top; };
        const byte = (k: number) => (depth === 16 ? row[(x * ch + k) * 2] : depth === 8 ? row[x * ch + k] : (stored(k) * 255) / top);
        if (type === 3) {
          const i = stored(0);
          out.set(palette.subarray(i * 3, i * 3 + 3), t);
          out[t + 3] = clear && i < clear.length ? clear[i] : 255;
        } else if (ch < 3) {
          out[t] = out[t + 1] = out[t + 2] = byte(0);
          out[t + 3] = ch === 2 ? byte(1) : clear && word(clear, 0) === stored(0) ? 0 : 255;
        } else {
          for (let k = 0; k < 3; k++) out[t + k] = byte(k);
          out[t + 3] = ch === 4 ? byte(3) : clear && [0, 1, 2].every((k) => word(clear!, k * 2) === stored(k)) ? 0 : 255;
        }
      }
      above = row;
    }
  };
  if (interlaced) for (const [a, b, c, d] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) pass(a, b, c, d);
  else pass(0, 0, 1, 1);
  return { width, height, data: Buffer.from(out.buffer) };
}

function write(png: PNG): Buffer {
  const { width: w, height: h, data } = png, raw = new Uint8Array(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) raw.set(data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const chunk = (name: string, d: Uint8Array) => {
    const b = Buffer.alloc(12 + d.length);
    b.writeUInt32BE(d.length, 0); b.write(name, 4, 'latin1'); b.set(d, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlibSync(raw)), chunk('IEND', new Uint8Array(0))]);
}

class PNG {
  static sync = { read, write };
  width: number;
  height: number;
  data: Uint8Array;
  constructor(o: { width: number; height: number }) { this.width = o.width; this.height = o.height; this.data = Buffer.alloc(o.width * o.height * 4); }
}
export default { PNG };
