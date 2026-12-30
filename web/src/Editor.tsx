// Project editor: datasets on the left, the image in the middle, calibration,
// extraction and values on the right. Autosaves and picks up MCP changes.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Crosshair, Download, Eraser, Hand, ImagePlus, MousePointerClick, MoreHorizontal, Pipette, Plus, Redo2, Undo2, ScanSearch, Copy, Plug } from 'lucide-react';
import { newId, SERIES_COLORS, type Calibration, type Dataset, type Point, type Project } from '../../core/model.ts';
import { mapper, skewDegrees } from '../../core/calibrate.ts';
import { detectAxes, dominantColors, extractCurve, findBars, findMarkers, rgbToHex, type Rect, type RGBA } from '../../core/extract.ts';
import { fmt, precisionFor, zeroPixel } from '../../core/ops.ts';
import { api, ApiError } from './api.ts';
import { errText, getLang, setLang, t, useLang } from './i18n.ts';
import { Check, ColorInput, Confirm, Menu, NumberInput, Row, Section, Segmented, TextInput, toast } from './ui.tsx';
import { Stage, type AxisKey, type Tool } from './Stage.tsx';
import { AIDialog, ExportDialog, savedToast } from './dialogs.tsx';
import { imageFromFile, imagePixels } from './pixels.ts';
import { DesktopLink, ONLINE } from './online.tsx';

type Draft = Partial<Record<AxisKey, { px: number; py: number; value: number | null }>> & { xLog: boolean; yLog: boolean };

function draftOf(c: Calibration | null): Draft {
  if (!c) return { xLog: false, yLog: false };
  return { x1: { ...c.x1 }, x2: { ...c.x2 }, y1: { ...c.y1 }, y2: { ...c.y2 }, xLog: c.xLog, yLog: c.yLog };
}
/** A complete, valid calibration from the draft, or null. */
function complete(d: Draft): Calibration | null {
  const keys: AxisKey[] = ['x1', 'x2', 'y1', 'y2'];
  if (!keys.every((k) => d[k] && d[k]!.value !== null && Number.isFinite(d[k]!.value))) return null;
  const c = { x1: d.x1 as any, x2: d.x2 as any, y1: d.y1 as any, y2: d.y2 as any, xLog: d.xLog, yLog: d.yLog } as Calibration;
  try {
    mapper(c);
    return c;
  } catch {
    return null;
  }
}

