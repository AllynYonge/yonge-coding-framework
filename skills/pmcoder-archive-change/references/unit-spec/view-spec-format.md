# 页面单元统一格式

页面（`view`）单元由同一目录下的两个文件组成：`spec.md` 写数据、状态、组件、界面元素规则与操作；`prototype.html` 画各状态画面，元素上的 `data-anno` 与 `spec.md` 对应。原型中的数字标注、说明卡片、「规范文档」与「业务方案」标签页、内嵌样式表全部由 `scripts/build-view-prototype.mjs` 从 `spec.md` 生成。

结构校验与原型构建：`node scripts/check-view-format.mjs <单元目录>` 校验 `spec.md`；通过后由 `node scripts/build-view-prototype.mjs <单元目录>`（或 `--spec <spec.md> --proto <原型 html>`）校验 `prototype.html` 对齐关系并注入查看器与样式表。`ok: false` 时按每条错误的 `fix` 修改后重跑。

## 1. spec.md 完整模板

````markdown
# {页面名称} 页面实现规范({unit-id})

## 1. 阅读指引

**页面目标：** {一句话描述页面目标}

| 编号 | 名称 | 类型 | 打开条件 | 关闭条件 |
|:---|:---|:---|:---|:---|
| PAGE-001 | {页面名称} | 页面 | {入口与路由} | {离开方式} |
| PAGE-001-001 | {弹窗或抽屉名称} | 弹窗 | {触发它的事件编号或状态} | {关闭它的事件编号或状态} |

**上游依据：** {proposal.md 的 CAP-x 编号；相关服务规范}

## 2. 页面数据需求

| 实体 | 字段 | 含义与取值 | 页面用途 |
|:---|:---|:---|:---|
| `{Entity}` | `{field}` | {字段含义与枚举/类型说明} | {页面读取该字段的主要用途} |

## 3. 状态模型

### 3.1 状态取值

状态流转见 `proposal.md` 第三章对应小节。

| 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|
| `{stateValue}` | {状态含义} | {该状态下的可用操作与切换条件} |

### 3.2 状态画面

| 画面 | 名称 | 展示的状态 |
|:---|:---|:---|
| PAGE-001@{state-key} | {画面名称} | `{stateValue}` |

## 4. 组件结构与分工

```text
EditorPage
  - 局部状态：isExportSettingsOpen = false（导出弹窗开关）
  - 订阅全局状态（store）：projectStore（status, slots）
  ├── EditorHeader
  │   - 传入属性（Props） ← projectTitle, isRendering
  │   - 触发事件（Emits） → openExport
  └── ExportModal（当 isExportSettingsOpen = true 时显示）
      - 传入属性（Props） ← defaultPreset
      - 触发事件（Emits） → confirmExport, close

projectStore
  - 字段：status, slots
```

## 5. 界面元素

| 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|
| `EditorHeader.export` | {元素名称，如「导出」按钮} | `{field}` | ① {条件1} → {表现1}<br>② {条件2} → {表现2} | E-HDR-01 | CAP-1/BR-01 |

## 6. 操作与时序

### 6.1 用户操作

| 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|
| E-HDR-01 | {操作名称} | {触发前置条件} | {业务描述（`SVC-001`），纯前端操作填 —} | {成功后的状态更新与界面反馈} | {失败类型与界面反馈，无填 —} |

### 6.2 页面生命周期与系统事件

| 时机 | 页面行为 |
|:---|:---|
| {进入页面 / 离开页面 / 收到推送事件等} | {触发的加载、订阅、清理或状态更新动作} |

### 6.3 待确认信息

{无；或列出待业务决策的问题及推荐做法}
````

## 2. spec.md 填写与校验规则

### 全局约束

- **标题与表头不可改动**：一级标题固定为 `# {页面名称} 页面实现规范({unit-id})`，其下固定六章（含 `3.1`、`3.2`、`6.1`、`6.2`、`6.3`）。`check-view-format.mjs` 与下游技能按章节编号和表头列名定位内容。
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

- **第 2 章 页面数据需求**：只列页面读取的业务实体字段，实体名与字段名与 `proposal.md` 及同批服务规范一致。运行时局部状态（选中项、弹窗开关、加载标志）写在第 4 章组件树中，本章不列。
- **第 3 章 状态模型**：
  - **3.1 状态取值**：每个影响画面切换的状态枚举一张表；状态已在 `proposal.md` 第三章定义时复用其英文标识，并在表前注明状态流转见 `proposal.md` 对应小节。
  - **3.2 状态画面**：「展示的状态」列中的枚举取值必须用行内代码（`` `value` ``）书写，脚本据此校验 3.1 的每个取值至少在一个画面中出现。
