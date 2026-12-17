# Visual Replies for Paseo（可视化回复插件）

[English](./README.md) | **简体中文** · [Paseo 官方插件主页](https://paseo.sh/plugins/hansnow/visual-replies)

**平时零打扰，按需惊艳呈现——在 [Paseo](https://paseo.sh) 对话流中直接生成自适应主题的交互式图表、架构图与界面原型。**

`paseo-visual-replies` 受 [T3 Code](https://github.com/pingdotgg/t3code) 的 **Visual Replies（可视化回复）** 启发，为 Paseo 带来开箱即用的内联可视化体验。日常写代码、修 Bug 或普通问答时，它做到**完全无感**：不占侧边栏、不加输入框按钮、不弹权限确认框，也不会在聊天里留下一串杂乱的工具调用记录。只有当图形比纯文字更直观时，Agent 才会在后台用无头 Chrome 自动完成渲染与排版自检，将一张随亮暗主题实时切换的可交互卡片呈现在回复正上方。

---

## 效果展示（Showcase）

直接用自然语言提问，即可在对话流中获得交互式图表、分析看板与界面原型。（更多场景示例可参阅 [English README](./README.md#showcase)。）

### 1. 北京 12 月气温走势与往年对比

**模型**：`Gemini 4 Carbon` · **思考强度**：`High`

> 你帮我对比一下最近前后各 15 天，整个一个月的时间，然后北京气温和往年气温的对比。

<p align="center">
  <img src="./assets/showcase/cn-beijing-dec-temp-dark@2x.png" width="728" alt="北京 12 月前后 15 天逐日气温走势与往年常年对比" />
</p>

---

### 2. 研发 Offer 税后实拿与「真实时薪」计算器

**模型**：`Gemini 4 Carbon` · **思考强度**：`High`

> 手里拿了三个研发 Offer 很纠结：大厂核心组（38k×16 + 每年 12 万股票，普遍早 10 晚 9 点半，单程通勤 50 分钟）、外企研发中心（34k×14 + 5 万股票，早 9 点半晚 6 点不打卡，每周可居家办公 2 天）、AI 独角兽（42k×15 + 15 万期权，早 10 晚 10）。帮我算下扣除五险一金和个税（算上双边 12% 公积金）后的真实到手收入，以及折算工时和通勤后的「真实时薪」交互对比。

<p align="center">
  <img src="./assets/showcase/cn-dev-offer-hourly-light@2x.png" width="728" alt="互联网研发 Offer 税后实拿与真实时薪交互计算器" />
</p>

---

### 3. 小长假「请 2 休 9」拼假与高铁 vs 飞机门到门耗时对比

**模型**：`Gemini 4 Carbon` · **思考强度**：`High`

> 五一打算从北京去华东玩（约 1000 公里），帮我对比下「不请假直冲」和「节前请 2 天年假拼 9 天长假」的日历与错峰票价差异；另外平时总纠结坐 4 个半小时的高铁还是飞 2 小时的飞机，帮我把去车站/机场、提前值机安检、摆渡车都算上，画个门到门真实总耗时和 12306 同站中转保底方案对比。

<p align="center">
  <img src="./assets/showcase/cn-holiday-hsr-flight-dark@2x.png" width="728" alt="小长假请 2 休 9 错峰拼假日历与高铁 vs 飞机门到门耗时瀑布图" />
</p>

---

## 核心特性

- **平时隐形，极致克制**：不增加任何侧边栏、顶栏或输入框开关；普通编码任务下零打扰，渲染过程无需手动点权限确认，完成后自动收起中间工具记录，时间线里只留下干净的卡片与精炼结论。
- **后台自检，出品可靠**：展示给用户前，先在本地无头 Chrome 中完成真实渲染，自动排查脚本报错、布局裁切与高度异常，由模型在后台静默修正后再行发布。
- **原生跟随 Paseo 亮/暗主题**：自动同步 Paseo 当前界面的背景、卡片、边框与配色体系，内置 WCAG 3:1 图形对比度校准，切换亮暗模式即时生效、无闪烁。
- **主流 Agent 全面兼容**：支持 Claude Code 与 Codex 的多模态截图自检闭环，同时原生兼容 Paseo 内的其他 Agent Provider，装上即用。
- **多端自适应排版**：预先测量桌面与窄屏多断点高度，在 Paseo 桌面端、Web、iOS 与 Android 上均能自然贴合内容，无多余滚动条。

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

可在 Paseo 客户端的 **Settings → Plugins** 页面中直接开启，或通过命令行开启：

```bash
paseo daemon config set pluginsEnabled true
```

### 第二步：安装 Visual Replies（可视化回复）

#### 方式 A — 从 Paseo 官方插件库安装（推荐）

在 Paseo 客户端打开 **Settings → Plugins** 搜索 **Visual Replies**（或 **可视化回复**，官方详情页：[`paseo.sh/plugins/hansnow/visual-replies`](https://paseo.sh/plugins/hansnow/visual-replies)）点击安装，或直接通过命令行一键安装：

```bash
paseo plugin add hansnow/visual-replies
```

#### 方式 B — 直接从 npm 或 GitHub 安装

```bash
# 从 npm 安装
paseo plugin add npm:paseo-visual-replies

# 从 GitHub 安装
paseo plugin add git:hansnow/paseo-visual-replies
```

#### 方式 C — 克隆到本地安装（适合本地开发调试）

```bash
git clone https://github.com/hansnow/paseo-visual-replies.git
cd paseo-visual-replies
npm install
npm run typecheck
paseo plugin add .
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

# 检查并更新已安装的插件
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
