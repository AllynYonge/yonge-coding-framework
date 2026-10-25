# 页面实现规范指南

每个 `view` 实现单元产出两个文件，放在同一目录：

| 文件 | 手写内容 | 由脚本生成的内容 | 主要读者 |
|:---|:---|:---|:---|
| `spec.md` | 数据、状态、规则、组件结构与分工、界面元素规则、操作 | 无 | AI、下游技能、评审人 |
| `prototype.html` | 各状态画面的高保真界面，元素上的 `data-anno` | 数字标注、说明卡片、「规范文档」与「业务方案」标签页、内嵌的样式表 | 开发人员、评审人 |

**同一条信息只写在一个地方。** 规则、状态和操作只写在 `spec.md`，原型的说明全部由构建脚本从 `spec.md` 生成。下游技能只读 `spec.md` 就能拿到完整信息，开发人员看原型时读到的说明与 `spec.md` 一致。

## 1. 信息放在哪里

### 1.1 归属判定

上游已经负责的内容只写编号引用，不再重抄。其余按形态区分：

| 判断 | 放在 |
|:---|:---|
| 上游或同级文档已经负责：业务规则与范围（`proposal.md` 的 `CAP-x/BR-xx`）、共享状态流转（`proposal.md` 第三章「核心业务状态与规则」）、服务端规则和错误码（服务规范、接口规约） | `spec.md` 对应表格列填写编号引用（如 `CAP-1/BR-11`、`SVC-001`），规则正文与状态流转表由上游承载 |
| 需要画出来的视觉呈现：区域划分、元素位置、层级、视觉样式、各状态下的画面 | `prototype.html` |
| 需要用文字说清的规则和流程：读取的实体字段、状态画面映射、组件树与局部状态分工、元素显示规则、操作步骤与页面生命周期 | `spec.md` 第 2～6 章对应表格 |

写代码时才决定的内容两边都不写：类型签名、回调如何逐层传递、用哪个库。颜色、字号这类样式数值由视觉依据统一定义，`spec.md` 不写，原型只引用视觉依据提供的类名（见本指南「视觉依据规范」节）。

### 1.2 显示规则与操作的区分

问一句「这条规则由数据变化触发，还是由用户操作触发」：

- 数据驱动画面变化（显示、隐藏、禁用、文案、截断、格式）→ 写进「界面元素」章的「显示规则」列
- 用户操作驱动的处理流程 → 写进「操作与时序」章的「用户操作」表

### 1.3 术语约定

- **风格目录** = `design-styles/<active>/`，`<active>` 取自 `design-styles/manifest.json` 的 `active` 字段
- **画面** 指一个状态下的完整界面；**状态画面** 专指「状态模型」章状态画面表的一行

## 2. spec.md 规范

`spec.md` 的六章完整模板、编号格式（`PAGE-xxx` / `PAGE-xxx@状态键` / `组件名.元素键` / `E-{组件缩写}-{两位序号}`）、各章填写细则与增量规范映射，统一遵循 `$SCHEMA_DIR/references/unit-spec/view/view.md` 第 1～2 节（`$SCHEMA_DIR` 见 SKILL.md 步骤 1.1）。

## 3. prototype.html 设计规范

画面是高保真的生产界面：页面上线后用户看到什么，画面就画什么，把任意画面的截图放进生产环境看不出差别。开发人员按画面还原视觉，按 `spec.md` 实现逻辑。

### 视觉依据规范

视觉依据决定画面的颜色、字体、字号、圆角、间距、阴影和控件形态，包含样式表（供构建脚本编译并隔离注入）与风格规范（定义控件形态、交互状态表现与可用类名）两部分。

#### 1 确定基准视觉规范（三级优先级）

开始绘制画面前按顺序确定视觉依据，命中第一条即停止：

