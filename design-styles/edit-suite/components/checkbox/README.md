# 复选框（Checkbox）

开启或关闭一个独立选项，如「导出后打开所在文件夹」。

## 什么时候用
- 开启或关闭一个独立选项，且需要点确认后才生效，如「导出后打开所在文件夹」。
- 立即生效的设置改用「开关」。

## 组件形态结构
方框边长 `size-check`，圆角 `radius-sm`，底色 `color-surface-sunken`，`border-width-thin` 的 `color-border-strong` 描边。勾选后描边与对勾变为 `color-accent`，对勾图标尺寸 `size-icon-sm`。方框与标签文字间距 `space-2`，标签 `font-size-md`。点击方框或标签都能切换。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 未选中，方框内无对勾 |
| 单个 | 独立的开关型选项 | 按上文结构呈现 |
| 悬停 | 指针移入 | 方框描边变为 `color-text-muted` |
| 选中 | 被选中 | 描边与对勾为 `color-accent` |
| 聚焦 | 键盘聚焦 | 方框外加 `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 禁用 | 不可用 | 方框描边 `color-border`，标签文字 `color-border-strong`，光标为禁止 |

## 使用说明
标签文字、选中状态、变更回调。

## 做什么
- 复选框右侧写完整的选项文字，点击文字也能切换。
- 选中只改描边和对勾。

## 不做什么
- 禁止用强调色填充整个方框，选中只改描边和对勾。
- 禁止方框使用大于 `radius-sm` 的圆角。
