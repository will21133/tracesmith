// Interface strings. English and Simplified Chinese.
import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'zh';

const en = {
  appName: "Tracesmith",
  projects: "Projects",
  newProject: "New project",
  openExample: "Open example",
  openFile: "Open file…",
  modified: "Modified",
  image: "Image",
  datasets: "Datasets",
  points: "Points",
  open: "Open",
  duplicate: "Duplicate",
  delete: "Delete",
  rename: "Rename",
  cancel: "Cancel",
  confirm: "Confirm",
  close: "Close",
  deleteProjectQ: "Delete “{name}”?",
  deleteProjectBody: "The project moves to the trash folder inside the data folder.",
  dataFolder: "Data folder",
  untitled: "Untitled project",
  back: "All projects",
  undo: "Undo",
  redo: "Redo",
  saved: "Saved",
  saving: "Saving…",
  saveFailed: "Not saved",
  connectAI: "Connect AI",
  language: "Language",
  emptyHome: "No projects yet. Open a picture of a chart, or start a new project and paste a screenshot.",
  loadImage: "Open image…",
  replaceImage: "Replace image…",
  dropImage: "Drop a chart image here, paste a screenshot, or open a file.",
  imageHint: "PNG or JPEG. For a figure in a PDF, take a screenshot.",
  axes: "Axes",
  xTitle: "X title",
  yTitle: "Y title",
  axisTitleHint: "e.g. Time (s); used in the CSV",
  calibrate: "Calibrate",
  place: "Place",
  placing: "Click on the image…",
  detectAxes: "Find axes",
  logScale: "Log",
  value: "Value",
  calibrationHint: "Click two known points on each axis (for example two labelled ticks), then type their values.",
  notCalibrated: "Not calibrated",
  calibrated: "Calibrated",
  skewWarn: "The axes are not perpendicular. Check the reference points.",
  dataset: "Dataset",
  addDataset: "Add dataset",
  name: "Name",
  color: "Colour",
  clearPoints: "Clear points",
  toolAdd: "Add points",
  toolRemove: "Remove points",
  toolPan: "Move",
  autoExtract: "Automatic extraction",
  mode: "Mode",
  curve: "Line",
  bars: "Bars",
  barDirection: "Direction",
  barAuto: "Auto",
  barUpright: "Upright",
  barLying: "Lying",
  barWhole: "Categories: round positions to 1, 2, 3 …",
  barHint: "No numbers under the bars? Calibrate that axis with the middle of the first group as 1 and of the last group as the number of groups.",
  foundStacked: "{n} bars found. {k} do not start at zero: they look stacked, and the values are their far ends.",
  markers: "Markers",
  targetColor: "Find colour",
  pickColor: "Pick from image",
  tolerance: "Tolerance",
  step: "Spacing",
  region: "Area",
  regionPlot: "Plot",
  regionAll: "Whole image",
  regionDraw: "Draw…",
  run: "Extract",
  found: "{n} points found",
  foundLegend: "{n} points found; {k} legend symbol(s) left out",
  noneFound: "No pixels of this colour were found. Pick the colour again or raise the tolerance.",
  values: "Values",
  copyValues: "Copy",
  copied: "Copied",
  copy: "Copy",
  auto: "Auto",
  more: "More",
  hexColor: "Hex",
  undoHint: "You can undo this with ⌘Z / Ctrl+Z.",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  exportCsv: "Export CSV",
  layoutPairs: "x/y pairs",
  layoutLong: "Long table",
  exportTitle: "Export data",
  fileName: "File name",
  format: "Layout",
  export: "Export",
  savedTo: "Saved to {path}",
  showInFolder: "Show in folder",
  exportProject: "Save project file",
  source: "Source",
  sourceHint: "e.g. Smith et al. 2021, Fig. 3b",
  zoom: "Zoom",
  fitWindow: "Fit",
  calibrateFirst: "Calibrate the axes to see values.",
  aiTitle: "Connect an AI assistant",
  aiIntro: "Tracesmith includes an MCP server. Assistants such as Claude can open a chart image, read the axes, extract the data and save a CSV. Changes appear here as they happen.",
  claudeDesktop: "Claude Desktop",
  claudeDesktopHint: "Settings → Developer → Edit Config, add:",
  claudeCode: "Claude Code",
  tryAsking: "Try asking",
  aiExample: "“Open ~/Desktop/fig3.png in Tracesmith, calibrate the axes from the tick labels, extract the red curve and save it as CSV.”",
  changedElsewhere: "Updated with changes made elsewhere.",
  conflict: "This project was changed elsewhere. Showing the latest version.",
  noDataset: "Add a dataset first.",
  help: "Help",
  keys: "A add · R remove · Space+drag move · ⌘/Ctrl+scroll zoom",
  pointsCount: "{n} points",
};

type Dict = typeof en;
export type Key = keyof Dict;

