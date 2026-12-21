---
name: pmcoder-design-proto
description: |
  在 pencil（pen.dev）的 `.pen` 画布上新建或修改页面设计稿，也负责把页面设计稿与项目设计规范双向对齐。
  当用户提到 pencil、pen.dev、`.pen` 文件，或说"在画布上画""用 pencil 做一版""把这个页面画出来""改一下 pencil 里的 XX""把页面和设计规范对齐"时使用；只要界面设计发生在 pencil 画布上，都用本技能。
  设计一整套设计风格用 `design-style-generator`；写实现规范和 HTML 交互原型用 `pmcoder-write-implspec`；设计稿与设计文档之间同步改动用 `pmcoder-write-prd --sync`。
---

# pencil 设计

用 pencil MCP 服务在 .pen 画布上完成具体的设计任务。pencil 有自己的排版模型和不少不报错的失败情况（写错文件、属性被丢弃、截图空白），本技能的作用是让每次写入都落在正确的文件里、尺寸统一、结果经过检查。

硬性约束（与其他说法冲突时以这里为准）：

- **MUST** 在每次写入前用固定标识确认编辑器当前文档就是目标文件（第 1 步）。`execute` 的文档定位参数是 `uri`（取 `get_app_state` 返回的 `file://...` URI），切勿依赖传入路径自行切换文件；每次写入前都须确认当前打开的文档与固定标识一致。
- **MUST** 新建页面、屏幕类 frame 时按「各界面类型的 frame 宽度」取值，不自己另定。pencil 自带指南里的尺寸与这张表不同时，以这张表为准。
- **MUST NOT** 用 Read、Grep 或命令行读写 .pen 文件。文件是加密的，只能通过 MCP 工具访问。
- 只做用户要求的修改。删除、移动、清空、复制节点或变量这类操作，用户没说就不做。

## pencil MCP 工具一览

| 工具 | 用途 |
|---|---|
| `get_app_state` | 当前打开的文件路径、选中的节点、顶层节点、可复用组件、内置浏览器状态。每个任务先调用它 |
| `read_skill` | 读 pencil 自带的设计说明。参数名是 `path`，例如 `read_skill({path: "execute.md"})`；写成 `name` 等其他参数名不报错，而是一律返回 SKILL.md |
| `execute` | 运行一段 JavaScript 读写文档，文档参数名为 `uri`（`file://...`，直接取 `get_app_state` 返回值），代码参数名为 `input`（调用签名：`execute({ uri, input: "..." })`）。操作直接读写画布节点，不走浏览器 DOM：父级容器在前，数据在后（如 `Insert(parent, data)`）。调用失败时用 `editId` + `edits` 修补原片段，不要整段重发 |
| `save` | 将指定 `uri` 对应的 `.pen` 文档保存到磁盘（调用签名：`save({ uri })`），完成全部改动收尾时调用 |
| `get_style` | pencil 自带的风格原型（字体、配色、图片方向）。只在用户没有品牌或风格要求、项目里也没有 `design-styles/` 时使用 |
| `browser` | 在内置浏览器打开网页、截图、把网页或其中一个元素导入成可编辑图层、读取 DOM。先 `load-page` 再做其他动作；优先用 `target: "query"` 只处理一个区域 |

## 设计规则文件

本技能只管"怎么在 pencil 里落笔"。设计本身好不好，看 `references/` 下的规则文件，索引和加载时机见 [references/README.md](references/README.md)。

- 每个任务开始时读一次 [references/design-principles.md](references/design-principles.md)，它是判断好坏的总纲。
- 按第 4 步的界面类型读 [references/surfaces/](references/surfaces/) 下对应的文件：后台/工具读 `operate.md`，落地页/营销、作品集/展示读 `persuade.md`，文档与帮助中心读 `read.md`，移动端读 `mobile.md`。幻灯片没有对应文件。
- 涉及具体主题时读对应的文件：字体 `typography.md`、色彩 `color.md`、版式 `layout.md`、动效 `motion.md`、文案 `copy.md`、边界情况 `boundary.md`、易用性 `usability.md`。每次做质量复核都读 `craft.md`。
- 用户只给了整体感受（"太平淡""太吵""太乱"）时，先读 [references/intensity.md](references/intensity.md)，再按它指向的主题文件动手。

