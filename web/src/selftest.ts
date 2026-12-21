// Automated check used by CI on the installed desktop app (TRACESMITH_SELFTEST=1).
import { api } from './api.ts';
import { mapper } from '../../core/calibrate.ts';
import { extractCurve, extractMarkers } from '../../core/extract.ts';
import { imagePixels } from './pixels.ts';

export async function runSelftest() {
  const log = (step: string, ok: boolean, detail?: unknown) => api.selftest({ step, ok, detail: detail === undefined ? undefined : String(detail) }).catch(() => {});
  try {
    await new Promise((r) => setTimeout(r, 800));
    await log('start-page', !!document.querySelector('.home'), document.title);
    const info = await api.info();
    await log('info', true, `${info.version} ${info.platform}`);
    const p = await api.create({ example: true, lang: 'zh' });
    const { project } = await api.get(p.id);
    const img = await imagePixels(project.image!);
    await log('decode', img.width === project.image!.width, `${img.width}x${img.height}`);
    const m = mapper(project.calibration!);
    const curve = extractCurve(img, '#D55E00', 40, 6, null).map((q) => m.toData(q.px, q.py));
    await log('extract-curve', curve.length > 50, curve.length);
    const dots = extractMarkers(img, '#009E73', 50, null);
    await log('extract-markers', dots.length === 12, dots.length);
    const r = await api.exportCsv(p.id, { layout: 'pairs', fileName: 'selftest' });
    await log('export-csv', !!r.path, r.path);
    location.hash = `#/p/${p.id}`;
    await new Promise((r) => setTimeout(r, 1500));
    await log('editor', !!document.querySelector('.stage img'), document.querySelectorAll('.ds-item').length);
    await log('done', true);
  } catch (e) {
    await log('error', false, (e as Error)?.message ?? e);
  }
}
