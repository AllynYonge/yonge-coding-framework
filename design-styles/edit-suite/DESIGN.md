# 剪辑台（edit-suite）

> 专业剪辑软件式的多面板工作台：面板靠底色明暗分层，时长用等宽时码和比例条带表达，强调色只标出当前焦点与唯一主操作。

## 推导依据
- 用户原始描述：「专业剪辑工作室」；不要花哨、卡通
- 澄清结论：界面类型为桌面工具（Electron 本地客户端，核心是工程编辑页）／使用者为个人视频创作者，高频、长时间编辑／想要沉稳、信息密集、界面本身不抢戏，不要花哨与卡通／硬性约束：只做深色；本产品版本没有拼接预览，所以界面不设大预览窗口／使用方：网页代码
- 选定理解：理解 ①「剪辑台」——贴近字面，经典专业剪辑软件的多面板工作台

## 风格自由度
- 自由度：低（内容 + 任务流程 + 可用性底线不变）
- 流程保持方式：以下任务都保持桌面软件的常规步骤，风格只改变表现形式：选中用强调色竖线，反馈写在底部状态栏，危险操作用居中弹窗确认。
  - 新建工程：点「新建工程」→ 列表顶部出现新工程，状态栏说明结果。在 `project-list` 里走通。
  - 添加卡槽、添加片段：点按钮 → 新对象出现在末尾并被选中 → 状态栏说明结果。在 `project-editor` 里走通。
  - 调整顺序：拖动卡槽行，或选中后按 `Alt` + `↑` / `↓` → 列表、时长标尺、序号同步更新，焦点留在被移动的行上。在 `project-editor` 里走通。
  - 导出：导出前检查列出阻塞问题 → 点「定位」「重新定位…」或删除空卡槽修复 → 「导出 MP4」可用 → 渲染中锁定编辑 → 成功显示文件位置，失败就地说明原因，修复后可重新导出。在 `project-editor` 里走通。
  - 删除：空卡槽立即删除并在状态栏提供撤销；含片段的卡槽和工程先弹窗确认；移除片段立即执行并提供撤销。在 `project-editor` 与 `project-list` 里走通。
- 本风格如何满足底线：
  - 正文与背景对比度达到 WCAG AA，`meta.contrastPairs` 覆盖片段色块、选中底色上的文字。
  - 可操作元素都有悬停、按下、禁用、聚焦状态（见「交互惯例」的「状态表现」）。
  - 无法恢复的操作（删除含片段的卡槽）用弹窗二次确认；能恢复的操作（移除片段、删除空卡槽）立即执行，并在状态栏提供只对刚刚那一次操作有效的「撤销」。
  - 出错时就地说明：失效片段在所在行写明原因和「重新定位…」，导出失败在导出面板写明原因与下一步。
  - 状态不只靠颜色：失效、空、已导出都同时有图标和文字。
  - 保留平台习惯：方向键移动选中、`Esc` 关闭弹窗、拖拽排序、系统文件选择对话框。

## 设计原则
1. 面板靠底色明暗分层，不靠描边和阴影：出现新面板或新区域时，先在 `color-bg` → `color-surface` → `color-surface-alt` → `color-surface-hover` 中选相邻一档，不加边框、不加投影。排除了「用卡片包裹一切」的做法。
2. 时长一律用等宽时码加比例条带表达：凡是有时长的对象（工程、卡槽、片段、导出进度），数字用 `font-mono`，相对长短用按比例分配宽度的条带呈现。数字信息优先于装饰：能用一条比例条说明的，不用图表或插画。
3. 强调色只表达「当前焦点」和「唯一主操作」，同一屏最多两处成块出现；状态一律用状态色小面积表达（图标、细线、文字），不用强调色。原则 3 与原则 1 冲突时（例如需要突出一个区域），先用底色升一档，仍不够才用强调色。
- 有意打破的质量原则：「功能逐步展开」部分打破，见「已知取舍」。

## 适用范围
- 适用：桌面工具类界面，尤其是围绕「有时长的对象」做编排的工作台：剪辑、排期、播放列表、批处理队列。
- 不适用：落地页和营销页（风格刻意压低表现力）；以长文阅读为主的界面（紧凑字号不适合长时间阅读）；需要浅色界面的场景（本风格只定义深色）。

## 五层规则

### 布局骨架