冲突时的优先级：用户项目里已有的设计规范（`design-styles/manifest.json` 里该风格 `usage` 指向的入口文件，如 `design-styles/<slug>/DESIGN.md`，及它引用的单元规则）优先；其次是本 SKILL.md 的硬性约束；再次才是这些规则文件。标了「底线」的条目任何设计都不能打破，没标的是质量原则，可以有意打破，但要把"在哪里打破、换来了什么"告诉用户。

## 调用模式

| 模式 | 用途 | 流程 |
|---|---|---|
| 默认 | 新建或修改设计稿 | 下方「工作流程」 |
| `--style-sync` | 检查页面设计稿与项目设计规范是否一致，并双向对齐 | [references/sync-pen-style.md](references/sync-pen-style.md) |

其他技能调用本技能时传入：目标 `.pen` 文件路径（或者目标目录加新建时的默认文件名），以及要画的页面清单和内容依据。各模式额外需要的输入见对应的流程文件。本技能只写 `.pen` 文件（包括 `ui-guidelines.pen`），调用方的文档由调用方自己写，这样每份产物只有一个负责写入的技能。

## 工作流程

### 1. 对齐当前文档与目标文件

1. 确定目标 `.pen` 文件：
   - 指定了具体路径：文件存在就直接使用；不存在时先创建所在目录，再把本技能的 `assets/untitled.pen` 复制到这个路径。
   - 只给了目标目录：目录下已有 `.pen` 文件时，用结构化提问工具列出这些文件和一个「新建 `.pen` 文件」选项，询问用户用哪个。目录不存在、目录下没有 `.pen` 文件，或用户选择新建时，按调用方给的默认文件名复制 `assets/untitled.pen`。调用方没有给默认文件名时，询问用户。
   - 路径和目录都没有给：询问用户。
2. 调用 `get_app_state`，检查 "Currently active canvas editor URI"（`file://...`）：
   - 若路径与目标 `.pen` 文件不一致，且目标文件已存在于磁盘：直接执行系统命令 `open -a Pen "<目标文件绝对路径>"` 在 Pencil 中打开目标文件，等待约 2～3 秒后重新调用 `get_app_state`，确认当前打开的文件路径已切换为目标文件。
   - 若路径在 `~/.pencil/documents/` 下：这是尚未保存的新建文档，停下来请用户在 Pencil 中按 `⌘S` 保存到目标目录后再继续。
3. 用一次只读 `execute` 核对固定标识：检查用户本次点名要修改的节点标识，或目标文件独有的顶层画框（新建空白目标文件时检查顶层画框列表为空）。命中后继续执行后续步骤；未命中则说明编辑器当前文档仍未切到目标文件，立即停止写入。
4. 开始写入后，每次调用 `execute` 写入前重新执行本节的固定标识校验步骤。若用户中途切换了文件，再次通过 `open -a Pen "<目标文件绝对路径>"` 切回并重新核对固定标识，确认一致后再写入。

### 2. 读 pencil 自带说明

每个任务开始时读：`read_skill()`（SKILL.md）、`execute.md`、`pen-schema.md`。再根据需要加读其他内容。

排版规则（没有百分比尺寸、文字必须设置 `fill`、`textGrowth` 的用法、`fit_content` 与 `fill_container` 不能互相依赖等）以 pencil 说明为准，本技能不重复。

### 3. 读文件现状

用一次只读的 `execute` 了解文件里已有什么：

```js
Print(GetVariables())
Get(document, (n, c) => { if (c.depth === 0 && n.id !== "document") { Print(n.id, n.type, n.name, c.bounds.width + "x" + c.bounds.height); c.skipChildren(); } })
```

`get_app_state` 已经列出可复用组件。据此决定：

