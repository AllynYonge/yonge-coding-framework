# pencil 转换规则

把 `style-spec.md` + `build/pencil-variables.json` 转成 `design-styles/<slug>/pencil/ui-guidelines.pen`：主题变量、组件库（带状态变体）、页面框架图、交互关键帧、示例屏幕。每个风格一个 `.pen` 文件，放在自己风格目录的 `pencil/` 下。

## 1. 写入前的安全检查（MUST）

**实测过的坑：** `execute` 的 `filePath` 指向一个不存在的文件时，pencil 不会报错，也不会新建文件，而是**直接写进当前在编辑器里打开的那个文件**。不做检查就可能改坏用户的其他设计稿。

每次开始写入前（多个风格时，每换一个风格的 `ui-guidelines.pen` 都要从第 1 步重新做一遍）：

1. 请用户在 pencil 里新建空白文件，另存为 `design-styles/<slug>/pencil/ui-guidelines.pen`，并保持它是当前打开的文件。`pencil/` 目录还不存在时，先用命令建好。修改已有风格时，请用户打开该文件。新建的文件保存之前，路径是 `~/.pencil/documents/<uuid>/pencil-new.pen`，必须等用户按 `⌘S` 保存到目标目录后才能继续。
2. 调用 `get_app_state`，对照 "Currently active canvas editor" 的路径和目标路径：
   - 完全一致：继续。
   - 目标文件已存在、但不是当前打开的文件（比如当前开着别的设计稿）：**直接用系统命令打开它，不用等用户操作**。macOS 用 `open "<目标文件绝对路径>"`（路径带中文或空格要加引号），等 2～3 秒后再调一次 `get_app_state`，确认 "Currently active canvas editor" 已切到目标路径、顶层节点是这个风格自己的（`Overview`、`Components`、`Screens/…` 等）。切换后仍不一致才停下问用户。**不要**靠给 `execute` 传 `filePath` 来"切换"文件：它不会切换，只会读写当前打开的那个。文件还不存在（新建风格）时不能用 `open`，仍按第 1 步请用户新建并保存。
   - 在 `~/.pencil/documents/` 下：文件还没保存。停下来，请用户保存到目标目录。
   - 目录正确、文件名不对（pencil 另存时默认叫 `untitled.pen`）：直接写入这个文件，后续调用的 `filePath` 都用它的实际路径，并在最后的报告里提醒用户在 pencil 里改名为 `ui-guidelines.pen`。不要自己用命令改名，文件正在 pencil 里打开。
   - 其他情况：停下来。
3. 用一次只读的 `execute` 查看文件内容：`Print(JSON.stringify(GetVariables()))` 加上顶层节点列表。修改风格时，应当是这个风格自己的变量和节点。顶层节点列表直接看 `get_app_state` 返回的 "Top-level nodes" 即可；在 `execute` 里读节点必须传 visitor（如 `Get(n => n.name)`）或指定节点 id，`Get(document, {depth: 1})` 会报错并整体回滚。
4. 任何一步不符合，停下来告诉用户，不要写入。
5. 之后每次调用 `execute` 都显式传入同一个 `filePath`。用户中途切换过文件时，重新执行第 2 步。

## 2. 先读 pencil 自己的说明

用 `read_skill` 读取 `SKILL.md`（不传参数）、`execute.md`、`pen-schema.md`、`guide/components.md`，以及和本次界面类型对应的指南（`guide/web-app.md`、`guide/landing-page.md`、`guide/mobile-app.md`、`guide/slides.md`、`guide/table.md`）。pencil 的排版规则（没有百分比尺寸、没有自动换行、文字必须设置 `fill`、`textGrowth` 规则等）以它的说明为准。

参数名是 `path`，例如 `read_skill({path: "execute.md"})`。写成 `name` 等其他参数名时不会报错，而是一律返回 `SKILL.md`，容易误以为文件内容相同。

**不要**调用 `get_style` 套用 pencil 自带的风格原型。