#### 规则
- 页面分区：顶栏、主体、底部状态栏三段常驻；主体按页面框架划分为并列窗格，窗格之间留 `border-width-thin` 宽的缝，缝的颜色用 `color-surface-sunken`。
- 网格与节奏：窗格宽度固定（`size-sidebar`、`size-inspector`），主工作区吃掉剩余宽度；窗格内部按 `space-*` 4 的倍数排布，行高统一 `size-row`，控件高 `size-control`。
- 信息密度：紧凑。正文 `font-size-md`，列表行高 `size-row`，一屏内能看到一个工程的全部卡槽。
- 视觉重心：数据（时码与时长标尺）。页面上最醒目的数字是工程总时长。
- 区块分隔：底色明暗切换为主；同一窗格内的分组用 `border-width-thin` 的 `color-border` 细线；不用卡片和投影。

#### 框架清单
| 框架 | 英文名 | 屏幕 |
|---|---|---|
| 多窗格并列工作台 | `multi-pane-workbench` | `project-editor` |
| 网格货架 | `grid-shelf` | `project-list` |

#### 禁止
- 禁止用卡片投影、圆角大容器包裹窗格；窗格之间只能用底色明暗和缝分隔。
- 禁止为了「好看」在工作区放置与当前对象无关的装饰区块（插画、欢迎横幅、统计数字卡）。
- 禁止让主工作区出现横向滚动来容纳表格；长文本截断并提供完整内容查看方式。

### 组件形态

#### 规则
- 造型语言：小圆角（控件 `radius-sm`，下拉面板 `radius-md`，弹窗 `radius-lg`）／边界靠底色差，输入类控件用 `color-border` 细描边／完全平面，只有浮层用 `shadow-md`。
- 容器使用原则：克制。只有浮层（弹窗、下拉面板）是真正的容器；其他内容直接放在窗格上，用细线分组。
- 控件基调：文字按钮与图标按钮为主；实心按钮只给唯一主操作（强调色）和危险确认（`color-danger`）；常用操作在顶栏或按钮旁显示快捷键（`kbd`）。
- 数据呈现：高密度表格加比例条带；数字全部 `font-mono` 且等宽数字。
- 图标与图像：线性图标，`size-icon` 视框，1.5 描边，圆头圆角，颜色跟随文字（`assets/icons/`）；单独出现的图标必须带 `aria-label`。界面不放图片、插画、渐变和吉祥物，片段用色块和比例条表达。

#### 命名与分类
- 组件名和分类以 `<skill-dir>/references/components-type.md` 为准：中文名，可查 shadcn 文档的括注英文名。
- 按六类归组，顺序固定：表单与输入、数据展示、导航、反馈、浮层、其他；标志性组件归入「其他」。

#### 组件清单
| 分类 | 组件 | 英文名 |
|---|---|---|
| 表单与输入 | 按钮 | `button` |
| 表单与输入 | 输入框 | `input` |
| 表单与输入 | 多行输入（Textarea） | `textarea` |
| 表单与输入 | 下拉选择（Select） | `select` |
| 表单与输入 | 复选框（Checkbox） | `checkbox` |
| 表单与输入 | 单选组（Radio Group） | `radio-group` |
| 表单与输入 | 开关（Switch） | `switch` |
| 数据展示 | 卡片（Card） | `card` |
| 数据展示 | 表格（Table） | `table` |
| 数据展示 | 徽标（Badge） | `badge` |
| 数据展示 | 进度（Progress） | `progress` |
| 数据展示 | 图标（Icon） | `icon` |
| 导航 | 标签页（Tabs） | `tabs` |
| 导航 | 侧边栏（Sidebar） | `sidebar` |
| 导航 | 面包屑（Breadcrumb） | `breadcrumb` |
| 导航 | 分页（Pagination） | `pagination` |
| 反馈 | 提示条（Alert） | `alert` |
| 反馈 | 轻提示（Toast） | `toast` |
| 反馈 | 空状态（Empty） | `empty` |
| 反馈 | 字段校核提示（Field） | `field` |
| 浮层 | 弹窗（Dialog） | `dialog` |
| 其他 | 时长标尺 | `duration-ruler` |
| 其他 | 片段比例条 | `clip-bar` |

#### 禁止
- 禁止给卡片、窗格、按钮加投影；投影只属于浮层。
- 禁止胶囊形徽标和彩色圆底图标。
- 禁止用强调色填充主操作以外的按钮。
- 禁止用非等宽字体显示时长、时码、分辨率、码率等数字。

### 交互惯例

