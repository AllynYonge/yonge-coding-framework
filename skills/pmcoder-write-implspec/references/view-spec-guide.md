# 页面实现规范指南

每个 `view` 实现单元产出两个文件，放在同一目录：

| 文件 | 手写内容 | 由脚本生成的内容 | 主要读者 |
|:---|:---|:---|:---|
| `spec.md` | 数据、状态、规则、组件结构与分工、界面元素规则、操作 | 无 | AI、下游技能、评审人 |
| `prototype.html` | 公共布局与各状态的变化区域，元素上的 `data-anno` | 展开后的完整画面、数字标注、说明卡片、「规范文档」与「业务方案」标签页、内嵌的样式表 | 开发人员、评审人 |

**同一条信息只写在一个地方。** 规则、状态和操作只写在 `spec.md`，原型的说明全部由构建脚本从 `spec.md` 生成。下游技能只读 `spec.md` 就能拿到完整信息，开发人员看原型时读到的说明与 `spec.md` 一致。

## 信息放在哪里

### 归属判定

上游已经负责的内容只写编号引用，不再重抄。其余按形态区分：

| 判断 | 放在 |
|:---|:---|
| 上游或同级文档已经负责：含 `FEAT-x`/`BR-xx` 编号的业务规则（以 `前缀:FEAT-x/BR-xx` 引用）、上游已定义的共享状态流转、服务端规则和错误码（服务规范、接口规约） | `spec.md` 对应表格列填写编号引用（如 `video-editor:FEAT-1/BR-11`、`SVC-001`），规则正文与共享状态流转由上游承载；无编号上游时直接把业务规则写进本表「显示规则」与「操作与时序」，「关联规则」填 `—` |
| 需要画出来的视觉呈现：区域划分、元素位置、层级、视觉样式、各状态下的画面 | `prototype.html` |
| 需要用文字说清的规则和流程：读取的实体字段、状态画面映射、组件树与局部状态分工、元素显示规则、操作步骤与页面生命周期 | `spec.md` 第 2～6 章对应表格 |

写代码时才决定的内容两边都不写：类型签名、回调如何逐层传递、用哪个库。颜色、字号这类样式数值由视觉依据统一定义，`spec.md` 不写，原型只引用视觉依据提供的类名（见本指南「视觉依据规范」节）。

### 显示规则与操作的区分

问一句「这条规则由数据变化触发，还是由用户操作触发」：

- 数据驱动画面变化（显示、隐藏、禁用、文案、截断、格式）→ 写进「界面元素」章的「显示规则」列
- 用户操作驱动的处理流程 → 写进「操作与时序」章的「用户操作」表

### 术语约定

- **风格目录** = `design-styles/<active>/`，`<active>` 取自 `design-styles/manifest.json` 的 `active` 字段
- **画面** 指一个状态下的完整界面；**状态画面** 专指「状态模型」章状态画面表的一行

## spec.md 填写规则

`spec.md` 的模板骨架见 本技能 `templates/impl.md` 的 view 块，填写方式见 SKILL.md「模板使用规则」。

### 全局约束

- **标题与表头不可改动**：一级标题固定为 `# {页面名称} ({unit-id})`，其下固定六章（含 `3.1`、`3.2`、`6.1`、`6.2`、`6.3`）。`check-view-format.mjs` 与下游技能按章节编号和表头列名定位内容。
- **空章节写法**：某节没有内容时保留章节标题，正文写「无」并说明原因。

### 编号格式

| 对象 | 格式 | 示例 | 校验规则 |
|:---|:---|:---|:---|
| 核心页面 | `PAGE-xxx` | `PAGE-001` | 在第 1 章页面清单表中按出现顺序递增 |
| 附属页 | `PAGE-xxx-yyy` | `PAGE-001-001` | `xxx` 为所属核心页编号；弹窗、抽屉等临时视图与核心页同属一份规范 |
| 状态画面 | `PAGE-xxx@状态键` | `PAGE-001@rendering` | `@` 前的页面编号必须在第 1 章出现；状态键用小写字母、数字与短横线 |
| 元素标注 | `组件名` 或 `组件名.元素键` | `EditorHeader.export` | 组件名必须出现在第 4 章组件树中，元素键用小驼峰；与原型 `data-anno` 同值 |
| 事件编号 | `E-{组件缩写}-{两位序号}` | `E-HDR-01` | 组件缩写全大写，文档内不重复；每个事件必须被第 5 章至少一个元素引用 |