## 3. 写入变量

```js
SetVariables(<pencil-variables.json 的 variables 对象>)
```

- 变量名与 tokens 一一对应（`color-bg`、`radius-md`、`space-4`、`font-heading`……），引用时加 `$`：`fill: "$color-surface"`。
- 多模式的值会自动登记主题维度 `mode`。给屏幕 frame 设置 `theme: {mode: "dark"}` 即切换为深色。
- 阴影：把 `pencil-variables.json` 里 `shadows.<name>` 的 effect 数组整个赋给节点的 `effect` 属性，颜色已经引用变量，会随主题切换。空数组表示无阴影。
- 中文文字用 `font-*-cjk` 变量（如果生成了），西文和数字用 `font-*`。判断以整个文字节点为单位：只要内容里有一个中文字符，就不能用西文字体（尤其是等宽字体），否则中文会回退成系统字体，同一屏混着几种中文字形。数字加中文单位的内容（如 "482.1 万"、"发布 9 天"）要么整条用中文字体，要么拆成两个文字节点，数字用 `font-mono`，中文用 `font-*-cjk`。
- 文字的 `fill` 只用文字类颜色（`color-text*`、`color-accent`、状态色），不要用 `color-border*`。边框色只按图形标准（3:1）校验过，拿来写提示文字会低于正文 4.5:1 的要求。
- **`width` 和 `height` 不能引用变量。** schema 写的是可以，但实测写了 `height: "$size-topbar"` 后，pencil 不报错，而是直接丢掉这个属性，frame 退回 `fit_content` 并坍缩。`size-*` 这类 token 在 pencil 里只能写成数字，数值与 tokens 保持一致。能引用变量的数值属性是 `gap`、`padding`、`cornerRadius`、`strokeWidth`、`fontSize`、`lineHeight`；写完后可以用 `Get(id, {depth: 0})` 读回来，确认属性还在。
- **需要随父元素拉伸的色条、分隔条用 `frame`，不要用 `rectangle`。** 实测在横向排列的行里放 `rectangle` 并设置 `height: "fill_container"`，它的位置会偏下，被父元素裁掉一截；换成带 `fill` 的 `frame` 后正常。
- **衍生方向的变量**：pencil 的变量属于整个文件，不能只在某个 frame 里生效。衍生方向与草稿 tokens 不同的值，写成带方向前缀的新变量，例如方向 A 用 `a-bg`、`a-radius`。新 frame 只引用这些前缀变量，原有的 `color-*` 等变量不动，当前代表页不受影响。

  做候选设计风格时,先用 `Copy` 复制当前代表页 frame,再用一次遍历把变量引用整体换成前缀变量,最后只手动修改这个方向要改的组件形态和骨架。中改基本只需要换变量再改组件;大改时可以删掉要重做的区域,其他区域保留。替换变量的写法:
  ```js
  SetVariables({"a-bg":{type:"color",value:"#..."}, /* 这个方向的前缀变量 */});
  A=Copy("<代表页id>",document,{name:"Screens/<方向名>",x,y,placeholder:true});
  const M={"$color-bg":"$a-bg" /* 原变量 → 前缀变量 */};
  Get(A,n=>{const u={};
    for(const k of ["fill","stroke","cornerRadius","gap","padding","fontSize","lineHeight","strokeWidth"]) 
      if(typeof n[k]==="string"&&M[n[k]]) u[k]=M[n[k]];
    // 阴影 effect 里的颜色变量也要换
    if(n.effect) {
      const ef=n.effect.map(e=>{
        if(e.color&&typeof e.color==="string"&&M[e.color]) return {...e,color:M[e.color]};
        return e;
      });
      if(JSON.stringify(ef)!==JSON.stringify(n.effect)) u.effect=ef;
    }
    Object.keys(u).length&&Update(n.id,u);});
  ```

  用户选定方向后,按顺序做四件事:
  1. 把选定方向的值写回 `tokens.json`,重跑脚本。
  2. 重新写入变量。
  3. 把选定 frame 里的前缀引用换成正式变量名(用上面相同的遍历逻辑,映射方向相反)。
  4. 删除这个方向的前缀变量。

  没选中的 frame 如果要保留，它们的前缀变量也要保留，否则画面会失去颜色。

  用户选择把某个方向**另存为新风格**时,按顺序做:
  1. 新建风格目录,用这个方向的值写它的 `tokens.json`(`meta.slug` 换成新名字),重跑脚本。
  2. 按第 1 节新建并检查新风格的 `ui-guidelines.pen`,写入新风格的变量。
  3. 请用户在 pencil 里把原文件中这个方向的 frame 复制、粘贴到新文件。粘贴后重新做第 1 节第 2、3 步确认当前文件,再用上面替换变量的遍历写法(映射方向相反,包括 effect 中的颜色),把前缀变量引用换成正式变量名,frame 改名为 `Screens/<页面名>`。粘贴不成功时,在新文件里照着原 frame 的截图重画。
  4. 截图对比两边画面一致后,问用户是否删除原文件里这个方向的 frame 和它的前缀变量。