#### 规则
- 状态表现：
  - 悬停：底色升一档（`color-surface-hover`）。
  - 按下：底色再变一档（`color-segment`）；主要按钮按下时加 `border-width-thick` 内描边。
  - 选中：左侧 `border-width-thick` 强调色竖线，同时底色升到 `color-surface-alt`；标签页和分段式单选用底线。
  - 聚焦：`border-width-thick` 的 `color-focus-ring` 外描边，外偏 `border-width-thin`。
  - 禁用：文字降为 `color-border-strong`，不响应悬停。
  - 出错：`color-danger` 描边或图标，配原因文字。
  - 加载：`aria-busy`，用进度文字（百分比、已用、剩余）替代转圈图标。
- 反馈方式：状态栏文字（`font-size-sm`）为主（成功、普通、出错各一种样式）；与具体对象相关的问题就地标注在对象上（列表行、表格行、时长标尺）；只有危险确认使用弹窗。
- 层级切换：同一页面内切换对象用就地切换（点列表行或标尺段），不跳页；进入另一个对象（从工程列表进入编辑）跳转新页；危险确认用弹窗。
- 导航：顶栏返回入口 + 常驻的对象列表窗格；不使用多级菜单。
- 动效语言：机械感。颜色和底色变化用 `motion-duration-fast`，进度条宽度变化用 `motion-duration-normal`，缓动统一 `motion-ease-standard`（线性）；不做位移、缩放、淡入上移；系统开启「减少动态效果」时去掉全部过渡。
- 输入方式：拖拽排序（拖动手柄或整行）与键盘排序（选中后 `Alt` + `↑` / `↓`）并存，方向键在列表内移动选中；名称类字段行内编辑，失去焦点即保存。
- 空状态与加载：空状态写清下一步并给一个按钮；长任务（导出）显示百分比、已用时间、剩余时间，期间锁定会改变结果的编辑操作，并在工作区顶部用锁定提示条说明。
- 文案：英文缩写和键名保持原写法（`Alt`、`Esc`、MP4），不改成全大写；出错文字写原因和下一步（「已有同名工程，请换一个名称」）；破坏性按钮写动作加对象类型（「删除卡槽」）；不用感叹号和 emoji。

#### 禁止
- 禁止用角落弹出的轻提示；反馈只写进状态栏或就地标注。
- 禁止悬停时上浮、放大或加投影。
- 禁止用转圈图标表示导出进度。
- 禁止对能恢复的操作弹确认框；对不能恢复的操作不确认。

### 色彩方式
#### 规则
- 用色策略：石墨灰中性色为主 + 一个琥珀强调色 + 功能状态色。
- 强调色占比：点缀，低于 5%，只出现在主操作、当前选中标记、聚焦描边、文字链接、进度填充上。
- 明度结构：深底浅字；底色按 `color-surface-sunken` < `color-bg` < `color-surface` < `color-surface-alt` < `color-surface-hover` 逐级变亮，层级越靠前（越接近当前操作）越亮。
- 状态色：在风格色板内取低饱和版本；成功 `color-success`、警告 `color-warning`、失败 `color-danger`、信息 `color-info`；状态之间一律加图标或文字区分，灰度下仍可辨认。本风格的约定：失效（片段文件找不到）一律用 `color-danger`，空卡槽用 `color-warning`。
- 深色模式：只提供深色（剪辑场景常在暗环境使用，浅色界面会干扰对画面的判断）；`meta.modes` 只有 `dark`。
- 色彩的职责：只承担功能（状态、强调）；结构由底色明暗承担。
- 边界色的职责：开关、复选框这类靠边框被识别的控件用 `color-border-strong`（对 `color-bg`、`color-surface`、`color-surface-sunken` 均达到 3:1）；`color-border` 只做窗格内分隔线和输入框描边，输入框静止时轮廓较弱，见「已知取舍」。

#### 色彩角色
| 角色 | token | 用在哪里 |
|---|---|---|
| 页面背景 | `color-bg` | 应用窗口底色、主工作区底色 |
| 窗格面 | `color-surface` | 顶栏、侧边栏、检查器、状态栏 |
| 选中与次要按钮底 | `color-surface-alt` | 选中行、次要按钮、只读值、弹窗 |
| 悬停底 | `color-surface-hover` | 所有可交互元素的悬停 |
| 下沉面 | `color-surface-sunken` | 窗格之间的缝、输入框底、进度条轨道 |
| 片段色块 | `color-segment` / `color-segment-alt` | 时长标尺与片段比例条的交替色块；按下态 |
| 正文 | `color-text` | 正文、名称、数值 |
| 次要文字 | `color-text-muted` | 元信息、标签、表头、路径 |
| 强调色上的文字 | `color-text-on-accent` | 主要按钮文字、危险按钮文字 |
| 分隔线 | `color-border` | 窗格内分组细线、输入框描边 |
| 强分隔 / 禁用文字 | `color-border-strong` | 虚线占位框、刻度线、禁用文字 |
| 强调 | `color-accent` / `color-accent-hover` | 主操作、选中标记、文字链接、进度填充 |
| 聚焦描边 | `color-focus-ring` | 键盘聚焦 |
| 成功 / 警告 / 失败 / 信息 | `color-success` / `color-warning` / `color-danger` / `color-info` | 状态图标与文字、失效标线 |
| 失败底 | `color-danger-soft` | 需要整块标出的失败区域 |
| 遮罩 | `color-scrim` | 弹窗背后的遮罩 |