### 各章细则

- **第 2 章 页面数据需求**：只列页面读取的业务实体字段，实体名和字段名与上游需求依据（若有）、实际代码定义及同批服务规范一致。运行时局部状态（选中项、弹窗开关、加载标志）写在第 4 章组件树中，本章不列。
- **第 3 章 状态模型**：
  - **3.1 状态取值**：每个影响画面切换的状态枚举一张表；上游文档已定义状态流转时复用其英文标识并在表前注明来源，无上游定义时直接在「可用操作与切换条件」列写清流转条件。
  - **3.2 状态画面**：「展示的状态」列中的枚举取值必须用行内代码（`` `value` ``）书写，脚本据此校验 3.1 的每个取值至少在一个画面中出现。
- **第 4 章 组件结构与分工**：代码块每行以 PascalCase 组件名开头，子组件用 `├── ` 或 `└── ` 缩进，组件行下方用 `- ` 缩进写属性、事件与状态；括号里注明显示条件和 key，不写类型。全局状态写在组件树之后，以小写名称开头。多个页面共用的组件注明「共用组件」。
- **第 5 章 界面元素**：行顺序按页面阅读顺序排列（先页面后弹窗，同一区域从上到下、从左到右），原型中的数字标注按本表行顺序编号。显示规则多条时用 ①②③ 编号并用 `<br>` 分行，按顺序判断，命中第一条即停止；界面文案原样写在「」中。无操作或无关联规则时写 `—`。
- **第 6 章 操作与时序**：
  - **6.1 用户操作**：结构相同的操作合并为一行，事件列用 ` · ` 分隔多个编号；「后端能力」用业务语言写并附服务规范的 `SVC-xxx`。多个步骤用 ①② 分行（有先后顺序写「先…再…」，同时发生写「同时执行：」）；「失败后」列出需区别处理的失败类型及界面反馈，耗时操作写明进行中如何防止重复触发。
  - **6.2 页面生命周期与系统事件**：系统触发的行为写在本节，不编事件号；覆盖进入和离开页面、订阅和取消订阅、外部推送事件（写明如何判断属于当前页面展示对象）、弹窗打开重置与重新进入页面。
  - **6.3 待确认信息**：需要业务决策但尚未确认的位置写「待确认」并给出推荐做法。

## 增量规范映射

通用增量语法见 `references/delta.md`，页面单元各部分映射规则如下：

