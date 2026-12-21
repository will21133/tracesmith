// The image with calibration points, data points and the tool under the cursor.
// Coordinates: image pixels, x right, y down; pixel i covers [i, i+1).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Calibration, Dataset, Point, Project } from '../../core/model.ts';
import type { Rect } from '../../core/extract.ts';
import { mapper } from '../../core/calibrate.ts';
import { imageUrl } from './pixels.ts';
import { t } from './i18n.ts';

export type AxisKey = 'x1' | 'x2' | 'y1' | 'y2';
export type Tool = { kind: 'add' } | { kind: 'remove' } | { kind: 'pan' } | { kind: 'place'; axis: AxisKey } | { kind: 'pick' } | { kind: 'region' };

const LOUPE = 150;
const LOUPE_ZOOM = 4;

export function Stage({
  project,
  active,
  tool,
  region,
  onAdd,
  onMove,
  onRemove,
  onPlace,
  onMoveAxis,
  onPick,
  onRegion,
}: {
  project: Project;
  active: Dataset | null;
  tool: Tool;
  region: Rect | null;
  onAdd: (p: Point) => void;
  onMove: (index: number, p: Point, done: boolean) => void;
  onRemove: (indices: number[]) => void;
  onPlace: (axis: AxisKey, p: Point) => void;
  onMoveAxis: (axis: AxisKey, p: Point, done: boolean) => void;
  onPick: (p: Point) => void;
  onRegion: (r: Rect) => void;
}) {
  const img = project.image!;
  const box = useRef<HTMLDivElement>(null);
  const imgEl = useRef<HTMLImageElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const [avail, setAvail] = useState({ w: 800, h: 600 });
  const [zoom, setZoom] = useState<number | null>(null);
  const [hover, setHover] = useState<{ p: Point; cx: number; cy: number } | null>(null);
  const [space, setSpace] = useState(false);
  const drag = useRef<null | { kind: 'point'; index: number } | { kind: 'axis'; axis: AxisKey } | { kind: 'pan'; sx: number; sy: number; left: number; top: number } | { kind: 'region' | 'erase'; start: Point }>(null);
  const [rubber, setRubber] = useState<Rect | null>(null);
  const url = useMemo(() => imageUrl(img), [img]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setZoom(null), [img.data]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement).closest('input, textarea, select')) {
        e.preventDefault();
        setSpace(true);
      }
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const fit = Math.max(0.05, Math.min((avail.w - 48) / img.width, (avail.h - 48) / img.height, 2));
  const k = zoom ?? fit;
  const W = img.width * k;
  const H = img.height * k;

  const toImg = (e: { clientX: number; clientY: number }): Point => {
    const r = imgEl.current!.getBoundingClientRect();
    return { px: ((e.clientX - r.left) / r.width) * img.width, py: ((e.clientY - r.top) / r.height) * img.height };
  };
  const hitRadius = 7 / k;
  const nearestPoint = (p: Point) => {
    if (!active) return -1;
    let best = -1;
    let bd = hitRadius;
    active.points.forEach((q, i) => {
      const d = Math.hypot(q.px - p.px, q.py - p.py);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  const cal = project.calibration;
  const nearestAxis = (p: Point): AxisKey | null => {
    if (!cal) return null;
    for (const a of ['x1', 'x2', 'y1', 'y2'] as AxisKey[]) if (Math.hypot(cal[a].px - p.px, cal[a].py - p.py) < hitRadius * 1.3) return a;
    return null;
  };

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const el = box.current!;
    const nk = Math.max(0.05, Math.min(16, k * factor));
    const rect = el.getBoundingClientRect();
    const ox = (cx ?? rect.left + rect.width / 2) - rect.left + el.scrollLeft;
    const oy = (cy ?? rect.top + rect.height / 2) - rect.top + el.scrollTop;
    setZoom(nk);
    requestAnimationFrame(() => {
      el.scrollLeft = (ox * nk) / k - (ox - el.scrollLeft);
      el.scrollTop = (oy * nk) / k - (oy - el.scrollTop);
    });
  };

  // Loupe: magnified view around the cursor
  useEffect(() => {
    const c = loupe.current;
    if (!c || !hover || !imgEl.current?.complete) return;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, LOUPE, LOUPE);
    const span = LOUPE / LOUPE_ZOOM;
    ctx.drawImage(imgEl.current, hover.p.px - span / 2, hover.p.py - span / 2, span, span, 0, 0, LOUPE, LOUPE);
    ctx.strokeStyle = 'rgba(200,0,160,0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LOUPE / 2 + 0.5, 0);
    ctx.lineTo(LOUPE / 2 + 0.5, LOUPE);
    ctx.moveTo(0, LOUPE / 2 + 0.5);
    ctx.lineTo(LOUPE, LOUPE / 2 + 0.5);
    ctx.stroke();
  }, [hover]);

  const panning = tool.kind === 'pan' || space;
  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const p = toImg(e);
    if (panning) {
      const el = box.current!;
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, left: el.scrollLeft, top: el.scrollTop };
      return;
    }
    const ax = nearestAxis(p);
    if (ax && tool.kind !== 'place') {
      drag.current = { kind: 'axis', axis: ax };
      return;
    }
    switch (tool.kind) {
      case 'place':
        onPlace(tool.axis, p);
        return;
      case 'pick':
        onPick(p);
        return;
      case 'region':
        drag.current = { kind: 'region', start: p };
        return;
      case 'remove': {
        const i = nearestPoint(p);
        if (i >= 0) onRemove([i]);
        else drag.current = { kind: 'erase', start: p };
        return;
      }
      case 'add': {
        const i = nearestPoint(p);
        if (i >= 0) drag.current = { kind: 'point', index: i };
        else onAdd(p);
        return;
      }
    }
  };
  const onMoveEv = (e: React.MouseEvent) => {
    const p = toImg(e);
    setHover({ p, cx: e.clientX, cy: e.clientY });
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'pan') {
      box.current!.scrollLeft = d.left - (e.clientX - d.sx);
      box.current!.scrollTop = d.top - (e.clientY - d.sy);
    } else if (d.kind === 'point') onMove(d.index, p, false);
    else if (d.kind === 'axis') onMoveAxis(d.axis, p, false);
    else setRubber({ x: Math.min(d.start.px, p.px), y: Math.min(d.start.py, p.py), w: Math.abs(p.px - d.start.px), h: Math.abs(p.py - d.start.py) });
  };
  const onUp = (e: React.MouseEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const p = toImg(e);
    if (d.kind === 'point') onMove(d.index, p, true);
    else if (d.kind === 'axis') onMoveAxis(d.axis, p, true);
    else if ((d.kind === 'region' || d.kind === 'erase') && rubber) {
      if (rubber.w > 3 && rubber.h > 3) {
        if (d.kind === 'region') onRegion(rubber);
        else if (active) {
          const idx: number[] = [];
          active.points.forEach((q, i) => q.px >= rubber.x && q.px <= rubber.x + rubber.w && q.py >= rubber.y && q.py <= rubber.y + rubber.h && idx.push(i));
          if (idx.length) onRemove(idx);
        }
      }
      setRubber(null);
    }
  };

  const m = useMemo(() => {
    try {
      return cal ? mapper(cal) : null;
    } catch {
      return null;
    }
  }, [cal]);
  const readout = hover && m ? m.toData(hover.p.px, hover.p.py) : null;
  const r = 3.4 / k;
  const sw = 1.3 / k;
  const cursor = panning ? (drag.current?.kind === 'pan' ? 'grabbing' : 'grab') : tool.kind === 'remove' ? 'not-allowed' : 'crosshair';

  return (
    <div className="stage-area">
      <div
        className="stage"
        ref={box}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
          }
        }}
      >
        <div className="stage-inner" style={{ width: W, height: H }} onMouseDown={onDown} onMouseMove={onMoveEv} onMouseUp={onUp} onMouseLeave={() => setHover(null)}>
          <img ref={imgEl} src={url} width={W} height={H} alt={img.name} draggable={false} style={{ cursor }} />
          <svg className="stage-svg" viewBox={`0 0 ${img.width} ${img.height}`} width={W} height={H} style={{ cursor }}>
            {region && <rect x={region.x} y={region.y} width={region.w} height={region.h} className="region" strokeWidth={sw} />}
            {rubber && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} className={tool.kind === 'remove' ? 'rubber erase' : 'rubber'} strokeWidth={sw} />}
            {cal && <CalibrationMarks cal={cal} k={k} m={m} w={img.width} h={img.height} />}
            {project.datasets.map((d) => (
              <g key={d.id} opacity={active && d.id !== active.id ? 0.45 : 1}>
                {d.points.map((q, i) => (
                  <circle key={i} cx={q.px} cy={q.py} r={r} fill={d.color} stroke="#1A1A1A" strokeWidth={sw * 0.8} />
                ))}
              </g>
            ))}
          </svg>
        </div>
      </div>
      {hover && !drag.current && (
        <canvas ref={loupe} className="loupe" width={LOUPE} height={LOUPE} style={{ left: Math.min(hover.cx + 22, window.innerWidth - LOUPE - 12), top: Math.max(8, hover.cy - LOUPE - 22) }} />
      )}
      <footer className="figure-foot">
        <span className="muted mono">
          {hover ? `px ${hover.p.px.toFixed(1)}, ${hover.p.py.toFixed(1)}` : `${img.width} × ${img.height} px`}
          {readout && `  ·  x ${fmtR(readout.x)}, y ${fmtR(readout.y)}`}
        </span>
        <span className="spacer" />
        <span className="muted small keys">{t('keys')}</span>
        <button type="button" className="icon-btn" onClick={() => zoomAt(1 / 1.25)} aria-label={t('zoomOut')}>
          <Minus size={14} />
        </button>
        <button type="button" className="zoom-label" onClick={() => setZoom(zoom === null ? 1 : null)}>
          {zoom === null ? t('fitWindow') : `${Math.round(k * 100)}%`}
        </button>
        <button type="button" className="icon-btn" onClick={() => zoomAt(1.25)} aria-label={t('zoomIn')}>
          <Plus size={14} />
        </button>
      </footer>
    </div>
  );
}