| 顺序 | 判定条件 | 样式表（供脚本注入） | 风格规范（供编写与审核） |
|:---|:---|:---|:---|
| 1 | 项目根目录存在 `design-styles/` | 风格目录下的 `build/tailwind-theme.css` | 风格目录下的 `style-spec.md`；控件形态与状态样张优先使用 `pencil` MCP 读取风格目录下的 `pencil/*.pen`（禁止用常规文件工具直接读取 `.pen`），没有该画板或 MCP 不可用时才访问 `web/ui-guidelines.html` |
| 2 | 项目已有生产样式：全局样式入口（如 `src/styles/globals.css`、`src/index.css`）含 Tailwind v4 主题或 CSS 变量 | 该全局样式入口文件；其中含不兼容指令时另建原型专用适配样式表 | 项目已有页面和组件源码目录（如 `src/components/`）：同类控件复用已有组件的 DOM 结构与类名 |
| 3 | 以上均不满足 | **立即终止**，告知用户先用 `design-style-generator` 生成风格，严禁自造颜色和字号继续绘制 | — |

#### 2 加载样式表与构建规则

- **自动定位与注入**：构建脚本按「确定流程」的顺序定位样式表，优先读取 `design-styles/manifest.json` 的 `active` 字段加载对应风格的 `build/tailwind-theme.css`，其次查找项目常见全局样式入口。特殊路径或远程字体地址通过 `--style <相对仓库根路径或远程 https 地址>` 传入。脚本把样式表及其本地 `@import`、字体与图片内嵌进原型，并通过 `@scope (.vw-screen)` 隔离在画面内生效
- **Tailwind v4 浏览器运行时兼容限制**：原型内嵌的 Tailwind 浏览器运行时只支持 v4 语法，不执行 `@plugin`、`@config` 和 v3 的 `@tailwind`。生产样式包含上述指令或依赖第三方复合组件库样式时，另建原型专用适配样式表：导入兼容的变量与样式，主题配置改写为 `@theme`，插件或组件库样式提取为普通 CSS，运行时通过 `--style <适配样式表路径>` 传入

#### 3 样式编写与补充缺失的样式变量

- **只用视觉依据定义的类名**：主题类（如 `bg-surface`、`text-text-muted`、`rounded-md`、`shadow-sm`）、组件类和 Tailwind 布局类（`flex`、`grid`、`gap-*`、`p-*`、`w-*`）
- **颜色、字号、圆角、阴影只用主题类**，不写 `style` 属性。唯一的任意值例外是固定布局尺寸（侧栏宽度、弹窗宽度），可写 `w-[240px]` 这类形式
- **补充缺失的样式变量**：画面需要的颜色、字号、圆角或间距在样式表中不存在时，回源头补充 —— 风格目录下修改 `tokens.json`，运行 `tokens-convert.mjs` 重新生成 `tailwind-theme.css`；项目样式则在全局主题中补充变量。补充后重新运行构建脚本

### 初始化

从 `$SCHEMA_DIR/references/unit-spec/view/prototype.html` 复制一份为 `prototype.html`（完整骨架与手写区边界见 `$SCHEMA_DIR/references/unit-spec/view/view.md` 第 3 节）。模板通过 CDN 引入 Tailwind 浏览器运行时和 Iconify 图标组件，打开原型需要联网，否则画面没有样式和图标。

### 填充画面

- 状态画面表的每一行对应一个 `<section class="scene" data-scene="PAGE-xxx@状态键">`，里面只有一个 `<div class="vw-screen">`。`.vw-screen` 代表一个浏览器视口，相当于生产页面的 `<body>`：页面背景、正文字体和文字颜色写在它的类上，视觉依据里写给 `html`、`body` 的样式由脚本自动应用上去
- 页面画面画出完整页面，包括应用外壳（侧栏、顶栏）和内容区，高度由内容决定；需要撑满一屏时加 `min-h-(--vw-min-h)`。弹窗画面的 `.vw-screen` 加 `min-h-(--vw-min-h)`，里面画出弹窗本身和视觉依据规定的遮罩，弹窗下层的页面可以省略
- `proposal.md` 5.5.3「设计稿对照」指定了 `.pen` 画板时，先通过 `pencil` MCP 的 `execute`（`Get` 读取节点层级、文本内容、图标名与布局属性，配合 `Export` 或 `TakeScreenshot` 查看视觉效果）还原画板的完整布局结构、区块分组、卡片形态与文案
- 画面按 **1920px** 宽度绘制。`.vw-screen` 是容器查询的容器，不同视口的布局差异用容器查询变体表达：不带变体的类是 1280 及以下的基准布局，往上依次用 `@7xl:`（1280）、`@8xl:`（1440）、`@9xl:`（1920）叠加。查看器切换视口时浏览器窗口宽度不变，`md:`、`lg:`、`xl:` 这类视口变体不生效，禁止使用
- 画面只画这个状态下应该看到的样子，不写脚本逻辑。同一个元素在不同画面中可以重复出现，`data-anno` 相同时得到相同的数字编号

