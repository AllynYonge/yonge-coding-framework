# 设计系统、交互原型与视觉 QA

对于带前端界面的项目，Truss 随包内置了一套完整的设计到验收闭环：**设计系统构建（`truss-design`） → 页面规范与原型生成（`truss-implspec`） → 视觉/布局检测与浏览器 QA（`truss-qa`）**。

所有构建和浏览器检测依赖（`tailwindcss`、`esbuild`、`html-validate`、`playwright-core`、`impeccable` 等）均随主包安装，无需在业务项目里重复折腾前端工具链。

---

## 一、环境准备与浏览器探测

静态构建（`design build`、`implspec check-view-format`）仅依赖 Node.js 24。涉及真实渲染截图与布局测量的工具（`design web-qa`、`design style-detect`、`implspec check-view-layout`）通过 `playwright-core` 调用本机 Chrome / Chromium。

CLI 按以下顺序探测浏览器：
1. 环境变量 `CHROME_PATH`；
2. 系统标准安装路径（macOS `/Applications/Google Chrome.app/...`、Linux `/usr/bin/google-chrome` 等）；
3. Playwright 本地浏览器缓存目录；
4. 系统 `PATH` 中的 `google-chrome` / `chromium`。

运行 `truss doctor` 查看 `environment` 中的 `browser` 项即可确认探测是否成功。

---

## 二、设计系统工作流（`design-styles/`）

### 1. 风格目录与激活清单

项目在根目录维护 `design-styles/manifest.json`，指明当前生效的设计系统风格及入口文档：

```json
{
  "active": "edit-suite",
  "styles": [
    {
      "slug": "edit-suite",
      "name": "剪辑台",
      "usage": "design-styles/edit-suite/DESIGN.md"
    }
  ]
}
```

每个风格目录 `design-styles/<slug>/` 以 **`tokens.json`**（基础值与语义变量）和 **`DESIGN.md`**（组件、组合与已知取舍规范）作为唯一源，按目标介质适配 **Web** 或 **Pencil**（`.pen` 画布）。

### 2. 构建、离线字体与本地预览

```sh
# 1. 由 tokens.json 与 DESIGN.md 生成 CSS 变量、Tailwind v4 主题、Pencil 变量与 build/index.json
#    同时执行结构、对比度与单元清单校验；加 --activate 切换 manifest.json 的 active 风格
truss tool design build design-styles/<slug> [--activate]

# 2. 启动本地静态预览服务器打开 <slug>/web/（默认端口 4600，自动顺延空闲端口）
truss tool design serve design-styles [--slug <slug>] [--port 4600] [--no-open]

# 3. 如需离线分发或拷贝到其他项目，一次下载全部 Fontsource 网页字体到 assets/fonts/
truss tool design fonts design-styles/<slug>
truss tool design build design-styles/<slug>
```

说明：
- `serve` 默认按需从 Fontsource 拉取缺失的字体分片并缓存到 `assets/fonts/`，同时支持在查看页内联编辑 `DESIGN.md`、`components/*/README.md` 与 `frameworks/*/README.md`（提交后自动重跑 `build`，校验失败自动回滚原文）。
- 退出码约定：`design build` 返回 `0` 通过、`1` 校验失败（只写 `report.md`）、`2` 参数或文件错误。

### 3. 自动化视觉与排版质检

每次修改风格变量、组件或示例屏幕后，先运行 `build`，再运行两项自动化检测：

```sh
# 全面网页质检：交互状态、硬编码数值检查、[hidden]/1fr、横向溢出、外网字体拦截、控制台报错与多模式截图
truss tool design web-qa design-styles/<slug> [--interactions <脚本>] [--direction <方向名>]

# 排版/布局反模式扫描 + 色觉模拟图 + 眯眼层级测试图
truss tool design style-detect design-styles/<slug> [--screen <屏幕名>] [--direction <方向名>] [--scope type,layout]
```

- `web-qa` 存在 `web/qa-interactions.mjs` 时自动执行其中的自定义点击交互检查，产物写入 `<风格目录>/build/qa/`（含 `report.md` 与全页截图）。
- `style-detect` 使用 `impeccable` 引擎扫描，检测到的规则若已在 `DESIGN.md`「已知取舍」一节中声明则记为“已声明”，存在未声明问题时退出码为 `1`（环境或浏览器缺失返回 `3`），同时输出 `detect.md`、`*-vision-*.png` 和 `*-squint.png`。

---

## 三、页面单元规范与交互原型（`truss-implspec`）

在需要精细定义页面交互、状态转换与布局时，可在变更目录 `truss/changes/<名称>/units/<单元ID>/` 下维护页面单元规范 `spec.md` 与原型 `prototype.html`。

### 1. 格式校验、原型构建与多视口布局测量

```sh
# 1. 只读校验页面 spec.md：章节结构、组件树、状态枚举、标注与事件双向引用、规则引用
truss tool implspec check-view-format truss/changes/<名称>/units/<单元ID>

# 2. 由页面规范与激活设计系统生成可交互原型 prototype.html
truss tool implspec build-view-prototype truss/changes/<名称>/units/<单元ID>

# 3. 用无头 Chrome 在多个视口（默认 1920,1440,1280）测量布局：
#    检测横向溢出(overflow)、元素越界(escape)、同级重叠(overlap)、控制台异常、图片/图标失效
truss tool implspec check-view-layout truss/changes/<名称>/units/<单元ID> \
  [--scene <画面编号>...] [--viewports 1920,1440,1280] [--shot <截图目录>]
```

### 2. 复用项目生产组件与增量合并

- **复用生产组件（`production`）**：项目提供静态渲染命令时，可用 `truss tool implspec production` 记录组件源码与渲染 HTML 摘要，在构建原型时与真实生产组件核对，避免原型与线上代码漂移。
- **增量修订与发布**：修改已有页面单元时，编写带「（增量）」标题的 `spec.md` 并只更新受影响画面；`truss change publish` 会调用 `merge-unit-spec` 自动合并到 `truss/specs/` 中的主规范与主原型。
- **画面覆盖校验**：运行 `truss tool plan check-plan truss/changes/<名称>` 时，若变更目录下存在 `units/*/prototype.html`，会自动检查 `sceneCoverage`，指出未被任何实施任务引用的原型画面。

---

## 四、可运行页面浏览器 QA（`truss-qa`）

前端功能实现完成后，向 Agent 发起浏览器 QA 请求（例如“用 `truss-qa` 对退款页面在桌面和移动视口跑主路径、重复提交和异常恢复验收，对照 `design-styles` 核查视觉还原”）：

1. **对照基准**：结合 `design-styles` 预览、设计稿或 `prototype.html` 对齐状态、视口与截图。
2. **完整路径实测**：通过真实控件走完核心流程、刷新/返回恢复、空数据、长文本、加载态、失败重试、重复点击、权限差异以及键盘焦点顺序。
3. **干净复现与归并**：以隔离会话记录构建版本、最短复现步骤、截图、网络请求与控制台错误；修复后回到相同初始状态复测并核对相邻路径。

---

## 相关阅读

- [专业技能与公开工具参考 — 设计与实现规范工具](../reference/skills-and-tools.md#公开工具清单)
- [日常开发与变更生命周期](daily-workflow.md)
