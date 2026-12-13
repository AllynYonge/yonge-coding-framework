# 标签页（Tabs）

在同一个窗格内切换并列的视图，例如检查器里的「导出」和「卡槽属性」。

## 什么时候用
- 在同一个窗格内切换并列的视图，如检查器里的「导出」和「卡槽属性」。
- 切换整页内容改用导航，触发操作改用「按钮」。

## 组件形态结构
- 文字标签横向排列，标签之间间距 `space-4`；整条标签栏底部是 `border-width-thin` 的 `color-border` 细线。
- 单个标签：高 `size-row`，左右内边距 `space-2`，文字 `font-weight-medium`，无底色；底部预留 `border-width-thick` 的透明底线，选中时这条线显示为强调色。
- 颜色与底色变化的过渡用 `motion-duration-fast`。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 文字 `color-text-muted`，底线透明 |
| 文字标签 | 窗格内切换并列视图 | 按上文结构呈现 |
| 悬停 | 指针移入 | 文字转 `color-text`，底色升到 `color-surface-hover` |
| 按下 | 按住 | 文字 `color-text`，底色 `color-segment` |
| 选中 | 被选中 | 文字 `color-text`，底线转 `color-accent` |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 禁用 | 不可用 | 文字 `color-border-strong`，不响应悬停和点击 |

## 使用说明
- 标签文字、各标签对应的面板内容、当前选中项。
- 组件负责 `role="tablist"`、`role="tab"`、`aria-selected` 和键盘聚焦。

## 做什么
- 标签文字简短，选中项文字转亮并加强调色底线。

## 不做什么
- 禁止用强调色填充选中标签的底色，选中只靠文字转亮和强调色底线。
- 禁止把标签做成胶囊或带投影的按钮。
