// Tracesmith MCP server: lets an AI assistant digitize a chart image.
// The assistant looks at the image (with pixel rulers and zoom), sets the axis
// calibration from tick labels it reads, extracts curves or markers by colour,
// checks the overlay, and exports CSV. The user sees every step in the app.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { readFileSync, statSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, extname, basename, dirname, isAbsolute, join } from 'node:path';
import { homedir } from 'node:os';
import { APP_VERSION, SERIES_COLORS, UserError, emptyProject, findDataset, newId, type Project, type Calibration } from '../core/model.ts';
import { mapper, skewDegrees, tiltDegrees } from '../core/calibrate.ts';
import { detectAxes, dominantColors, extractCurve, findBars, findMarkers, type RGBA, type Rect } from '../core/extract.ts';
import { label } from '../core/synth.ts';
import { fmt, outline, precisionFor, toCsv, values, zeroPixel } from '../core/ops.ts';
import { Store } from '../app/store.ts';
import { decodeImage, downscale, encodePng, overlay } from '../app/image.ts';
import { exampleProject } from '../app/example.ts';

const MAX_IMAGE = 50 * 1024 * 1024;

export function createMcpServer(store: Store): McpServer {
  const server = new McpServer(
    { name: 'tracesmith', version: APP_VERSION },
    {
      instructions:
        'Tracesmith extracts numbers from chart images. Flow: create_project → load_image (a PNG/JPEG path) → view with rulers to read pixel positions (zoom with crop to be precise) → detect_axes to get axis lines and tick pixels → set_calibration with two known values on each axis (pixel position + value read from tick labels) → view again to confirm the magenta dashed lines pass through those ticks → list_colors → auto_extract (curve or markers) or add_points → view to check the points sit on the data → get_data / export_csv. Pixel coordinates: x to the right, y downward, origin at the top-left of the full-size image.',
    },
  );
  const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
  const fail = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: e instanceof UserError ? e.message : `Unexpected error: ${(e as Error)?.message ?? e}` }] });
  const wrap =
    <A,>(fn: (a: A) => Promise<unknown> | unknown) =>
    async (a: A) => {
      try {
        const r = await fn(a);
        if (r && typeof r === 'object' && 'content' in (r as any)) return r as any;
        return ok(r);
      } catch (e) {
        return fail(e);
      }
    };
  const edit = <T,>(id: string, fn: (p: Project) => { project: Project; result: T }): T => {
    const p = store.read(id);
    const { project, result } = fn(p);
    store.write(id, project);
    return result;
  };
  const exportRoot = () => process.env.TRACESMITH_EXPORT_DIR || join(homedir(), 'Downloads');

  // Decoded images, keyed by project id and image size + data length
  const cache = new Map<string, RGBA>();
  const pixels = (id: string, p: Project): RGBA => {
    if (!p.image) throw new UserError('This project has no image yet. Use load_image first.');
    const key = `${id}:${p.image.width}x${p.image.height}:${p.image.data.length}:${p.image.data.slice(-64)}`;
    let img = cache.get(key);
    if (!img) {
      img = decodeImage(Buffer.from(p.image.data, 'base64'));
      cache.clear();
      cache.set(key, img);
    }
    return img;
  };
  const plotRegion = (img: RGBA, p: Project): Rect => {
    const a = detectAxes(img);
    if (a) return { x: a.plot.x + 3, y: a.plot.y, w: a.plot.w - 3, h: a.plot.h - 3 };
    if (p.calibration) {
      const c = p.calibration;
      const xs = [c.x1.px, c.x2.px, c.y1.px, c.y2.px];
      const ys = [c.x1.py, c.x2.py, c.y1.py, c.y2.py];
      return { x: Math.min(...xs) + 2, y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + img.width * 0.05, h: Math.max(...ys) - Math.min(...ys) - 2 };
    }
    return { x: 0, y: 0, w: img.width, h: img.height };
  };
  const image = (img: RGBA) => ({ type: 'image' as const, data: encodePng(img).toString('base64'), mimeType: 'image/png' });

  /** Draw pixel-coordinate rulers along the top and left edges (labels in original pixels). */
  const rulers = (img: RGBA, scale: number, offX: number, offY: number) => {
    const out: RGBA = { width: img.width + 46, height: img.height + 22, data: new Uint8Array((img.width + 46) * (img.height + 22) * 4).fill(255) };
    for (let y = 0; y < img.height; y++) out.data.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((y + 22) * out.width + 46) * 4);
    const span = Math.max(img.width, img.height) / scale;
    const stepOrig = [10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => span / s <= 14) ?? 2000;
    const tick = (x: number, y: number) => {
      const i = (y * out.width + x) * 4;
      out.data[i] = 200;
      out.data[i + 1] = 0;
      out.data[i + 2] = 160;
    };
    for (let v = Math.ceil(offX / stepOrig) * stepOrig; (v - offX) * scale < img.width; v += stepOrig) {
      const x = Math.round((v - offX) * scale) + 46;
      for (let y = 14; y < out.height; y += y < 22 ? 1 : 6) tick(x, y);
      label(out, String(v), x, 7, 1, '#C800A0');
    }
    for (let v = Math.ceil(offY / stepOrig) * stepOrig; (v - offY) * scale < img.height; v += stepOrig) {
      const y = Math.round((v - offY) * scale) + 22;
      for (let x = 38; x < out.width; x += x < 46 ? 1 : 6) tick(x, y);
      label(out, String(v), 19, y, 1, '#C800A0');
    }
    return out;
  };

  const pid = z.string().describe('Project id');
  const pxPoint = z.object({ px: z.number().describe('pixel x (from the left)'), py: z.number().describe('pixel y (from the top)'), value: z.number().describe('axis value at this pixel') });
  const regionSchema = z
    .object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() })
    .describe('Rectangle in image pixels (x, y = top-left corner)');

  server.registerTool(
    'list_projects',
    { title: 'List projects', description: 'List Tracesmith projects, most recent first.', inputSchema: {}, annotations: { readOnlyHint: true } },
    wrap(() => store.list().map((p) => ({ id: p.id, name: p.name, image: p.image, datasets: p.datasets, points: p.points, modified: new Date(p.modified).toISOString() }))),
  );

  server.registerTool(
    'create_project',
    {
      title: 'Create project',
      description: 'Create a project. example=true gives a calibrated example chart with one curve already extracted.',
      inputSchema: { name: z.string().max(200), source: z.string().max(1000).optional().describe('Where the figure comes from, e.g. "Smith et al. 2021, Fig. 3b" (saved for reproducibility)'), example: z.boolean().optional() },
    },
    wrap(({ name, source, example }: { name: string; source?: string; example?: boolean }) => {
      const p = example ? { ...exampleProject('en'), name } : emptyProject(name);
      if (source) p.source = source;
      const id = store.create(p);
      return { id, ...outline(p) };
    }),
  );

  server.registerTool(
    'get_project',
    { title: 'Get project', description: 'Image size, calibration and datasets of a project.', inputSchema: { project_id: pid }, annotations: { readOnlyHint: true } },
    wrap(({ project_id }: { project_id: string }) => ({ id: project_id, ...outline(store.read(project_id)) })),
  );

  server.registerTool(
    'load_image',
    {
      title: 'Load image',
      description: 'Load a chart image (PNG or JPEG file path) into the project. Returns the image with pixel rulers, its size, a guess of the axis lines and the main colours. Replaces any previous image and clears the calibration.',
      inputSchema: { project_id: pid, path: z.string().describe('Absolute path to a .png, .jpg or .jpeg file') },
    },
    wrap(({ project_id, path }: { project_id: string; path: string }) => {
      const file = isAbsolute(path) ? path : resolve(path);
      let st;
      try {
        st = statSync(file);
      } catch {
        throw new UserError(`File not found: ${file}`);
      }
      if (st.size > MAX_IMAGE) throw new UserError('The image is larger than 50 MB.');
      const buf = readFileSync(file);
      const img = decodeImage(buf);
      const p = edit(project_id, (q) => {
        const next: Project = {
          ...q,
          image: { name: basename(file), mime: img.mime, width: img.width, height: img.height, data: buf.toString('base64') },
          calibration: null,
          datasets: q.datasets.map((d) => ({ ...d, points: [] })),
        };
        return { project: next, result: next };
      });
      const a = detectAxes(img);
      const { img: small, scale } = downscale(img, 1200);
      return {
        content: [
          image(rulers(small, scale, 0, 0)),
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
                width: img.width,
                height: img.height,
                axes_guess: a && { x_axis_row: a.xAxisY, y_axis_column: a.yAxisX, plot_box: a.plot, x_tick_pixels: a.xTicks.map((v) => Math.round(v)), y_tick_pixels: a.yTicks.map((v) => Math.round(v)) },
                colors: dominantColors(img, 8, a ? a.plot : null),
                next: 'Read two tick labels on each axis, then set_calibration. Use view with crop to zoom in.',
                datasets_cleared: p.datasets.length > 0,
              },
              null,
              1,
            ),
          },
        ],
      };
    }),
  );

  server.registerTool(
    'view',
    {
      title: 'View image',
      description:
        'Look at the image with the calibration (magenta crosshairs and dashed lines through the reference values) and all extracted points drawn on it. Pixel rulers along the top and left show full-size image coordinates. Use crop to zoom into a region (e.g. around tick labels) for precise positions.',
      inputSchema: { project_id: pid, crop: regionSchema.optional(), max_side: z.number().min(200).max(2000).optional().describe('Longest side of the returned image (default 1200)'), rulers: z.boolean().optional().describe('Default true') },
      annotations: { readOnlyHint: true },
    },
    wrap(({ project_id, crop, max_side, rulers: showRulers }: { project_id: string; crop?: Rect; max_side?: number; rulers?: boolean }) => {
      const p = store.read(project_id);
      const full = overlay(pixels(project_id, p), p, 100000);
      let src = full;
      let off = { x: 0, y: 0 };
      if (crop) {
        const x = Math.max(0, Math.floor(crop.x));
        const y = Math.max(0, Math.floor(crop.y));
        const w = Math.min(full.width - x, Math.ceil(crop.w));
        const h = Math.min(full.height - y, Math.ceil(crop.h));
        if (w < 4 || h < 4) throw new UserError('The crop region is outside the image or too small.');
        const data = new Uint8Array(w * h * 4);
        for (let r = 0; r < h; r++) data.set(full.data.subarray(((y + r) * full.width + x) * 4, ((y + r) * full.width + x + w) * 4), r * w * 4);
        src = { width: w, height: h, data };
        off = { x, y };
      }
      // Upscale small crops so details are visible
      const maxSide = max_side ?? 1200;
      let scale = Math.min(maxSide / Math.max(src.width, src.height), crop ? 8 : 1);
      let out: RGBA;
      if (scale > 1.05) {
        // Nearest-neighbour enlargement keeps pixel edges sharp for reading positions
        const k = Math.round(scale * 100) / 100;
        scale = k;
        const w = Math.round(src.width * k);
        const h = Math.round(src.height * k);
        const data = new Uint8Array(w * h * 4);
        for (let yy = 0; yy < h; yy++) {
          const sy = Math.min(src.height - 1, Math.floor(yy / k));
          for (let xx = 0; xx < w; xx++) {
            const sx = Math.min(src.width - 1, Math.floor(xx / k));
            data.set(src.data.subarray((sy * src.width + sx) * 4, (sy * src.width + sx) * 4 + 4), (yy * w + xx) * 4);
          }
        }
        out = { width: w, height: h, data };
      } else if (scale >= 1) {
        scale = 1;
        out = src;
      } else {
        const d = downscale(src, maxSide);
        out = d.img;
        scale = d.scale;
      }
      return {
        content: [
          image(showRulers === false ? out : rulers(out, scale, off.x, off.y)),
          { type: 'text' as const, text: JSON.stringify({ shown_region: { x: off.x, y: off.y, w: src.width, h: src.height }, zoom: Number(scale.toFixed(3)), calibrated: !!p.calibration, datasets: p.datasets.map((d) => `${d.name}: ${d.points.length} points (${d.color})`) }) },
        ],
      };
    }),
  );

  server.registerTool(
    'detect_axes',
    {
      title: 'Detect axes',
      description: 'Find the axis lines, the plot box and tick-mark pixel positions. Calibration points usually sit at a tick: (x_tick, x_axis_row) on the X axis and (y_axis_column, y_tick) on the Y axis.',
      inputSchema: { project_id: pid },
      annotations: { readOnlyHint: true },
    },
    wrap(({ project_id }: { project_id: string }) => {
      const p = store.read(project_id);
      const a = detectAxes(pixels(project_id, p));
      if (!a) return { found: false, hint: 'No clear, straight axis lines (the image may be rotated, cropped or have no frame). Read tick positions from view with crop and rulers instead; set_calibration handles rotated images.' };
      return { found: true, x_axis_row: a.xAxisY, y_axis_column: a.yAxisX, plot_box: a.plot, x_tick_pixels: a.xTicks.map((v) => Math.round(v * 10) / 10), y_tick_pixels: a.yTicks.map((v) => Math.round(v * 10) / 10) };
    }),
  );

  server.registerTool(
    'set_calibration',
    {
      title: 'Set calibration',
      description: 'Calibrate the axes with two reference points on each axis: pixel position and the value printed at that tick. For log axes give the actual values (e.g. 10 and 1000) and set x_log / y_log. Returns the axis rotation and a check of the mapping.',
      inputSchema: {
        project_id: pid,
        x1: pxPoint,
        x2: pxPoint,
        y1: pxPoint,
        y2: pxPoint,
        x_log: z.boolean().optional(),
        y_log: z.boolean().optional(),
        x_label: z.string().max(200).optional().describe('X axis title with unit as printed, e.g. "Load (kN)"; used as the CSV header'),
        y_label: z.string().max(200).optional().describe('Y axis title with unit, e.g. "Deflection (mm)"'),
      },
    },
    wrap((a: { project_id: string; x1: any; x2: any; y1: any; y2: any; x_log?: boolean; y_log?: boolean; x_label?: string; y_label?: string }) =>
      edit(a.project_id, (p) => {
        if (!p.image) throw new UserError('Load an image first.');
        const c: Calibration = { x1: a.x1, x2: a.x2, y1: a.y1, y2: a.y2, xLog: !!a.x_log, yLog: !!a.y_log };
        const m = mapper(c);
        const skew = skewDegrees(c);
        const corners = { top_left: m.toData(0, 0), bottom_right: m.toData(p.image.width, p.image.height) };
        const axes = { x: a.x_label ?? p.axes.x, y: a.y_label ?? p.axes.y };
        return {
          project: { ...p, calibration: c, axes },
          result: {
            ok: true,
            image_tilt_degrees: Number(tiltDegrees(c).toFixed(2)),
            angle_between_axes_degrees: Number(Math.abs(skew).toFixed(2)),
            warning: Math.abs(Math.abs(skew) - 90) > 2 ? 'The axes are not perpendicular. Check the reference points.' : undefined,
            image_corners_in_data: corners,
            next: 'Call view to confirm the dashed lines pass through the reference ticks.',
          },
        };
      }),
    ),
  );

  server.registerTool(
    'list_colors',
    { title: 'List colours', description: 'Main colours inside the plot area (or a region), most common first. Neutral = black/grey (axes, text).', inputSchema: { project_id: pid, region: regionSchema.optional() }, annotations: { readOnlyHint: true } },
    wrap(({ project_id, region }: { project_id: string; region?: Rect }) => {
      const p = store.read(project_id);
      const img = pixels(project_id, p);
      return dominantColors(img, 10, region ?? plotRegion(img, p));
    }),
  );

  const dsResult = (p: Project, ref: string) => {
    const d = findDataset(p, ref);
    let sample: { x: number; y: number }[] = [];
    if (p.calibration) {
      const prec = precisionFor(p);
      const v = values(p, d, true);
      const pick = v.length <= 12 ? v : Array.from({ length: 12 }, (_, i) => v[Math.round((i * (v.length - 1)) / 11)]);
      sample = pick.map((q) => ({ x: Number(fmt(q.x, prec.x)), y: Number(fmt(q.y, prec.y)) }));
    }
    return { dataset: { id: d.id, name: d.name, color: d.color, points: d.points.length }, sample_values: sample, next: 'Call view to check the points sit on the data.' };
  };
  const upsertDataset = (p: Project, name: string, patch: Partial<Project['datasets'][number]>): Project => {
    const existing = p.datasets.find((d) => d.name === name);
    if (existing) return { ...p, datasets: p.datasets.map((d) => (d.id === existing.id ? { ...d, ...patch } : d)) };
    return { ...p, datasets: [...p.datasets, { id: newId('ds'), name, color: SERIES_COLORS[p.datasets.length % SERIES_COLORS.length], points: [], auto: null, ...patch }] };
  };

  server.registerTool(
    'auto_extract',
    {
      title: 'Extract automatically',
      description: 'Extract a series by its colour. mode "curve" traces a line every `step` pixels; mode "markers" finds the centre of each marker; mode "bars" reads the end of each filled bar (upright or lying, single, grouped, or a histogram). For categories without numbers, calibrate the category axis with the middle of the first group = 1 and of the last group = the number of groups, and set whole_groups. Parts of stacked bars are read at their far end, so subtract the part below. The region defaults to the detected plot area (excluding axes). Creates the dataset or replaces its points.',
      inputSchema: {
        project_id: pid,
        dataset: z.string().max(200).describe('Dataset name'),
        mode: z.enum(['curve', 'markers', 'bars']),
        orientation: z.enum(['auto', 'upright', 'lying']).optional().describe('Bars mode; default auto'),
        whole_groups: z.boolean().optional().describe('Bars mode: round positions on the category axis to whole numbers (1st group, 2nd group, …)'),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('Series colour, e.g. from list_colors'),
        tolerance: z.number().min(1).max(200).optional().describe('Colour tolerance (default 40); raise for anti-aliased or JPEG images'),
        step: z.number().min(1).max(200).optional().describe('Curve mode: pixels between samples (default 5)'),
        region: regionSchema.optional(),
        include_legend: z.boolean().optional().describe('Markers mode: keep symbols that have a text label right beside them (legend entries). Default false.'),
      },
    },
    wrap((a: { project_id: string; dataset: string; mode: 'curve' | 'markers' | 'bars'; orientation?: 'auto' | 'upright' | 'lying'; whole_groups?: boolean; color: string; tolerance?: number; step?: number; region?: Rect; include_legend?: boolean }) =>
      edit(a.project_id, (p) => {
        const img = pixels(a.project_id, p);
        const region = a.region ?? plotRegion(img, p);
        const tol = a.tolerance ?? 40;
        const step = a.step ?? 5;
        const found: { points: { px: number; py: number }[]; legend: { px: number; py: number }[]; orient?: 'v' | 'h'; floating?: number } = a.mode === 'curve' ? { points: extractCurve(img, a.color, tol, step, region), legend: [] } : a.mode === 'bars' ? findBars(img, a.color, tol, region, { orient: a.orientation === 'upright' ? 'v' : a.orientation === 'lying' ? 'h' : 'auto', zero: zeroPixel(p) }) : findMarkers(img, a.color, tol, region);
        const pts = a.include_legend ? [...found.points, ...found.legend] : found.points;
        if (!pts.length) throw new UserError(`No pixels of ${a.color} found within tolerance ${tol} in the region. Check list_colors or raise the tolerance.`);
        const next = upsertDataset(p, a.dataset, { color: a.color.toUpperCase(), points: pts, auto: { mode: a.mode, target: a.color.toUpperCase(), tolerance: tol, step, region, ...(found.orient ? { orient: found.orient, whole: a.whole_groups ?? false } : {}) } });
        const res: Record<string, unknown> = dsResult(next, a.dataset);
        if (found.floating) res.stacked = `${found.floating} bars do not start at the common line. They look like parts of stacked bars: each value is the far end, not the length of the part.`;
        if (found.legend.length && !a.include_legend)
          res.legend_symbols_left_out = { count: found.legend.length, pixels: found.legend.map((q) => [Math.round(q.px), Math.round(q.py)]), note: 'Markers with a text label beside them look like legend entries and were not added. Use include_legend=true or add_points if one is real data.' };
        return { project: next, result: res };
      }),
    ),
  );

  server.registerTool(
    'add_points',
    {
      title: 'Add points',
      description: 'Add points by hand: pixel positions, or data values (needs calibration). Creates the dataset if needed.',
      inputSchema: {
        project_id: pid,
        dataset: z.string().max(200),
        pixels: z.array(z.object({ px: z.number(), py: z.number() })).optional(),
        values: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
      },
    },
    wrap((a: { project_id: string; dataset: string; pixels?: { px: number; py: number }[]; values?: { x: number; y: number }[] }) =>
      edit(a.project_id, (p) => {
        let pts = a.pixels ?? [];
        if (a.values?.length) {
          if (!p.calibration) throw new UserError('Calibrate first to add points by value.');
          const m = mapper(p.calibration);
          pts = [...pts, ...a.values.map((v) => m.toPixel(v.x, v.y))];
        }
        if (!pts.length) throw new UserError('Give pixels or values.');
        const existing = p.datasets.find((d) => d.name === a.dataset);
        const next = upsertDataset(p, a.dataset, { points: [...(existing?.points ?? []), ...pts] });
        return { project: next, result: dsResult(next, a.dataset) };
      }),
    ),
  );

  server.registerTool(
    'remove_points',
    {
      title: 'Remove points',
      description: 'Remove points from a dataset: those inside a pixel region, by index (0-based, in stored order), or all.',
      inputSchema: { project_id: pid, dataset: z.string(), region: regionSchema.optional(), indices: z.array(z.number().int().min(0)).optional(), all: z.boolean().optional() },
      annotations: { destructiveHint: true },
    },
    wrap((a: { project_id: string; dataset: string; region?: Rect; indices?: number[]; all?: boolean }) =>
      edit(a.project_id, (p) => {
        const d = findDataset(p, a.dataset);
        const idx = new Set(a.indices ?? []);
        const inside = (q: { px: number; py: number }) => !!a.region && q.px >= a.region.x && q.px <= a.region.x + a.region.w && q.py >= a.region.y && q.py <= a.region.y + a.region.h;
        const keep = a.all ? [] : d.points.filter((q, i) => !idx.has(i) && !inside(q));
        const next = { ...p, datasets: p.datasets.map((x) => (x.id === d.id ? { ...x, points: keep } : x)) };
        return { project: next, result: { removed: d.points.length - keep.length, ...dsResult(next, d.id) } };
      }),
    ),
  );

  server.registerTool(
    'update_dataset',
    {
      title: 'Rename or delete dataset',
      description: 'Rename a dataset, change its display colour, or delete it.',
      inputSchema: { project_id: pid, dataset: z.string(), new_name: z.string().max(200).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), delete: z.boolean().optional() },
    },
    wrap((a: { project_id: string; dataset: string; new_name?: string; color?: string; delete?: boolean }) =>
      edit<Record<string, unknown>>(a.project_id, (p) => {
        const d = findDataset(p, a.dataset);
        if (a.delete) return { project: { ...p, datasets: p.datasets.filter((x) => x.id !== d.id) }, result: { deleted: d.name } };
        const nd = { ...d, name: a.new_name ?? d.name, color: a.color?.toUpperCase() ?? d.color };
        return { project: { ...p, datasets: p.datasets.map((x) => (x.id === d.id ? nd : x)) }, result: { dataset: { id: nd.id, name: nd.name, color: nd.color } } };
      }),
    ),
  );

  server.registerTool(
    'get_data',
    {
      title: 'Get data',
      description: 'The extracted values (x, y) of one or all datasets, sorted by x by default, rounded to the precision the image supports.',
      inputSchema: { project_id: pid, dataset: z.string().optional(), sort: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    wrap(({ project_id, dataset, sort }: { project_id: string; dataset?: string; sort?: boolean }) => {
      const p = store.read(project_id);
      const prec = precisionFor(p);
      if (!p.calibration) throw new UserError('Calibrate the axes first (set_calibration).');
      const sets = dataset ? [findDataset(p, dataset)] : p.datasets;
      // Compact tab-separated text: one line per point
      const xh = p.axes.x || 'x';
      const yh = p.axes.y || 'y';
      return sets.map((d) => [`# ${d.name} (${d.points.length} points)`, `${xh}\t${yh}`, ...values(p, d, sort !== false).map((v) => `${fmt(v.x, prec.x)}\t${fmt(v.y, prec.y)}`)].join('\n')).join('\n\n');
    }),
  );

  server.registerTool(
    'export_csv',
    {
      title: 'Export CSV',
      description: 'Save the data as CSV. layout "pairs" puts each dataset in its own x/y column pair; "long" gives columns dataset, x, y. Relative paths go to the Downloads folder.',
      inputSchema: { project_id: pid, path: z.string(), layout: z.enum(['pairs', 'long']).optional(), overwrite: z.boolean().optional() },
    },
    wrap(({ project_id, path, layout, overwrite }: { project_id: string; path: string; layout?: 'pairs' | 'long'; overwrite?: boolean }) => {
      const p = store.read(project_id);
      let out = isAbsolute(path) ? resolve(path) : resolve(exportRoot(), path);
      if (extname(out).toLowerCase() !== '.csv') out += '.csv';
      if (existsSync(out) && !overwrite) throw new UserError(`File exists: ${out}. Set overwrite=true to replace it.`);
      const csv = toCsv(p, null, layout ?? 'pairs');
      try {
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, csv);
      } catch (e: any) {
        throw new UserError(`Cannot write ${out} (${e?.code ?? e?.message}).`);
      }
      return { saved: out, rows: csv.split('\n').length - 2 };
    }),
  );

  return server;
}