## 4. 画布布局

从上到下、从左到右排列，每个区域是一个顶层 frame：

1. **Overview**：风格名、一句话定位；色板（每个颜色角色一个色块，标注 token 名）、字体与字号阶梯样张、圆角/间距/描边/阴影样张。
2. **Components**：组件库采用**结构化卡片展厅（Card-based Showcase）**布局，固定基准宽度（1728px），采用清爽底色（`$color-bg`），外层留出规整内边距（`padding: 32`）与纵向间距（`gap: 24`）。
   - **独立分类大卡片**：按分类将组件封装为独立的圆角大展板。为确保纯白卡片类组件（`fill: "$color-surface"`）的轮廓边界与阴影清晰可辨，展板底色严禁使用纯白表面色，必须使用具备明度反差的底色（`fill: "$color-surface-alt"`，或以画布底色 `$color-bg` 搭配 `cornerRadius: "$radius-lg"`, `stroke: "$color-border"`, `padding: 24`，带分类标题栏）。分类包含规范五大类及按需新增的「其他」类：
     - `01 / 表单与输入`
     - `02 / 数据展示`
     - `03 / 导航`
     - `04 / 反馈`
     - `05 / 浮层`
     - `06 / 其他`（容纳标志性组件、多窗格容器、复合面板等无法严格归入前五类的特殊结构组件）
   - **子小节标题独立成行**：大分类卡片内部的各组组件（如指标卡片、状态胶囊、渠道标签、表格行、核心卡片）必须设置独立成行的小节标题，严禁省略小节标题，严禁使用行内前缀文本（如 `状态胶囊：` 与组件混排在同一行）。
   - **解耦原子控件与长条/高组件**：
     - **原子控件**（按钮、输入框、单选、复选、开关）：按状态矩阵整齐排布；
     - **纵向高组件**（高度 >200px 的侧边栏、图标轨全轨）：**必须在行内横向并排（Horizontal Array）陈列，严禁纵向单列重复堆叠**；
     - **多窗格容器与复合面板**（如对象列表窗格、工作台大窗格）：归入「06 / 其他」大卡片，以结构规范或无业务假数据的洁净状态展示，绝不与小控件杂乱混排；
     - 范围 = 「必做组件」全部 + 「标志性组件」全部 + 本次界面类型用到的「按需组件」；规范里列了但本次页面用不到的按需组件，至少做出默认形态。