- **章节定位**：按章节编号（`1`～`6`、`3.1`、`3.2`、`6.1`、`6.2`、`6.3`）定位。
- **表格行键**：第 2 章「页面数据需求」表行键为 `实体 + 字段`；其余表格行键均为第 1 列（`编号`、`取值`、`画面`、`标注`、`事件`、`时机`）。第 5 章「界面元素」表的行顺序决定原型中的数字标注编号，新增元素用相邻已有行定位到正确的阅读顺序。
- **非表格内容**：第 1 章段落、第 4 章组件树代码块、第 6.3 节段落的局部修改写进 ```` ```diff ```` 补丁块。
- **增量原型**：见 `references/delta.md`「7. 增量原型」节。

## prototype.html 设计规范

画面是高保真的生产界面：页面上线后用户看到什么，画面就画什么，把任意画面的截图放进生产环境看不出差别。开发人员按画面还原视觉，按 `spec.md` 实现逻辑。

### 视觉依据规范

视觉依据决定画面的颜色、字体、字号、圆角、间距、阴影和控件形态，包含样式表（供构建脚本编译并隔离注入）与风格规范（定义控件形态、交互状态表现与可用类名）两部分。

#### 1 确定基准视觉规范（三级优先级）

开始绘制画面前按顺序确定视觉依据，命中第一条即停止：

| 顺序 | 判定条件 | 样式表（供脚本注入） | 风格规范（供编写与审核） |
|:---|:---|:---|:---|
| 1 | 项目根目录存在 `design-styles/` | 风格目录下的 `build/tailwind-theme.css` | `manifest.json` 里该风格 `usage` 字段指向的入口文件，它写明组件规则、样张在哪里，要画哪个控件就只读那个控件的规则；控件形态与状态样张优先使用 `pencil` MCP 读取风格目录下的 `pencil/*.pen`（禁止用常规文件工具直接读取 `.pen`），没有该画板或 MCP 不可用时才看入口文件指明的网页样张 |
| 2 | 项目已有生产样式：全局样式入口（如 `src/styles/globals.css`、`src/index.css`）含 Tailwind v4 主题或 CSS 变量 | 该全局样式入口文件；其中含不兼容指令时另建原型专用适配样式表 | 项目已有页面和组件源码目录（如 `src/components/`）：同类控件复用已有组件的 DOM 结构与类名 |
| 3 | 以上均不满足 | **立即终止**，告知用户先用 `design-style-generator` 生成风格，严禁自造颜色和字号继续绘制 | — |

#### 2 加载样式表与构建规则

- **自动定位与注入**：构建脚本按「确定基准视觉规范」的顺序定位样式表，优先读取 `design-styles/manifest.json` 的 `active` 字段加载对应风格的 `build/tailwind-theme.css`，其次查找项目常见全局样式入口。特殊路径或远程字体地址通过 `--style <相对仓库根路径或远程 https 地址>` 传入。脚本把样式表及其本地 `@import`、字体与图片内嵌进原型，并通过 `@scope (.vw-screen)` 隔离在画面内生效
- **Tailwind v4 浏览器运行时兼容限制**：原型内嵌的 Tailwind 浏览器运行时只支持 v4 语法，不执行 `@plugin`、`@config` 和 v3 的 `@tailwind`。生产样式包含上述指令或依赖第三方复合组件库样式时，另建原型专用适配样式表：导入兼容的变量与样式，主题配置改写为 `@theme`，插件或组件库样式提取为普通 CSS，运行时通过 `--style <适配样式表路径>` 传入

#### 3 样式编写与补充缺失的样式变量

- **只用视觉依据定义的类名**：主题类（如 `bg-surface`、`text-text-muted`、`rounded-md`、`shadow-sm`）、组件类和 Tailwind 布局类（`flex`、`grid`、`gap-*`、`p-*`、`w-*`）
- **颜色、字号、圆角、阴影只用主题类**，不写 `style` 属性。唯一的任意值例外是固定布局尺寸（侧栏宽度、弹窗宽度），可写 `w-[240px]` 这类形式
- **判断原型是否过期**：原型里的注释 `/* 视觉依据：… · version <版本> */` 记着构建时的风格版本。与风格目录 `build/index.json` 的 `version` 不同时，说明风格改过，重新运行构建脚本；相同则不用重建
- **补充缺失的样式变量**：画面需要的颜色、字号、圆角或间距在样式表中不存在时，回源头补充 —— 风格目录下修改 `tokens.json`，运行 `design-style-generator` 的 `build.mjs` 重新生成 `tailwind-theme.css`；项目样式则在全局主题中补充变量。补充后重新运行构建脚本

### 初始化

从 `$SKILL_DIR/scripts/viewer/prototype.html` 复制一份为 `prototype.html`。模板通过 CDN 引入 Tailwind 浏览器运行时和 Iconify 图标组件，打开原型需要联网，否则画面没有样式和图标。

- **手写区边界**：新建原型在 `<template id="scene-source">` 中编写公共布局与各状态变化；`#scenes` 由构建脚本展开，禁止手改。已有原型没有 `#scene-source` 时，继续在 `#scenes` 中编辑完整画面。`#viewer-style`、`#scene-fonts`、`#scene-style`、`#spec-data`、`#viewer-script` 五个元素均由脚本填充。
- **旧版识别**：含 `#wireframe-style` 的旧版灰度线框不符合本结构，按本指南「修改已有页面规范」第 2 步转入规范化任务。

### 填充画面

