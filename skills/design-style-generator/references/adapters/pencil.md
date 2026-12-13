# pencil 转换规则

把 `DESIGN.md`、单元 README 和 `build/pencil-variables.json` 转成 `design-styles/<slug>/pencil/ui-guidelines.pen`：主题变量、组件库（带状态变体）、页面框架图、示例屏幕。每个风格一个 `.pen` 文件，放在自己风格目录的 `pencil/` 下。

**节点名就是单元的英文名**（DESIGN.md 清单表的「英文名」列）：组件卡槽、页面框架图分别命名为 `<英文名>`，屏幕命名为 `Screens/<英文名>`。`--sync` 和下游的 `pmcoder-design-proto` 按这个名字把画布节点对应到 `components/<英文名>/README.md` 等单元文件，改名会让对应关系断掉。

## 1. 写入前的安全检查（MUST）

**实测过的坑：** `execute` 的 `filePath` 指向一个不存在的文件时，pencil 不会报错，也不会新建文件，而是**直接写进当前在编辑器里打开的那个文件**。不做检查就可能改坏用户的其他设计稿。

每次开始写入前（多个风格时，每换一个风格的 `ui-guidelines.pen` 都要从第 1 步重新做一遍）：

1. 风格还没有 `.pen` 文件时，自己建：`mkdir -p design-styles/<slug>/pencil`，把 `<skill-dir>/asserts/untitled.pen`（空白模板）复制为 `design-styles/<slug>/pencil/ui-guidelines.pen`，再用 `open "<目标文件绝对路径>"` 打开，不需要用户操作。模板里带一个空的顶层 `Frame`，全部内容画完后删除它。修改已有风格时，直接 `open` 该文件。
2. 调用 `get_app_state`，对照 "Currently active canvas editor" 的路径和目标路径：
   - 完全一致：继续。
   - 目标文件已存在、但不是当前打开的文件（比如当前开着别的设计稿）：**直接用系统命令打开它，不用等用户操作**。macOS 用 `open "<目标文件绝对路径>"`（路径带中文或空格要加引号），等 2～3 秒后再调一次 `get_app_state`，确认 "Currently active canvas editor" 已切到目标路径、顶层节点是这个风格自己的（`Overview`、`Components`、`Screens/…` 等）。切换后仍不一致才停下问用户。**不要**靠给 `execute` 传 `filePath` 来"切换"文件：它不会切换，只会读写当前打开的那个。文件还不存在时先按第 1 步从模板复制出来，再 `open`。
   - 在 `~/.pencil/documents/` 下：文件还没保存。停下来，请用户保存到目标目录。
   - 目录正确、文件名不对（pencil 另存时默认叫 `untitled.pen`）：直接写入这个文件，后续调用的 `filePath` 都用它的实际路径，并在最后的报告里提醒用户在 pencil 里改名为 `ui-guidelines.pen`。不要自己用命令改名，文件正在 pencil 里打开。
   - 其他情况：停下来。
3. 用一次只读的 `execute` 查看文件内容：`Print(JSON.stringify(GetVariables()))` 加上顶层节点列表。修改风格时，应当是这个风格自己的变量和节点。顶层节点列表直接看 `get_app_state` 返回的 "Top-level nodes" 即可；在 `execute` 里读节点必须传 visitor（如 `Get(n => n.name)`）或指定节点 id，`Get(document, {depth: 1})` 会报错并整体回滚。
4. 任何一步不符合，停下来告诉用户，不要写入。
5. 之后每次调用 `execute` 都显式传入同一个 `filePath`。用户中途切换过文件时，重新执行第 2 步。

## 2. 先读 pencil 自己的说明

用 `read_skill` 读取 `SKILL.md`（不传参数）、`execute.md`、`pen-schema.md`、`guide/components.md`，以及和本次界面类型对应的指南（`guide/web-app.md`、`guide/landing-page.md`、`guide/mobile-app.md`、`guide/slides.md`、`guide/table.md`）。pencil 的排版规则（没有百分比尺寸、没有自动换行、文字必须设置 `fill`、`textGrowth` 规则等）以它的说明为准。