- 已有变量和组件时，优先引用变量、使用组件实例，不另造颜色和控件。
- 按下方「加载项目设计规范」读取规范后再设计，数值用规范的变量。加载到项目规范时，不再调用 `get_style`。
- 画布是多人协作的，文档可能在你工作时被改动。节点找不到或和记忆不符时，重新读取，不要重建，也不要撤销用户的改动。
- **修改或参考已有结构时，先查看现有节点结构**：不要凭外部经验猜测节点属性。改动已有页面、列表项或新增同类卡片前，先用只读 `execute` 查出目标父容器和一个同级示例节点的真实属性：
  ```js
  // 查看现有节点结构：读取父级排版模式，并获取一个同级已有子节点的完整字段定义
  Get(targetParentId, (node, ctx) => {
    Print("Parent Layout:", node.layout, "Padding:", node.padding, "Gap:", node.gap);
    if (ctx.depth === 1) { Print("Sample Child:", JSON.stringify(node)); ctx.skipChildren(); }
  });
  ```
  以查出的真实属性名（如 `fontFamily`、`library`、`fill`）作为唯一依据，不要使用通用 CSS 简写属性（如 `font`、`margin`）。

#### 加载项目设计规范（若存在）

1. 读取 `design-styles/manifest.json` 的 `active` 字段，确定当前生效的风格。文件不存在时，用结构化提问工具询问用户，三个选项是：
   - 先生成设计规范：中止当前任务，转到 `design-style-generator`
   - 不使用项目设计规范，直接设计
   - 取消本次设计
2. 先检查目标文件能否直接作为规范来源。切换到 `ui-guidelines.pen` 只是为了拿到规范变量和控件结构；目标文件已经具备这两样时，切换不会带来新信息，还多一次切换与固定标识校验。同时满足以下两条时跳过下面的检索，规范来源记为「目标文件已有变量 + 已有页面」：
   - 目标文件的变量（`GetVariables()`）与当前规范的变量名称、取值一致。比对基准优先用 `design-styles/<active>/build/pencil-variables.json`，没有这个文件时用下一步检索到的规范
   - 目标文件里已有页面用到了本次要画的同类控件（输入框、分段选择、上传区等），可以先查看现有节点结构再照搬

   任一条不满足（变量缺失或取值不同、要画的控件在目标文件里没有先例），继续下一步检索。`--style-sync` 模式要以规范本身为对照基准，不适用本条，直接按下一步检索。
3. 读取 `manifest.json` 里 `active` 风格的 `usage` 字段指向的入口文件，它写明这个风格的规则、组件、画布和网页预览分别在哪里。按入口文件给出的位置检索规范，以下顺序找到一种就停止：
   1. 画布形式：`design-styles/<active>/pencil/ui-guidelines.pen`。按第 1 步的方法切换到这个文件，用一个只有它才有的顶层节点作为固定标识确认切换成功，再用只读 `execute` 提取变量、顶层结构和可复用组件定义。之后要写入目标文件前，按第 1 步切回目标文件并重新检查固定标识。
   2. 网页形式：入口文件指明的组件预览。
   3. 文本形式：入口文件本身，以及它指向的单元规则（要画哪个组件，就只读那个组件的规则）。
4. 记下这次实际使用的规范来源，第 7 步收尾时报告。

pencil 不能跨文件引用组件，目标文件里不能直接放 `ui-guidelines.pen` 的组件实例。需要使用规范组件时，先在目标文件里用 `SetVariables` 写入用到的规范变量（名称和取值与规范一致），再按规范组件的结构和变量复制控件样式。复制完，用 `SetVariables` 在目标文件写入两类字符串变量，记下复制时规范的版本：`ds-version`（`design-styles/<active>/build/index.json` 的 `version`）和每个复制过的组件的 `ds-hash-<英文名>`（index.json 里该组件的 `hash`）。`--style-sync` 靠它们只同步变化的组件。

### 4. 确定界面类型和 frame 尺寸

按用户要做的内容判断界面类型，从下表取 frame 宽度。

#### 各界面类型的 frame 宽度

pencil 没有百分比尺寸，每个 frame 都要给固定宽度，高度根据内容自适应。新建页面、屏幕（含代表页、Screens 区）的 frame 按下表取值，不要自己另定：

