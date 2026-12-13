# 侧边栏（Sidebar）

页面左侧常驻的对象列表窗格，列出当前工程的全部卡槽，支持选中、拖拽排序和行内操作。

## 什么时候用
- 多窗格并列工作台的左侧，常驻列出当前工程的全部卡槽，支持选中、拖拽排序和行内操作。
- 一次性浏览大量对象用「卡片」网格，不用侧边栏。

## 组件形态结构
- 宽 `size-sidebar`，底色 `color-surface`，纵向三段：窗格头、可滚动的列表、底部常驻的添加区。
- 窗格头：高 `size-row`，左右内边距 `space-3`；左侧是大写小字标题（`font-size-xs`、`letter-spacing-caps`、`color-text-muted`），右侧是等宽计数；底部 `border-width-thin` 的 `color-border` 细线。
- 列表行：整行是一个按钮，四列依次为拖拽手柄（宽 `space-4`）、等宽序号（宽 `space-6`）、名称与元信息、等宽时长；列间距 `space-2`；行最小高度为 `size-row` 加 `space-3`；左内边距 `space-2`，右内边距 `space-3`。
- 名称 `font-weight-medium`，超长截断，完整名称放在 `title` 里。
- 元信息 `font-size-xs`、`color-text-muted`：写「N 个片段」；空卡槽写「空 · 还没有片段」；有失效片段时追加圆形感叹号图标（`size-icon-sm`）加「N 个失效」，全部失效写「全部失效」，颜色 `color-danger`。
- 列表下方是「总时长」一行：左侧文字、右侧等宽总时长，`font-size-xs`，左右内边距 `space-3`。
- 添加区：上缘 `border-width-thin` 的 `color-border` 细线，内含占满宽度的次要按钮「添加卡槽」，内边距上下 `space-2`、左右 `space-3`。
- 行操作：上移、下移、删除三个图标按钮，悬停或聚焦该行时出现在行右侧，底色 `color-surface-hover`，圆角 `radius-sm`；出现时隐藏该行的时长。首行的上移和末行的下移禁用。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 透明底 |
| 常驻 | 多窗格并列工作台的左侧 | 默认形态，宽度固定 |
| 悬停 | 指针移入 | 底色 `color-surface-hover`，行操作出现 |
| 按下 | 按住 | 底色 `color-segment` |
| 选中 | 被选中 | 左侧 `border-width-thick` 的 `color-accent` 竖线，底色 `color-surface-alt` |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 拖拽中 | 拖动行时 | 目标行上方出现 `border-width-thick` 的 `color-accent` 插入线；手柄光标为抓取 |
| 禁用（锁定） | 不可用 | 行不响应悬停和点击，行操作隐藏，时长保持可见 |

拖拽与键盘排序的完整步骤见流程 `reorder-slots`。

## 使用说明
- 各行的序号、名称、片段数、失效数量、时长。
- 当前选中项、锁定标志。
- 选择、上移、下移、删除、添加的回调。

## 做什么
- 选中行只用竖线加 `color-surface-alt` 标出，行内操作悬停时才显示。

## 不做什么
- 禁止给行加投影或圆角卡片。
- 禁止用强调色填充选中行的整行底色，选中只用竖线加 `color-surface-alt`。
- 禁止行操作常驻显示，只在悬停或聚焦时出现。
