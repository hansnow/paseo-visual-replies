# 可视化回复

在 Paseo 对话流中内联渲染自适应亮暗主题的 HTML 图表、架构图与交互式界面原型，不增加侧边栏项、工作区标签页或输入框控件。

## 工作原理

插件在常规编码任务中保持静默。当用户要求生成可视化内容，或回答涉及多时间点趋势与多维对比数据时，Agent 会执行两步校验闭环：

1. `html_preview` 通过阻断内网访问的本地 SOCKS5 代理在无头 Chrome 中加载 HTML 文档，注入当前 Paseo 主题 CSS 变量，检查控制台报错、失效图片、视口高度循环与横向溢出，测量精确内容高度，并返回 PNG 截图供模型进行视觉自检。
2. `html_render` 预先测量多断点响应式高度，将处理后的文档保存在本地 Daemon 主机上，并在 Agent 回复正上方插入内联卡片，同时隐藏已完成的中间工具调用行。

## 环境要求与配置

- 需要 Paseo 0.20.3 或更高版本（支持 macOS、Linux、Windows）。
- 需要 Daemon 所在机器安装本地 Google Chrome、Chromium、Microsoft Edge 或 Brave 可执行文件以完成无头排版校验与截图。可在 Settings > Plugins > Visual Replies 中手动指定浏览器路径。
- 无需外部账号或 API 令牌。

## 能力范围、数据流向与限制

- 插件设置可控制是否启用插件、是否允许对趋势与基准数据主动绘图、是否隐藏中间工具调用行、无头浏览器可执行文件路径，以及额外允许的 HTTPS CDN 源。
- `html_preview` 返回的预览 PNG 截图与排版诊断元数据会作为工具调用结果发送给当前会话所选的 Agent 模型服务商用于视觉自检；最终渲染的 HTML 文档与本地预览缓存仅保存在 Daemon 主机的 `~/.paseo-visual-replies` 目录下，不会上传至任何第三方插件服务。
- HTML 中按本地绝对路径引用的图片会经过二进制魔数校验（单张上限 10 MiB，整页上限 25 MiB），并在本地内联为 data URI。
- 内联 HTML 运行在 Paseo 跨平台隔离的 `HtmlFrame` 沙箱中（支持桌面端、Web、iOS 与 Android），无 Cookie 与本地存储权限，禁止直接顶层跳转，且外部网络请求仅限于白名单内的 HTTPS CDN 源。