参数名是 `path`，例如 `read_skill({path: "execute.md"})`。

`execute` 的作用域规则（实测）：每次调用都是独立作用域，**只有节点 id 这类值会保留**，函数（`tx`、`mk` 之类的辅助函数）不会保留。每次调用开头要重新定义用到的辅助函数；跨调用要用的 id 用不带 `const`/`let` 的赋值保存（如 `CP=Insert(...)`），返回结果里标了 `(= variable)` 的才是全局变量，其余 id 在后续调用里要写成带引号的字符串。样式对象里的简写键（如 `f`）要在传给 `Insert` 之前转成真实属性名，否则报 `unexpected property`。写成 `name` 等其他参数名时不会报错，而是一律返回 `SKILL.md`，容易误以为文件内容相同。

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

1. **Overview**：由 tokens 生成，不手画。每次运行 `build.mjs` 后，读取 `build/pencil-overview.js` 的全部内容，原样作为 `execute` 的 `input` 执行：它按 semantic 分组画出全部 token 的样张（色块、字号阶梯、字重、字体、圆角、描边、阴影、尺寸条，每个都标注名称、取值和 `$description`），并整体替换名为 `Overview` 的顶层画板，执行完自动截图。所以 Overview 里不要手画内容，改了 tokens 就重跑脚本再执行一次。脚本超过单次 `execute` 的输入上限时，报错后告诉用户，不要手画替代。
2. **Components**：组件库采用**统一卡槽的样本网格（Specimen Grid）**，细则见第 5 节。顶层 frame 宽 1728、`fill: "$color-bg"`、纵向 `gap: 20`、`padding: 32`；从上到下依次是「标题区」和 6 个分类（`01 表单与输入` / `02 数据展示` / `03 导航` / `04 反馈` / `05 浮层` / `06 其他`）。每个组件占一个**卡槽**，卡槽只约束格子，不约束组件自身的样式。范围 = DESIGN.md「组件清单」里的全部组件，样子按各自的 `components/<英文名>/README.md`。
3. **Frameworks**：DESIGN.md「框架清单」里的每种框架画一张**页面框架图**，宽度按下面的宽度表，画法见本节「页面框架图的画法」。它画的是骨架本身；具体内容、数据、条目文字只出现在 Screens 里。
4. **Screens**：示例屏幕，宽度按下面的宽度表，用示例内容填充。框架清单「屏幕」列里登记的每个屏幕各一张：SKILL.md 第 3 步已经把最核心那种框架的屏幕做成真实高保真屏幕，第 5 步补齐其余屏幕。`meta.modes` 里的每种模式各一张（如深色用 `theme: {mode: "dark"}`）；只有一种模式时只做一张。衍生的代表页 frame 放在它右侧，命名为 `Screens/<方向名>`。
5. **Icons**：`assets/icons/` 里的全部图标各画一个，宽 1728、`fill: "$color-bg"`、纵向 `gap: 20`、`padding: 32`。pencil 的 frame 不会自动换行，图标按固定列数分成多个横向 row frame，每个格子是纵向 frame，内含一个 `icon` 节点和两行文字（文件名、lucide 图标名）。`icon` 节点设 `library: "lucide"`、`icon` 取该图标在组件里使用的 lucide 图标名（与文件名不一定相同，如 `back.svg` 对应 `arrow-left`）、`fill` 引用颜色变量，`width` / `height` 直接写 `size-icon` 的数值（`icon` 节点的尺寸引用变量时图标不渲染）；节点名等于文件名（去掉 `.svg`）。图标一律用 `icon` 节点，禁止用 `path` 手画。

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

每种页面框架一张**宏观大区块架构图（Page Architecture / Wireframe Grid）**：按 `frameworks/<英文名>/README.md` 的线框与分区职能画出各大功能分区（Zones）的位置与宽度比例，用规整、纯净的大色块容器表达空间划分与层级。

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

