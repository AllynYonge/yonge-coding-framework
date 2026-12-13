# 输入框

输入单行文字，如文件名、工程名称；同时包含只读值和行内编辑两种呈现。

## 什么时候用
- 输入单行文字，如文件名、工程名称；也用于显示只读值和卡槽名称的行内编辑。
- 多行文字改用「多行输入」，选固定选项改用「下拉选择」。

## 组件形态结构
高 `size-control`，底色 `color-surface-sunken`，`border-width-thin` 的 `color-border` 描边，圆角 `radius-sm`，左右内边距 `space-2`，宽度撑满所在字段。标签位于输入框上方，`font-size-xs`、`color-text-muted`，与输入框间距 `space-1`。占位文字用 `color-text-muted`。边框颜色变化的过渡用 `motion-duration-fast`、`motion-ease-standard`。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 普通变体按形态呈现；行内编辑变体没有描边 |
| 普通 | 文件名、工程名称 | 按上文结构呈现 |
| 只读值 | 导出格式、保存位置 | 底色 `color-surface-alt`，无描边，`font-mono`、`font-size-sm`，不可聚焦；过长时截断并提供完整内容 |
| 行内编辑 | 卡槽名称 | 平时透明底、无描边，字体 `font-heading`、`font-size-xl`、`font-weight-bold`；失去焦点即保存 |
| 悬停 | 指针移入 | 描边升到 `color-border-strong`；行内编辑变体此时出现 `color-border` 描边 |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 禁用 | 不可用 | 文字 `color-text-muted`，底色 `color-surface`，描边 `color-border`，光标为禁止；行内编辑变体禁用时文字保持 `color-text`，仍无描边 |
| 出错 | 校验失败 | 描边变为 `color-danger`，设置 `aria-invalid="true"`；输入框下方显示出错文字，`font-size-xs`、`color-danger`，前置圆形感叹号图标 `bad`，用 `aria-describedby` 关联，文字写明原因和解决办法 |

## 使用说明
标签文字、当前值、占位文字、出错原因、保存回调。

## 做什么
- 校验失败时写出原因，并用 `color-danger` 描边辅助。
- 数字类内容（分辨率、码率）用等宽字体。

## 不做什么
- 禁止出错时只改描边颜色而不写原因。
- 禁止给输入框加投影。
- 禁止行内编辑失去焦点后再弹出保存确认。