#### 禁止
- 禁止紫蓝渐变、霓虹色和大面积彩色背景。
- 禁止用强调色表达状态（如用琥珀色表示「警告」）。
- 禁止只靠颜色区分状态。

### 表层 tokens
#### 规则
- 字体搭配：标题与正文都用 `font-heading` / `font-body`（IBM Plex Sans，中文 Noto Sans SC），单一家族多字重；等宽 `font-mono`（JetBrains Mono，中文回退 Noto Sans SC），用于全部时长、时码、分辨率、码率、序号、路径值。
- 字号阶梯：比例约 1.125（紧凑工具）；`font-size-xs` 标签与表头，`font-size-sm` 元信息，`font-size-md` 正文与控件，`font-size-lg` 窗格内标题与总时长，`font-size-xl` 当前对象名，`font-size-2xl` 只用于展示页的区块标题。标题与正文的区分靠字重（`font-weight-bold`），不靠大跳级。
- 排版约束：字重只用 `font-weight-regular`、`font-weight-medium`、`font-weight-bold` 三档，标题用 bold，控件文字、表头、标签页用 medium；文字链接用 `color-accent`，静止时无下划线，悬停时出现下划线。
- 圆角：控件 `radius-sm`，浮层面板 `radius-md`，弹窗 `radius-lg`；只有这三档。
- 阴影：只有 `shadow-md` 一档，只用于浮层；其余一律 `shadow-sm`（无）。
- 间距：4 的倍数（`space-1` 到 `space-8`）；窗格内左右边距 `space-3`，工作区左右边距 `space-4`。
- 描边：`border-width-thin` 用于分隔线和输入框；`border-width-thick` 用于选中竖线、聚焦描边、插入线、失效标线。
- 动效：`motion-duration-fast` 用于颜色变化，`motion-duration-normal` 用于进度条；缓动 `motion-ease-standard`（线性）。
- 尺寸：`size-topbar`、`size-statusbar`、`size-row`、`size-control`、`size-sidebar`、`size-inspector`、`size-ruler`、`size-icon`、`size-icon-sm`、`size-check`、`size-switch-*`、`size-dialog` 固定，不随视口缩放。
- 命中区域：本风格面向鼠标和键盘的桌面应用，`size-control`、`size-row` 低于触屏 44px 的下限，命中区域不单独撑开，见「已知取舍」。
#### 禁止
- 禁止只用一种字重；标题必须加粗。
- 禁止所有元素用同一个圆角；大于 `radius-lg` 的圆角不允许出现。
- 禁止中文回退到系统默认字体。

## 已知取舍
- 有意打破的质量原则：
  - 「功能逐步展开」部分打破：编辑页三栏常驻，导出设置与检查清单一直可见。换来的是不用切换就能同时看到结构、内容和能否导出；常用的行操作仍在悬停或聚焦时才出现。
  - `flat-type-hierarchy`（反模式检测规则）：字号相邻档位比约 1.125～1.18，低于 1.25 的建议值。工具界面的文字元素多，跳级大会成为噪音；标题与正文靠字重区分。
  - `edge-flush-cards`（反模式检测规则）：窗格紧贴窗口边缘，这是桌面应用的全窗口布局，窗格本来就要铺满。
  - `cramped-padding`（反模式检测规则）：分段式单选的各段贴合外框、窗格之间只留 `border-width-thin` 的缝、单行信息条（如工程列表的排序说明条）靠固定行高垂直居中而不加上下内边距，都是为了保持紧凑密度。
  - `low-contrast`（反模式检测规则，只限禁用状态）：禁用控件的文字用 `color-border-strong`，对比度约 3.7:1，低于正文的 4.5:1。WCAG 不要求禁用控件达到对比度，压低对比度正是为了让禁用和可用一眼分开；可用状态的文字和占位文字都达到 4.5:1。