组件库是一张**样本网格**：一个组件一个卡槽，所有卡槽结构相同、只有舞台高度分档。卡槽只约束格子，不约束组件自身样式，所以任何风格的组件都能放进同一套格子。下面的数值都是网格的固定基准，不随风格变化；颜色、字体、圆角、间距一律引用变量。

### 5.1 Components 顶层结构

```
Components（1728 宽，$color-bg，纵向，gap 20，padding 32）
├── 标题区
├── 分类 01 表单与输入
│   ├── 分类头
│   ├── 行 S / M / L / XL（若干行，行与行 gap 20）
│   │   └── 卡槽（1～3 个，横向 gap 20）
│   │       ├── 卡头
│   │       └── 预览舞台
├── 分类 02 … 分类 06
```

- **标题区**（纵向，`gap: 6`，`padding: [0,0,4,0]`）：眉标（`COMPONENTS — SPECIMEN GRID`，`$font-mono` 10、`letterSpacing: 1.8`、`$color-text-muted`）、主标题（24 / 500、`$color-text`，一句话点明「统一卡槽」）、说明（13、`$color-text-muted`、`lineHeight: 1.7`，写清卡头、舞台各放什么）。
- **分类**（纵向，`gap: 20`，`padding: [12,0,0,0]`）：先放**分类头**，再放若干**行**。分类头横向 `gap: 12`、垂直居中：分类索引（`$font-mono` 11，如 `01`）、分类名（`$font-heading-cjk` 16 / 500）、分隔线（`height: 1`，宽度撑满，`$color-border`）、分类计数（`$font-mono` 10，如 `11 个组件`）。
- 分类不再套外层大展板：分类之间靠分类头和纵向间距分隔，卡槽直接坐在 `$color-bg` 上。

### 5.2 行与卡槽

行的高度由舞台高度档决定，同一行里的卡槽等高；一行放几个卡槽按组件宽度定。

| 行档 | 舞台高度 | 行高（= 36 + 舞台） | 放什么 |
|---|---|---|---|
| S | 132 | 168 | 单行就能摆下的控件：输入框、选择器、开关、徽标、标签、分页 |
| M | 240 | 276 | 有两三行内容的组件：表格、图表、卡片、提示条、菜单、气泡 |
| L | 320 | 356 | 状态矩阵较多的组件：按钮（变体 × 状态） |
| XL | 400 | 436 | 带展开层的组件：日期选择器、命令面板、侧栏 |

- 舞台内容放不下 XL 时，才允许把舞台高度加到 560 以内（如抽屉集合、整页侧边栏）；仍超出就拆成两个卡槽，**不要把行撑到 600 以上**。
- 卡槽宽度：独占一行 `1664`；两个并排各 `822`；三个并排各 `(1664 − 40) / 3`（取整，余数给最后一个）。单行最多 3 个卡槽。同一行的卡槽按「宽度需求相近」组合，别把窄组件和宽组件硬凑一行。
- **卡槽**：`clip: true`、`fill: "$color-surface"`、`cornerRadius: "$radius-lg"`、`stroke: "$color-border"` 1、纵向，由两段组成：
  1. **卡头**（`padding: [10,14]`，两端对齐，垂直居中）：左边「标识」（`gap: 8`）放**全局连续序号**（`$font-mono` 10，`01` 起，跨分类连续）和**组件英文名**（`$font-heading` 13 / 500，与 DESIGN.md 组件清单的「英文名」一致，也是卡槽的节点名）；右边**变体数**（`$font-mono` 10，`$color-text-muted`，如 `5 态`、`3 种`，按 README 的「变体」「状态」数）。
  2. **预览舞台**（`fill: "$color-surface-alt"`，`padding: 18`，`gap: 16`，内容居中，宽高撑满，`clip: true`）：只放这个组件的**可复用组件**（`reusable: true`，见 5.4 节）。这样纯白的卡片类组件在舞台上轮廓清晰，也不会和卡槽底色混在一起。
- 卡头是中性的，不带这个风格的任何标志性元素（不用强调色、不加装饰）；风格的个性只出现在舞台里的组件上。