3. **Cases**：高复用功能模块排版画板，固定基准宽度（1728px）。在独立顶层 frame 中展示由多个元组件构成的高复用通用功能模块排版（如标准表单排版、筛选与搜索栏排版、页面顶栏排版、数据表格与分页排版、指标卡组排版、弹窗内胆排版等），既展示组件之间如何配合使用，又作为跨页面复用的标准功能布局模板。内部控件全部使用 `Components` 的组件实例（`type: "ref"`），仅展示纯粹的视觉排版实例，严禁在画板内放置“场景用法与对齐规范”等文字说明卡片。
4. **Frameworks**：规范第 1 节「各页面框架」里的每种框架画一张**页面框架图**，宽度按下面的宽度表，画法见本节「页面框架图的画法」。它画的是骨架本身；具体内容、数据、条目文字只出现在 Cases、Flows 和 Screens 里。
5. **Flows**：交互关键帧，每个流程一行，2～4 个画面从左到右排列，画面之间放编号和箭头，下方放 `note` 节点写交互规则。
6. **Screens**：示例屏幕，宽度按下面的宽度表，用示例内容填充。**清单里的每种页面框架至少一个屏幕**：SKILL.md 第 3 步已经把最核心那种做出真实高保真屏幕，本步为其余每种框架各补一张，取该框架最主要的使用场景。`meta.modes` 里的每种模式各一张（如深色用 `theme: {mode: "dark"}`）；只有一种模式时只做一张。衍生的代表页 frame 放在它右侧，命名为 `Screens/<方向名>`。

### 各界面类型的 frame 宽度

pencil 没有百分比尺寸，每个 frame 都要给固定宽度，高度根据内容自适应。新建 Frameworks、Screens 和代表页的 frame 按下表取值，不要自己另定：

| 界面类型 | frame 宽度 |
|---|---|
| 桌面 / Web 应用（后台、工具） | 1728 |
| 落地页 / 营销页 | 1440 |
| 移动端 | 390 |
| 幻灯片 | 1920×1080 |
| 文档 | 1280 |

两种界面类型混在一张 frame 里时（如后台里嵌一个移动端预览），外层 frame 用外层类型的宽度。高度按内容自然撑开，不要为了对齐强行拉高。

### 页面框架图的画法

每种页面框架一张**宏观大区块架构图（Page Architecture / Wireframe Grid）**：按 `style-spec.md` 第 1 节「各页面框架」画出各大功能分区（Zones）的位置与宽度比例，用规整、纯净的大色块容器表达空间划分与层级。

它是**宏观版面架构本身，不绑任何具体示例屏幕，也严禁原子级微观模拟**：
- **大区块颗粒度原则（Zone-level Only，核心硬性约束）**：最小绘制单元必须是宏观功能大区块（Zone Containers），如「一级导航轨」、「筛选项与控制区」、「对象列表容器」、「核心内容工作区」、「侧边抽屉栏 (Drawer)」、「概览指标容器行」等。**严禁在区域内部绘制模拟正文细条、逐行数据表格线、小图标圆点或单个卡片内部字段！** 细碎内容与真实控件只属于 `Screens`，禁止出现在 `Frameworks` 中。
- **结构语义标签（Structural Zone Labels，MUST）**：每个大区块容器内部正中或左上角，必须使用微弱辅助文字（`fill: "$color-text-subtle"`，字号 12~13px）标明该区域的**纯粹结构职能**，格式统一为 `[ 区域职能 ]`（例如：`[ 一级导航轨 ]`、`[ 筛选项与控制区 ]`、`[ 核心工作区 ]`、`[ 侧边抽屉栏 ]`、`[ 连续对象列表容器 ]`、`[ 概览指标行 ]`）。
  - **严禁在内容块中出现像素单位（如 px）与生硬尺寸数字**：框架图表达的是宏观版面拓扑与空间职能关系，不是机械的尺寸工程标注图；写死 `px` 会误导为固定硬编码，破坏响应式抽象性并造成视觉杂乱。除了外层 frame 标题可注明整页基准分辨率（如 1728 × 900），内部所有内容块标签一律不得出现像素单位（`px`）。
  - **严禁写入具体业务数据或占位假字**（如“张三”、“示例内容”），仅允许抽象结构职能词汇。
