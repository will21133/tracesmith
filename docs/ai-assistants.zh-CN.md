# 让 AI 助手使用 Tracesmith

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