- 状态画面表的每一行最终对应一个 `<section class="scene" data-scene="PAGE-xxx@状态键">`，展开后里面只有一个 `<div class="vw-screen">`。`.vw-screen` 代表一个浏览器视口，相当于生产页面的 `<body>`：页面背景、正文字体和文字颜色写在它的类上，视觉依据里写给 `html`、`body` 的样式由脚本自动应用上去
- 页面画面画出完整页面，包括应用外壳（侧栏、顶栏）和内容区，高度由内容决定；需要撑满一屏时加 `min-h-(--vw-min-h)`。弹窗画面的 `.vw-screen` 加 `min-h-(--vw-min-h)`，里面画出弹窗本身和视觉依据规定的遮罩，弹窗下层的页面可以省略
- 用户指定或需求文档关联了 `.pen` 画板时，先通过 `pencil` MCP 的 `execute`（`Get` 读取节点层级、文本内容、图标名与布局属性，配合 `Export` 或 `TakeScreenshot` 查看视觉效果）还原画板的完整布局结构、区块分组、卡片形态与文案
- 画面按 **1920px** 宽度绘制。`.vw-screen` 是容器查询的容器，不同视口的布局差异用容器查询变体表达：不带变体的类是 1280 及以下的基准布局，往上依次用 `@7xl:`（1280）、`@8xl:`（1440）、`@9xl:`（1920）叠加。查看器切换视口时浏览器窗口宽度不变，`sm:`、`md:`、`lg:`、`xl:`、`2xl:` 这类视口变体不生效，禁止使用
- 画面只画这个状态下应该看到的样子，不写脚本逻辑。同一个元素在不同画面中可以重复出现，`data-anno` 相同时得到相同的数字编号

### 公共布局复用

多个状态中相同的顶栏、侧栏和页面框架只写一次，变化区域用具名 `slot` 标出；每个状态用 `data-fill` 填入实际内容。公共布局必须保留该状态下真实不变的内容，禁用、加载、错误提示等差异写在变化区域中。

```html
<template id="scene-source">
  <div class="vw-screen bg-bg text-text" data-layout="editor">
    <header class="p-4">工程编辑</header>
    <div class="flex">
      <nav class="w-size-sidebar">公共侧栏</nav>
      <main class="min-w-0 flex-1"><slot name="content"></slot></main>
    </div>
  </div>
  <section class="scene" data-scene="PAGE-001@ready" data-use-layout="editor">
    <div data-fill="content"><button type="button" data-anno="EditorHeader.export">导出视频</button></div>
  </section>
  <section class="scene" data-scene="PAGE-001@rendering" data-use-layout="editor">
    <div data-fill="content"><button type="button" disabled data-anno="EditorHeader.export">导出中</button></div>
  </section>
</template>
<main id="scenes"></main>
```

- 公共布局根元素必须是 `div.vw-screen`，`data-layout` 名称唯一。画面的 `data-use-layout` 引用该名称；每个画面编号只定义一次
- `slot name` 与画面直属元素的 `data-fill` 逐字匹配，名称各自唯一。每个区域都必须填写，空区域写空的 `data-fill` 元素。拼合时只插入填充元素的内部内容
- 布局差异明显的画面（如弹窗）可以在同一编写区直接写完整 `section.scene > div.vw-screen`，不填 `data-use-layout`
- 构建脚本保留编写区，重新生成 `#scenes` 中的完整画面，再校验语法、样式与标注；公共布局改动自动影响所有引用画面的 `hashes` 与 `annoIndex`
- 编辑与阅读优先使用构建输出的 `lines.source.layouts` 和 `lines.source.items`，公共布局只读一次。`lines.items` 指向展开后的完整画面，供核对渲染与归档使用

### 填充标注

- 「界面元素」章的每一行，至少在一个画面里出现带同名 `data-anno` 的元素
- 同一画面里出现多个同类元素时，只在最有代表性的那个上加 `data-anno`，避免数字过密
- 每个画面至少有一个标注

### 高保真写法