- **色彩与层级**：框架图只用这个风格自己的颜色 token：
  - 页面外层底色：`color-bg`
  - 主要容器大面板：`color-surface` 配合 `color-border` 或 `color-border-subtle` 细描边
  - 次级控制区/底板：`color-surface-alt`
  - 重点标识/主操作区外壳：`color-accent` 或 `color-accent-soft`
- 架构图的大区块布局流（`layout`、`gap`、`padding`）必须严整对齐，外层 frame 必须设置正确的横向或纵向 layout，严禁使用 `layout: undefined` 导致子节点重叠塌陷。

## 5. 组件

- **分类与大卡片结构**：组件库内部必须采用**独立卡片化展厅（Section Cards）**排版。展板底色严禁使用纯白表面色（`$color-surface`），防止纯白卡片组件边界消失；必须使用具备明度反差的底色（`fill: "$color-surface-alt"`，或以画布底色 `$color-bg` 搭配细描边 `stroke: "$color-border"` 与圆角 `cornerRadius: "$radius-lg"`）。每个分类封装在一个独立大展板内，区名与编号统一：
  - `01 / 表单与输入`
  - `02 / 数据展示`
  - `03 / 导航`
  - `04 / 反馈`
  - `05 / 浮层`
  - `06 / 其他`（容纳标志性组件、多窗格容器、复合面板等特殊结构组件）
  组内组件顺序与规范一致。
- **子小节标题与纵向层级（核心硬性规范）**：
  - **小节标题独立成行（Sub-section Headers）**：大分类卡片内的每组同类组件，必须拥有独立成行的小节标题（字号 13~14px，加粗，辅以中英文对照，如 `指标卡片 (Metric Cards)`、`状态胶囊 (Status Capsules)`、`渠道筛选标签 (Channel Tags)`、`表格行形态 (Table Rows)`、`业务核心卡片 (Business Cards)`）。严禁缺少小节标题直接堆叠裸露组件。
  - **严禁行内前缀标签**：严禁出现类似 `状态胶囊：` 或 `渠道标签：` 这类行内前缀文字与组件实例混排在同一行。必须统一采用“上方独立小节标题行，下方为组件矩阵/流动行”的标准纵向层级。
- **排版矩阵与防失衡规则（关键）**：
  - **小控件表格化矩阵（Matrix Grid）**：按钮、输入框、选择器等具多状态控件，行首放置组件变体名，横向整齐对齐各状态列（默认、悬停、按下、禁用、聚焦、加载中）。
  - **小元素紧凑流动（Row Flow）**：徽标、标签、头像、开关等小尺寸组件，采用紧凑的横向流动容器包裹排列，禁止单个小徽标独占一整行。
  - **纵向高组件必须横向并排（消除天梯效应）**：高度超过 200px 的纵向组件（如图标轨全轨、侧边栏全轨），若有多种变体或状态，**必须横向并排（layout: "horizontal", gap: 16）排列在同一行**，严禁单列纵向重复堆叠！同一变体严禁重复生成多份相同的固定实例。
  - **浮层组件独立展示**：下拉菜单展开态、气泡、弹窗等浮层类组件，在「05 / 浮层」卡片内留出明确容器空间独立展示，严禁与常规表单输入框紧贴甚至遮挡下方组件。
  - **多窗格容器解耦**：像“对象列表窗格”、“工作台主窗格”这类页面级结构，属于「06 / 其他」，必须单独陈列，且仅展示结构规范或无假数据的空态容器，不灌入具体业务数据；真正带业务内容的屏幕实例只属于 `Screens`。
