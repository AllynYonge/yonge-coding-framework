# 如何使用 剪辑台

依据：`style-spec.md`（规则）+ `tokens.json`（数值）。二者与下面任何产物冲突时，以它们为准。

## 给 AI 编程助手
在任务说明里加一句：「按 design-styles/edit-suite/style-spec.md 的五层规则设计，数值只用 design-styles/edit-suite/build/tokens.css（或 build/tailwind-theme.css）里的变量，不要自造颜色、字号、圆角。」

## 网页代码
- 非 Tailwind 项目：引入 `build/tokens.css`，使用 `var(--ds-*)`。
- Tailwind v4 项目：在主样式文件 `@import "tailwindcss";` 之后 `@import "<路径>/build/tailwind-theme.css";`，使用 `bg-bg`、`bg-surface`、`text-text-muted`、`rounded-sm`、`font-mono` 等类名；此文件同时包含完整的 `--ds-*` 变量，单独引入即可。
- 两份 CSS 均完整包含语义值 `--ds-<路径>` 与基础值 `--ds-primitive-<路径>`，优先使用语义值。只有 `tokens.json` 中定义的 token 会生成对应变量与映射。
- 间距按每个 token 的实际值提供 `p-3`、`gap-2` 等类名；尺寸使用 `w-size-sidebar`、`w-size-inspector`、`h-size-row`、`h-size-control`、`h-size-topbar`，边框粗细使用 `border-thin`、`border-thick`，动效时长使用 `duration-fast`、`duration-normal`。
- 主题：只有一种模式，设置 `data-theme="dark"`。
- 字体：从 Google Fonts 加载 IBM Plex Sans、JetBrains Mono、Noto Sans SC。
- 组件的样子、交互状态及具体场景下的使用示例参考 `web/ui-guidelines.html` 的「Components」与「Cases」区；两种页面框架的示例屏幕在「Screens」区。

## 修改这个风格
先改 `style-spec.md` 和 `tokens.json`，重跑 `tokens-convert.mjs design-styles/edit-suite`，再更新产物。不要只改产物。