- **控件形态与样式**：按「确定基准视觉规范」选定的风格规范编写控件 DOM 结构和类名，同一种控件在所有画面中的类名完全一致
- **语义元素**：用生产代码会用的元素 —— 按钮用 `button`，输入框用 `input` 和关联的 `label`，表格用 `table`，弹窗用 `role="dialog"`。禁用状态加 `disabled`，出错状态加 `aria-invalid="true"`，样式按风格规范对这些属性的表现来写
- **状态表现**：禁用、出错、选中、加载中、空状态、悬停提示、Toast 都按风格规范规定的表现画出来。只在鼠标悬停时出现的内容（提示气泡、悬停菜单）在展示该状态的画面中直接画成展开的样子
- **图标**：用 `<iconify-icon icon="图标集:图标名">`。风格规范指定了图标风格时选对应风格的图标集，项目已有图标库时用 Iconify 中同名的图标集（如 `lucide`、`tabler`、`mdi`）。同一个原型只用一个图标集
- **图片**：缩略图、头像、封面用真实图片，网络地址可以用 `https://picsum.photos/seed/{任意英文词}/{宽}/{高}`，同一个 seed 始终返回同一张图。加载失败、文件丢失这类状态按风格规范画出对应的占位样式
- **示例数据**：用贴近真实的业务内容，数量符合典型使用场景（列表画到一屏有内容），并覆盖边界情况 —— 超长名称、失效项、最后一项
- **响应式**：按「填充画面」节的容器查询规则书写，从小到大叠加

## 构建与检查

### 三阶段调用

`$SCRIPTS` 与依赖安装见 SKILL.md 步骤 1.3「准备脚本运行环境」。

```bash
node "$SCRIPTS/check-view-format.mjs" <实现单元目录>                                 # 阶段一（spec.md 校验）：校验 spec.md
node "$SCRIPTS/build-view-prototype.mjs" <实现单元目录> [--style <样式表路径或远程URL>]   # 阶段二（原型构建）：校验并构建 prototype.html
node "$SCRIPTS/check-view-layout.mjs" <实现单元目录> [--scene <画面编号>...]             # 阶段三（布局断言）：渲染并测量每个画面
```

三个阶段的运行时机与校验范围：

| 阶段脚本 | 何时运行 | 校验内容 | 写入 |
|:---|:---|:---|:---|
| `check-view-format.mjs` | 本指南「设计步骤」中写完或修改 `spec.md` 后、画原型前，SKILL.md 步骤 5 每轮修订后 | 章节与表头、组件与标注、事件引用、状态取值与画面、全文的规则引用（`变更名:FEAT-x/BR-xx` 是否带前缀、是否存在于该变更的 `proposal.md`） | 不读不写 `prototype.html` |
| `build-view-prototype.mjs` | 本指南「设计步骤」中画完或修改原型后，SKILL.md 步骤 5 每轮修订后 | 上述全部，加上手写区 HTML 语法（`PROTO_HTML_INVALID`）、视觉依据可编译性、画面与标注双向对齐、无行内 `style` 与视口断点变体、颜色/字号/圆角/阴影任意值硬编码（`SCENE_ARBITRARY_VALUE`）、未定义的类名（`SCENE_UNKNOWN_CLASS`）、图标集混用（`SCENE_MIXED_ICONSET`）；输出 `lines`（完整画面起止行号；使用公共布局时另含 `source.layouts`、`source.items` 编写区行号）、`annoIndex`（标注与组件名 → 出现过的画面）、`hashes`（每个画面的内容 hash） | 写入 `prototype.html` 的生成区域 |
| `check-view-layout.mjs` | 阶段二返回 `ok: true` 后；修改画面后重跑，单改几个画面时用 `--scene` 只测这些画面 | 在无头浏览器中逐个画面 × 1920/1440/1280 渲染并测量：横向溢出（`LAYOUT_OVERFLOW`）、元素越出画面边界（`LAYOUT_ESCAPE`）、同级元素重叠（`LAYOUT_OVERLAP`）、控制台异常（`LAYOUT_CONSOLE_ERROR`）、资源加载失败（`LAYOUT_REQUEST_FAILED`）、图片加载失败（`LAYOUT_IMAGE_FAILED`）、图标未解析（`LAYOUT_ICON_MISSING`）；输出 `scenes` 逐项测量结果与 `clean`/`checked` 计数 | 只读；传 `--shot <目录>` 时写截图 |

`spec.md` 是增量规范时，阶段一、二先与主规范合并再检查；`build-view-prototype.mjs` 只要求原型包含本次的画面，详见 `references/delta.md`「7. 增量原型」节。

### 布局测量规则