- 每个状态做成独立的可复用组件，用中文名按 `组件/变体/状态` 三层命名：`按钮/主要/默认`、`按钮/主要/悬停`、`按钮/主要/按下`、`按钮/主要/禁用`、`按钮/主要/聚焦`、`按钮/主要/加载中`、`输入框/默认/出错`……
- 状态的表现方式严格按规范第 3 节「状态表现」（例如规范写"按下位移并去掉投影"，Pressed 状态就是 y 偏移 + `effect: []`，而不是换个颜色）。
- 所有颜色、圆角、间距、描边、字体、字号、字重都引用变量。需要的值 tokens 里没有时，先加进 `tokens.json` 并重跑脚本，再使用。
- Cases、Flows 和 Screens 里的控件一律用组件实例（`type: "ref"`），通过 `descendants` 改文字和图标，不要重新画。Frameworks 的页面框架图不用组件实例，按「页面框架图的画法」用色块画。
- **Cases（高复用功能模块排版）画法**：根据当前界面类型与实际页面需要，提炼跨页面高频复用的通用功能模块（如完整表单、筛选栏、页面顶栏、数据列表、弹窗内胆、空状态模块等），每个功能模块作为一个独立的 Case 卡片展示：
  - **单一功能职责与跨页面可复用**：每个 Case 只展示一个独立、完整的高复用功能模块排版（例如筛选栏单独一个 Case，完整表单含底部操作栏单独一个 Case），确保其他页面有相同功能时可直接复用该布局排版；**严禁**将页面顶栏、指标卡、表格、独立浮层或轻提示 Toast 等多个不同功能区域混拼在同一个 Case 容器内；
  - **纯视觉实例展示**：每个 Case 仅包含小节标题与功能模块自身的视觉实例（填入真实可信的业务内容），**严禁**在旁边或下方绘制“场景用法与对齐规范”、“涉及组件”、“间距要点”等文字说明卡片。

## 6. 交互的表达

pencil 没有原型或交互属性（已核对 schema），所以交互惯例这样表达：

- **状态**：组件状态变体（见上）。
- **流程**：Flows 区的交互关键帧。按界面类型选 2～4 个：删除确认、表单出错与恢复、筛选或搜索、空状态与加载、从列表进入详情（后台/工具）；首屏到行动按钮、表单提交（落地页）；主要任务流程、返回与手势（移动端）。每个流程的步骤与规范第 3 节「关键流程」一致。
- **规则说明**：用 `note` 节点写动效时长、缓动、触发条件等画面表达不了的规则，引用 token 名。

规范中的规则在 pencil 里画不出来时（如复杂网格、折线图），在对应位置放一个 `note` 说明，并写进规范「已知取舍」，不要悄悄省略。

## 7. 自检清单

- 每完成一个区域就调用 `TakeScreenshot` 检查，并用 `Get(id, (n, c) => c.problems && ...)` 查找被裁切的节点。截图的注意事项：
  - 截图单独调用一次 `execute`，不要和插入节点放在同一次调用里，否则得到空白图。
  - 对有底色（`fill`）的顶层 frame 截图；没有底色的分组截出来是空白。
  - 带 `placeholder: true` 的 frame 截出来会整体变淡。截图前先去掉这个标记，还要继续修改时再加回去。
  - `TakeScreenshot` 返回的图会缩到四五百像素宽，只能看出布局有没有塌陷，看不出字体回退、对比度和疏密问题。检查代表页和 Screens 的外观时，改用 `Export([id], "png", <临时目录>, {scale: 1})` 按原尺寸导出，再切成两三块查看；灰度区分度测试也用这张原尺寸图转灰度。看完删除临时文件。
