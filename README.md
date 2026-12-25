<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="Tracesmith icon">
</p>

<h1 align="center">Tracesmith</h1>

<p align="center">
  <b>Free, open-source plot digitizer for Mac and Windows: extract numerical data from chart images, offline and without an account, with an MCP server so AI assistants can digitize figures for you.</b><br>
  An offline alternative to WebPlotDigitizer, Engauge Digitizer, GetData Graph Digitizer and DataThief.
</p>

<p align="center">
  <a href="https://github.com/will21133/tracesmith/releases/latest">Download</a> ·
  <a href="#features">Features</a> ·
  <a href="#use-with-ai-assistants-mcp">AI / MCP</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="docs/README.zh-CN.md">中文说明</a>
</p>

<p align="center">
  <a href="https://github.com/will21133/tracesmith/actions/workflows/build.yml"><img src="https://github.com/will21133/tracesmith/actions/workflows/build.yml/badge.svg" alt="Build"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-lightgrey" alt="macOS | Windows">
  <img src="https://img.shields.io/badge/MCP-server-6f42c1" alt="MCP server">
</p>

![Tracesmith extracting two curves and a set of markers from a chart image](docs/images/screenshot.jpg)

## What is Tracesmith?

Tracesmith turns a **picture of a chart into numbers**. Open a screenshot or image of a figure from a paper, a report or a datasheet, mark two known values on each axis, and pick the points or let Tracesmith trace a line or find the markers by colour. You get a table of x/y values that you can copy into Excel or export as CSV.

It is made for literature reviews and meta-analyses, for reproducing published results, for comparing your measurements with someone else's figure, and for reading values off old datasheets and theses where the original data are lost.

Everything runs on your own computer. There is no account, no upload and no cloud service. Each project keeps the original image, the calibration points and every point's pixel position, so another person can open the file and check exactly how the numbers were obtained.

Tracesmith also includes a **Model Context Protocol (MCP) server**. Claude and other AI assistants can open the image, read the tick labels, calibrate the axes, extract the data and check the result on an overlay, while you watch and correct it in the app.

## Features

| | |
|---|---|
| **Images** | PNG and JPEG; open a file, drag and drop, or paste a screenshot (⌘V / Ctrl+V). For a figure inside a PDF, take a screenshot of it. |
| **Calibration** | Two reference points per axis, typed in as values. Works when the image is slightly rotated or skewed (four-point affine mapping) and warns when the axes are not perpendicular. **Linear and logarithmic** axes, independently on x and y. **Find axes** locates the plot frame automatically. |
| **Manual points** | Add, move and remove points with a magnifier loupe at high zoom; pan and zoom with the mouse or trackpad. |
| **Automatic extraction** | **Line mode** traces a curve by colour column by column, at a spacing you choose. **Marker mode** finds scatter symbols of one colour and returns their centres. Pick the colour from the image; dominant colours are suggested. Limit the search to the plot, the whole image or an area you draw. |
| **Datasets** | Several datasets per image, each with its own colour and name, for multi-series charts. |
| **Precision** | Values are shown with as many digits as the calibration supports, not more. |
| **Export** | Copy as tab-separated values or export CSV (x/y pairs per dataset, or a long table with a dataset column). The project file (`.tracesmith`, plain JSON) stores the image, calibration and pixel coordinates for full reproducibility. |
| **Projects** | Autosave, undo and redo, a *Source* field for the citation (e.g. *Smith et al. 2021, Fig. 3b*). |
| **Languages** | English and Simplified Chinese. |
| **AI** | Built-in MCP server with 14 tools, including one that shows the assistant the image with pixel rulers and zoomed crops. See below. |

## Accuracy

The test suite draws charts from known data (curves, markers, log axes, a rotated scan) and digitizes them again, both through the core library and through a full MCP session. Current results:

- Traced curves stay within **1 % of the axis range** of the true function.
- Marker centres are found to within **0.1 data units**, and all markers in the test charts are found.
- Calibration is exact for affine transformations, so a slightly rotated scan gives the same values as a straight one.

As with any digitizer, the result can only be as good as the image: use the largest, sharpest version of the figure you can get.

## Download

