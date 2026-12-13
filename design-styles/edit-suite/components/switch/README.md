# 开关（Switch）

立即生效的开启或关闭设置。

## 什么时候用
- 立即生效的开启或关闭设置。
- 需要点确认才生效的选项改用「复选框」。

## 组件形态结构
轨道宽 `size-switch-width`、高 `size-switch-height`，圆角 `radius-md`，底色 `color-surface-sunken`，`border-width-thin` 的 `color-border-strong` 描边。滑块边长 `size-switch-thumb`，圆角 `radius-sm`，色 `color-text-muted`，与轨道边缘相距 `border-width-thick`。开启时轨道底色与描边变为 `color-accent`，滑块移到右侧并转为 `color-text-on-accent`。轨道旁写「开」或「关」，`font-size-sm`，与轨道间距 `space-2`。使用 `role="switch"` 与 `aria-checked`。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 按上文结构呈现 |
| 单个 | 立即生效的开关型设置 | 按上文结构呈现 |
| 关 | 设置关闭 | 轨道按形态呈现，文字「关」为 `color-text-muted` |
| 开 | 设置开启 | 轨道为强调色，文字「开」为 `color-text` |
| 悬停 | 指针移入 | 文字转为 `color-text`，轨道描边变为 `color-text-muted` |
| 按下 | 按住 | 整体底色 `color-surface-hover`，轨道底色 `color-segment` |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 禁用 | 不可用 | 文字 `color-border-strong`，轨道描边 `color-border`，光标为禁止 |

## 使用说明
当前开关状态、变更回调、可读的标签文字（通过相邻文字或 `aria-label`）。

## 做什么
- 旁边同时写「开」「关」文字，切换即时完成。

## 不做什么
- 禁止只靠颜色区分开与关，必须同时写「开」「关」文字。
- 禁止滑块使用动画位移，状态切换即时完成。