`check-view-layout.mjs` 把「布局成不成立」从肉眼判断变成可判定的测量结果，审核子代理不需要再靠截图猜溢出和错位。

- **测量条件**：画面按 1920 宽排版、再由查看器按 `--vw-zoom` 缩放，包围盒会被一起缩放。脚本逐步放大窗口直到 `--vw-zoom` 为 1，此时 `getBoundingClientRect` 与布局像素一致；达不到 1 时报 `LAYOUT_ZOOM_UNRESOLVED`，测量结果不可信
- **越界与溢出的区别**：`LAYOUT_OVERFLOW` 是画面本身可滚动（`scrollWidth` 超过 `clientWidth`）；`LAYOUT_ESCAPE` 是单个元素越出 `.vw-screen` 边界但被祖先的 `overflow` 裁掉，肉眼在截图里看不出来
- **重叠只测同级**：同一个 `flex`/`grid` 容器的直接子元素两两相交，排除绝对定位、`fixed`、隐藏元素与祖孙关系。视觉上刻意叠放的内容（标记、浮层）用绝对定位表达，不参与判定
- **浏览器来源**：优先系统安装的 Google Chrome，其次 `npx playwright install chromium` 装的内核；都没有时返回 `BROWSER_MISSING`
- **只测本次改动的画面**：`--scene` 接受多个画面编号，SKILL.md 步骤 5 用阶段二输出的 `hashes` 差集算出受影响画面

### 错误输出与处理

脚本输出 JSON，`mode` 字段标明本次模式。`ok: false` 时退出码为 1，`build-view-prototype.mjs` 不写入文件，`errors` 中每条包含 `code`、`where`、`message`、`fix`，按 `fix` 修改后重新运行。重复运行脚本的输出完全一致，修改 `spec.md`、画面或样式表后直接重新运行即可。

脚本只检查结构、语法与布局：规则完整性由 SKILL.md 步骤 3～4 负责，画面观感与还原度由步骤 4 的 `view-spec-reviewer` 负责。

### 批量修正规则引用前缀

`check-view-format.mjs` 报 `REF_UNPREFIXED` 且涉及数量较多时，按每条引用当前所处的形态分别处理，禁止用一条全文正则统一加前缀：

- 裸写的 `FEAT-x/BR-xx`：指本单元所在变更，补上该变更目录名作前缀
- 已经写成 `[`其他变更:FEAT-x`](...)` 或 ``[`FEAT-x`](.../proposal.md)`` 的链接，来源由链接地址决定，一个字符都不要改。改动链接标签里的文字会让增量补丁的原文对不上，报 `DELTA_PATCH_NOT_FOUND`，而报错位置与被改处往往相隔很远

定位时按行判断「是否位于 `[...](...)` 之内」，不要按 `FEAT-` 关键字扫全文。围栏代码块不参与规则引用扫描（与 `rule-refs.mjs` 一致），严禁改写围栏代码块（尤其是第 4 章组件树与增量 `diff` 补丁块）。需要写临时脚本时放进 `$SCRIPTS` 目录——只有该位置能解析到脚本自带的 `node_modules`，用完删除。改写后逐单元重跑 `check-view-format.mjs`，直到全部 `ok: true`。

### 查看器

默认模式生成的查看器有三个标签页：「原型」「规范文档」（`spec.md`）「业务方案」（存在同变更 `proposal.md` 或 `PMCODER_PROPOSAL` 指定需求文件时显示，无该文件时自动隐藏）。任意位置的 `前缀:FEAT-x/BR-xx` 悬停显示来源需求文件的规则原文；前缀对应当前「业务方案」文件时，点击跳到该条规则并高亮，右下角「返回」按钮回到跳转前的标签页与位置；前缀指向其他变更时只显示规则原文，不跳转。文档中的表格过宽时在卡片内横向滚动。规则锚点按 `### FEAT-x` 标题下以 `- BR-xx：` 开头的列表项生成，保持该写法即可跳转。

### 标注与画面双向对齐

构建脚本报告 `SCENE_WITHOUT_ANNO` 或 `ANNO_MISSING_IN_*` 时，`spec.md`「界面元素」章与 `prototype.html` 保持双向同步。存在 `#scene-source` 时，以下补标注操作在编写区中对应的公共布局或变化区域执行，再重新构建：

