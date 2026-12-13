# 多行输入（Textarea）

输入多行文字，如工程备注。

## 什么时候用
- 输入多行文字，如工程备注。
- 单行文字改用「输入框」。

## 组件形态结构
与输入框同底同描边：底色 `color-surface-sunken`，`border-width-thin` 的 `color-border` 描边，圆角 `radius-sm`。内边距 `space-2`，行高 `line-height-body`，最小高度为 3 倍 `size-row`，可纵向拖拽调整高度。标签位于上方，规则与输入框相同。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 按上文结构呈现 |
| 普通 | 工程备注 | 按上文结构呈现 |
| 悬停 | 指针移入 | 描边升到 `color-border-strong` |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 禁用 | 不可用 | 文字 `color-text-muted`，底色 `color-surface`，光标为禁止（渲染期间不可编辑时使用） |
| 出错 | 校验失败 | 描边变为 `color-danger`，设置 `aria-invalid="true"`；下方显示出错文字，样式与输入框的出错文字相同，写明超出的限制和需要的修改 |

## 使用说明
标签文字、当前文字、字数上限、出错原因、保存回调。

## 做什么
- 保留拖拽调整高度，校验失败时写出原因。

## 不做什么
- 禁止出错时只改描边颜色而不写原因。
- 禁止隐藏拖拽调整高度的能力。
