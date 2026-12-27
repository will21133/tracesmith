# Using Tracesmith with an AI assistant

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
