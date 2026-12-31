# Tracesmith: read data back from a chart image

The paper shows a curve but not the numbers. Tracesmith reads them back from the picture. Free, in the browser or on Mac, Windows and Linux.

[**Use it in the browser**](https://will21133.github.io/tracesmith/online/) · [**Download**](https://github.com/will21133/tracesmith/releases/latest) · [中文](docs/README.zh-CN.md)

![A chart with two curves, the orange one chosen by colour, 131 points found along it](docs/images/demo.gif)

Before you start, ask the authors, or look in the supplement and the data repository. If there is nothing, this is the next best thing.

1. Take a screenshot of the figure, as large and sharp as you can, and paste it.
2. Mark two known values on each axis. Tick **Log** for a logarithmic axis.
3. Click the points, or pick the colour of a curve and let it follow the line. Markers of one colour are found as well, and so are the bars of a bar chart.
4. Check the points on top of the picture, correct them, and copy the values to Excel or save a CSV.

The project file keeps the picture, the calibration and every point, so somebody else can check how you got the numbers.

## How exact is it?

Tests draw charts from known data and read them back. Curves and bars came out within 1 % of the axis range. A real figure depends on its quality: small, blurred or thick-lined pictures are worse, and no tool can recover what the picture does not show.

If you use the values in a review or a meta-analysis, say that they were read from a figure, do not report more digits than you have, and find out whether the error bars are SD, SEM or a confidence interval before you use them.

## Others that do this

[WebPlotDigitizer](https://automeris.io) is the best known and handles more kinds of chart. Engauge Digitizer is the open-source veteran. Tracesmith works offline, without an account, in English and Chinese. It has no special mode for polar or ternary plots, reads stacked bars only at their top edges, and it cannot open PDFs, so take a screenshot.

## Install

[Download](https://github.com/will21133/tracesmith/releases/latest) `arm64.dmg` for a Mac with an M-series chip, `x86_64.dmg` for a Mac with Intel, or `x64-setup.exe` for Windows 10 or 11. For Linux there is a `.deb` (Ubuntu 22.04 or newer) and an `.AppImage`.

The first start brings a warning, because I have not bought a developer certificate. Mac: **System Settings → Privacy & Security → Open Anyway**. Windows: **More info → Run anyway**. The installers are built in public by [GitHub Actions](https://github.com/will21133/tracesmith/actions) from the code here. It works offline and has no account. It goes online only when you ask it to check for a new version, and then it asks GitHub for the version number and nothing more.

## With an AI assistant

If you use Claude or another assistant that supports MCP, it can read the axis labels, calibrate and extract the curves, and you check the points in the window. [How to connect it](docs/ai-assistants.md). Everything works without one.

## FAQ

**Can I digitize a figure from a PDF?**
Take a screenshot of the figure (zoom in first for a sharper image) and paste it into Tracesmith.

**Does it handle logarithmic axes?**
Yes. Each axis can be linear or logarithmic, and the calibration points can be any two labelled ticks.

<details>
<summary><b>Everything it can do, in detail</b></summary>

| | |
|---|---|
| **Images** | PNG and JPEG; open a file, drag and drop, or paste a screenshot (⌘V / Ctrl+V). For a figure inside a PDF, take a screenshot of it. |
| **Calibration** | Two reference points per axis, typed in as values. Works when the image is slightly rotated or skewed (four-point affine mapping) and warns when the axes are not perpendicular. **Linear and logarithmic** axes, independently on x and y. **Find axes** locates the plot frame automatically. |
| **Manual points** | Add, move and remove points with a magnifier loupe at high zoom; pan and zoom with the mouse or trackpad. |
| **Automatic extraction** | **Line mode** traces a curve by colour column by column, at a spacing you choose. **Marker mode** finds scatter symbols of one colour and returns their centres. **Bar mode** reads the end of filled bars: upright or lying, grouped, histograms, also with outlines and error bars. Pick the colour from the image; dominant colours are suggested. Limit the search to the plot, the whole image or an area you draw. |
| **Datasets** | Several datasets per image, each with its own colour and name, for multi-series charts. |
| **Precision** | Values are shown with as many digits as the calibration supports, not more. |
| **Export** | Copy as tab-separated values or export CSV (x/y pairs per dataset, or a long table with a dataset column). The project file (`.tracesmith`, plain JSON) stores the image, calibration and pixel coordinates for full reproducibility. |
| **Projects** | Autosave, undo and redo, a *Source* field for the citation (e.g. *Smith et al. 2021, Fig. 3b*). |
| **Languages** | English and Simplified Chinese. |
| **AI** | Built-in MCP server with 14 tools, including one that shows the assistant the image with pixel rulers and zoomed crops. |

</details>

## Running from source

Node.js 22.18 or newer.

```bash
git clone https://github.com/will21133/tracesmith.git
cd tracesmith && npm install
npm run app     # opens in your browser
npm test
```

## How it was made

I am a student and wrote this with a lot of help from AI coding tools; the commit history shows it. The accuracy above comes from the test suite, which runs on every change.

## Related tools

From the same author, all free and open source ([website](https://will21133.github.io)): [Plotsmith](https://github.com/will21133/plotsmith) (scientific figures and curve fitting) · [Semsmith](https://github.com/will21133/semsmith) (structural equation models) · [Qualsmith](https://github.com/will21133/qualsmith) (interviews and qualitative coding) · [Powersmith](https://github.com/will21133/powersmith) (sample size and power) · [DOEsmith](https://github.com/will21133/doesmith) (design of experiments, response surfaces) · [Effismith](https://github.com/will21133/effismith) (efficiency analysis, DEA) · [Tidysmith](https://github.com/will21133/tidysmith) (data cleaning) · [Phylo Studio](https://github.com/will21133/phylo-studio) (phylogenetic trees).

## License

[GNU General Public License v3.0 or later](LICENSE). Third-party components are listed in the desktop app under `resources/licenses`. To cite Tracesmith, use the [citation file](CITATION.cff).