### 填充标注

- 「界面元素」章的每一行，至少在一个画面里出现带同名 `data-anno` 的元素
- 同一画面里出现多个同类元素时，只在最有代表性的那个上加 `data-anno`，避免数字过密
- 每个画面至少有一个标注

### 高保真写法

- **控件形态与样式**：按「确定流程」选定的风格规范编写控件 DOM 结构和类名，同一种控件在所有画面中的类名完全一致
- **语义元素**：用生产代码会用的元素 —— 按钮用 `button`，输入框用 `input` 和关联的 `label`，表格用 `table`，弹窗用 `role="dialog"`。禁用状态加 `disabled`，出错状态加 `aria-invalid="true"`，样式按风格规范对这些属性的表现来写
- **状态表现**：禁用、出错、选中、加载中、空状态、悬停提示、Toast 都按风格规范规定的表现画出来。只在鼠标悬停时出现的内容（提示气泡、悬停菜单）在展示该状态的画面中直接画成展开的样子
- **图标**：用 `<iconify-icon icon="图标集:图标名">`。风格规范指定了图标风格时选对应风格的图标集，项目已有图标库时用 Iconify 中同名的图标集（如 `lucide`、`tabler`、`mdi`）。同一个原型只用一个图标集
- **图片**：缩略图、头像、封面用真实图片，网络地址可以用 `https://picsum.photos/seed/{任意英文词}/{宽}/{高}`，同一个 seed 始终返回同一张图。加载失败、文件丢失这类状态按风格规范画出对应的占位样式
- **示例数据**：用贴近真实的业务内容，数量符合典型使用场景（列表画到一屏有内容），并覆盖边界情况 —— 超长名称、失效项、最后一项
- **响应式**：按「画面」节的容器查询规则书写，从小到大叠加

## 4. 构建与检查

### 4.1 两阶段调用

`$SCRIPTS` 与依赖安装见 SKILL.md 步骤 1.3「准备脚本运行环境」。

```bash
node "$SCRIPTS/check-view-format.mjs" <实现单元目录>                                 # 阶段一：校验 spec.md
node "$SCRIPTS/build-view-prototype.mjs" <实现单元目录> [--style <样式表路径或远程URL>]   # 阶段二：校验并构建 prototype.html
```

两个阶段的运行时机与校验范围：

| 阶段脚本 | 何时运行 | 校验内容 | 写入 |
|:---|:---|:---|:---|
| `check-view-format.mjs` | 本指南「设计步骤」中写完或修改 `spec.md` 后、画原型前，SKILL.md 步骤 5 每轮修订后 | 章节与表头、组件与标注、事件引用、状态取值与画面、`CAP-x/BR-xx` 是否存在于 `proposal.md` | 不读不写 `prototype.html` |
| `build-view-prototype.mjs` | 本指南「设计步骤」中画完或修改原型后，SKILL.md 步骤 6 子代理修改画面后 | 上述全部，加上视觉依据可编译性、画面与标注双向对齐、无行内 `style` 与视口断点变体 | 写入 `prototype.html` 的生成区域 |

`spec.md` 是增量规范时，两个脚本都先与主规范合并再检查；`build-view-prototype.mjs` 只要求原型包含本次的画面，详见 `$SCHEMA_DIR/references/unit-spec/delta.md`「7. 增量原型」节。

### 4.2 错误输出与处理