| 界面类型               | frame 宽度 |
| ------------------ | -------- |
| 桌面 / Web 应用（后台、工具） | 1728     |
| 落地页 / 营销页          | 1440     |
| 移动端                | 390      |
| 文档                 | 1280     |

两种界面类型混在一张 frame 里时（如后台里嵌一个移动端预览），外层 frame 用外层类型的宽度。高度按内容自然撑开，不要为了对齐强行拉高。

和 pencil 自带指南的衔接：

- **高度**：页面 frame 用 `layout: "vertical"` 加 `height: "fit_content"`，由内容撑开。幻灯片是唯一固定高度的类型，宽高都写死为 1280×720。
- **移动端**：`guide/mobile-app.md` 要求高度用 `fit_content(844)`，与 390 宽度配套，照做。
- 组件区、说明区等非屏幕类 frame 不受这张表约束，用 `fit_content` 包住内容即可。

### 5. 分区域构建

- **常用画布操作函数速查**（父容器在前，数据在后；根节点必须传 `"document"`）：
  - 插入节点：`Insert(parent: string, nodeData: Child): string`
  - 遍历读取：`Get(nodeIdOrDocument, (node, ctx) => { ... })`（通过上下文 `ctx` 读取几何边界与深度，非标准浏览器 DOM 方法）
  - 复制节点：`Copy(sourceNodeId: string, parentId: string): string`
  - 查找空白：`FindEmptySpace({ width, height, direction, padding, nodeId }): { x, y }`
- **注意父容器的排版方式（`layout`）**：
  - 当父容器 `layout` 为 `"horizontal"` 或 `"vertical"` 时，子节点 `x` 与 `y` 会被引擎自动忽略，位置由其在数组中的顺序决定，尺寸受 `"fill_container"` 或 `"fit_content"` 驱动；
  - frame 不写 `layout` 时默认按横向排列，子节点的 `x` 与 `y` 同样被忽略。需要绝对定位（开关圆点、角标、叠放元素）时，父容器必须显式设置 `layout: "none"`，再给子节点写数字坐标 `x` 与 `y`。
- 新建的顶层 frame 先设 `placeholder: true`，这个 frame 做完立即去掉，不要等全部做完。放置位置用 `FindEmptySpace` 找，连续多屏时把上一屏的 id 传给 `nodeId`，不要随手写坐标。
- 屏幕 frame 加 `clip: true`。文档根节点下只放屏幕、组件区这类大容器，不直接放文字、按钮、图标。
- 有重复出现的控件时，先做成可复用组件（`reusable: true`），再在屏幕里用 `ref` 实例。已有类似屏幕时，用 `Copy` 复制后改，比从头画快。
- 按设计师的顺序一块一块做：先外框和导航，再主区域，再细节。用户在画布上实时看到进度，尽快让画面出现内容。
- 画面的结构与习惯按第 4 步选定的界面类型做，读 `references/surfaces/` 下对应的文件。重复的卡片、栏、区块、指标组合这些最常退回默认做法的结构，见 [references/craft.md](references/craft.md)「常见的默认做法」。

已知的不报错失败与严格属性名陷阱，写的时候避开：

- **严格使用 Pencil 规定的属性名**：文本字体属性必须使用全称 `fontFamily`，严禁使用 CSS 简写 `font`；文本节点必须显式设置 `fill`；通用图标节点标准结构为 `{ type: "icon", icon: "图标名称", library: "lucide", fill: "十六进制颜色" }`。

- **`Copy` 复制节点后，先遍历新旧两棵树建立子节点 ID 对照表再改内容。** 复制整个 frame 或容器后，内部所有子节点都会换上新 ID；拿原节点的子节点 ID 写 `descendants` 或修改属性不会报错，只会悄悄不生效。复制后必须同步遍历原节点与新节点两棵树，按同序位置建立新旧 ID 对照表，后续一律用新 ID 修改子节点：
  ```js
  const oldIds = [], newIds = [];
  Get(sourceId, n => oldIds.push(n.id));
  Get(copiedId, n => newIds.push(n.id));
  // oldIds[i] 对应 newIds[i]
  ```