Get the installer from the [latest release](https://github.com/will21133/tracesmith/releases/latest):

- **macOS** (Apple silicon and Intel): `Tracesmith_x.y.z_arm64.dmg` or `_x86_64.dmg`. Open the disk image and drag Tracesmith to Applications. The app is not notarised yet, so the first time, right-click Tracesmith and choose **Open**.
- **Windows 10 and 11**: `Tracesmith_x.y.z_x64-setup.exe`. Installs for the current user, no administrator rights needed.

Every Windows build is installed and started automatically on GitHub Actions, which loads a test chart, calibrates it, extracts the data and checks the exported CSV before the installer is published.

## How to digitize a chart

1. **Open the image** (or paste a screenshot).
2. **Calibrate**: click *Find axes* or place X1, X2, Y1, Y2 on labelled ticks and type their values. Tick *Log* for logarithmic axes.
3. **Extract**: click points by hand, or open *Automatic extraction*, pick the line or marker colour from the image and click *Extract*.
4. **Check** the points drawn over the image, remove stray ones, then **copy or export CSV**.

## Use with AI assistants (MCP)

In Tracesmith, click **Connect AI**. It shows the exact configuration for your computer. For **Claude Desktop**, add it under *Settings → Developer → Edit Config*:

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

For **Claude Code**:

```bash
claude mcp add tracesmith -- /Applications/Tracesmith.app/Contents/Resources/resources/node /Applications/Tracesmith.app/Contents/Resources/resources/server/mcp.mjs
```

Then ask, for example:

> Open ~/Desktop/fig3.png in Tracesmith, calibrate the axes from the tick labels, extract the red curve and the blue markers, and save them as ~/Desktop/fig3.csv.

| Tool | What it does |
|---|---|
| `list_projects`, `create_project`, `get_project` | Find or create projects (optionally with an example chart) |
| `load_image` | Load a PNG or JPEG; returns the image with pixel rulers, suggested axes and dominant colours |
| `view` | Look at the image or a zoomed crop with rulers, with the current points and calibration drawn on top |
| `detect_axes`, `set_calibration` | Find the plot frame; set two reference points per axis (linear or log) |
| `list_colors`, `auto_extract` | Colours in the plot; trace a line or find markers of one colour |
| `add_points`, `remove_points`, `update_dataset` | Edit points in pixels or data values; rename or recolour datasets |
| `get_data`, `export_csv` | Read the values; save CSV |

The assistant does not have to guess pixel positions from a resized picture: `view` gives it rulers and magnified crops, and every step can be checked on an overlay. The MCP server and the app share the same project folder (`Documents/Tracesmith`), so the assistant's work appears in the open window and can be undone.

## How Tracesmith compares

| | Tracesmith | WebPlotDigitizer 5 | Engauge Digitizer | GetData / DigitizeIt |
|---|---|---|---|---|
| Price | Free | Free tier; paid features | Free | Paid |
| Licence | GPL-3.0 | Partly closed (v5); v4 was AGPL | GPL | Proprietary |
| Account needed | No | Yes (v5) | No | No |
| Works offline | Yes | Browser app; some features online | Yes | Yes |
| Maintained | Yes | Yes | Last release 2019–2020 | Varies |
| Line and marker auto-extraction | Yes | Yes | Yes | Yes |
| Project keeps image, calibration and pixels | Yes | Yes | Yes | Partly |
| AI assistants can operate it (MCP) | Yes | No | No | No |

WebPlotDigitizer supports more chart types (polar, ternary, maps, bar charts with automatic detection). Tracesmith focuses on x/y charts and on a private, reproducible, scriptable workflow.

## FAQ

**How do I extract data from a graph image?**
Open the image in Tracesmith, calibrate the axes with two known values each, then click the points or use automatic extraction by colour. Copy the values or export CSV.

**Is there an offline alternative to WebPlotDigitizer?**
Yes. Tracesmith is a desktop app for macOS and Windows that works without internet access and without an account. Your images never leave your computer.

**Can I digitize a figure from a PDF?**
Take a screenshot of the figure (zoom in first for a sharper image) and paste it into Tracesmith.

**Does it handle logarithmic axes?**
Yes. Each axis can be linear or logarithmic, and the calibration points can be any two labelled ticks.

**How accurate is it?**
On test charts generated from known data, traced curves are within 1 % of the axis range and marker positions within 0.1 data units. Accuracy in practice depends mostly on the image resolution and on how precisely the calibration ticks can be placed; the loupe and zoom help with both.

**How should I report digitized data in a paper or meta-analysis?**
Name the software and version, the source figure, and how points were obtained (manual or automatic). Keep the `.tracesmith` project file: it contains the image, calibration and every point, so the extraction can be repeated or audited.

**Can AI digitize charts for me?**
Yes. Connect Claude Desktop, Claude Code or another MCP client as shown above. The assistant reads the tick labels, calibrates, extracts and checks the overlay; you can correct any point by hand afterwards.

## Build from source

Requirements: Node.js 22.18 or newer; for the desktop app also Rust (stable).

```bash
git clone https://github.com/will21133/tracesmith.git
cd tracesmith
npm install
npm test          # extraction accuracy, HTTP service and a full MCP digitizing session
npm run app       # opens Tracesmith in your browser at http://127.0.0.1:5288
npm run desktop   # macOS app and disk image
npm run desktop:win   # Windows installer (run on Windows)
```

Project layout: `core/` calibration, extraction and data model (pure TypeScript); `app/` local service and image decoding; `mcp/` MCP server; `web/` React interface; `src-tauri/` desktop shell.

## Related tools

From the same author, all free and open source ([website](https://will21133.github.io)): [Plotsmith](https://github.com/will21133/plotsmith) (scientific figures and curve fitting) · [Semsmith](https://github.com/will21133/semsmith) (structural equation models) · [Qualsmith](https://github.com/will21133/qualsmith) (interviews and qualitative coding) · [Powersmith](https://github.com/will21133/powersmith) (sample size and power) · [DOEsmith](https://github.com/will21133/doesmith) (design of experiments, response surfaces) · [Effismith](https://github.com/will21133/effismith) (efficiency analysis, DEA) · [Tidysmith](https://github.com/will21133/tidysmith) (data cleaning) · [Phylo Studio](https://github.com/will21133/phylo-studio) (phylogenetic trees).

## Contributing

Bug reports and feature requests are welcome in [Issues](https://github.com/will21133/tracesmith/issues). An image that does not digitize well is the most useful thing you can attach. Pull requests should keep `npm test` and `npm run typecheck` passing.

## Citing Tracesmith

If Tracesmith helped your work, you can cite it using the metadata in [CITATION.cff](CITATION.cff) (GitHub shows a "Cite this repository" button).

## License

[GNU General Public License v3.0 or later](LICENSE). Third-party components are listed in the desktop app under `resources/licenses`.