- 画面已画出「界面元素」章定义的元素但漏了标注时，用 `edit` 工具（带完整开始标签与内部 2–3 行上下文以确保唯一匹配）在对应 DOM 元素上补齐 `data-anno`
- 某个状态画面独有的带规则元素（空状态容器、加载骨架屏、错误提示横幅）尚未收录时，先在「界面元素」章补齐该行，再在画面对应元素上加 `data-anno`。标注值只取「界面元素」章已定义的 ID，一个元素的标注不贴到无关元素上

## 设计步骤

### 新建页面规范

1. 从已确认的需求依据、用户目标或现有代码中确定本次要设计的 `view` 单元（上游文档已有实现单元清单时沿用其划分）
2. 按 SKILL.md 步骤 2.3「问题澄清」处理疑问
3. 逐个单元写 `spec.md`（需要原型时一并绘制 `prototype.html`；仅交付规范、不画原型时跳过 3.3～3.6）：
   1. 用户指定或需求文档关联了 `.pen` 画板时，先按本指南「填充画面」节的方法通过 `pencil` MCP 读取画板，提取导航结构、区块分组、字段行列排布、控件形态与文案，作为「组件结构与分工」「界面元素」及 `prototype.html` 的共同基准。先写「阅读指引」「页面数据需求」「状态模型」「组件结构与分工」四章，确定状态画面清单与组件树；再写「界面元素」「操作与时序」两章
   2. 按「构建与检查」节运行 `check-view-format.mjs`，按输出的 `fix` 修改，直到 `ok: true`
   3. 按「视觉依据规范」节确定视觉依据并读完风格规范。从 `$SKILL_DIR/scripts/viewer/prototype.html` 复制一份为 `prototype.html`，按本指南「公共布局复用」编写相同布局与状态差异，展开后每个状态都必须是完整的高保真画面，并按「界面元素」章为画面元素同步添加 `data-anno` 标注（每个画面至少包含一个标注）。画面布局优先以关联的 `.pen` 画板为准；无画板时直接参考 `references/design-principles.md`
   4. 绘制中发现 `spec.md` 漏写的元素、状态或事件时，直接补进 `spec.md` 对应章节
   5. 运行 `build-view-prototype.mjs`，按输出的 `fix` 及「标注与画面双向对齐」节修改，直到 `ok: true`。脚本输出的 `lines` 字段记录各画面起止行号，供审核子代理按行分段读取，不必整份读入原型；`annoIndex` 与本轮前后的 `hashes` 差集给出受影响的画面。若存在同变更 `proposal.md` 或 `PMCODER_PROPOSAL` 指定文件，脚本同时将其渲染为原型查看器的「业务方案」标签页
   6. 运行 `check-view-layout.mjs`，按输出的 `fix` 修正布局，直到 `ok: true`
   7. 继续 SKILL.md 步骤 3～5 与「交付前验收」

### 修改已有页面规范

1. 阅读现有 `spec.md` 与 `prototype.html`（存在时），校验修改要求；存在 `#scene-source` 时按 `lines.source` 读取并修改公共布局与状态差异，随后重新构建，禁止直接修改生成的 `#scenes`
2. 出现以下任一情况时，属于旧格式规范，先询问用户是否转换为 6 章模板新格式，确认后按 SKILL.md 步骤 1.2 的「规范化」任务处理，完成后回到第 3 步；否则直接进入第 3 步：
   - 本次需要交付原型，但目录中没有 `prototype.html`
   - `spec.md` 未按 6 章模板编写
   - 构建脚本报告 `PROTOTYPE_OLD_FORMAT`（灰度线框原型）
3. 判断是否涉及布局调整：
   - **涉及** → 先修改 `prototype.html` 的画面，展示并等待用户确认，再修改 `spec.md`（布局变更会影响「组件结构与分工」与「界面元素」章）
   - **不涉及** → 直接修改 `spec.md`，保持风格一致