- **第 4 章 组件结构与分工**：代码块每行以 PascalCase 组件名开头，子组件用 `├── ` 或 `└── ` 缩进，组件行下方用 `- ` 缩进写属性、事件与状态；括号里注明显示条件和 key，不写类型。全局状态写在组件树之后，以小写名称开头。多个页面共用的组件注明「共用组件」。
- **第 5 章 界面元素**：行顺序按页面阅读顺序排列（先页面后弹窗，同一区域从上到下、从左到右），原型中的数字标注按本表行顺序编号。显示规则多条时用 ①②③ 编号并用 `<br>` 分行，按顺序判断，命中第一条即停止；界面文案原样写在「」中。无操作或无关联规则时写 `—`。
- **第 6 章 操作与时序**：
  - **6.1 用户操作**：结构相同的操作合并为一行，事件列用 ` · ` 分隔多个编号；「后端能力」用业务语言写并附服务规范的 `SVC-xxx`。多个步骤用 ①② 分行（有先后顺序写「先…再…」，同时发生写「同时执行：」）；「失败后」列出需区别处理的失败类型及界面反馈，耗时操作写明进行中如何防止重复触发。
  - **6.2 页面生命周期与系统事件**：系统触发的行为写在本节，不编事件号；覆盖进入和离开页面、订阅和取消订阅、外部推送事件（写明如何判断属于当前页面展示对象）、弹窗打开重置与重新进入页面。
  - **6.3 待确认信息**：需要业务决策但尚未确认的位置写「待确认」并给出推荐做法。

### 增量规范映射

通用增量语法见 `delta-spec-format.md`，页面单元各部分映射规则如下：

- **章节定位**：按章节编号（`1`～`6`、`3.1`、`3.2`、`6.1`、`6.2`、`6.3`）定位。
- **表格行键**：第 2 章「页面数据需求」表行键为 `实体 + 字段`；其余表格行键均为第 1 列（`编号`、`取值`、`画面`、`标注`、`事件`、`时机`）。第 5 章「界面元素」表的行顺序决定原型中的数字标注编号，新增元素用相邻已有行定位到正确的阅读顺序。
- **非表格内容**：第 1 章段落、第 4 章组件树代码块、第 6.3 节段落的局部修改写进 ```` ```diff ```` 补丁块。
- **增量原型**：`prototype.html` 只放本次新增、修改及 `check-view-format.mjs` 输出的 `requiredScenes` 所列受影响画面；从主规范原型复制来的画面中，未改动元素的 `data-anno` 属性保留。

## 3. prototype.html 结构与规则

从 `references/unit-spec/view-prototype/template.html` 复制一份为 `prototype.html`，完整骨架如下：

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{unit-id} · 交互原型</title>
<style id="viewer-style"></style>
<style id="scene-fonts"></style>
<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.3"></script>
<script src="https://cdn.jsdelivr.net/npm/iconify-icon@3.0.3/dist/iconify-icon.min.js"></script>
<style type="text/tailwindcss" id="scene-style"></style>
</head>
<body>
<main id="scenes">

<section class="scene" data-scene="PAGE-001@{state-key}">
  <div class="vw-screen">
    <!-- 画面内容：在带规则的元素上挂载 data-anno="组件名.元素键" -->
  </div>
</section>

</main>
<script type="application/json" id="spec-data"></script>
<script id="viewer-script"></script>
</body>
</html>
```

- **手写区边界**：手写区只有 `<main id="scenes">`；`#viewer-style`、`#scene-fonts`、`#scene-style`、`#spec-data`、`#viewer-script` 五个空元素由 `build-view-prototype.mjs` 填充，保留原样。
- **画面对应**：「状态画面」表的每一行对应一个 `<section class="scene" data-scene="PAGE-xxx@状态键">`，里面只有一个 `<div class="vw-screen">`。
- **标注对齐**：「界面元素」表的每一行至少在一个画面里出现带同名 `data-anno` 的元素；每个画面至少有一个标注。
- **样式约束**：画面样式只用视觉依据提供的类名，禁止写行内 `style` 属性；响应式只用容器查询变体 `@7xl:` / `@8xl:` / `@9xl:`，禁止使用 `sm:`、`md:`、`lg:`、`xl:`、`2xl:` 等视口断点变体。
- **旧版识别**：含 `#wireframe-style` 的旧版灰度线框不符合本结构。

画面的视觉与高保真写法属于写作职责，见 `pmcoder-write-implspec` 技能的 `references/view-spec-guide.md` 第 3 节。