- 命中区域低于 44px：`size-control` 28px、`size-row` 32px，低于触屏的 44px 下限。本产品是鼠标和键盘操作的桌面应用，高频长时间编辑需要一屏看到完整的卡槽列表，所以不把命中区域撑到 44px；移植到触屏设备时需要重新定义这两个尺寸。
- 输入框静止轮廓：输入框描边用 `color-border`，对 `color-surface-sunken` 约 1.4:1，低于承载含义的边界所需的 3:1；输入框底色 `color-surface-sunken` 与窗格面 `color-surface` 约 1.1:1。悬停时描边升到 `color-border-strong`（约 4:1），聚焦时有 `color-focus-ring` 外描边，静止状态的轮廓较弱，换来的是整体保持低对比的分层观感。
- 单步撤销：本产品版本不纳入多步撤销与重做（见 `examples/video-mixer/.pmcoder/changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md` 1.3），本风格只对最近一次可恢复的移除提供单步撤销，以满足低自由度「能恢复的操作提供撤销」的底线。
- 网页自检脚本无法悬停只在行或块被悬停、聚焦时出现的图标按钮（卡槽行操作、工程块的删除按钮），这类按钮的状态在 `icon-btn` 所属的 `button` 预览和 `sidebar`、`table`、`card` 预览的静态样张中检查。

## 修改记录
| 日期 | 改动 | 影响的产物 |
|---|---|---|
| 2026-10-24 | 初版 | 全部 |
| 2026-11-04 | 规范拆分为 DESIGN.md 与单元 README；`tokens.json` 补全用途说明，新增 `size-icon-sm`、`size-check`、`size-switch-width`、`size-switch-height`、`size-switch-thumb`、`size-dialog`；网页产物拆分为共享样式、共享行为与逐单元预览；图标独立存档 | 全部 |
| 2026-11-04 | 任务步骤登记在「流程保持方式」并在示例屏幕里检查；组件总览卡片改为每个变体一个默认状态 | 组件预览、`web/shared.*`、`web/qa-interactions.mjs` |
| 2026-11-04 | 五层规则放进「五层规则」一节，去掉章节编号 | DESIGN.md |
| 2026-11-04 | 补充图标与图像、文案、边界色职责、排版约束、命中区域的规则；输入框静止轮廓对比度与命中区域记入「已知取舍」 | DESIGN.md |

## 使用
- 读法：先读本文件；要用某个单元时，按清单表的英文名打开 `components/<英文名>/README.md`、`frameworks/<英文名>/README.md`。数值只用 `build/tokens.css`（或 `build/tailwind-theme.css`）里的变量，每个变量后的注释是它的用途；不要自造颜色、字号、圆角。
- 版本：`build/index.json` 的 `version` 随规范、tokens 和单元 README 变化；每个单元有自己的 `hash`。复制或嵌入了本风格产物的下游，记下当时的 version 和 hash，比对后只同步变化的部分。
- 网页代码：
  - 非 Tailwind 项目：引入 `build/tokens.css`，使用 `var(--ds-*)`。
  - Tailwind v4 项目：在主样式文件 `@import "tailwindcss";` 之后 `@import "<路径>/build/tailwind-theme.css";`，使用 `bg-bg`、`bg-surface`、`text-text-muted`、`rounded-sm`、`font-mono` 等类名；此文件同时包含完整的 `--ds-*` 变量，单独引入即可。尺寸使用 `w-size-sidebar`、`w-size-inspector`、`h-size-row`、`h-size-control`、`h-size-topbar`，边框粗细使用 `border-thin`、`border-thick`，动效时长使用 `duration-fast`、`duration-normal`。
  - 主题：只有一种模式，设置 `data-theme="dark"`。
  - 字体：引入 `assets/fonts/fonts.css`（与字体文件一起复制到项目里，保持它们的相对位置），包含 IBM Plex Sans、JetBrains Mono、Noto Sans SC 的 400、500、600 字重。本地缺少的分片会改用 Fontsource 在线地址；要完全不访问外网，复制前确认 `assets/fonts/fonts.json` 的 `complete` 为 `true`。许可证见 `assets/fonts/README.md`。
  - 组件的样子与交互状态：`components/<英文名>/preview.html`；共享样式 `web/shared.css`，共享行为 `web/shared.js`。整套设计系统在查看页里看：`node <skill-dir>/scripts/serve.mjs design-styles`。
- 修改这个风格：先改本文件、单元 README 和 `tokens.json`，重跑 `node <skill-dir>/scripts/build.mjs design-styles/edit-suite`，再更新产物。不要只改产物。
