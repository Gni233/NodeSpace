# NodeSpace

<p align="center">
  <img src="public/icon.svg" width="96" alt="NodeSpace" />
</p>

**把零散的想法连成一张可以浏览、可以生长的知识网络。**

NodeSpace 是一款本地优先的节点图笔记应用：记下一条想法，把它和相关内容连起来，再在不同粒度下浏览、查找和继续记录。桌面端基于 Electron，移动端基于 Capacitor Android，画布由 PixiJS 8 渲染，默认使用确定性的语义自动排布。

它不是 Obsidian 的替代品。Markdown 和附件可以继续由 Obsidian 管理，NodeSpace 负责空间组织、跨空间导航，以及同一份内容在不同视图下的观察。

## 为什么用它

- **记录优先**：标签、分类和布局都不是开始记录的前置条件。
- **内容与视图分离**：卡片、节点、树形和星型只是同一份内容的不同表现形式。
- **节点与连线优先**：显式节点和关系是知识网络的基础，语义排布不改写关系。
- **本地优先**：自动整理只使用连线、层级和确定性的文字匹配，无需模型服务，也不发送笔记内容。
- **桌面与移动一致**：Electron 桌面端和 Capacitor Android 端共用同一套图文件与核心操作。
- **可恢复**：撤销和重做会恢复当时的排布；一次连续编辑合并为一步。

## 快速开始

### 下载与安装