### 5.3 舞台内部怎么摆

- **一个卡槽只放一个组件**，但可以放它的全部变体和状态：
  - 多状态控件（按钮、输入框、选择器）：横向排开各状态，顺序固定为 默认、悬停、按下、禁用、聚焦、出错/加载中；变体多于一行放不下时，按变体分行，每行行首放变体名（`$font-mono` 10、`$color-text-muted`）。
  - 小元素（徽标、头像、标签、开关）：一个紧凑的横向流动容器，不要一个小元素占一行。
  - 浮层（菜单、气泡、弹窗、抽屉）：在舞台里直接摆出展开态，周围留足空白；不要让它盖住别的组件。
  - 高于 200 的纵向组件（侧栏、图标轨）：同一卡槽内**横向并排**，不要纵向堆叠；同一变体不重复摆多份。
- 舞台里出现多组内容时，每组上方放一行简短的变体说明（`$font-mono` 10、`$color-text-muted`）；不要把 `状态胶囊：` 之类的前缀文字和组件放在同一行。
- 页面级的多窗格容器（对象列表窗格、工作台主窗格）放进 `06 其他`，只摆结构或空态，不灌业务数据；带业务内容的屏幕只属于 `Screens`。
- 组件顺序与 DESIGN.md「组件清单」一致，序号也按这个顺序编。

### 5.4 组件本身

- 每个状态做成独立的可复用组件（`reusable: true`），用中文名按 `组件/变体/状态` 三层命名：`按钮/主要/默认`、`按钮/主要/悬停`、`按钮/主要/按下`、`按钮/主要/禁用`、`按钮/主要/聚焦`、`按钮/主要/加载中`、`输入框/默认/出错`……组件直接画在本组件卡槽的预览舞台里。
- 状态的表现方式严格按组件 README「状态」和 DESIGN.md「交互惯例」的「状态表现」（例如规范写"按下位移并去掉投影"，Pressed 状态就是 y 偏移 + `effect: []`，而不是换个颜色）。
- 所有颜色、圆角、间距、描边、字体、字号、字重都引用变量。需要的值 tokens 里没有时，先加进 `tokens.json` 并重跑脚本，再使用。
- Screens 里的控件一律用组件实例（`type: "ref"`），通过 `descendants` 改文字和图标，不要重新画。组件和屏幕里的图标一律用 `icon` 节点（`library: "lucide"`），不用 `path`。Frameworks 的页面框架图不用组件实例，按「页面框架图的画法」用色块画。
- 新增组件时：先选行档和卡槽宽度，复制一个相邻卡槽，改卡头索引与名称；复制出来的舞台里是指向原组件的 `ref` 实例（复制可复用组件得到的是实例），全部删掉，再在舞台里画新组件的各状态。最后把后面卡槽的序号顺延、分类计数加一。

## 6. 交互的表达

pencil 没有原型或交互属性（已核对 schema），所以交互惯例这样表达：

- **状态**：组件状态变体（见上）。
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
- **组件库样本网格自检**：
  - 每个卡槽都有卡头、预览舞台两段，且结构、内边距、字号与第 5.2 节一致；卡槽里没有除这两段以外的子节点；
  - 序号从 `01` 起全局连续、无重复无跳号，分类计数等于该分类的卡槽数；
  - 每行卡槽等高，行高只取 168 / 276 / 356 / 436（特大舞台除外）；卡槽宽度只取 1664 / 822 / 三等分；
  - 舞台底色是 `$color-surface-alt`、卡槽底色是 `$color-surface`，白色卡片类组件的轮廓在舞台上清晰；
  - 舞台里只有可复用组件（`reusable: true`）和变体说明文字，没有 `ref` 实例；没有因个别超高组件造成的大片留白，也没有同一变体的无意义重复；
  - 卡头里没有这个风格的强调色或装饰；
  - `Components` 顶层高宽比在 1:1 到 2.2:1 之间，严禁超过 2.5:1。
