# 进度（Progress）

显示导出等长任务的完成程度，同时给出已用与剩余时间。

## 什么时候用
- 显示导出等长任务的完成程度，同时给出已用与剩余时间。
- 一次性很快完成的操作不用进度条，用「轻提示」。

## 组件形态结构
纵向三行，行间距 `space-2`。第一行左侧是大写小字标签（`font-size-xs`、`letter-spacing-caps`、`color-text-muted`），右侧是等宽百分比（`font-mono`、`font-size-xl`、`font-weight-medium`）。第二行是线性条：高 `space-1`，轨道底色 `color-surface-sunken`，圆角 `radius-sm`，填充 `color-accent`，填充宽度变化用 `motion-duration-normal`、`motion-ease-standard`。第三行是等宽说明「已用 … · 剩余约 …」（`font-mono`、`font-size-sm`、`color-text-muted`）。线性条使用 `role="progressbar"` 并带 `aria-valuemin`、`aria-valuemax`、`aria-valuenow`，外层设置 `aria-busy="true"`。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 按上文结构呈现 |
| 线性 | 导出进度 | 按上文结构呈现 |
| 进行中 | 处理中 | 百分比与填充宽度随进度更新 |

## 使用说明
标签文字、当前百分比、已用时间、剩余时间。

## 做什么
- 百分比、已用时间、剩余时间同时可见，数字用等宽字体。

## 不做什么
- 禁止用转圈图标表示进度。
- 禁止隐藏数字，百分比、已用、剩余必须同时可见。