从 [GitHub Releases](https://github.com/Gni233/NodeSpace/releases) 下载已发布版本。`v0.2.0` 的发行状态如下：

| 平台 | 下载 / 发行状态 |
| --- | --- |
| Windows x64 | [NodeSpace.exe](https://github.com/Gni233/NodeSpace/releases/download/v0.2.0/NodeSpace.exe)（NSIS 安装包） |
| Android | [NodeSpace.apk](https://github.com/Gni233/NodeSpace/releases/download/v0.2.0/NodeSpace.apk)（Debug APK，需手动安装） |
| macOS | Electron DMG 源码构建目标，尚未发布安装包 |
| Linux | Electron AppImage 源码构建目标，尚未发布安装包 |

桌面端首次打开会进入主界面：横向浏览已有空间，点一张封面进入，或从「+ 记录」开始。Android 打开后也可从主界面新建空间，并通过系统文件选择器导入附件。

上述安装包不存放在源码仓库根目录。macOS 和 Linux 尚无本版本发布包，不代表已经完成实际安装验证。

本版更新内容见 [CHANGELOG.md](CHANGELOG.md)。

### 从源码运行

```bash
npm ci
npm run dev          # 浏览器开发
npm run electron:dev # Electron 桌面开发
```

## 核心概念

- **空间（图）**：一组节点、连线和分组，保存在一个 `.json` 图文件里。
- **节点**：一条想法或笔记，可以带标题、正文、标签、颜色和附件。
- **连线**：节点之间的关系，可设置说明、箭头、方向、颜色和线型。
- **分组**：按标签聚合节点，用颜色和透明度表达区域。
- **视图**：同一张图在阅读卡片、节点、树形、星型等不同粒度下的呈现。

## 日常使用

### 主界面与画布

主界面用全幅封面浏览空间。可拖动、滚动或用左右方向键移动，到实际首尾停止。点击封面或从「文件树」打开空间；从画布按 `Esc` 回到刚才浏览的位置。

画布支持平移、缩放和分屏。桌面端可以在节点间右键拖拽连线；「工具」提供快速记录、打开资料库和恢复备份。

### 记录与编辑

- 点击「+ 记录」或按 `N` 新建节点，直接输入名称，按需补充笔记。
- 节点名称中的 `$...$` 会渲染为行内公式，例如 `斜率 $\frac{dy}{dx}$`。选中节点后再点名称，可以原位修改 LaTeX 源文。
- 正文自动保存；`Enter` 换行，`Ctrl / ⌘ + Enter` 完成输入；一次连续编辑可一次撤销。
- 选中节点按 `Tab` 新建子节点，按 `Delete` 删除，按 `Ctrl / ⌘ + Z` 撤销。
- `Ctrl / ⌘ + D` 复制所选节点；粘贴多节点时，内部连线随节点一起复制。

### 连线与结构

点击「连线」连接两个节点；已选中节点时，连线会直接以它为起点。选中连线可以编辑关系说明、箭头和方向，颜色与线型收在「显示样式」中。切换箭头或交换方向都可以撤销。

默认显示节点和明确连线；文字匹配只辅助排布，不会写成真实连线。

### 搜索与视图

- `Ctrl / ⌘ + F` 搜索当前空间，用上下方向键预览结果，按 `Enter` 定位并打开笔记。
- 再次进入搜索可用 `Enter` / `Shift + Enter` 继续向后或向前查找。
- 在「视图」中切换阅读卡片、自适应、树形、星型等方式。
- 默认自动排布；需要自行摆放时，可切换自由布局并固定节点。
- 「适配全部」按当前可见节点的最终位置取景，折叠内容不占用视野。

### 附件与阅读器

通过「工具 → 导入多媒体」或把文件拖到目标窗格，可以导入图片、音视频、PDF 和文本。整批导入可一次撤销。

节点的「附件 → 查看附件」进入阅读器，可在阅读与编辑间切换，保留 Markdown 原文和空白。文本直接保存正文；桌面端媒体保留原文件路径，浏览器媒体保存在当前站点的 IndexedDB 中。

### 主题与外观

在「外观 → 空间主题」中切换配色，每张图保留自己的选择。默认使用「纸白 · 暖陶」，另外提供「Claude · 暖夜」。节点和关系可以跟随主题，也可以使用柔和预设或自定义颜色。

节点大小可在「节点外观」中按等级或自定义半径调整，大小会同步到排布、连线端点和点击范围。

### 备份与恢复

「工具 → 导出备份」保存当前图、视图设置和可读取的应用内附件。可以从工具菜单或工作台恢复到新空间。Vault 路径、桌面媒体路径和跨空间引用在备份中保留为待重新关联的信息。

## 常用快捷键

| 操作 | 快捷键 |
| --- | --- |
| 新建节点 | `N` |
| 新建子节点 | `Tab` |
| 删除 | `Delete` |
| 撤销 | `Ctrl / ⌘ + Z` |
| 复制节点 | `Ctrl / ⌘ + D` |
| 搜索当前空间 | `Ctrl / ⌘ + F` |
| 完成正文输入 | `Ctrl / ⌘ + Enter` |
| 返回主界面 | `Esc` |

## 与 Obsidian 一起用

当打开的目录是 Obsidian Vault 时：

- 图专用文件夹由用户在「应用与默认值 → 资料库 → 图文件夹」中指定，新资料库默认为 `./NodeSpace`；
- 旧版本已经使用的图目录会保留，不会自动移动文件；
- 主界面保留所有 NodeSpace 图，并以单个 Obsidian 入口按目录浏览笔记和附件；
- 桌面端可编辑 Markdown 原文和投影中的章节标题、正文，保存写回 `.md` 文件。

## 数据与隐私

图文件使用简单、可读的 JSON：

```text
{ nodes: [], edges: [], groups: [], settings: {} }
```

默认数据目录为 `~/Documents/NodeSpace`。桌面端文件变更以系统监听为主，用异步元数据轮询补查遗漏的新增、修改和删除；轮询只读取文件信息，不改写 Markdown 与附件，暂时无法访问的目录也不会被误报为删除。

浏览器端附件保存在当前站点的 IndexedDB 中，重开仍可读取，也不会挤占图 JSON 的 localStorage 配额；清除站点数据会清除这些附件。NodeSpace 不发送笔记内容，也不需要模型服务。

## 可选：MCP Server

项目自带一个 MCP Server，外部 Agent 可以通过 MCP 协议直接读写图文件，不参与应用排布。

```bash
node mcp-server/server.js --dir D:/Notes/NodeSpace
```

数据目录也可以通过环境变量 `NODESPACE_DATA_DIR` 指定。提供 `list_graphs`、`read_graph`、`create_node`、`create_edge`、`search_nodes`、`layout_nodes`、`undo` / `redo` 等工具。详细用法见 `mcp-server/AGENT_INSTRUCTIONS.md`。

## 开发

```bash
npm ci
npm run dev
npm run check   # 运行测试并构建
npm test        # node --test tests/*.test.mjs
```

构建桌面安装包：

```bash
npm run electron:build   # 产物在 release/
```

构建 Android：

```bash
npm run android:build    # 需要 JDK 21 与 Android SDK API 36
```

APK 输出到 `android/app/build/outputs/apk/debug/app-debug.apk`。

## 常见问题

**需要联网吗？**
不需要。记录、连线、排布、搜索和附件都在本机完成。

**会上传我的笔记吗？**
不会。NodeSpace 默认不包含云端同步，也不发送笔记内容；是否共享由你自己决定。

**和 Obsidian 是什么关系？**
不是替代关系。可以继续用 Obsidian 管理 Markdown 和附件，NodeSpace 读取同一个 Vault，负责空间组织和图上的浏览。

**图文件可以手改吗？**
可以。图文件就是 JSON；MCP Server 本质上也是读写这些文件。

**支持哪些平台？**
目前已发布 Windows x64 和 Android 安装包。macOS、Linux 已配置 Electron 源码构建目标，但 v0.2.0 尚未提供安装包，完整安装体验未验证。

## 说明

NodeSpace 是本地优先的个人知识工具。Obsidian、Claude 等名称归各自所有者所有，本项目与它们没有隶属关系。