const zh: Dict = {
  appName: "Tracesmith",
  projects: "项目",
  newProject: "新建项目",
  openExample: "打开示例",
  openFile: "打开文件…",
  modified: "修改时间",
  image: "图片",
  datasets: "数据集",
  points: "点",
  open: "打开",
  duplicate: "复制",
  delete: "删除",
  rename: "重命名",
  cancel: "取消",
  confirm: "确定",
  close: "关闭",
  deleteProjectQ: "删除“{name}”？",
  deleteProjectBody: "项目会移到数据文件夹里的回收站。",
  dataFolder: "数据文件夹",
  untitled: "未命名项目",
  back: "全部项目",
  undo: "撤销",
  redo: "重做",
  saved: "已保存",
  saving: "正在保存…",
  saveFailed: "未保存",
  connectAI: "连接 AI",
  language: "语言",
  emptyHome: "还没有项目。打开一张图表图片，或新建项目后粘贴截图。",
  loadImage: "打开图片…",
  replaceImage: "更换图片…",
  dropImage: "把图表图片拖到这里、粘贴截图，或打开文件。",
  imageHint: "支持 PNG 和 JPEG。PDF 里的图可以先截图。",
  axes: "坐标轴",
  xTitle: "X 轴标题",
  yTitle: "Y 轴标题",
  axisTitleHint: "如 时间 (s)，用作 CSV 列名",
  calibrate: "校准",
  place: "放置",
  placing: "请在图上点击…",
  detectAxes: "识别坐标轴",
  logScale: "对数",
  value: "数值",
  calibrationHint: "在每条坐标轴上点两个已知位置（例如两个有标注的刻度），再填入对应的数值。",
  notCalibrated: "未校准",
  calibrated: "已校准",
  skewWarn: "两条坐标轴不垂直，请检查参考点。",
  dataset: "数据集",
  addDataset: "添加数据集",
  name: "名称",
  color: "颜色",
  clearPoints: "清除所有点",
  toolAdd: "添加点",
  toolRemove: "删除点",
  toolPan: "移动",
  autoExtract: "自动提取",
  mode: "方式",
  curve: "曲线",
  bars: "柱子",
  barDirection: "方向",
  barAuto: "自动",
  barUpright: "竖",
  barLying: "横",
  barWhole: "类别轴：位置取整为 1、2、3…",
  barHint: "柱子下面没有数字？校准这条轴时，把第一组的中间设为 1，最后一组的中间设为组数。",
  foundStacked: "找到 {n} 根柱子，其中 {k} 根不是从零开始，像是堆积柱：数值是它们的顶端位置，不是这一段的长度。",
  markers: "散点",
  targetColor: "要识别的颜色",
  pickColor: "从图中取色",
  tolerance: "容差",
  step: "间距",
  region: "范围",
  regionPlot: "绘图区",
  regionAll: "整张图",
  regionDraw: "框选…",
  run: "提取",
  found: "找到 {n} 个点",
  foundLegend: "找到 {n} 个点；{k} 个图例符号未计入",
  noneFound: "没有找到这种颜色。请重新取色，或调高容差。",
  values: "数值",
  copyValues: "复制",
  copied: "已复制",
  copy: "复制",
  auto: "自动",
  more: "更多",
  hexColor: "色值",
  undoHint: "可以用 ⌘Z / Ctrl+Z 撤销。",
  zoomIn: "放大",
  zoomOut: "缩小",
  exportCsv: "导出 CSV",
  layoutPairs: "每组 x/y 两列",
  layoutLong: "长表",
  exportTitle: "导出数据",
  fileName: "文件名",
  format: "格式",
  export: "导出",
  savedTo: "已保存到 {path}",
  showInFolder: "在文件夹中显示",
  exportProject: "保存项目文件",
  source: "来源",
  sourceHint: "例如：Smith 等，2021，图 3b",
  zoom: "缩放",
  fitWindow: "适合窗口",
  calibrateFirst: "校准坐标轴后才能看到数值。",
  aiTitle: "连接 AI 助手",
  aiIntro: "Tracesmith 内置 MCP 服务。Claude 等 AI 助手可以打开图表图片、读取坐标轴、提取数据并保存为 CSV，修改会实时显示在这里。",
  claudeDesktop: "Claude 桌面版",
  claudeDesktopHint: "设置 → 开发者 → 编辑配置，加入：",
  claudeCode: "Claude Code",
  tryAsking: "可以这样说",
  aiExample: "“用 Tracesmith 打开桌面上的 fig3.png，按刻度标注校准坐标轴，提取红色曲线并保存为 CSV。”",
  changedElsewhere: "已载入在别处所做的修改。",
  conflict: "项目已在别处被修改，已显示最新版本。",
  noDataset: "请先添加数据集。",
  help: "帮助",
  keys: "A 添加 · R 删除 · 空格+拖动 移动 · ⌘/Ctrl+滚轮 缩放",
  pointsCount: "{n} 个点",
};

if (import.meta.env?.MODE === 'online') {
  const [e, z] = [en, zh] as unknown as Record<string, string>[];
  e.savedTo = e.savedTo.replace('Saved to', 'Downloaded');
  z.savedTo = z.savedTo.replace('已保存到', '已下载');
  if ('deleteProjectBody' in e) {
    e.deleteProjectBody = 'It is deleted from this browser and cannot be brought back.';
    z.deleteProjectBody = '会从这个浏览器里删除，找不回来。';
  }
}

const dicts: Record<Lang, Dict> = { en, zh };

function initial(): Lang {
  // The address decides first: links from a Chinese page open in Chinese
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang');
  if (asked === 'en' || asked === 'zh') return asked;
  try {
    const saved = localStorage.getItem('tracesmith.lang');
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    /* storage may be unavailable */
  }
  return typeof navigator !== 'undefined' && /^zh/i.test(navigator.language) ? 'zh' : 'en';
}

let current: Lang = initial();
const listeners = new Set<() => void>();

export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem('tracesmith.lang', l);
  } catch {
    /* ignore */
  }
  document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en';
  listeners.forEach((f) => f());
}

export function getLang(): Lang {
  return current;
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => current,
  );
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = dicts[current][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

/** Message of an error from the service or core, in the current language. */
export function errText(e: unknown): string {
  const x = e as { zh?: string; message?: string };
  return (current === 'zh' ? x?.zh : undefined) ?? x?.message ?? String(e);
}
