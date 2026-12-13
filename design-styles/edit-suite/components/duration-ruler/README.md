# 时长标尺

横跨工作区的结构总览条：上方是等宽时间刻度，下方按时长比例排列各卡槽的色块，右上角是工程总时长。只属于本风格，因为它把「时长用等宽时码和比例条带表达」做成了导航本身，点击其中一段即切换当前对象。

## 什么时候用
- 在工作区顶部给出整个对象的结构总览，并作为导航：点击一段即切换当前对象。
- 只需要在卡片或明细里示意比例时，改用「片段比例条」。

## 组件形态结构
- 外框：底色 `color-surface`，底部 `border-width-thin` 的 `color-border` 细线；内边距上 `space-3`、左右 `space-4`、下 `space-2`。
- 头部一行：左侧大写小字「结构」，其后一句 `color-text-muted` 的说明，右侧是总时长（`font-mono`、`font-size-lg`、`font-weight-medium`）；头部与刻度间距 `space-2`。
- 刻度：高 `space-4`，底部 `border-width-thin` 的 `color-border` 细线。主刻度带标签（分:秒，`font-mono`、`font-size-xs`、`color-text-muted`），刻度线高 `space-2`；次刻度只有短线，高 `space-1`，位于相邻主刻度的中点；刻度线 `color-border-strong`。主刻度间隔取 5、10、15、30、60 秒中使主刻度总数不超过十二个的最小一档，更长时取 120 秒。
- 色块轨道：高 `size-ruler`，与刻度间距 `space-1`，色块之间的缝 `border-width-thin`。
- 色块：宽度与卡槽时长成比例，最小宽度 `space-8`，圆角 `radius-sm`，左右内边距 `space-2`；奇数位底色 `color-segment`，偶数位底色 `color-segment-alt`。
- 色块内两行：序号加名称（`font-size-xs`、`font-weight-medium`，超长截断），下一行是时长（`font-mono`、`font-size-xs`、`color-text-muted`）。

色块按卡槽状态分四类：

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 按上文结构呈现 |
| 已填充 | 卡槽里的片段都有效 | 默认形态，时长行写时长 |
| 部分失效 | 卡槽里有部分片段失效 | 底部 `border-width-thick` 的 `color-danger` 线，时长行写「时长 · 有失效」 |
| 全部失效 | 卡槽里的片段全部失效 | 与部分失效相同 |
| 空 | 卡槽还没有片段 | 透明底，`border-width-thin` 的 `color-border-strong` 虚线框，只写序号，时长行写「空」 |
| 悬停 | 指针移入 | `border-width-thin` 的 `color-border-strong` 内描边 |
| 按下 | 按住 | 底色 `color-surface-alt` |
| 当前 | 是当前项 | 顶部 `border-width-thick` 的 `color-accent` 线；悬停时与悬停内描边叠加 |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 禁用（渲染中锁定） | 不可用 | 不响应点击，光标为默认，原因由工作区顶部的锁定提示条说明 |

## 使用说明
- 各卡槽的序号、名称、时长、状态、当前项。
- 工程总时长、选择回调、锁定标志。

## 做什么
- 色块宽度严格按卡槽时长比例分配，时长用等宽时码。
- 失效除了底线颜色，还要在时长行写「有失效」。

## 不做什么
- 禁止色块宽度不按时长比例分配。
- 禁止用强调色填充色块，强调色只出现在当前对象的顶线。
- 禁止失效只靠颜色，底线之外还要在时长行写「有失效」。