const fmtR = (v: number) => (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : Number(v.toPrecision(5)).toString());

function CalibrationMarks({ cal, k, m, w, h }: { cal: Calibration; k: number; m: ReturnType<typeof mapper> | null; w: number; h: number }) {
  const s = 1 / k;
  const lines: [number, number, number, number][] = [];
  if (m) {
    const ys = [cal.y1.value, cal.y2.value].sort((a, b) => a - b);
    const xs = [cal.x1.value, cal.x2.value].sort((a, b) => a - b);
    for (const x of [cal.x1.value, cal.x2.value]) {
      const a = m.toPixel(x, ys[0]);
      const b = m.toPixel(x, ys[1]);
      lines.push([a.px, a.py, b.px, b.py]);
    }
    for (const y of [cal.y1.value, cal.y2.value]) {
      const a = m.toPixel(xs[0], y);
      const b = m.toPixel(xs[1], y);
      lines.push([a.px, a.py, b.px, b.py]);
    }
  }
  return (
    <g className="cal">
      {lines.map(([a, b, c, d], i) => (
        <line key={i} x1={a} y1={b} x2={c} y2={d} strokeWidth={s} strokeDasharray={`${4 * s} ${3 * s}`} />
      ))}
      {(['x1', 'x2', 'y1', 'y2'] as AxisKey[]).map((a) => {
        const q = cal[a];
        if (!Number.isFinite(q.px) || q.px < -w || q.py < -h) return null;
        return (
          <g key={a} transform={`translate(${q.px} ${q.py})`}>
            <circle r={7 * s} fill="none" strokeWidth={1.4 * s} />
            <line x1={-11 * s} x2={11 * s} y1={0} y2={0} strokeWidth={s} />
            <line y1={-11 * s} y2={11 * s} x1={0} x2={0} strokeWidth={s} />
            <text x={9 * s} y={-9 * s} fontSize={11 * s}>
              {a.toUpperCase()}
            </text>
          </g>
        );
      })}
    </g>
  );
}
