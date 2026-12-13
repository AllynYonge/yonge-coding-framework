# 卡片（Card）

承载一个对象的摘要，如工程列表里的工程块。

## 什么时候用
- 承载一个对象的摘要，如工程列表里的工程块。
- 列表、明细用「表格」或「侧边栏」，不用卡片堆叠。

## 组件形态结构
不用投影和描边，只与所在面板差一档底色：底色 `color-surface`，圆角 `radius-sm`。内边距上、右、下为 `space-3`，左侧 `space-4`，内容纵向间距 `space-2`。标题 `font-size-lg`、`font-weight-bold`、`line-height-tight`，过长时截断并在 `title` 提供完整内容。标题下方是迷你时长标尺，高 `space-2`，各段按时长比例分配宽度，相邻段间隔 `border-width-thin`，段色在 `color-segment-alt` 与 `color-segment` 之间交替，失效段为 `color-danger`，空对象以 `border-width-thin` 的 `color-border-strong` 虚线框占位。底部是元信息行：`font-size-xs`、`color-text-muted`，左侧写状态或数量，右侧是等宽时长（`font-mono`、`color-text`）。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 按上文结构呈现 |
| 可点击块 | 工程块，点击进入对象 | 整块是按钮，光标为手形，响应悬停与按下 |
| 静态块 | 只展示信息的摘要 | 光标保持默认，不响应悬停与按下 |
| 悬停 | 指针移入 | 底色升到 `color-surface-hover`（可点击块） |
| 按下 | 按住 | 底色变为 `color-segment`（可点击块） |
| 选中 | 被选中 | 左侧出现 `border-width-thick` 的 `color-accent` 竖线，设置 `aria-current="true"` |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |

## 使用说明
标题、迷你标尺各段的时长与状态、元信息文字、时长、点击回调；需要删除入口时提供一个图标按钮，悬停或聚焦卡片时才出现在右上角。

## 做什么
- 可点击的卡片整块响应点击，悬停只变底色。
- 卡片内的元信息用 `color-text-muted`，名称用 `color-text`。

## 不做什么
- 禁止给卡片加投影和描边。
- 禁止悬停时上浮或放大。
- 禁止在卡片里再嵌套卡片。