- **写死数值扫描**：颜色，以及 `gap`、`padding`、`cornerRadius`、`strokeWidth`、`fontSize` 都要扫描。下面的检查应当没有输出（图片填充、值为 0 的数值除外）：
  ```js
  const hex=x=>typeof x==="string"&&x.startsWith("#") || (x&&typeof x==="object"&&typeof x.color==="string"&&x.color.startsWith("#"));
  const KEYS=["gap","padding","cornerRadius","strokeWidth","fontSize"];
  const nums=v=>typeof v==="number"?[v]:Array.isArray(v)?v.filter(x=>typeof x==="number"):v&&typeof v==="object"?Object.values(v).filter(x=>typeof x==="number"):[];
  Get(n => {
    const f=[].concat(n.fill??[], n.stroke?.fill??n.stroke??[]);
    const bad=KEYS.filter(k=>nums(n[k]).some(x=>x!==0));
    (f.some(hex)||bad.length) && Print(n.id, n.name, f.some(hex)?"color":"", bad.join("/"));
  })
  ```
  扫出写死数字时，用下面的脚本把能对上 token 的值换掉。把 `pencil-variables.json` 的 `variables` 对象粘贴给 `V`，先用 `DRY=true` 看结果，再改成 `false` 写入。只换所有模式取同一个值的 token；对不上的值按"属性:数值"列出，逐个判断：改成最接近的 token，或者先把新 token 加进 `tokens.json` 并重跑脚本。确实需要保留的特例（如给投影留出的内边距）写进规范「已知取舍」。
  ```js
  const DRY=true, V=/* pencil-variables.json 的 variables */{};
  const map=p=>Object.fromEntries(Object.entries(V).filter(([k,v])=>k.startsWith(p)&&typeof v.value==="number").map(([k,v])=>[v.value,"$"+k]));
  const M={gap:map("space-"),padding:map("space-"),cornerRadius:map("radius-"),strokeWidth:map("border-width-"),fontSize:map("font-size-")};
  const left={}; let changed=0;
  Get(n=>{ const u={};
    for(const k in M){ const v=n[k]; if(v===undefined) continue; let dirty=false;
      const f=x=>{ if(typeof x!=="number"||x===0) return x; if(M[k][x]){dirty=true; return M[k][x];} left[k+":"+x]=(left[k+":"+x]||0)+1; return x; };
      const nv=typeof v==="number"?f(v):Array.isArray(v)?v.map(f):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).map(([a,b])=>[a,f(b)])):v;
      if(dirty) u[k]=nv; }
    if(Object.keys(u).length){ changed++; DRY||Update(n.id,u); } });
  Print((DRY?"可替换":"已替换")+"节点：",changed); Print("对不上 token 的值：",JSON.stringify(left));
  ```
- **组件库画板长宽比与整洁度自检**：
  - `Components` 顶层画板的高宽比通常应在 1:1 到 2.2:1 之间，**严禁超过 2.5:1**（一旦出现高宽比失衡，必须检查是否存在纵向高组件单列堆叠或大片空白区域，将其改为横向并列排版）；
  - 检查各分类卡片内是否有因为某个超高组件导致整行被拉高产生大片留白；
  - 检查是否存在同一组件变体的无意义重复实例化。
- **组件展厅对比度与小节标题自检**：
  - 检查展板底色是否与纯白卡片（`$color-surface`）具备清晰明度反差，严禁大展板使用 `$color-surface` 导致纯白卡片组件边界消失；
  - 检查分类卡片内所有组件分组是否均有独立的小节标题行，严禁出现无标题裸露组件组或 `状态胶囊：` 等行内前缀混排。
- 组件都是 `reusable: true`；Cases、Flows、Screens 里的控件都是 `ref` 实例；Frameworks 的页面框架图里没有具体业务内容，也没有 `ref` 实例。
- **页面框架图必须为宏观大区块架构图**：逐张看框架图，确认其为宏观功能大区块（Zone Containers），**严禁出现模拟正文文字条、小圆点图标、逐行数据条或单个卡片内部字段**；确认内容块内部带有纯粹的结构语义标签（`[ 区域职能 ]`），且**严禁在内容块标签中出现像素单位（px）**；确认无布局塌陷或重叠。
- 逐个示例屏幕，指出它属于哪一张页面框架图，并对着那张图核一遍大分区数量、左右顺序和宽度关系；找不出归属的屏幕要改掉。
- 逐个页面框架图，确认它至少有一个屏幕实例；没有屏幕的框架，要么补一张屏幕，要么从清单里去掉。
- 深色屏幕截图检查（有深色模式时）：文字清晰、没有漏改成浅色的区域。
- 灰度区分度测试：看截图时忽略颜色，只凭骨架、组件形态、层级判断是否认得出这个风格。
- 完成后去掉所有 `placeholder: true`。
