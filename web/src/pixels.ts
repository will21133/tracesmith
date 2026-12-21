// Image files ↔ project images ↔ RGBA pixels in the browser.
import type { ImageInfo } from '../../core/model.ts';
import type { RGBA } from '../../core/extract.ts';
import { getLang } from './i18n.ts';

const MAX_BYTES = 50 * 1024 * 1024;

function sniff(b: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}

function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function imageUrl(img: ImageInfo): string {
  return `data:${img.mime};base64,${img.data}`;
}

/** Read a PNG or JPEG file (or a pasted image) into a project image. */
export async function imageFromFile(f: Blob & { name?: string }): Promise<ImageInfo> {
  const zh = getLang() === 'zh';
  if (f.size > MAX_BYTES) throw new Error(zh ? '图片超过 50 MB。' : 'The image is larger than 50 MB.');
  let bytes = new Uint8Array(await f.arrayBuffer());
  let mime = sniff(bytes);
  if (!mime) {
    // Other formats the browser can decode (e.g. a pasted TIFF or GIF): convert to PNG
    try {
      const bmp = await createImageBitmap(f);
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      c.getContext('2d')!.drawImage(bmp, 0, 0);
      bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      mime = 'image/png';
    } catch {
      throw new Error(zh ? '只支持 PNG 和 JPEG 图片。PDF 里的图可以先截图。' : 'Only PNG and JPEG images are supported. For a figure in a PDF, take a screenshot.');
    }
  }
  const bmp = await createImageBitmap(new Blob([bytes], { type: mime }));
  if (bmp.width * bmp.height > 60_000_000) throw new Error(zh ? '图片太大。' : 'The image is too large.');
  return { name: f.name || (zh ? '粘贴的图片.png' : 'pasted-image.png'), mime, width: bmp.width, height: bmp.height, data: toBase64(bytes) };
}

let cache: { key: string; img: RGBA } | null = null;

/** Decoded pixels of a project image (cached for the current image). */
export async function imagePixels(info: ImageInfo): Promise<RGBA> {
  const key = `${info.width}x${info.height}:${info.data.length}:${info.data.slice(-64)}`;
  if (cache?.key === key) return cache.img;
  // Decode base64 directly (fetching a data: URL is blocked by the page's security policy)
  const bin = atob(info.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: info.mime });
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
  const img: RGBA = { width: d.width, height: d.height, data: d.data };
  cache = { key, img };
  return img;
}
