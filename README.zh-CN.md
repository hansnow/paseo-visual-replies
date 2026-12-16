# Visual Replies for Paseo（可视化回复插件）

[English](./README.md) | **简体中文**

**平时零打扰，按需惊艳呈现——为 [Paseo](https://paseo.sh) 打造的经无头 Chrome 视觉自检、自适应亮暗主题的对话流内联图表、架构图与交互式 UI 原型插件。**

`paseo-visual-replies` 受 [T3 Code](https://github.com/pingdotgg/t3code) 的 **Visual Replies（可视化回复）** 体验启发，将一套完整的「起草 → 无头浏览器渲染自检 → 对话内联发布」闭环带入 Paseo。在日常写代码、修 Bug、重构或普通问答时，插件做到**完全隐形**：不加侧边栏图标、不加额外面板、不加输入框按钮、不弹权限确认框，也自动隐藏中间工具调用行。只有当可视化真正比纯文字更直观时，Agent 才会在后台调用本地无头 Chrome 检查自己的截图、排版溢出与控制台错误，静默修正瑕疵后，将一张高清且随宿主主题实时切换的内联卡片嵌入回复正上方。

---

## 效果展示（Showcase）

以下 3 个精选中文案例均由插件在 `728px` 标准内联画布下端到端生成，并以 **`@2x` Retina 二倍高清分辨率（物理宽度 `1456px`）** 截图呈现，覆盖日常气候民生、程序员跳槽决策与节假日拼假出行三大高频场景。每个案例均附带实际使用的模型、思考强度与原始中文提示词，方便直接复现。（另外 3 个英文国际化场景示例可参阅 [English README](./README.md#showcase)。）

### 1. 日常生活与气候对比：北京 12 月前后各 15 天气温过山车与往年对比（深色主题 · `@2x`）

- **模型（Model）**：`Gemini 4 Carbon`
- **思考强度（Thinking Effort）**：`High`
- **提示词（Prompt）**：
  > 你帮我对比一下最近前后各 15 天，整个一个月的时间，然后北京气温和往年气温的对比。

<p align="center">
  <img src="./assets/showcase/cn-beijing-dec-temp-dark@2x.png" width="728" alt="北京 12 月前后 15 天逐日气温走势与往年常年对比 (@2x)" />
</p>

---

### 2. 程序员职场决策：跳槽 Offer 税后实拿（五险一金/双边公积金）与「真实时薪」沙盘（浅色主题 · `@2x`）

- **模型（Model）**：`Gemini 4 Carbon`
- **思考强度（Thinking Effort）**：`High`
- **提示词（Prompt）**：
  > 手里拿了三个研发 Offer 很纠结：大厂核心组（38k×16 + 每年 12 万股票，普遍早 10 晚 9 点半，单程通勤 50 分钟）、外企研发中心（34k×14 + 5 万股票，早 9 点半晚 6 点不打卡，每周可居家办公 2 天）、AI 独角兽（42k×15 + 15 万期权，早 10 晚 10）。帮我算下扣除五险一金和个税（算上双边 12% 公积金）后的真实到手收入，以及折算工时和通勤后的「真实时薪」交互对比。

<p align="center">
  <img src="./assets/showcase/cn-dev-offer-hourly-light@2x.png" width="728" alt="互联网研发 Offer 税后实拿与真实时薪交互计算器 (@2x)" />
</p>

---

### 3. 节假日调休出行：小长假「请 2 休 9」错峰拼假与高铁 vs 飞机门到门耗时瀑布图（深色主题 · `@2x`）

- **模型（Model）**：`Gemini 4 Carbon`
- **思考强度（Thinking Effort）**：`High`
- **提示词（Prompt）**：
  > 五一打算从北京去华东玩（约 1000 公里），帮我对比下「不请假直冲」和「节前请 2 天年假拼 9 天长假」的日历与错峰票价差异；另外平时总纠结坐 4 个半小时的高铁还是飞 2 小时的飞机，帮我把去车站/机场、提前值机安检、摆渡车都算上，画个门到门真实总耗时和 12306 同站中转保底方案对比。

<p align="center">
  <img src="./assets/showcase/cn-holiday-hsr-flight-dark@2x.png" width="728" alt="小长假请 2 休 9 错峰拼假日历与高铁 vs 飞机门到门耗时瀑布图 (@2x)" />
</p>

---

## 核心特性

- **极致克制，平时隐形**：不占用任何侧边栏、顶栏或输入框控件；通过 Paseo `agent.permission.before` 钩子静默放行 `html_preview` 与 `html_render`，并在完成后自动隐藏工具调用状态条，时间线里只留下干净的可视化卡片与精炼结论。
- **无头 Chrome 视觉与排版自检闭环**：在正式展示给用户前，`html_preview` 会在本地无头 Chrome 中真实渲染页面，自动捕获 JS 报错、失效图片、`100vh` 高度死循环与横向溢出，测量精确像素高度，并将 PNG 截图回传给多模态模型自行审视和静默微调。
- **原生适配 Paseo 亮/暗主题**：自动将 Paseo 当前主题的背景、卡片、边框、文字与语义色映射为标准 CSS 变量（`--background`、`--card`、`--foreground`、`--chart-1..6` 等），内置 WCAG 3:1 图形对比度自动校准，切换亮暗模式实时响应、无白屏闪烁。
- **多 Agent Provider 双通道兼容**：对 `codex` 与 `claude` 自动挂载本地多模态 HTTP MCP 服务（原生返回 `image/png` 截图块）；对 `omp`、`antigravity` 等不支持外部 MCP 的 Provider 自动切换为 `defineAgentTool` 原生工具，开箱即用。
- **多端自适应高度预测量**：在发布阶段预先测量 `360px`、`520px`、`728px`、`960px` 等多断点高度，在 Paseo 桌面端、Web、iOS 与 Android 上均能精准贴合内容，无多余滚动条或裁切。

---

## 工作原理

```mermaid
flowchart LR
  A["用户提问 / 多维趋势数据"] --> B["Agent 编写自包含 HTML"]
  B --> C["html_preview（无头 Chrome + 宿主主题变量）"]
  C --> D{"存在报错、溢出或视觉瑕疵？"}
  D -- "是（后台静默修复）" --> B
  D -- "否（通过自检）" --> E["html_render（多断点高度测量 + 本地持久化）"]
  E --> F["在回复正上方渲染沙箱化内联卡片"]
```

1. **克制触发门控**：轻量化提示词约束 Agent 在普通编码任务中保持完全静默，仅在用户明确要求画图/原型，或回答包含多时间点趋势、性能回归与多维度对比时才启用可视化。
2. **`html_preview`（后台自检）**：通过拦截内网流量的本地 SOCKS5 代理启动无头 Chrome，注入当前 Paseo 主题变量，校验布局指标并返回 PNG 截图与诊断报告。
3. **`html_render`（内联发布）**：完成响应式多宽度高度测量，将处理后的 HTML 保存在本地 `~/.paseo-visual-replies` 目录，并在 Agent 回复正上方插入内联卡片；Agent 文字仅补充洞察，绝不重复图表里已有的数字与标签。

---

## 环境要求

1. **[Paseo](https://paseo.sh) `>= 0.20.3`**（支持 macOS、Linux、Windows）。
2. **Daemon 所在机器已安装本地 Chromium 内核浏览器**（用于无头排版校验与截图自检）：
   - 支持自动探测 Google Chrome、Chromium、Microsoft Edge 或 Brave；若安装在自定义路径，可在插件设置中手动指定。
3. **无需任何外部 API Key 或第三方账号。**

---

## 安装与上手指南

### 第一步：确保 Paseo 已开启插件功能

如果当前 Paseo 尚未启用插件支持，只需执行一次：

```bash
paseo config set plugins.enabled true
```

*（也可以直接在 Paseo 客户端的 **Settings → Plugins** 页面中开启。）*

### 第二步：安装 `paseo-visual-replies`

#### 方式 A — 直接从 GitHub 安装（仓库公开后或本地已配置 Git 访问权限时推荐）

```bash
paseo plugin install git:hansnow/paseo-visual-replies
```

或使用完整 Git 地址：

```bash
paseo plugin install https://github.com/hansnow/paseo-visual-replies.git
```

#### 方式 B — 克隆到本地后安装（适合私有仓库访问或本地二次开发）

```bash
git clone https://github.com/hansnow/paseo-visual-replies.git
cd paseo-visual-replies
npm install
npm run typecheck
paseo plugin install .
```

### 第三步：确认运行状态

```bash
paseo plugin ls
```

看到 `visual-replies`（`可视化回复` / `Visual Replies`）状态为 `running` 即安装成功！新建或进入任意对话，让 Agent 分析一组趋势数据、画一张架构图或做一个交互式界面原型即可体验。

---

## 配置项说明

打开 **Paseo → Settings → Plugins → Visual Replies（可视化回复）** 即可随时调整：

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| **Enable Visual Replies** | `开启` | 是否在交互式 Agent 会话中注入 `html_preview` / `html_render` 工具与设计规范提示词。 |
| **Proactive charts for trend & benchmark data** | `开启` | 允许 Agent 在回答多点趋势、基准测试与多维对比时主动绘制图表；关闭后仅在用户明确要求画图时触发。 |
| **Hide intermediate tool call rows** | `开启` | 自动隐藏已完成的 `html_preview` 与 `html_render` 工具调用行，保持聊天界面干净清爽。 |
| **Custom Chrome executable** | *（自动探测）* | 自定义 Chrome / Chromium / Edge / Brave 可执行文件路径。 |
| **Extra HTTPS CDN origins** | *（空）* | 允许额外加载的 `https://` 静态资源域名（内置白名单已包含 `cdn.jsdelivr.net`、`cdnjs.cloudflare.com`、`unpkg.com`、`esm.sh`、`d3js.org`）。 |

### 常用运维命令

```bash
# 查看插件运行日志
paseo plugin logs visual-replies

# 本地修改代码后热重载插件
paseo plugin reload visual-replies

# 更新通过 Git 安装的插件
paseo plugin update visual-replies

# 临时禁用或卸载插件
paseo plugin disable visual-replies
paseo plugin remove visual-replies
```

---

## 隐私与安全设计

- **100% 本地存储**：所有渲染后的 HTML 文件与元数据仅保存在你自己的 Paseo Daemon 主机 `~/.paseo-visual-replies` 目录下，不会上传至任何外部服务器。
- **内网隔离与 SSRF 防护**：无头 Chrome 自检期间全程挂载一次性本地 SOCKS5 代理，严格拦截 `localhost`、RFC1918 局域网网段、链路本地及云厂商元数据地址，仅放行白名单公共 CDN 的 `:443` HTTPS 请求。
- **沙箱化渲染容器**：内联卡片运行在 Paseo 官方隔离的 `HtmlFrame` 沙箱中（无 Cookie、无 `localStorage`、无法访问宿主 DOM，并受严格 CSP 策略约束）。
- **安全的本地图片内联**：对 HTML 中引用的本地绝对路径图片进行二进制魔数校验（仅允许 `PNG`、`JPEG`、`GIF`、`WebP`、`AVIF`、`BMP`、`ICO`，排除 SVG 以防脚本注入），单图上限 `10 MiB`、整页上限 `25 MiB`，在本地安全编码为 `data:` URI。

---

## 致谢与非官方声明（Attribution & Disclaimer）

本项目的核心交互理念与部分底层实现深受 **T3 Tools Inc.** 开源的 **[T3 Code (`pingdotgg/t3code`)](https://github.com/pingdotgg/t3code)**（基于 [MIT License](https://github.com/pingdotgg/t3code/blob/main/LICENSE) 发布）中 **Visual Replies（`html_preview` + `html_render`）** 功能的启发。

我们在遵循 MIT 开源协议的前提下，结合 Paseo Plugin SDK 与跨平台渲染架构，参考并改编了 T3 Code 的以下设计：
- `html_preview` → `html_render` 两步视觉自检工作流与强调「克制触发、视觉极简」的提示词结构
- 语义化主题 CSS 变量注入与 WCAG 3:1 图形对比度自动修正算法（`shared/theme.ts`）
- 视口高度死循环静态检测（`100vh` / `dvh` / `svh` / `lvh`）与沙箱内安全 `Element.prototype.scrollIntoView` 补丁（`shared/theme.ts`）
- 用于无头 Chrome 的内网阻断型临时 SOCKS5 代理（`server/public-proxy.ts`）

> **商标与非官方声明**：`paseo-visual-replies` 是面向 [Paseo](https://paseo.sh) 开发的独立第三方社区插件，**并非** T3 Tools, Inc. 或 Paseo 官方出品，亦未获得其官方背书、赞助或维护。"T3 Code" 为 T3 Tools, Inc. 的商标。

---

## 开源协议（License）

本项目基于 [MIT License](./LICENSE) 开源。  
Copyright © 2026 hansnow。包含源自 T3 Tools Inc. 的第三方 MIT 授权代码（Copyright © 2026 T3 Tools Inc.）。
