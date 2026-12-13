# 网页转换规则

从 `DESIGN.md`、单元 README 和 `build/` 生成网页产物。CSS 变量和 Tailwind 主题已由脚本生成（`build/tokens.css`、`build/tailwind-theme.css`），这里要做的是**单元预览**：每个组件、页面框架、示例屏幕各一个页面，把它们的样子和交互状态真实跑起来，以及 `web/` 下供全部预览共用的样式与行为。整套设计系统在**查看页**里浏览，查看页由 `build.mjs` 复制并从数据生成，不用写。路径都相对风格目录 `design-styles/<slug>/`。

**直接从规范生成，不要用 pencil 的 `Export` 导出。** 导出的结果没有交互状态，而且会带上 pencil 的排版限制。

## 1. 文件与打开方式

```
components/<英文名>/preview.html                       组件预览，和组件 README 同级
frameworks/<英文名>/preview.html                       页面框架图，和框架 README 同级
frameworks/<英文名>/screens/<屏幕英文名>.html          示例屏幕，放在所属框架的文件夹里
web/
├── index.html + _viewer/        查看页，build.mjs 复制，禁止手改
├── shared.css                   共享样式：组件的样式与状态、页面框架外壳，全部预览复用
├── shared.js                    共享行为（可选）：需要脚本的交互，原生 JavaScript，尽量少
├── directions/<方向名>.css       衍生方向的覆盖（只在做衍生时有）
└── qa-interactions.mjs          示例屏幕的交互检查（可选，见第 5 节）
```

- 单元预览的文件名固定为 `preview.html`，所在文件夹就是 DESIGN.md 清单表里的英文名；屏幕文件名取框架清单「屏幕」列，放在登记它的那个框架的 `screens/` 下。清单里每一项都要有预览，`web-qa.mjs` 会检查。
- 每个预览是一个独立的 HTML 文档，`<head>` 里依次引用 `build/tokens.css` 和 `web/shared.css`（需要时再引用 `web/shared.js`），用相对路径：单元预览写 `../../build/tokens.css`、`../../web/shared.css`，屏幕多一层写 `../../../build/tokens.css`、`../../../web/shared.css`。页面自己的样式写在 `<style>` 里。不引入 CSS 框架，不引用其他风格目录的文件。
- 字体从本地加载：`<head>` 里在 `tokens.css` 之前引用 `assets/fonts/fonts.css`（单元预览写 `../../assets/fonts/fonts.css`，屏幕写 `../../../assets/fonts/fonts.css`）。这个文件和字体文件按 tokens 用到的字体族与字重从 Fontsource 生成，包括规范指定的中文字体，不用手写：`serve.mjs` 收到字体请求时，本地有就直接返回，没有就从在线取回并存到本地，并在后台补全全部分片；`fonts.css` 里每个分片也写了在线地址，在别的服务器上本地缺文件时浏览器改用它。预览里不直接引用 Google Fonts 等外网字体或样式表，`web-qa.mjs` 会检查。
- **所有**颜色、字号、字重、行高、圆角、间距、描边、阴影、动效时长和缓动都用 `var(--ds-*)`，`shared.css` 也一样。需要的值没有时，先加进 `tokens.json` 并重跑 `build.mjs`。
- 屏幕里的控件复用 `shared.css` 的类，不在页面里重新写一遍组件样式。
- 两种方式打开查看页。双击 `web/index.html`（`file://`）：只读，数据取自 build.mjs 生成的快照 `web/_viewer/offline-data.js`，改了文件后重跑 build.mjs 才会更新。本地服务器：`node <skill-dir>/scripts/serve.mjs design-styles`（打开 `manifest.json` 的 active 风格，`--slug <风格>` 指定其他风格），文件实时读取，DESIGN.md 与单元 README 可以直接在页面上编辑。地址的 `#/<分区>/<英文名>` 定位到具体页面，如 `#/components/button`，服务器地址可以直接发给别人。
- `shared.js` 需要图标时，先读 `window.__DS_ICONS__`（`{图标名: SVG 文本}`，查看页在 `file://` 下传入），没有时再 `fetch` `assets/icons/`；浏览器在 `file://` 下不允许 `fetch` 本地文件。`web/` 下的 `.js`、`.mjs` 模块会在 build 时各自打包进 `offline-data.js`，查看页在 `file://` 下用 import map 把预览里的 `import` 和 `<script type="module" src>` 指向这些打包版本，模块里的 `import.meta.url` 保持为模块的真实地址。预览单独用 `file://` 打开时模块脚本仍会被浏览器拦截，请通过查看页或本地服务器看预览。
- 查看页负责切换模式（`data-theme`）、衍生方向和灰度，并把模式和方向同步到嵌入的预览里。预览自己不做这些开关。

