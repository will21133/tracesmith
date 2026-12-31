# Tracesmith：从图表图片里取数据

论文里只有曲线图，没有数据。Tracesmith 从图片里把数字读回来。免费，打开网页就能用，也有 Mac、Windows 和 Linux 版。

[**在线使用**](https://will21133.github.io/tracesmith/online/?lang=zh) · [**下载**](https://github.com/will21133/tracesmith/releases/latest) · [English](../README.md)

![一张有两条曲线的图，按颜色选中橙色曲线，沿线找到 131 个点](images/demo-zh.gif)

动手之前，先给作者写封邮件，或者看看附件和数据仓库。都没有，再用这个办法。

1. 给图截屏，越大越清晰越好，直接粘贴进来。
2. 在每条坐标轴上标两个已知的值。对数坐标勾选“对数”。
3. 手动点选数据点，或者选一条曲线的颜色，让它沿着线追踪。同一颜色的散点和柱状图的柱子也能自动找到。
4. 对照原图检查这些点，改掉错的，然后复制到 Excel 或保存成 CSV。

项目文件里保存了原图、校准和每个点，别人可以核对数字是怎么来的。

## 有多准

测试用已知数据画图再读回来，曲线和柱子的误差都在坐标范围的 1% 以内。真实的图要看质量：太小、模糊、线条太粗都会变差，图上没有的信息，任何工具都变不出来。

如果把这些值用在综述或元分析里，请说明是从图中读取的，不要写超出精度的位数，并且先弄清楚误差棒是 SD、SEM 还是置信区间。

## 其他选择

[WebPlotDigitizer](https://automeris.io) 最有名，支持的图形种类更多。Engauge Digitizer 是老牌的开源软件。Tracesmith 离线、不用注册，有中文界面；极坐标和三元图没有专门的模式，堆积柱只能读每段的上边缘，也不能直接打开 PDF，请先截图。

## 安装

在[下载页](https://github.com/will21133/tracesmith/releases/latest)选文件：M 系列芯片的 Mac 用 `arm64.dmg`，Intel 的 Mac 用 `x86_64.dmg`，Windows 10 / 11 用 `x64-setup.exe`。Linux 有 `.deb`（Ubuntu 22.04 或更新）和 `.AppImage`。

第一次打开时系统会警告，因为我没有买开发者证书。Mac 请到“系统设置 → 隐私与安全性”点“仍要打开”；Windows 点“更多信息 → 仍要运行”。安装包由 [GitHub Actions](https://github.com/will21133/tracesmith/actions) 用这里的代码公开构建。不用联网，不用注册。只有在你让它检查新版本时才会联网，向 GitHub 问一下版本号，别的什么都不发。

## 配合 AI 助手

如果你在用 Claude 这类支持 MCP 的助手，它可以读坐标轴、校准、提取曲线，你在窗口里检查这些点。[怎么连接](ai-assistants.zh-CN.md)。不用 AI 也不影响任何功能。

## 常见问题

**论文 PDF 里的图怎么提取？**
先放大再截图，然后粘贴到 Tracesmith。

**支持对数坐标吗？**
支持，每条轴都可以单独设为对数。

<details>
<summary><b>完整功能清单</b></summary>

- **图片**：PNG、JPEG；打开文件、拖入，或直接粘贴截图（⌘V / Ctrl+V）。PDF 里的图先截图即可。
- **坐标校准**：每条轴两个参考点，输入数值即可。图片轻微旋转或倾斜也能准确换算（四点仿射），坐标轴不垂直时会提示。x、y 轴可分别设为**线性或对数**。“识别坐标轴”可以自动找到绘图区。
- **手动取点**：放大镜辅助精确定位，可添加、移动、删除点。
- **自动提取**：“曲线”模式按颜色逐列追踪线条，间距可调；“散点”模式识别同色标记并给出中心位置；“柱子”模式读取实心柱的顶端：竖的、横的、分组的、直方图都行，有描边和误差棒也可以。可在图上吸取颜色，也会推荐图中的主要颜色；搜索范围可选绘图区、整张图或手画区域。
- **多个数据集**：一张图里可以有多组数据，各自命名和配色。
- **有效数字**：显示的位数与校准精度相符，不会多给。
- **导出**：复制为制表符分隔文本，或导出 CSV（每组 x/y 两列，或带“数据集”列的长表）。
- **项目**：自动保存、撤销/重做，“来源”字段记录出处（如 *Smith et al. 2021, Fig. 3b*）。
- **语言**：简体中文、英文。
- **AI**：内置 MCP 服务器，14 个工具。

</details>

## 从源码运行

需要 Node.js 22.18 或更新版本。

```bash
git clone https://github.com/will21133/tracesmith.git
cd tracesmith && npm install
npm run app     # 在浏览器里打开
npm test
```

## 怎么做出来的

我是学生，开发时大量借助了 AI 编程工具，提交记录里都看得到。上面的精度来自自动测试，每次改动都会重跑。

## 相关工具

同一作者的其他免费开源软件（[网站](https://will21133.github.io/zh/)）：[Plotsmith](https://github.com/will21133/plotsmith)（科研绘图与曲线拟合）、[Semsmith](https://github.com/will21133/semsmith)（结构方程模型）、[Qualsmith](https://github.com/will21133/qualsmith)（访谈与质性编码）、[Powersmith](https://github.com/will21133/powersmith)（样本量与功效）、[DOEsmith](https://github.com/will21133/doesmith)（试验设计与响应面）、[Effismith](https://github.com/will21133/effismith)（效率分析 DEA）、[Tidysmith](https://github.com/will21133/tidysmith)（数据清洗）、[Phylo Studio](https://github.com/will21133/phylo-studio)（系统发育树）。

## 许可证

[GPL-3.0](../LICENSE)。引用请用[这个文件](../CITATION.cff)。