脚本输出 JSON，`mode` 字段标明本次模式。`ok: false` 时退出码为 1，不写入文件，`errors` 中每条包含 `code`、`where`、`message`、`fix`，按 `fix` 修改后重新运行。重复运行脚本的输出完全一致，修改 `spec.md`、画面或样式表后直接重新运行即可。

规则是否完整、正确由 SKILL.md 步骤 3 自检和步骤 4 子代理审核负责，画面是否达到高保真标准由步骤 6 原型审核子代理（`agents/prototype-reviewer.md`）负责。

### 4.3 查看器

默认模式生成的查看器有三个标签页：「原型」「规范文档」（`spec.md`）「业务方案」（同变更目录的 `proposal.md`，缺失时不显示）。任意位置的 `CAP-x/BR-xx` 悬停显示规则原文，点击跳到「业务方案」中该条规则并高亮，右下角「返回」按钮回到跳转前的标签页与位置。文档中的表格过宽时在卡片内横向滚动。规则锚点按 `proposal.md` 第四章「### CAP-x」小节下以「- BR-xx：」开头的列表项生成，保持这个写法即可跳转。

### 4.4 标注与画面双向对齐

构建脚本报告 `SCENE_WITHOUT_ANNO` 或 `ANNO_MISSING_IN_*` 时，`spec.md`「界面元素」章与 `prototype.html` 保持双向同步：

- 画面已画出「界面元素」章定义的元素但漏了标注时，用 `edit` 工具（带完整开始标签与内部 2–3 行上下文以确保唯一匹配）在对应 DOM 元素上补齐 `data-anno`
- 某个状态画面独有的带规则元素（空状态容器、加载骨架屏、错误提示横幅）尚未收录时，先在「界面元素」章补齐该行，再在画面对应元素上加 `data-anno`。标注值只取「界面元素」章已定义的 ID，一个元素的标注不贴到无关元素上

## 5. 设计步骤

### 5.1 新建页面规范

1. 解析 `proposal.md`，提取全部 `view` 单元
2. 按 SKILL.md 步骤 2.3「问题澄清」处理疑问
3. 逐个单元写 `spec.md` 并绘制 `prototype.html`：
   1. `proposal.md` 5.5.3「设计稿对照」关联了 `.pen` 画板时，先按本指南「画面」节的方法通过 `pencil` MCP 读取画板，提取导航结构、区块分组、字段行列排布、控件形态与文案，作为「组件结构与分工」「界面元素」及 `prototype.html` 的共同基准。先写「阅读指引」「页面数据需求」「状态模型」「组件结构与分工」四章，确定状态画面清单与组件树；再写「界面元素」「操作与时序」两章
   2. 按「构建与检查」章运行 `check-view-format.mjs`，按输出的 `fix` 修改，直到 `ok: true`
   3. 按「视觉依据规范」节确定视觉依据并读完风格规范。从 `$SCHEMA_DIR/references/unit-spec/view/prototype.html` 复制一份为 `prototype.html`，按 `spec.md`「状态画面」表为每个状态画一个高保真画面，并按「界面元素」章为画面元素同步添加 `data-anno` 标注（每个画面至少包含一个标注）。画面布局优先以 `proposal.md` 5.5.3 关联的 `.pen` 画板为准；无画板时调用 `ux-architect` 得到 ASCII 草稿，不可用时参考 `references/design-principles.md`
   4. 绘制中发现 `spec.md` 漏写的元素、状态或事件时，直接补进 `spec.md` 对应章节
   5. 运行 `build-view-prototype.mjs`，按输出的 `fix` 及「标注与画面双向对齐」节修改，直到 `ok: true`。脚本同时把同变更目录的 `proposal.md` 渲染为原型查看器的「业务方案」标签页，点击任意 `CAP-x/BR-xx` 会跳到该条规则
   6. 继续 SKILL.md 步骤 3～6 完成自检、规范审核与原型审核

### 5.2 修改已有页面规范