## 2. 单元预览的内容

- **组件**：只渲染这一个组件，内容居中。多状态控件横向排开各状态，顺序固定为 默认、悬停、按下、禁用、聚焦、出错/加载中（给样张加 `data-state` 或 `is-*` 类强制显示悬停、按下等状态），变体多时按变体分行并在行首标变体名；再放一个可以真实操作的实例。小元素（徽标、头像、标签、开关）用一个紧凑的流动容器，不要一个占一行。浮层直接摆出展开态且不遮挡别的样张。高度超过 200px 的纵向组件（图标轨、侧边栏）横向并排，不要纵向重复堆叠。范围与样子以 `components/<英文名>/README.md` 为准，一个变体或状态都不漏。
- **页面框架**：按 `frameworks/<英文名>/README.md` 的线框，用色块画宏观功能大区块的位置与宽度比例，每个大区块内居中写结构语义标签（如 `[ 一级导航轨 ]`）。不画模拟正文条、逐行数据、图标小圆点，标签里不出现 px，不放业务内容。
- **示例屏幕**：按所属框架的骨架，用示例内容填充成完整页面，宽度按下表。模式由查看页切换，不用为每种模式各做一页。

| 界面类型 | 屏幕宽度 |
|---|---|
| 桌面 / Web 应用（后台、工具） | 1728 |
| 落地页 / 营销页 | 1440 |
| 移动端 | 390 |
| 幻灯片 | 1920×1080 |
| 文档 | 1280 |

多窗格容器、复合面板这类组件只摆结构或空态；带业务内容的页面只属于 Screens。

**预览页骨架**：查看页按下面的结构排版和缩放，预览页自己不处理高度、缩放和滚动。

- **组件预览**：`<main>` 先放组件 README「变体」里每个变体的默认状态样张，样张下标变体名，变体多时紧凑换行排列；只有一个变体时只放它的默认状态。其余状态和可以操作的实例放在后面。组件总览页（每个组件占一行）和组件详情页都显示 `<main>` 的全部内容。
- **屏幕预览**：`<head>` 里写 `<meta name="viewport" content="width=N">`，N 取上表。查看页先按 N 排版，再整体缩放到容器宽度。缺少这个声明时，预览位置显示错误提示。
- **页面框架图**：`<meta name="viewport" content="width=device-width, initial-scale=1">`，宽度跟随容器。

SKILL.md 第 3 步的代表页只做最核心那种框架的屏幕，用到的组件样式同时写进 `shared.css`；第 5 步补齐其余预览。

## 3. 交互状态

- 用真实的 `:hover`、`:active`、`:focus-visible`、`:disabled`、`[aria-invalid="true"]`、`[aria-busy="true"]` 实现，表现方式严格按组件 README「状态」和 DESIGN.md「交互惯例」。
- 过渡使用 `var(--ds-motion-duration-*)` 和 `var(--ds-motion-ease-*)`，并支持 `@media (prefers-reduced-motion: reduce)`：去掉或减少位移、缩放这类空间移动，保留表达状态的透明度和颜色变化。

## 4. 可访问性

- 用语义元素（`button`、`nav`、`main`、`table`、`label`），表单控件都有关联的 `label`。
- 弹窗使用 `<dialog>` 或 `role="dialog"` + `aria-modal="true"`，打开后焦点移入，`Esc` 关闭，关闭后焦点回到触发按钮。
- 所有交互都能用键盘完成，聚焦样式清晰可见（使用 `--ds-color-focus-ring`）。
- 状态不只靠颜色表达（低自由度要求）：出错、成功等同时有图标或文字。

## 5. 自检清单

写页面时就要避开的两个常见问题：

- 面板用了 `display:flex` 或 `grid` 时，`[hidden]` 属性会失效。在 `shared.css` 开头加一条 `[hidden]{display:none !important}`。
- 网格列写成 `minmax(0,1fr)`，不要只写 `1fr`，否则长内容会把列撑宽。

先运行 `build.mjs`，再运行自检脚本：

```bash
node <skill-dir>/scripts/web-qa.mjs design-styles/<slug>
```

多个风格时，每个风格目录单独运行一次，结果写在各自的 `build/qa/`。有衍生方向时，每个方向再运行一次，加 `--direction <方向名>`，结果写在 `build/qa/<方向名>/`。方向覆盖文件里的 `--ds-…` 是变量定义，不算写死数值。