4. 已有的事件编号与标注编号禁止重排，新增项接续现有最大编号——下游任务清单与测试用例按编号引用
5. 仅审规范、未交付原型时运行 `check-view-format.mjs` 直到 `ok: true`；修改涉及「状态画面」表或「界面元素」章且交付原型时，同步修改 `prototype.html` 的画面与标注，运行 `build-view-prototype.mjs` 与 `check-view-layout.mjs` 直到均返回 `ok: true`。随后继续 SKILL.md 步骤 3～5 与「交付前验收」

## 自检清单

SKILL.md 步骤 3.2 逐项确认：

- 仅交付规范时 `check-view-format.mjs` 返回 `ok: true`；交付原型时 `build-view-prototype.mjs` 与 `check-view-layout.mjs` 均返回 `ok: true`。章节与表头、事件与标注相互引用完整、`BR` 编号、手写区标签闭合、画面横向溢出与同级重叠已由脚本检查，本步骤不再人工核对
- 放置规则：`prototype.html` 中没有手写的规则或文案说明；`spec.md` 没有重复抄写带编号上游文档或服务规范的内容
- 状态覆盖：每个影响界面的状态组合（空、加载中、失败、禁用、边界位置）都有「状态画面」表中的画面或「界面元素」章的显示规则
- 事件与状态衔接：「用户操作」表的前置条件与「界面元素」章中触发元素的可用条件一致
- 生命周期：「页面生命周期与系统事件」节覆盖进入与离开页面、订阅与取消订阅、重新进入页面时的状态恢复
- 组件边界与设计稿对齐：组件状态归属与事件流完整；存在关联 `.pen` 画板时，「组件结构与分工」与「界面元素」章的区块划分、控件形态、按钮与提示文案与 `.pen` 画板一致
- 画面信息完整度：设计者只读「状态画面」表与「界面元素」章就能画出每个画面（每个画面显示哪些元素、元素处于何种状态、示例文案），由作者对照已画出的 `prototype.html` 判定；画面高保真由 SKILL.md 步骤 4 的规范审核子代理验证

## 完整示例

以下片段节选自一个编辑页，展示「界面元素」章与「用户操作」表如何配合，以及原型中如何标注。

**`spec.md` 第 5 章「界面元素」**

```markdown
| 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|
| `EditorHeader.export` | 「导出视频」按钮 | `project.status`、`slots` | ① `RENDERING` → 隐藏，改为显示进度文字<br>② 没有卡槽 → 禁用，悬停提示「请先添加卡槽」<br>③ 其他 → 可以点击 | E-HDR-02 | video-editor:FEAT-2/BR-02 |
| `ClipItem.delete` | 片段「删除」按钮 | `projectStatus` | `projectStatus = RENDERING` 时禁用 | E-CI-03 | video-editor:FEAT-2/BR-01 |
```

**`spec.md` 第 6 章 6.1「用户操作」**

```markdown
| 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|
| E-HDR-02 | 打开导出设置 | `slots` 非空且 `project.status != RENDERING` | — | `isExportSettingsOpen` 设为 `true` | — |
| E-CI-03 | 删除片段 | `projectStatus != RENDERING` | 删除指定卡槽片段（`SVC-003`） | 从该卡槽中移除该片段并重算总时长 | 弹出删除失败 Toast 提示 |
```

**`prototype.html`**（样式表为 `design-style-generator` 生成的 `tailwind-theme.css`，控件结构遵循风格入口文件指明的组件规则）

```html
<section class="scene" data-scene="PAGE-001@no-slot">
  <div class="vw-screen bg-bg font-body text-md text-text">
    <header class="flex h-14 items-center gap-3 border-b border-border bg-surface px-6">
      <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-text-muted" aria-label="返回">
        <iconify-icon icon="lucide:arrow-left" width="18"></iconify-icon>
      </button>
      <h1 class="font-heading text-lg font-bold">未命名工程 3</h1>
      <span class="flex-1"></span>
      <div class="relative">
        <button type="button" disabled class="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 font-medium text-text-on-accent disabled:opacity-40" data-anno="EditorHeader.export">
          <iconify-icon icon="lucide:film" width="16"></iconify-icon>导出视频
        </button>
        <div role="tooltip" class="absolute right-0 top-full mt-2 whitespace-nowrap rounded-sm bg-text px-2 py-1 text-xs text-surface shadow-md">请先添加卡槽</div>
      </div>
    </header>
  </div>
</section>
```
