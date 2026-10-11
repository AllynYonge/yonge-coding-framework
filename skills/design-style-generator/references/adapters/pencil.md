# pencil 转换规则

把 `style-spec.md` + `build/pencil-variables.json` 转成 `design-styles/<slug>/pencil/<slug>.pen`：主题变量、组件库（带状态变体）、结构模板、交互关键帧、示例屏幕。每个风格一个 `.pen` 文件，放在自己风格目录的 `pencil/` 下。

## 1. 写入前的安全检查（MUST）

**实测过的坑：** `execute` 的 `filePath` 指向一个不存在的文件时，pencil 不会报错，也不会新建文件，而是**直接写进当前在编辑器里打开的那个文件**。不做检查就可能改坏用户的其他设计稿。

每次开始写入前（多个风格时，每换一个风格的 `.pen` 都要从第 1 步重新做一遍）：

1. 请用户在 pencil 里新建空白文件，另存为 `design-styles/<slug>/pencil/<slug>.pen`，并保持它是当前打开的文件。`pencil/` 目录还不存在时，先用命令建好。修改已有风格时，请用户打开该文件。新建的文件保存之前，路径是 `~/.pencil/documents/<uuid>/pencil-new.pen`，必须等用户按 `⌘S` 保存到目标目录后才能继续。
2. 调用 `get_app_state`，对照 "Currently active canvas editor" 的路径和目标路径：
   - 完全一致：继续。
   - 在 `~/.pencil/documents/` 下：文件还没保存。停下来，请用户保存到目标目录。
   - 目录正确、文件名不对（pencil 另存时默认叫 `untitled.pen`）：直接写入这个文件，后续调用的 `filePath` 都用它的实际路径，并在最后的报告里提醒用户在 pencil 里改名为 `<slug>.pen`。不要自己用命令改名，文件正在 pencil 里打开。
   - 其他情况：停下来。
3. 用一次只读的 `execute` 查看文件内容：`Print(JSON.stringify(GetVariables()))` 加上顶层节点列表。修改风格时，应当是这个风格自己的变量和节点。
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
  2. 按第 1 节新建并检查新风格的 `.pen`,写入新风格的变量。
  3. 请用户在 pencil 里把原文件中这个方向的 frame 复制、粘贴到新文件。粘贴后重新做第 1 节第 2、3 步确认当前文件,再用上面替换变量的遍历写法(映射方向相反,包括 effect 中的颜色),把前缀变量引用换成正式变量名,frame 改名为 `Screens/<页面名>`。粘贴不成功时,在新文件里照着原 frame 的截图重画。
  4. 截图对比两边画面一致后,问用户是否删除原文件里这个方向的 frame 和它的前缀变量。

## 4. 画布布局

从上到下、从左到右排列，每个区域是一个顶层 frame：

1. **Overview**：风格名、一句话定位；色板（每个颜色角色一个色块，标注 token 名）、字体与字号阶梯样张、圆角/间距/描边/阴影样张。
2. **Components**：所有可复用组件（`reusable: true`）。
3. **Frameworks**：每种页面框架一个结构模板，宽度按下面的宽度表。用组件实例画出每个区的容器（面板、边界），容器里只放这个区承担什么职责的文字，不填内容。它是页面框架图，不是填好内容的页面；具体内容、数据、条目文字只出现在 Screens 里。
4. **Flows**：交互关键帧，每个流程一行，2～4 个画面从左到右排列，画面之间放编号和箭头，下方放 `note` 节点写交互规则。
5. **Screens**：示例屏幕，宽度按下面的宽度表，用示例内容填充。`meta.modes` 里的每种模式各一张（如深色用 `theme: {mode: "dark"}`）；只有一种模式时只做一张。SKILL.md 第 3 步已经作为代表页做好。衍生的代表页 frame 放在它右侧，命名为 `Screens/<方向名>`。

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

## 5. 组件

- 组件清单和每个组件的状态以 `style-spec.md` 第 2 节表格为准，另外做规范里的标志性组件。组件库内部按规范第 2 节的五类分区，区名与规范一致：表单与输入、数据展示、导航、反馈、浮层。同一区内的组件顺序也与规范一致。
- 每个状态做成独立的可复用组件，用中文名按 `组件/变体/状态` 三层命名：`按钮/主要/默认`、`按钮/主要/悬停`、`按钮/主要/按下`、`按钮/主要/禁用`、`按钮/主要/聚焦`、`按钮/主要/加载中`、`输入框/默认/出错`……同一组件的所有状态横向排成一行，行首放组件名文字。
- 状态的表现方式严格按规范第 3 节「状态表现」（例如规范写"按下位移并去掉投影"，Pressed 状态就是 y 偏移 + `effect: []`，而不是换个颜色）。
- 所有颜色、圆角、间距、描边、字体、字号、字重都引用变量。需要的值 tokens 里没有时，先加进 `tokens.json` 并重跑脚本，再使用。
- Frameworks、Flows、Screens 里的控件一律用组件实例（`type: "ref"`），通过 `descendants` 改文字和图标，不要重新画。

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
- 组件都是 `reusable: true`；Frameworks、Flows、Screens 里的控件都是 `ref` 实例。
- 深色屏幕截图检查（有深色模式时）：文字清晰、没有漏改成浅色的区域。
- 灰度区分度测试：看截图时忽略颜色，只凭骨架、组件形态、层级判断是否认得出这个风格。
- 完成后去掉所有 `placeholder: true`。