1. 阅读现有 `spec.md` 与 `prototype.html`，校验修改要求
2. 出现以下任一情况时，属于旧格式规范，先询问用户是否转换为 6 章模板新格式，确认后按 5.3「旧格式迁移」处理；否则直接进入第 3 步：
   - 目录中没有 `prototype.html`
   - `spec.md` 不是按 6 章模板写的
   - 构建脚本报告 `PROTOTYPE_OLD_FORMAT`（灰度线框原型）
3. 判断是否涉及布局调整：
   - **涉及** → 先修改 `prototype.html` 的画面，展示并等待用户确认，再修改 `spec.md`（布局变更会影响「组件结构与分工」与「界面元素」章）
   - **不涉及** → 直接修改 `spec.md`，保持风格一致
4. 已有的事件编号与标注编号禁止重排，新增项接续现有最大编号——下游任务清单与测试用例按编号引用
5. 修改涉及「状态画面」表或「界面元素」章时，同步修改 `prototype.html` 的画面与标注。修改后运行 `build-view-prototype.mjs` 直到 `ok: true`，继续 SKILL.md 步骤 3～6

### 5.3 旧格式迁移

把旧格式页面规范转为 6 章模板新格式，原有规则、状态、文案、事件编号全部保留，产出内容一次性对齐新格式。具体迁移做法按构建脚本 `SPEC_OLD_FORMAT`（`spec.md`）与 `PROTOTYPE_OLD_FORMAT`（`prototype.html`）报错中的 `fix` 执行。

## 6. 自检清单

SKILL.md 步骤 3.2 逐项确认：

- `build-view-prototype.mjs` 返回 `ok: true`。章节与表头、事件与标注引用闭环、`BR` 编号已由脚本检查，本步骤不再人工核对
- 放置规则：`prototype.html` 中没有手写的规则或文案说明；`spec.md` 没有重复抄写 `proposal.md` 或服务规范的内容
- 状态覆盖：每个影响界面的状态组合（空、加载中、失败、禁用、边界位置）都有「状态画面」表中的画面或「界面元素」章的显示规则
- 事件与状态衔接：「用户操作」表的前置条件与「界面元素」章中触发元素的可用条件一致
- 生命周期：「页面生命周期与系统事件」节覆盖进入与离开页面、订阅与取消订阅、重新进入页面时的状态恢复
- 组件边界与设计稿对齐：组件状态归属与事件流完整；存在关联 `.pen` 画板时，「组件结构与分工」与「界面元素」章的区块划分、控件形态、按钮与提示文案与 `.pen` 画板一致
- 可画性：设计者只读「状态画面」表与「界面元素」章就能画出每个画面（每个画面显示哪些元素、元素处于何种状态、示例文案），由作者对照已画出的 `prototype.html` 判定；画面高保真由 SKILL.md 步骤 6 原型审核子代理验证

## 7. 完整示例

以下片段节选自一个编辑页，展示「界面元素」章与「用户操作」表如何配合，以及原型中如何标注。

**`spec.md` 第 5 章「界面元素」**

```markdown
| 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|
| `EditorHeader.export` | 「导出视频」按钮 | `project.status`、`slots` | ① `RENDERING` → 隐藏，改为显示进度文字<br>② 没有卡槽 → 禁用，悬停提示「请先添加卡槽」<br>③ 其他 → 可以点击 | E-HDR-02 | CAP-2/BR-02 |
| `ClipItem.delete` | 片段「删除」按钮 | `projectStatus` | `projectStatus = RENDERING` 时禁用 | E-CI-03 | CAP-2/BR-01 |
```

**`spec.md` 第 6 章 6.1「用户操作」**

```markdown
| 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|
| E-HDR-02 | 打开导出设置 | `slots` 非空且 `project.status != RENDERING` | — | `isExportSettingsOpen` 设为 `true` | — |
| E-CI-03 | 删除片段 | `projectStatus != RENDERING` | 删除指定卡槽片段（`SVC-003`） | 从该卡槽中移除该片段并重算总时长 | 弹出删除失败 Toast 提示 |
```

**`prototype.html`**（样式表为 `design-style-generator` 生成的 `tailwind-theme.css`，控件结构遵循风格规范 `style-spec.md`）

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