- 脚本自己启动本地服务器，用本机 Chrome 多个标签页同时打开 `build/index.json` 登记的全部预览，检查这些项：
  - 清单里每一项都有预览；
  - 每类可交互元素的悬停、按下、聚焦、禁用是否与默认样式不同；
  - 预览的 `<style>` 和 `web/` 下的 CSS 文件里写死的颜色、字号、字重、行高、描边、圆角、间距、阴影、动效时长（布局尺寸如宽高、`grid-template` 不算）；
  - 上面两个常见问题、横向溢出；
  - `tokens.json` 里的字体是否加载、字体与样式表是否都从本地加载、控制台报错；
  - 查看页导航里的每个分区和单元都能渲染。
  
  Screens 的预览按每种模式和灰度各截一张全页图（保存在 `build/qa/`）。结果写在 `build/qa/report.md`，有不通过项时退出码为 1，标准输出最后一行是 JSON 结果。
- 退出码为 3 表示缺少 `playwright-core` 或找不到 Chrome。缺依赖时**先询问用户是否安装**，同意后运行脚本打印的安装命令，不要自行安装。
- 示例屏幕里的真实交互写成 `web/qa-interactions.mjs`（格式见脚本开头的注释，`open()` 的路径相对风格目录，如 `frameworks/<框架>/screens/<英文名>.html`），脚本会自动运行，修改风格后可以重复使用。至少检查 DESIGN.md「流程保持方式」登记的任务能走完、出错能恢复；弹窗要检查焦点移入、`Esc` 关闭、关闭后焦点回到触发按钮。
- 脚本做不到、要自己看的：打开截图检查深色模式（有的话）文字清晰、没有漏改的区域；灰度截图通过区分度测试；长段正文的行宽是否让阅读吃力（行宽过长时用 `max-width` 限制正文容器）；在查看页里逐个看组件预览，组件 README「变体」里的每个变体都恰好出现一次默认状态，没有大片空白。
- 不通过项按规范修改预览；是规范本身的问题时，先改 DESIGN.md、单元 README 或 tokens。

## 6. 衍生方向

只在做候选设计风格时用（见 [derive.md](../derive.md)）。每个方向是 `web/directions/<方向名>.css` 一个覆盖文件，预览本身不改；查看页工具栏的「方向」自动列出全部覆盖文件，切换时把选中的文件注入所有预览。当前代表页就是 `base`，不需要文件。

- **方向名**：英文小写短名，如 `newspaper`。在覆盖文件第一行用注释写中文名和一句话差异。
- **只改了颜色、字体、圆角、间距的方向**：写 `html[data-direction="<方向名>"]{--ds-…}`，只写和草稿 tokens 不同的值。有多种模式且覆盖了颜色时，每种非默认模式再写一块 `html[data-direction="<方向名>"][data-theme="<模式>"]{…}`，否则这个方向的颜色会盖住深色模式。方向换了字体族时，字体只按 tokens 准备，不读覆盖文件，对比时新字体按本机是否安装显示；选定写回 `tokens.json` 后自动准备。
- **改了控件样子、交互方式的方向**：样式写成 `html[data-direction="<方向名>"] .<类名>{…}`，同样只用 `var(--ds-*)`。
- **改了页面结构的方向**：结构变化没法用覆盖文件表达。为这个方向另做一张屏幕 `frameworks/<框架>/screens/<屏幕英文名>-<方向名>.html`，并登记到 DESIGN.md 框架清单的「屏幕」列，在查看页的 Screens 里和原屏幕并排对比。
- **选定后整理**：把选中方向的值写回 `tokens.json`，把它的专属样式并进 `shared.css`，重跑 `build.mjs`，删掉它的覆盖文件；结构方向的屏幕替换原屏幕（文件改名并改清单）。没选中的方向是否删除，先问用户。
- **另存为新风格**：新建风格目录，复制原风格的 DESIGN.md、单元文件夹（含预览）、`assets/` 和 `web/`（不含 `web/_viewer/`、`web/index.html`），用这个方向的值写新的 `tokens.json`（`meta.slug` 换成新名字），把方向的专属样式并进新的 `shared.css`，删掉新目录里的全部覆盖文件，DESIGN.md 标题改成新风格的名字，然后运行 `build.mjs`。原风格里这个方向的文件是否删除，先问用户。两个风格目录都重新运行一次自检脚本。
