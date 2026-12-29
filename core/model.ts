// Project model. Points are stored in image pixels, so changing the calibration
// updates every value, and the file records exactly how the data was read
// (useful for reproducible meta-analyses).
import { z } from 'zod';

export const APP_VERSION = '0.2.0';
export const FILE_EXT = '.tracesmith';

export class UserError extends Error {
  zh: string;
  constructor(en: string, zh?: string) {
    super(en);
    this.name = 'UserError';
    this.zh = zh ?? en;
  }
}

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const finite = z.number().refine(Number.isFinite, 'must be a finite number');

export const pointSchema = z.object({ px: finite, py: finite });
export const axisPointSchema = z.object({ px: finite, py: finite, value: finite });

export const calibrationSchema = z.object({
  x1: axisPointSchema,
  x2: axisPointSchema,
  y1: axisPointSchema,
  y2: axisPointSchema,
  xLog: z.boolean().default(false),
  yLog: z.boolean().default(false),
});

export const autoSchema = z.object({
  mode: z.enum(['curve', 'markers', 'bars']),
  target: color,
  tolerance: z.number().min(1).max(200),
  step: z.number().min(1).max(500).default(5),
  /** Bars: upright or lying */
  orient: z.enum(['v', 'h']).optional(),
  /** Bars: positions along the axis of the categories are whole numbers (1st group, 2nd group, …) */
  whole: z.boolean().optional(),
  region: z.object({ x: finite, y: finite, w: finite, h: finite }).nullable().default(null),
});

export const datasetSchema = z.object({
  id,
  name: z.string().max(200),
  color,
  points: z.array(pointSchema).max(100_000),
  auto: autoSchema.nullable().default(null),
});

export const imageSchema = z.object({
  name: z.string().max(300),
  mime: z.enum(['image/png', 'image/jpeg']),
  width: z.number().int().min(1).max(20000),
  height: z.number().int().min(1).max(20000),
  /** Original file, base64 */
  data: z.string().max(80_000_000),
});

export const projectSchema = z.object({
  format: z.literal('tracesmith'),
  version: z.literal(1),
  name: z.string().max(200),
  source: z.string().max(1000).default(''),
  image: imageSchema.nullable(),
  calibration: calibrationSchema.nullable(),
  /** Axis titles with units, used as CSV column headers */
  axes: z.object({ x: z.string().max(200).default(''), y: z.string().max(200).default('') }).default({ x: '', y: '' }),
  datasets: z.array(datasetSchema).max(100),
});

export type Point = z.infer<typeof pointSchema>;
export type AxisPoint = z.infer<typeof axisPointSchema>;
export type Calibration = z.infer<typeof calibrationSchema>;
export type Auto = z.infer<typeof autoSchema>;
export type Dataset = z.infer<typeof datasetSchema>;
export type ImageInfo = z.infer<typeof imageSchema>;
export type Project = z.infer<typeof projectSchema>;

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1296;
  const rnd = Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0');
  return `${prefix}_${Date.now().toString(36).slice(-4)}${counter.toString(36).padStart(2, '0')}${rnd}`;
}

export function emptyProject(name = 'Untitled'): Project {
  return { format: 'tracesmith', version: 1, name, source: '', image: null, calibration: null, axes: { x: '', y: '' }, datasets: [] };
}

export function parseProject(v: unknown): Project {
  const r = projectSchema.safeParse(v);
  if (!r.success) {
    const i = r.error.issues[0];
    const where = i.path.join('.') || 'root';
    throw new UserError(`Invalid project file at ${where}: ${i.message}`, `项目文件格式不正确（${where}）：${i.message}`);
  }
  const ids = new Set<string>();
  for (const d of r.data.datasets) {
    if (ids.has(d.id)) throw new UserError(`Duplicate dataset id ${d.id}`, `数据集编号重复：${d.id}`);
    ids.add(d.id);
  }
  return r.data;
}

/** Distinct series colours (Okabe–Ito), used to draw points over the image. */
export const SERIES_COLORS = ['#D55E00', '#0072B2', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000', '#F0E442'];

export function findDataset(p: Project, ref: string): Dataset {
  const d = p.datasets.find((x) => x.id === ref) ?? p.datasets.find((x) => x.name === ref) ?? (/^\d+$/.test(ref) ? p.datasets[Number(ref) - 1] : undefined);
  if (!d) throw new UserError(`No dataset "${ref}". Datasets: ${p.datasets.map((x) => x.name).join(', ') || '(none)'}`, `找不到数据集“${ref}”。`);
  return d;
}