- 组件都是 `reusable: true`，且全部位于 `Components` 各卡槽的预览舞台里；Screens 里的控件都是指向它们的 `ref` 实例；Frameworks 的页面框架图里没有具体业务内容，也没有 `ref` 实例。
- **页面框架图必须为宏观大区块架构图**：逐张看框架图，确认其为宏观功能大区块（Zone Containers），**严禁出现模拟正文文字条、小圆点图标、逐行数据条或单个卡片内部字段**；确认内容块内部带有纯粹的结构语义标签（`[ 区域职能 ]`），且**严禁在内容块标签中出现像素单位（px）**；确认无布局塌陷或重叠。
- 节点名：每个卡槽、页面框架图的名字等于清单表里的英文名，屏幕是 `Screens/<英文名>`；DESIGN.md 里登记的每个单元和屏幕在画布上都找得到，画布上也没有清单外的卡槽和屏幕。
- `Icons` 里的图标与 `assets/icons/README.md` 的文件清单一一对应，节点名等于文件名，全部是 `icon` 节点；画布上任何位置都没有用 `path` 画的图标。
- 逐个示例屏幕，对着它所属框架的页面框架图核一遍大分区数量、左右顺序和宽度关系（屏幕属于哪个框架由框架清单「屏幕」列决定，`build.mjs` 已检查每个框架至少登记一个屏幕）。
- Overview 是执行 `build/pencil-overview.js` 画出来的，tokens 改过之后重新执行过一次。
- 深色屏幕截图检查（有深色模式时）：文字清晰、没有漏改成浅色的区域。
- 灰度区分度测试：看截图时忽略颜色，只凭骨架、组件形态、层级判断是否认得出这个风格。
- 完成后去掉所有 `placeholder: true`，并删除模板遗留的空 `Frame`。

### 实测经验

- **布局检查要放在新的 `execute` 调用里。** 在刚插入节点的同一次调用里跑 `c.problems`，会把几乎所有节点报成 `fully clipped`（布局还没刷新）。插入完成后另起一次调用再查，结果才可信。
- **统一卡槽网格里，同一行的卡槽按最高的那个定舞台高度。** 带展开层的高组件（侧边栏）和矮组件（标签页）同行，矮组件的舞台会留出大片空白。侧边栏优先和同样需要高舞台的组件同行；DESIGN.md 清单顺序决定序号，但不要求同类矮组件必须相邻成行，同一分类内可调整行的组合。
- **`Components` 高宽比。** 23 个组件按 1728 宽的网格排下来约 2.4:1，达不到 1:1 到 2.2:1 的目标，硬上限 2.5:1 可以满足。组件数超过 20 个时，把矮组件（多行输入与下拉、面包屑与分页）合并成同一行来压高度，不要靠删除状态。
- **虚线描边画不出来。** pencil 的 `stroke` 没有虚线样式，规范里的虚线占位框（空状态、空卡槽、空比例条）用 `color-border-strong` 的实线描边代替，并记入规范「已知取舍」。
- **框架图的标签颜色用 `color-text-muted`。** 本文旧写法里的 `color-text-subtle`、`color-border-subtle`、`color-accent-soft` 不是每个风格都有，先对照 `pencil-variables.json`，没有就用最接近的已有变量。
- **可复用组件直接嵌在 `Components` 卡槽的 flex 舞台里。** 这样的组件可以正常被 Screens 用 `ref` 引用，修改组件后实例同步更新，布局检查也不会报问题。
- 三等分卡槽时 1664 除不尽，最后一个卡槽会比父级多出不到 1px，布局检查会报 `partially clipped`，内容没有被裁切，可以忽略。
- 屏幕里的下拉、行内编辑、长标题这类需要换宽度的实例，用 `width: "fill_container"` 覆盖；比例条这类要按数据算宽度的部分，用 `Replace` 换成普通 frame 再插入按比例算好的片段。
- 字面数值扫描后常见 `gap: 2`、`padding: 2` 这类没有对应 token 的值，不要为凑 token 改成 `space-1`（会变宽 2px）；要么保留并记入「已知取舍」，要么先在 `tokens.json` 里新增 token。