export function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const lang = useLang();
  const [project, setProject] = useState<Project | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>({ kind: 'add' });
  const [draft, setDraft] = useState<Draft>({ xLog: false, yLog: false });
  const [dialog, setDialog] = useState<null | 'export' | 'ai' | { confirm: string; run: () => void }>(null);
  const [auto, setAuto] = useState<{ mode: 'curve' | 'markers' | 'bars'; orient: 'auto' | 'v' | 'h'; whole: boolean; target: string; tolerance: number; step: number; area: 'plot' | 'all' | 'draw'; region: Rect | null }>({ mode: 'curve', orient: 'auto', whole: false, target: '#D55E00', tolerance: 40, step: 5, area: 'plot', region: null });
  const [colors, setColors] = useState<string[]>([]);
  const [, force] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const ref = useRef({ project: null as Project | null, rev: 0, dirty: false, saving: null as Promise<void> | null, past: [] as Project[], future: [] as Project[], key: '', at: 0 });

  // ---------- Load, save, sync (same pattern as Plotsmith) ----------
  useEffect(() => {
    let live = true;
    api.get(id).then(
      (r) => {
        if (!live) return;
        ref.current = { ...ref.current, project: r.project, rev: r.rev, dirty: false, past: [], future: [] };
        setProject(r.project);
        setDraft(draftOf(r.project.calibration));
        setActiveId(r.project.datasets[0]?.id ?? null);
        if (!r.project.calibration && r.project.image) setTool({ kind: 'place', axis: 'x1' });
      },
      (e) => {
        toast(errText(e), 'error');
        onBack();
      },
    );
    return () => {
      live = false;
    };
  }, [id, onBack]);

  const save = useCallback(async () => {
    const st = ref.current;
    if (!st.project || !st.dirty) return;
    if (st.saving) {
      await st.saving;
      return save();
    }
    const snapshot = st.project;
    st.dirty = false;
    setStatus('saving');
    st.saving = (async () => {
      try {
        st.rev = (await api.put(id, snapshot, st.rev)).rev;
        if (!st.dirty) setStatus('saved');
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          const r = await api.get(id);
          st.project = r.project;
          st.rev = r.rev;
          st.dirty = false;
          setProject(r.project);
          setDraft(draftOf(r.project.calibration));
          setStatus('saved');
          toast(t('conflict'));
        } else {
          st.dirty = true;
          setStatus('error');
          toast(errText(e), 'error');
        }
      } finally {
        st.saving = null;
      }
    })();
    await st.saving;
  }, [id]);
  const flush = useCallback(async () => {
    await save();
    if (ref.current.saving) await ref.current.saving;
  }, [save]);
  useEffect(() => {
    if (!project || !ref.current.dirty) return;
    const h = setTimeout(save, 400);
    return () => clearTimeout(h);
  }, [project, save]);
  useEffect(() => {
    const h = setInterval(async () => {
      const st = ref.current;
      if (!st.project || st.dirty || st.saving || document.hidden) return;
      try {
        const { rev } = await api.rev(id);
        if (rev !== st.rev) {
          const r = await api.get(id);
          if (st.dirty || st.saving) return;
          st.past = [...st.past, st.project].slice(-100);
          st.future = [];
          st.project = r.project;
          st.rev = r.rev;
          setProject(r.project);
          setDraft(draftOf(r.project.calibration));
          setActiveId((a) => (r.project.datasets.some((d) => d.id === a) ? a : (r.project.datasets[r.project.datasets.length - 1]?.id ?? null)));
          toast(t('changedElsewhere'));
        }
      } catch {
        /* try again */
      }
    }, 1500);
    return () => clearInterval(h);
  }, [id]);

  const update = useCallback((fn: (p: Project) => Project, key = '') => {
    const st = ref.current;
    if (!st.project) return;
    let next: Project;
    try {
      next = fn(st.project);
    } catch (e) {
      toast(errText(e), 'error');
      return;
    }
    if (next === st.project) return;
    const now = Date.now();
    if (!(key && key === st.key && now - st.at < 1200)) st.past = [...st.past, st.project].slice(-100);
    st.key = key;
    st.at = now;
    st.future = [];
    st.project = next;
    st.dirty = true;
    setProject(next);
  }, []);
  const undo = useCallback(() => {
    const st = ref.current;
    const prev = st.past.pop();
    if (!prev || !st.project) return;
    st.future.push(st.project);
    st.project = prev;
    st.dirty = true;
    st.key = '';
    setProject(prev);
    setDraft(draftOf(prev.calibration));
    force((x) => x + 1);
  }, []);
  const redo = useCallback(() => {
    const st = ref.current;
    const next = st.future.pop();
    if (!next || !st.project) return;
    st.past.push(st.project);
    st.project = next;
    st.dirty = true;
    st.key = '';
    setProject(next);
    setDraft(draftOf(next.calibration));
    force((x) => x + 1);
  }, []);

  const active = project?.datasets.find((d) => d.id === activeId) ?? null;
  const updateActive = (fn: (d: Dataset) => Dataset, key?: string) => active && update((p) => ({ ...p, datasets: p.datasets.map((d) => (d.id === active.id ? fn(d) : d)) }), key);

  // ---------- Calibration ----------
  const applyDraft = (d: Draft, key?: string) => {
    setDraft(d);
    const c = complete(d);
    const cur = ref.current.project?.calibration ?? null;
    if (c && JSON.stringify(c) !== JSON.stringify(cur)) update((p) => ({ ...p, calibration: c }), key);
    if (!c && cur) update((p) => ({ ...p, calibration: null }), key);
  };
  const ORDER: AxisKey[] = ['x1', 'x2', 'y1', 'y2'];
  const place = (axis: AxisKey, p: Point) => {
    applyDraft({ ...draft, [axis]: { px: p.px, py: p.py, value: draft[axis]?.value ?? null } });
    const next = ORDER.find((a, i) => i > ORDER.indexOf(axis) && !draft[a]);
    setTool(next ? { kind: 'place', axis: next } : { kind: 'add' });
    setTimeout(() => document.getElementById(`cal-${axis}`)?.querySelector('input')?.focus(), 30);
  };

  const pixelsRef = useRef<RGBA | null>(null);
  useEffect(() => {
    pixelsRef.current = null;
    if (!project?.image) return;
    imagePixels(project.image).then((img) => {
      pixelsRef.current = img;
      const a = detectAxes(img);
      setColors(dominantColors(img, 10, a?.plot ?? null).filter((c) => !c.neutral).map((c) => c.color).slice(0, 6));
    }, () => {});
  }, [project?.image]);

  const findAxes = () => {
    const img = pixelsRef.current;
    if (!img) return;
    const a = detectAxes(img);
    if (!a || a.xTicks.length < 2 || a.yTicks.length < 2) {
      toast(getLang() === 'zh' ? '没有找到清晰的坐标轴和刻度，请手动放置参考点。' : 'No clear axes and ticks were found. Place the reference points by hand.', 'error');
      return;
    }
    const xt = a.xTicks;
    const yt = a.yTicks;
    applyDraft({
      ...draft,
      x1: { px: xt[0], py: a.xAxisY, value: draft.x1?.value ?? null },
      x2: { px: xt[xt.length - 1], py: a.xAxisY, value: draft.x2?.value ?? null },
      y1: { px: a.yAxisX, py: yt[yt.length - 1], value: draft.y1?.value ?? null },
      y2: { px: a.yAxisX, py: yt[0], value: draft.y2?.value ?? null },
    });
    setAuto((s) => ({ ...s, area: 'plot' }));
    setTool({ kind: 'add' });
    setTimeout(() => document.getElementById('cal-x1')?.querySelector('input')?.focus(), 30);
  };

  // ---------- Datasets ----------
  const addDataset = () => {
    const project = ref.current.project;
    if (!project) return;
    const n = project.datasets.length;
    const used = new Set(project.datasets.map((x) => x.color.toUpperCase()));
    const color = SERIES_COLORS.find((c) => !used.has(c)) ?? SERIES_COLORS[n % SERIES_COLORS.length];
    const d: Dataset = { id: newId('ds'), name: `${lang === 'zh' ? '数据' : 'Data'} ${n + 1}`, color, points: [], auto: null };
    update((p) => ({ ...p, datasets: [...p.datasets, d] }));
    setActiveId(d.id);
    setTool({ kind: 'add' });
    return d;
  };
  const ensureActive = () => active ?? addDataset() ?? null;

  const plotRegion = (): Rect | null => {
    const img = pixelsRef.current;
    if (!img) return null;
    if (auto.area === 'all') return null;
    if (auto.area === 'draw') return auto.region;
    const a = detectAxes(img);
    if (a) return { x: a.plot.x + 3, y: a.plot.y, w: a.plot.w - 3, h: a.plot.h - 3 };
    return null;
  };
  const runAuto = () => {
    const img = pixelsRef.current;
    // A different colour than the active dataset was made from goes into a new dataset
    const reuse = active && (active.points.length === 0 || active.auto?.target === auto.target);
    const d = reuse ? active : addDataset();
    if (!img || !d) return;
    const region = plotRegion();
    // Marker symbols with a label beside them are legend entries, not data
    const found: { points: Point[]; legend: Point[]; orient?: 'v' | 'h'; floating?: number } = auto.mode === 'curve' ? { points: extractCurve(img, auto.target, auto.tolerance, auto.step, region), legend: [] } : auto.mode === 'bars' ? findBars(img, auto.target, auto.tolerance, region, { orient: auto.orient, zero: ref.current.project && zeroPixel(ref.current.project) }) : findMarkers(img, auto.target, auto.tolerance, region);
    const pts = found.points;
    if (!pts.length) return toast(t('noneFound'), 'error');
    update((p) => ({ ...p, datasets: p.datasets.map((x) => (x.id === d.id ? { ...x, color: auto.target, points: pts, auto: { mode: auto.mode, target: auto.target, tolerance: auto.tolerance, step: auto.step, region, ...(found.orient ? { orient: found.orient, whole: auto.whole } : {}) } } : x)) }));
    if (found.floating) return toast(t('foundStacked', { n: pts.length, k: found.floating }));
    toast(found.legend.length ? t('foundLegend', { n: pts.length, k: found.legend.length }) : t('found', { n: pts.length }));
  };

  const pick = (p: Point) => {
    const img = pixelsRef.current;
    if (!img) return;
    const x = Math.floor(p.px);
    const y = Math.floor(p.py);
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
    const i = (y * img.width + x) * 4;
    setAuto((s) => ({ ...s, target: rgbToHex(img.data[i], img.data[i + 1], img.data[i + 2]) }));
    setTool({ kind: 'add' });
  };

  const loadImage = async (f: Blob & { name?: string }) => {
    try {
      const image = await imageFromFile(f);
      const had = !!ref.current.project?.image;
      update((p) => ({ ...p, image, calibration: had ? null : p.calibration, datasets: had ? p.datasets.map((d) => ({ ...d, points: [] })) : p.datasets }));
      setDraft({ xLog: false, yLog: false });
      setTool({ kind: 'place', axis: 'x1' });
    } catch (e) {
      toast(errText(e), 'error');
    }
  };

  // ---------- Keyboard, paste, menu ----------
  const commands = useRef<Record<string, () => void>>({});
  commands.current = {
    undo,
    redo,
    home: onBack,
    connectAI: () => setDialog('ai'),
    openImage: () => fileInput.current?.click(),
    exportCsv: () => setDialog('export'),
    saveProject: async () => {
      await flush();
      api.saveProjectFile(id).then(savedToast, (e) => toast(errText(e), 'error'));
    },
    addDataset: () => void addDataset(),
  };
  useEffect(() => {
    (window as any).__tracesmithEditor = (cmd: string) => commands.current[cmd]?.();
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z' && !typing) {
        e.preventDefault();
        (e.shiftKey ? redo : undo)();
      } else if (mod && k === 'y' && !typing) {
        e.preventDefault();
        redo();
      } else if (mod && k === 'e') {
        e.preventDefault();
        setDialog('export');
      } else if (mod && k === 's') {
        e.preventDefault();
        flush();
      } else if (!mod && !typing) {
        if (k === 'a') setTool({ kind: 'add' });
        else if (k === 'r' || k === 'd') setTool({ kind: 'remove' });
        else if (k === 'escape') setTool({ kind: 'add' });
      }
    };
    const paste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea')) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        (commands.current as any).loadFile?.(file);
      }
    };
    window.addEventListener('keydown', key);
    document.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', key);
      document.removeEventListener('paste', paste);
      (window as any).__tracesmithEditor = null;
    };
  }, [undo, redo, flush]);
  (commands.current as any).loadFile = loadImage;

  const vals = useMemo(() => {
    if (!project?.calibration || !active) return null;
    try {
      const m = mapper(project.calibration);
      return active.points.map((q) => m.toData(q.px, q.py)).sort((a, b) => a.x - b.x);
    } catch {
      return null;
    }
  }, [project?.calibration, active]);
  const prec = project ? precisionFor(project) : { x: 6, y: 6 };

  if (!project) return <div className="loading" />;
  const canUndo = ref.current.past.length > 0;
  const canRedo = ref.current.future.length > 0;
  const skew = project.calibration ? Math.abs(Math.abs(skewDegrees(project.calibration)) - 90) : 0;

  return (
    <div className="editor">
      <header className="toolbar">
        <button type="button" className="icon-btn" onClick={onBack} title={t('back')} aria-label={t('back')}>
          <ChevronLeft size={18} />
        </button>
        <TextInput className="project-name" value={project.name} onChange={(v) => v.trim() && update((p) => ({ ...p, name: v.trim() }))} />
        <span className="tb-sep" />
        <button type="button" className="icon-btn" disabled={!canUndo} onClick={undo} title={`${t('undo')} (⌘Z)`} aria-label={t('undo')}>
          <Undo2 size={16} />
        </button>
        <button type="button" className="icon-btn" disabled={!canRedo} onClick={redo} title={`${t('redo')} (⇧⌘Z)`} aria-label={t('redo')}>
          <Redo2 size={16} />
        </button>
        <span className="tb-sep" />
        <button type="button" className="tb-btn" onClick={() => fileInput.current?.click()}>
          <ImagePlus size={15} />
          {project.image ? t('replaceImage') : t('loadImage')}
        </button>
        <input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,.png,.jpg,.jpeg" onChange={(e) => (e.target.files?.[0] && loadImage(e.target.files[0]), (e.target.value = ''))} />
        {project.image && (
          <span className="tools" role="radiogroup">
            <ToolBtn on={tool.kind === 'add'} onClick={() => setTool({ kind: 'add' })} icon={<MousePointerClick size={15} />} label={`${t('toolAdd')} (A)`} />
            <ToolBtn on={tool.kind === 'remove'} onClick={() => setTool({ kind: 'remove' })} icon={<Eraser size={15} />} label={`${t('toolRemove')} (R)`} />
            <ToolBtn on={tool.kind === 'pan'} onClick={() => setTool({ kind: 'pan' })} icon={<Hand size={15} />} label={t('toolPan')} />
          </span>
        )}
        <button type="button" className="tb-btn" disabled={!project.calibration || !project.datasets.some((d) => d.points.length)} onClick={() => setDialog('export')}>
          <Download size={15} />
          {t('exportCsv')}
        </button>
        <span className="spacer" />
        <span className={`save-status ${status}`}>{status === 'saving' ? t('saving') : status === 'error' ? t('saveFailed') : t('saved')}</span>
        {ONLINE ? <DesktopLink app="tracesmith" className="tb-btn" size={15} /> : (<button type="button" className="tb-btn" onClick={() => setDialog('ai')}>
          <Plug size={15} />
          {t('connectAI')}
        </button>)}
        <button type="button" className="tb-btn lang" onClick={() => setLang(getLang() === 'zh' ? 'en' : 'zh')} title={t('language')}>
          {lang === 'zh' ? 'EN' : '中文'}
        </button>
      </header>

      <div className="workspace">
        <nav className="sidebar">
          <div className="side-head">
            <span>{t('datasets')}</span>
            <button type="button" className="icon-btn" onClick={() => addDataset()} disabled={!project.image} title={t('addDataset')} aria-label={t('addDataset')}>
              <Plus size={14} />
            </button>
          </div>
          {project.datasets.map((d) => (
            <div
              key={d.id}
              className={`side-item ds-item${d.id === activeId ? ' active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => setActiveId(d.id)}
              onKeyDown={(e) => e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setActiveId(d.id))}
            >
              <span className="swatch" style={{ background: d.color }} />
              <span className="side-name" title={d.name}>
                {d.name}
              </span>
              <span className="count">{d.points.length}</span>
              <span className="side-actions" onClick={(e) => e.stopPropagation()}>
                <Menu
                  trigger={(open) => (
                    <button type="button" className="icon-btn" onClick={open} aria-label={t('more')}>
                      <MoreHorizontal size={14} />
                    </button>
                  )}
                  items={[
                    { label: t('clearPoints'), run: () => update((p) => ({ ...p, datasets: p.datasets.map((x) => (x.id === d.id ? { ...x, points: [] } : x)) })) },
                    { label: t('delete'), danger: true, run: () => setDialog({ confirm: d.name, run: () => update((p) => ({ ...p, datasets: p.datasets.filter((x) => x.id !== d.id) })) }) },
                  ]}
                />
              </span>
            </div>
          ))}
          {project.datasets.length === 0 && project.image && <p className="muted small side-note">{t('noDataset')}</p>}
          <div className="side-head">
            <span>{t('source')}</span>
          </div>
          <div className="side-field">
            <TextInput value={project.source} placeholder={t('sourceHint')} onChange={(v) => update((p) => ({ ...p, source: v }))} />
          </div>
        </nav>

        <main className="main">
          {project.image ? (
            <Stage
              project={project}
              active={active}
              tool={tool}
              region={auto.area === 'draw' ? auto.region : null}
              onAdd={(p) => {
                const d = ensureActive();
                if (!d) return;
                update((pr) => ({ ...pr, datasets: pr.datasets.map((x) => (x.id === d.id ? { ...x, points: [...x.points, p] } : x)) }));
              }}
              onMove={(i, p) => updateActive((d) => ({ ...d, points: d.points.map((q, j) => (j === i ? p : q)) }), `move.${i}`)}
              onRemove={(idx) => updateActive((d) => ({ ...d, points: d.points.filter((_, j) => !idx.includes(j)) }))}
              onPlace={place}
              onMoveAxis={(a, p) => applyDraft({ ...draft, [a]: { px: p.px, py: p.py, value: draft[a]?.value ?? null } }, `axis.${a}`)}
              onPick={pick}
              onRegion={(r) => {
                setAuto((s) => ({ ...s, region: r, area: 'draw' }));
                setTool({ kind: 'add' });
              }}
            />
          ) : (
            <DropZone onFile={loadImage} onOpen={() => fileInput.current?.click()} />
          )}
        </main>

        {project.image && (
          <aside className="panel">
            <div className="inspector">
              <Section title={`${t('axes')} · ${project.calibration ? t('calibrated') : t('notCalibrated')}`} id="sec-axes">
                {!project.calibration && <p className="muted small">{t('calibrationHint')}</p>}
                {ORDER.map((a) => (
                  <div className="cal-row" id={`cal-${a}`} key={a}>
                    <span className="cal-key">{a.toUpperCase()}</span>
                    <NumberInput value={draft[a]?.value ?? null} nullable placeholder={t('value')} onChange={(v) => applyDraft({ ...draft, [a]: { px: draft[a]?.px ?? NaN, py: draft[a]?.py ?? NaN, value: v } })} />
                    <button type="button" className={`btn small${tool.kind === 'place' && tool.axis === a ? ' primary' : ''}`} onClick={() => setTool({ kind: 'place', axis: a })} title={draft[a] && Number.isFinite(draft[a]!.px) ? `${draft[a]!.px.toFixed(1)}, ${draft[a]!.py.toFixed(1)} px` : ''}>
                      <Crosshair size={13} />
                      {tool.kind === 'place' && tool.axis === a ? t('placing') : t('place')}
                    </button>
                  </div>
                ))}
                <div className="checks">
                  <Check label={`X ${t('logScale')}`} checked={draft.xLog} onChange={(v) => applyDraft({ ...draft, xLog: v })} />
                  <Check label={`Y ${t('logScale')}`} checked={draft.yLog} onChange={(v) => applyDraft({ ...draft, yLog: v })} />
                  <span className="spacer" />
                  <button type="button" className="btn small" onClick={findAxes}>
                    <ScanSearch size={13} />
                    {t('detectAxes')}
                  </button>
                </div>
                {skew > 2 && <p className="error small">{t('skewWarn')}</p>}
                <Row label={t('xTitle')}>
                  <TextInput value={project.axes.x} placeholder={t('axisTitleHint')} onChange={(v) => update((p) => ({ ...p, axes: { ...p.axes, x: v.trim() } }))} />
                </Row>
                <Row label={t('yTitle')}>
                  <TextInput value={project.axes.y} placeholder={t('axisTitleHint')} onChange={(v) => update((p) => ({ ...p, axes: { ...p.axes, y: v.trim() } }))} />
                </Row>
              </Section>

              {active && (
                <Section title={`${t('dataset')}: ${active.name}`} id="sec-dataset">
                  <Row label={t('name')}>
                    <TextInput value={active.name} onChange={(v) => v.trim() && updateActive((d) => ({ ...d, name: v.trim() }))} />
                  </Row>
                  <Row label={t('color')}>
                    <ColorInput value={active.color} auto={active.color} onChange={(v) => v && updateActive((d) => ({ ...d, color: v }), 'color')} />
                  </Row>
                </Section>
              )}

              <Section title={t('autoExtract')} id="sec-auto">
                <Row label={t('mode')}>
                  <Segmented value={auto.mode} options={[{ value: 'curve', label: t('curve') }, { value: 'markers', label: t('markers') }, { value: 'bars', label: t('bars') }]} onChange={(v) => setAuto({ ...auto, mode: v })} />
                </Row>
                <Row label={t('targetColor')}>
                  <span className="pick-row">
                    <span className="swatch big" style={{ background: auto.target }} />
                    <span className="mono small">{auto.target}</span>
                    <span className="spacer" />
                    <button type="button" className={`btn small${tool.kind === 'pick' ? ' primary' : ''}`} onClick={() => setTool({ kind: 'pick' })} title={t('pickColor')} aria-label={t('pickColor')}>
                      <Pipette size={13} />
                    </button>
                  </span>
                </Row>
                {colors.length > 0 && (
                  <div className="chips">
                    {colors.map((c) => (
                      <button type="button" key={c} className={`sw${c === auto.target ? ' on' : ''}`} style={{ background: c }} onClick={() => setAuto({ ...auto, target: c })} aria-label={c} title={c} />
                    ))}
                  </div>
                )}
                <div className="pair">
                  <Row label={t('tolerance')}>
                    <NumberInput value={auto.tolerance} min={1} max={200} step={5} onChange={(v) => setAuto({ ...auto, tolerance: v ?? 40 })} />
                  </Row>
                  {auto.mode === 'curve' && (
                    <Row label={t('step')}>
                      <NumberInput value={auto.step} min={1} max={200} step={1} suffix="px" onChange={(v) => setAuto({ ...auto, step: Math.round(v ?? 5) })} />
                    </Row>
                  )}
                </div>
                {auto.mode === 'bars' && (
                  <>
                    <Row label={t('barDirection')}>
                      <Segmented value={auto.orient} options={[{ value: 'auto', label: t('barAuto') }, { value: 'v', label: t('barUpright') }, { value: 'h', label: t('barLying') }]} onChange={(v) => setAuto({ ...auto, orient: v })} />
                    </Row>
                    <label className="check">
                      <input type="checkbox" checked={auto.whole} onChange={(e) => (setAuto({ ...auto, whole: e.target.checked }), active?.auto?.mode === 'bars' && updateActive((d) => ({ ...d, auto: d.auto && { ...d.auto, whole: e.target.checked } })))} />
                      {t('barWhole')}
                    </label>
                    <p className="muted small">{t('barHint')}</p>
                  </>
                )}
                <Row label={t('region')}>
                  <Segmented
                    value={auto.area}
                    options={[{ value: 'plot', label: t('regionPlot') }, { value: 'all', label: t('regionAll') }, { value: 'draw', label: t('regionDraw') }]}
                    onChange={(v) => {
                      setAuto({ ...auto, area: v });
                      if (v === 'draw') setTool({ kind: 'region' });
                    }}
                  />
                </Row>
                <button type="button" className="btn primary wide" onClick={runAuto}>
                  {t('run')}
                </button>
              </Section>

              <Section
                title={`${t('values')}${active ? ` · ${t('pointsCount', { n: active.points.length })}` : ''}`}
                id="sec-values"
                extra={
                  vals && vals.length > 0 ? (
                    <button
                      type="button"
                      className="icon-btn"
                      title={t('copyValues')}
                      aria-label={t('copyValues')}
                      onClick={() => navigator.clipboard?.writeText(['x\ty', ...vals.map((v) => `${fmt(v.x, prec.x)}\t${fmt(v.y, prec.y)}`)].join('\n')).then(() => toast(t('copied')), () => {})}
                    >
                      <Copy size={13} />
                    </button>
                  ) : null
                }
              >
                {!project.calibration ? (
                  <p className="muted small">{t('calibrateFirst')}</p>
                ) : vals && vals.length ? (
                  <div className="values">
                    <table>
                      <thead>
                        <tr>
                          <th>x</th>
                          <th>y</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vals.slice(0, 500).map((v, i) => (
                          <tr key={i}>
                            <td>{fmt(v.x, prec.x)}</td>
                            <td>{fmt(v.y, prec.y)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </Section>
            </div>
          </aside>
        )}
      </div>

      {dialog === 'export' && <ExportDialog projectId={id} name={project.name} flush={flush} onClose={() => setDialog(null)} />}
      {dialog === 'ai' && <AIDialog onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && <Confirm title={`${t('delete')} “${dialog.confirm}”?`} danger onConfirm={dialog.run} onClose={() => setDialog(null)} />}
    </div>
  );
}

function ToolBtn({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`tool${on ? ' on' : ''}`} onClick={onClick} title={label} aria-label={label}>
      {icon}
    </button>
  );
}

function DropZone({ onFile, onOpen }: { onFile: (f: File) => void; onOpen: () => void }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`dropzone${over ? ' over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
    >
      <ImagePlus size={28} />
      <p>{t('dropImage')}</p>
      <button type="button" className="btn primary" onClick={onOpen}>
        {t('loadImage')}
      </button>
      <p className="muted small">{t('imageHint')}</p>
    </div>
  );
}
