# Tracesmith：免费开源的图表数据提取软件（Mac / Windows）

**从图表图片中提取数值数据。完全离线、无需注册，并带有 MCP 接口，AI 助手可以帮你读图取数。** 可以替代 WebPlotDigitizer、Engauge Digitizer、GetData Graph Digitizer、DataThief 等工具。

[下载安装包](https://github.com/will21133/tracesmith/releases/latest) · [English README](../README.md)

![Tracesmith 从图表中提取两条曲线和一组散点](images/screenshot.jpg)

## 它能做什么

打开论文、报告或产品手册里的图表截图，在每条坐标轴上标两个已知刻度，然后手动点选数据点，或按颜色自动追踪曲线、识别散点。得到的 x/y 数值可以直接复制到 Excel，或导出 CSV。

适用场景：文献综述和元分析、复现已发表的结果、把自己的测量和别人论文里的图对比、从旧资料或学位论文的图里读回丢失的原始数据。

所有处理都在你自己的电脑上完成，没有账号，也不上传任何东西。项目文件保存了原图、校准点和每个点的像素位置，别人打开文件就能核对数值是怎么得到的。

## 主要功能

- **图片**：PNG、JPEG；打开文件、拖入，或直接粘贴截图（⌘V / Ctrl+V）。PDF 里的图先截图即可。
- **坐标校准**：每条轴两个参考点，输入数值即可。图片轻微旋转或倾斜也能准确换算（四点仿射），坐标轴不垂直时会提示。x、y 轴可分别设为**线性或对数**。“识别坐标轴”可以自动找到绘图区。
- **手动取点**：放大镜辅助精确定位，可添加、移动、删除点。
- **自动提取**：“曲线”模式按颜色逐列追踪线条，间距可调；“散点”模式识别同色标记并给出中心位置。可在图上吸取颜色，也会推荐图中的主要颜色；搜索范围可选绘图区、整张图或手画区域。
- **多个数据集**：一张图里可以有多组数据，各自命名和配色。
- **有效数字**：显示的位数与校准精度相符，不会多给。
- **导出**：复制为制表符分隔文本，或导出 CSV（每组 x/y 两列，或带“数据集”列的长表）。
- **项目**：自动保存、撤销/重做，“来源”字段记录出处（如 *Smith et al. 2021, Fig. 3b*）。
- **语言**：简体中文、英文。
- **AI**：内置 MCP 服务器，14 个工具。

## 准确性

测试用已知数据画出图表（曲线、散点、对数坐标、旋转的扫描件），再用 Tracesmith 提取，包括一次完整的 MCP 会话：

- 追踪曲线与真实函数的偏差小于**坐标范围的 1%**；
- 散点中心位置误差小于 **0.1 个数据单位**，测试图中的散点全部找到；
- 校准对仿射变换是精确的，轻微旋转的扫描件与正放的图得到相同数值。

结果取决于图片质量，尽量使用分辨率最高、最清晰的版本。

## 安装

在 [Releases](https://github.com/will21133/tracesmith/releases/latest) 下载：

- **macOS**（Apple 芯片和 Intel）：`Tracesmith_x.y.z_arm64.dmg` 或 `_x86_64.dmg`。打开后把 Tracesmith 拖到“应用程序”。暂未公证，第一次打开请右键点击 Tracesmith 选择“打开”。
- **Windows 10 / 11**：`Tracesmith_x.y.z_x64-setup.exe`，安装到当前用户，不需要管理员权限。

每个 Windows 安装包在发布前都会在 GitHub Actions 上自动安装、启动，并完成一次“载入测试图 → 校准 → 提取 → 检查导出的 CSV”。

## 使用步骤

1. **打开图片**（或粘贴截图）。
2. **校准**：点“识别坐标轴”，或在有数字的刻度上放置 X1、X2、Y1、Y2 并输入数值；对数坐标勾选“对数”。
3. **提取**：手动点选，或打开“自动提取”，从图上吸取线条或散点的颜色，点“提取”。
4. **检查**叠加在图上的点，删掉多余的，然后**复制或导出 CSV**。

## 让 AI 帮你取数（MCP）

在 Tracesmith 中点击 **连接 AI**，会显示适合你电脑的配置。**Claude Desktop**：在“设置 → 开发者 → 编辑配置”中加入：

```json
{
  "mcpServers": {
    "tracesmith": {
      "command": "/Applications/Tracesmith.app/Contents/Resources/resources/node",
      "args": ["/Applications/Tracesmith.app/Contents/Resources/resources/server/mcp.mjs"]
    }
  }
}
```

**Claude Code**：

```bash
claude mcp add tracesmith -- /Applications/Tracesmith.app/Contents/Resources/resources/node /Applications/Tracesmith.app/Contents/Resources/resources/server/mcp.mjs
```

然后可以这样说：

> 用 Tracesmith 打开桌面上的 fig3.png，根据刻度标签校准坐标轴，提取红色曲线和蓝色散点，保存为桌面上的 fig3.csv。

AI 不需要凭缩小后的图片猜像素位置：`view` 工具会给出带像素标尺的图和局部放大图，每一步都能在叠加图上检查。MCP 和桌面软件共用同一个项目文件夹（“文稿/Tracesmith”），AI 的操作会实时出现在打开的窗口里，也可以撤销。

## 常见问题

**怎么从图片里提取曲线数据？**
用 Tracesmith 打开图片，每条轴用两个已知刻度校准，然后点选数据点或按颜色自动提取，最后复制或导出 CSV。

**有没有离线版的 WebPlotDigitizer？**
有。Tracesmith 是 macOS 和 Windows 桌面软件，不联网、不注册也能用，图片不会离开你的电脑。

**论文 PDF 里的图怎么提取？**
先放大再截图，然后粘贴到 Tracesmith。

**支持对数坐标吗？**
支持，每条轴都可以单独设为对数。

**在论文或元分析里怎么说明数据来源？**
写明软件名称和版本、原图出处，以及取点方式（手动或自动）。保留 `.tracesmith` 项目文件，里面有原图、校准和每个点，方便复核。

## 从源码运行

需要 Node.js 22.18 以上；打包桌面版还需要 Rust。

```bash
git clone https://github.com/will21133/tracesmith.git
cd tracesmith
npm install
npm test
npm run app       # 在浏览器中打开 http://127.0.0.1:5288
```

## 相关工具

同一作者的其他免费开源软件（[网站](https://will21133.github.io/zh/)）：[Plotsmith](https://github.com/will21133/plotsmith)（科研绘图与曲线拟合）、[Semsmith](https://github.com/will21133/semsmith)（结构方程模型）、[Qualsmith](https://github.com/will21133/qualsmith)（访谈与质性编码）、[Powersmith](https://github.com/will21133/powersmith)（样本量与功效）、[DOEsmith](https://github.com/will21133/doesmith)（试验设计与响应面）、[Effismith](https://github.com/will21133/effismith)（效率分析 DEA）、[Tidysmith](https://github.com/will21133/tidysmith)（数据清洗）、[Phylo Studio](https://github.com/will21133/phylo-studio)（系统发育树）。

## 许可证

[GPL-3.0 或更高版本](../LICENSE)。
