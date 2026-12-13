# 单选组（Radio Group）

在几个并列选项中选一个，如码率。

## 什么时候用
- 在几个并列选项中选一个，选项少，一行放得下，如码率。
- 选项多时改用「下拉选择」。

## 组件形态结构
分段式：一组等高的小按钮连成一条。外框 `border-width-thin` 的 `color-border` 描边，圆角 `radius-sm`，底色 `color-surface-sunken`。每段高 `size-control`，左右内边距 `space-3`，文字 `font-size-sm`、`color-text-muted`，段与段之间用 `border-width-thin` 的 `color-border` 细线分隔。每段底部预留 `border-width-thick` 的透明线，选中时显示强调色。使用 `role="radiogroup"` 与 `role="radio"`，组需要 `aria-label`。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 文字 `color-text-muted`，透明底 |
| 分段式 | 码率等数量少的并列选项 | 按上文结构呈现 |
| 悬停 | 指针移入 | 文字转为 `color-text`，底色 `color-surface` |
| 按下 | 按住 | 底色 `color-segment` |
| 选中 | 被选中 | 底色升到 `color-surface-hover`，文字 `color-text`，底部 `border-width-thick` 的 `color-accent` 线 |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 禁用 | 不可用 | 文字 `color-border-strong`，透明底，光标为禁止 |

## 使用说明
选项文字、当前选中项、变更回调、组的 `aria-label`。

## 做什么
- 选中项改底色并加底线，选项文字简短。

## 不做什么
- 禁止用强调色填充整段，选中只改底色并加底线。
- 禁止选项超过一行容纳的数量，选项多时改用下拉选择。