- **`width`、`height` 不能引用变量。** 写成 `height: "$size-topbar"` 时 pencil 不报错，而是丢掉这个属性，frame 退回 `fit_content` 并坍缩。宽高写数字；能引用变量的数值属性是 `gap`、`padding`、`cornerRadius`、`strokeWidth`、`fontSize`、`lineHeight`。拿不准时用 `Get(id, {depth: 0})` 读回确认属性还在。
- **需要随父元素拉伸的色条、分隔条用带 `fill` 的 `frame`，不用 `rectangle`。** 横向排列的行里，`rectangle` 设 `height: "fill_container"` 会位置偏下、被裁掉一截。
- **`Update` 删不掉属性。** 传 `{stroke: undefined}` 这类值不报错，属性原样保留。要删除属性时，用 `Get(id)` 读出节点数据，删掉对应字段和各层 `id` 后 `Replace` 写回；多个嵌套节点都要重写时，先处理内层，外层重写后内层会换新 ID。
- **排版不支持自动换行。** 写 `flexWrap` 这类换行属性会直接报错。条数不固定的标签、指令组按单行可容纳的宽度规划内容，放不下时改为纵向排列。
- **中文内容不要用西文字体。** 只要文字节点里有一个中文字符，就用中文字体，否则中文会回退成系统字体，同一屏混着几种字形。数字加中文单位（如"482.1 万"）要么整条用中文字体，要么拆成两个文字节点。

### 6. 每做完一个区域就检查

截图与裁切检查都必须单独调用一次 `execute`，并注意：

- 不要和插入节点、修改尺寸放在同一次调用里：同一次调用内布局与渲染尚未刷新，截图会得到空白图，`c.problems` 也会把新建节点大量误报为被裁切。
- 对有底色（`fill`）的 frame 截图；没有底色的分组截出来是空白。
- 带 `placeholder: true` 的 frame 截出来整体变淡。截图前先去掉，还要继续改再加回去。
- `TakeScreenshot` 返回的图会缩到四五百像素宽，只能看布局有没有塌陷。要看字体、对比度、疏密时，用 `Export([id], "png", <临时目录>, {scale: 1})` 按原尺寸导出再查看，看完删除临时文件。
- `Generate` 生成的图片和 SVG 是异步的，刚调用完截图看不到结果。不要重复生成，也不要自己画一个替代。

查找被裁切的节点：

```js
Get(screenId, (n, c) => c.problems && Print(n.id, n.name, c.problems))
```

现有页面 frame 的高度往往是写死的数值，往里新增内容后超出部分会被裁掉。查出被裁切的节点后，读取内容区的实际高度（`c.bounds`），按内容区实际高度重新设置外层页面 frame 的 `height`（或改为 `"fit_content"`），再在**下一次** `execute` 中重跑裁切检查确认问题消除。

检查项：布局没有塌陷、内容没有被裁到 frame 外、文字与背景对比度足够、对齐和间距一致、frame 宽度符合上表。发现问题直接改现有节点，不要删掉重画。

除了这几项，还要按 [references/README.md](references/README.md) 的加载索引做设计质量复核：每次都读 [references/craft.md](references/craft.md)，再按本次涉及的主题和界面类型读对应文件。发现的问题按严重程度处理：影响使用的（底线）必须修，有意保留的要把"在哪里打破、换来了什么"告诉用户。

### 7. 收尾

- 去掉所有 `placeholder: true`，并调用 `save({ uri })` 将文档保存到磁盘。
- 告诉用户（被其他技能调用时，同样交还给调用方）：改了哪个文件、新增或修改了哪些顶层 frame（名称和 id）、用了什么宽度、使用的设计规范来源、检查中保留的问题，请用户在 pencil 里查看。

---

再强调三点：写入前先用 `get_app_state` 确认文件；新建屏幕 frame 的宽度只从上表取；每个区域做完后另起一次 `execute` 做截图与裁切检查。
