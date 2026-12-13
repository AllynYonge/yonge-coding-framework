# 按钮

触发一个操作；每屏只有一个主要按钮。

## 什么时候用
- 触发一个操作：导出、新建、添加、删除、返回。
- 只改变视图、不触发操作时改用「标签页」；在几个选项里选一个时改用「单选组」。

## 组件形态结构
高 `size-control`，圆角 `radius-sm`，描边 `border-width-thin`（默认透明），文字 `font-size-md`、`font-weight-medium`，左右内边距 `space-3`。可带一个 `size-icon` 图标，图标与文字间距 `space-2`。成组时按钮间距 `space-2`。颜色与底色变化的过渡用 `motion-duration-fast`、`motion-ease-standard`。

| 形态 | 场景 / 条件 | 表现 |
|---|---|---|
| 默认 | 未交互 | 按上文结构呈现 |
| 主要 | 页面唯一主操作（导出 MP4、新建工程） | `color-accent` 实心底，`color-text-on-accent` 文字，`font-weight-bold`；每屏最多一个 |
| 次要 | 添加卡槽、添加片段、选择… | `color-surface-alt` 底，`color-border` 描边 |
| 文字 | 返回、取消等低优先级入口 | 透明底，无描边 |
| 危险 | 不可恢复操作的确认（删除卡槽、删除工程） | `color-danger` 实心底，`color-text-on-accent` 文字，`font-weight-bold`；只出现在危险确认弹窗中 |
| 图标按钮 | 行操作（上移、下移、删除） | 宽高均为 `size-control`，只有图标，图标色 `color-text-muted`；必须带 `aria-label` |
| 文字链接 | 行内动作（定位、重新定位…、撤销） | 无底无描边，`color-accent` 文字，`font-size-sm`，悬停时出现下划线 |
| 悬停 | 指针移入 | 文字、次要、图标按钮的底色升到 `color-surface-hover`，次要按钮描边同时升到 `color-border-strong`，图标按钮图标转为 `color-text`；主要按钮底色变为 `color-accent-hover`；危险按钮文字转为 `color-surface-sunken`；文字链接转为 `color-accent-hover` 并出现下划线 |
| 按下 | 按住 | 底色变为 `color-segment`；主要与危险按钮另加 `border-width-thick` 的 `color-text-on-accent` 内描边；文字链接转为 `color-text` |
| 禁用 | 不可用 | 文字降为 `color-border-strong`，底色透明，不响应悬停，光标为禁止；主要按钮禁用时底色 `color-surface-alt`、文字 `color-text-muted`；次要按钮禁用时底色 `color-surface` |
| 聚焦 | 键盘聚焦 | `border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin` |
| 加载中（主要按钮） | 处理中 | 设置 `aria-busy="true"`，光标为进度；按钮内显示等宽百分比和进行中的文字，保持原宽高 |

## 使用说明
按钮文字、可选的图标、点击回调、禁用与加载中的状态、图标按钮的 `aria-label`。

## 做什么
- 每屏只放一个主要按钮，其余用次要或文字按钮。
- 按钮文字写动词加对象，如「导出 MP4」「删除卡槽」。
- 图标按钮必须带 `aria-label`。

## 不做什么
- 禁止给主要按钮以外的按钮使用强调色实心。
- 禁止同一屏出现第二个主要按钮。
- 禁止加投影，禁止悬停时上浮或放大。
- 禁止用转圈图标表示加载中，用进度文字。
