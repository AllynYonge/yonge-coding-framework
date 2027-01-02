# Truss 使用手册

Truss 给编程 Agent 提供三样东西，分别是按需加载的专业方法、项目原文的检索入口和交付前的确定性验收。Agent 负责理解需求、规划、读写代码和执行命令，CLI 负责分发、检索、影响分析和证据核对。

第一次使用时，先[安装并接入宿主](#环境与安装)，然后跟着[从空目录完成一次交付](#从空目录完成一次交付)操作。已接入的项目可以直接用自然语言描述目标。

| 我想做什么 | 从哪里开始 |
|---|---|
| 请 Agent 设计接口、写计划或接续开发 | [向 Agent 提出任务](#向-agent-提出任务) · [专业能力](#专业能力) |
| 查有效规范、实验结论或一份历史变更 | [项目资料与检索](#项目资料与检索) |
| 修复一个问题并核实影响范围 | [日常小修](#日常小修) · [配置验收规则](#配置验收规则) |
| 从上一次开发进度继续、调整需求 | [跨会话变更](#跨会话变更) · [声明产物依赖与修订](#声明产物依赖与修订) |
| 自定义工作流 Schema，安排产物先后顺序 | [自定义产物依赖教程](custom-schema.md) |
| 交给另一位评审者复核、发布规范 | [独立复核](#独立复核) · [登记发布目标](#登记发布目标) · [验收与发布](#验收与发布) |
| 编写自动化脚本、处理失败 | [命令总览](#命令总览) · [排查问题](#排查问题) · [常见返回码](#常见返回码) |

下文的 `truss` 命令在目标项目根目录执行。`<name>`、`<目录>` 等尖括号表示应替换的参数。示例中的 `search` 和 `refund` 分别代表两个独立的变更。

## 环境与安装

CLI 需要 Node.js 24 及以上。`truss doctor` 的 `environment` 报告 Node 版本、浏览器和 uv 的检测结果。Node 版本是必需项，`truss` 存在却不是真实目录时也会作为必需项报告，浏览器和 uv 只提示缺失。此时 `truss context` 读到 `truss` 下的软链路径会返回 `LINK`。

在 Truss 源码仓库执行一次安装。先确认 `node -v` 输出的主版本至少为 24。在使用 nvm 的环境中，也要核实 Agent 启动终端时选中的版本。

```sh
node -v
npm install --no-package-lock
npm install --global .
truss --help
```

`--help` 应列出七个顶层命令。本地目录的全局安装通常链接到这份源码，保留源码目录和依赖。需要独立安装时，在源码仓库执行 `npm pack`，再用 `npm install --global <生成的tgz文件>` 安装。安装包内的手册位于全局 npm 模块目录下的 `truss/docs/usage.md`，可用 `npm root --global` 查看模块目录。

进入目标项目，按宿主接入。项目级路径相对项目根，全局路径相对当前用户主目录。

| 宿主 | 指引文件 | 项目级技能目录 | 全局技能目录 |
|---|---|---|---|
| codex | `AGENTS.md` | `.agents/skills/` | `.agents/skills/` |
| claude | `CLAUDE.md` | `.claude/skills/` | `.claude/skills/` |
| pi | `AGENTS.md` | `.pi/skills/` | `.pi/agent/skills/` |
| opencode | `AGENTS.md` | `.opencode/skills/` | `.config/opencode/skills/` |

```sh
cd /path/to/project
truss init --host codex
truss doctor --host codex
```

首次接入完成后检查 `doctor` 的 `ok`、`skills`、`files` 和 `environment`。在宿主重新加载技能或打开新会话，再尝试下方提示词。Claude Code、Pi、OpenCode 分别把 `codex` 换成 `claude`、`pi`、`opencode`。同一项目使用全部宿主时可指定 `--host all`。

### 选装、跨项目使用与更新

在交互式终端运行 `truss init` 且未传 `--skills` 时，每次都会弹出技能列表。首次默认全选，重跑时预选目标宿主在当前安装范围内共同安装的技能。仅全局安装的技能在项目列表中默认不勾选。空格切换单个技能，回车确认。取消勾选会保留已装技能，项目内全部取消只写入指引、配置与模板。交互确认成功后显示一行摘要。管道、脚本或显式传入 `--skills` 时直接按参数执行，保持纯 JSON 输出。

下列命令按需要选择。第一组为当前项目的 Codex 安装接口设计、计划与实施能力。第二组将技能放到用户目录，再进目标项目执行 `truss init`（仅有全局安装时，直接回车即可跳过本地复制）。

```sh
truss init --host codex --skills api-data,plan,apply
truss doctor --host codex --skills id:apply
```

```sh
truss init --global --host claude
truss doctor --global --host claude
truss init --host claude
```

选装会同时交付主技能 `truss`。`--skills architecture` 选择整个架构领域，`--skills id:architecture` 只选择架构设计动作，`--skills all` 安装全部技能（可强制写入本地覆盖全局跳过），`--skills none` 仅初始化项目指引、配置与模板。新增选装会保留此前已装的技能。升级 CLI 后，在原安装范围重跑 `truss init` 和 `truss doctor`；项目已配置 `schema` 后重跑不会恢复用户主动删除的预设模板。项目级更新在目标项目目录执行，用户级更新继续带 `--global`。

`init` 在项目级写入宿主指引、项目配置、初始模板和所选技能，在 `--global` 下只管理用户目录的技能池。`init` 去掉 Truss 仓库根目录 `AGENTS.md` 自身的受管标记，将全文注入宿主指引的 `<!-- truss:start -->` 与 `<!-- truss:end -->` 之间。已有完整正文时，即使没有标记也会保留原文。`doctor` 只读检查技能入口、受管资料和运行环境。

在 Git 项目中，`init` 会把本次安装技能的各宿主下的 `truss` 和 `truss-*` 技能目录写入 `.gitignore`，无前缀的技能按目录名逐条追加，全局初始化和框架源码仓除外。

首次安装默认复制。希望宿主直接读取当前 CLI 随附的技能时，给 `init` 加 `--link`。例如在项目中选装计划和实施技能，或在用户目录交互选装。

```sh
truss init --link --host codex --skills plan,apply
truss doctor --host codex
truss init --global --link --host claude
truss doctor --global --host claude
```

主技能和选中技能的目录软链指向当前框架 `skills/<技能目录>` 的绝对路径。框架更新会直接生效，通过软链编辑文件也会改动源码。重跑 `init` 时，即使省略 `--link`，已有软链的宿主仍按软链安装。未指定技能时沿用现有子集。删除一条专业技能软链后，`doctor` 会在 `handoffs` 中给出带 `--link` 的续装命令。

目标被文件、真实目录（含受管复制版）或错误、悬空的软链占用时，软链安装整批中止。切换安装方式前，先把该宿主已安装的技能入口移到备份目录，保留软链指向的源目录。再用 `--skills` 指定原子集，按需加 `--link`。移动框架后可按同样步骤重建链接。

项目级 `--link` 对宿主指引按存在性处理（`--global` 和框架源码仓除外）。指引路径不存在（按 `lstat` 判断，普通文件、已有软链和悬空软链别名都算已存在）时，创建指向框架指引源文件（仓库根 `AGENTS.md` 的真实路径）的文件软链，不复制正文，`--skills none` 时也一样。指引已存在时仍按原逻辑注入并保留软链。`AGENTS.md` 与 `CLAUDE.md` 各自判断：都缺失就各建一个软链，一个已存在一个缺失就分别注入和建链。软链建好后，重跑 `init`（含不带 `--link`）和 `doctor` 都把指引识别为 `current`，不改动框架源文件。通过该软链编辑 `AGENTS.md` 或 `CLAUDE.md` 会直接修改框架源文件。未传 `--link` 时缺失指引仍新建普通文件并注入指引块。

复制安装时，宿主按技能 Markdown 中的相对链接在本技能目录内读取资料。安装时优先使用技能自有文件；缺少时从主技能 `skills/truss/` 按同一相对路径复制，并递归解析 Markdown 引用。两处均缺失或路径越界时拒绝安装。技能目录下的 `.truss-files.json` 记录受管资料的内容摘要。刷新时发现定制冲突会报告 `conflict`，整批不写入。

在 Truss 源码仓库内用 `node bin/truss.mjs` 调用工作树 CLI。修改 `skills/` 后，运行 `node scripts/sync-skills.mjs` 维护 `.agents/skills/`、`.claude/skills/` 和 `.pi/skills/` 到 `skills/` 的目录链接，并更新专业技能目录中的受管资料副本，运行 `node scripts/sync-skills.mjs --check` 只读校验。同步时同样核对摘要，保护本地定制。

## 向 Agent 提出任务

把下面的句子发给宿主对话框。可以直接描述结果，也可以指定 `truss-<动作>`。主技能处理跨阶段交接和项目管理，单项请求可直接使用已安装的专业技能。

| 期望结果 | 可直接使用的请求 |
|---|---|
| 明确需求 | 用 truss-grilling 梳理退款需求，先确认部分退款、权限与失败恢复的规则。 |
| 设计契约 | 用 truss-api-data 设计退款接口和数据模型，核对重复提交与历史记录迁移，交付设计和样例。 |
| 生成计划 | 根据 refund 的提案、接口和现有代码，用 truss-plan 写出可并行执行的计划并校验。 |
| 查询进度 | 只读查看 refund 做到哪了，列出阻塞、下一批任务和已有验收证据。 |
| 继续实施 | 用 truss-apply 继续 refund，逐项验证并更新任务，完成后停在验收结果。 |
| 修改需求 | refund 现在允许多次部分退款。核对受影响的规范、任务和测试，先交付修订后的计划。 |
| 完整交付 | 继续 refund，完成实施、测试及必要的独立复核，通过后发布规范并归档。 |

**交付边界由请求决定。** 只要求方案、计划或进度时，交付相应结果即可。完整交付一个受跟踪的变更时，Agent 在检查通过后调用 `change publish`。这里的发布作用于项目内的规范和变更记录。Git 提交、远端推送及生产部署各自遵循项目流程和用户授权。

## 从空目录完成一次交付

这个练习只依赖 Node.js 和已安装的 CLI。用一个独立空目录，给搜索词添加首尾空白处理，验证行为并把规则发布到项目规范库。示例检查只执行 Node 原生测试。

### 第一步　建立项目和检查入口

```sh
mkdir truss-demo
cd truss-demo
truss init --host codex --skills plan,apply,testing
truss doctor --host codex
```

打开初始化生成的 `truss/config.yaml`，保留 `schema: auto`，追加以下检查和规则。它们将实现、测试和目标规范关联到同一条检查。本例创建时显式选用要求计划的 `default` 模板。

```yaml
checks:
  search-test:
    command: [node, --test, search.test.mjs]
rules:
  search:
    paths: [search.mjs, search.test.mjs, truss/specs/search.md]
    checks: [search-test]
```

### 第二步　登记目标与编写计划

```sh
truss change create search --goal '搜索词去掉首尾空白，保留中间空格' --schema default
truss change stage search --rule search.md
```

打开 `stage` 返回的 `draft`，即 `truss/changes/search/rules/search.md`，填写以下正文。首次登记时 `current` 为 `absent`。

```markdown
# 搜索词处理

搜索前移除首尾空白，保留词间的空格。全空白输入得到空字符串。
```

在 `truss/changes/search/plan.md` 中写入下列任务。也可以请 `truss-plan` 根据草稿生成。`文件` 相对项目根，`引用` 相对本次变更目录。

```markdown
# 搜索词处理

- [ ] 1. 实现搜索词标准化
  文件：search.mjs
  依赖：无
  引用：rules/search.md :: "搜索词处理"
  验证：调用 normalizeQuery，核对两端空白和词间空格。
- [ ] 2. 覆盖普通输入和全空白输入
  文件：search.test.mjs
  依赖：1
  验证：运行 node --test search.test.mjs，断言全部通过。
```

```sh
truss tool plan check-plan truss/changes/search
truss change show search
```

预期 `state` 是 `implementing`，`progress.remaining` 为 2，`plan.ready` 为 `["1"]`。任务 2 等待任务 1 完成。此时关闭会话，之后仍可用 `change show search` 找回进度。

### 第三步　实现并逐项验证

创建项目根目录的 `search.mjs`。

```js
export function normalizeQuery(value) {
  return value.trim();
}
```

运行下面的命令，输出应为 `red  tea`，中间有两个空格。核实任务 1 原文，将它的 `[ ]` 改为 `[x]`，再次查询应看到 `plan.ready` 为 `["2"]`。

```sh
node --input-type=module -e "import { normalizeQuery } from './search.mjs'; console.log(normalizeQuery('  red  tea  '))"
```

创建项目根目录的 `search.test.mjs`。

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeQuery } from './search.mjs';

test('保留词间空格，去掉首尾空白', () => {
  assert.equal(normalizeQuery('  red  tea  '), 'red  tea');
  assert.equal(normalizeQuery('   '), '');
});
```

执行 `node --test search.test.mjs`。通过后勾选任务 2，保存计划。此时 `change show search` 应返回 `verifying`，任务进度为 2/2。计划内容会参与证据版本计算，最后一次修改计划后再运行整体验收。

### 第四步　验收、发布与回查

```sh
truss impact --change search
truss check --change search --run
truss change show search
```

确认 `requiredChecks` 包含 `search-test`，`unresolved` 为空，`check` 返回 `ok: true`，变更进入 `publishable`。如果出现独立复核要求，先按[独立复核](#独立复核)完成回执。

```sh
truss change publish search
truss change show search
truss context --source spec 搜索词
truss context --change search 搜索词
```

发布成功后，`dir` 指向 `truss/changes/archive/<日期>-search`，`state` 为 `archived`。第一条检索命中 `truss/specs/search.md`，第二条检索可追溯当时的计划和草稿。再次修改同一条规则时使用新的变更名，通过 `--rule search.md` 取得当前正文与基线。

## 命令总览

常规命令默认以当前目录为项目根，可用 `--root <已存在目录>` 指定项目。自动化调用同时读取退出码和 JSON 中的 `ok`。失败时优先查看 `errors[].code`、`message`、`fix` 与已完成项 `completed`。`doctor` 通过 `files`、`environment` 和 `handoffs` 报告诊断。`tool` 将工具名后的参数原样传给脚本，脚本决定工作区参数、输出格式和退出码。

| 命令 | 用途 |
|---|---|
| `truss init` | 写入宿主受管指引、项目配置与初始模板，并安装或刷新所选技能 |
| `truss doctor` | 只读检查技能入口、受管资料、已装动作和运行环境 |
| `truss tool <id> <name> [args...]` | 在当前目录运行内置主技能或专业技能的公开工具 |
| `truss context [query]` | 按关键词和路径检索项目原文 |
| `truss change list\|create\|schema\|show\|scope\|stage\|publish [name]` | 变更登记、产物定义、查看、范围调整、准备和发布 |
| `truss impact` | 按实际改动计算受影响规则、必检项和待澄清项 |
| `truss check` | 读取已有证据，`--run` 执行检查，`--receipt` 核验复核回执 |

### 参数速查

```text
truss --help
truss init [--host <宿主>] [--skills <逗号分隔列表|all|none>] [--global] [--link]
truss doctor [--host <宿主>] [--skills <逗号分隔列表>] [--global]
truss context [关键词] [--source <来源>] [--change <名称>] [--path <文件>] [--limit <正整数>]
truss change create <名称> --goal <目标> [--schema <名称>] [--include <产物ID列表>] [--base <Git引用>] [--review]
truss change schema
truss change schema <名称> --file <定义文件> [--revision <schemaRevision>]
truss change scope <名称> [--include <产物ID列表>] [--exclude <产物ID列表>] [--add-dep 文件:前置文件] [--remove-dep 文件:前置文件]
truss change list
truss change show <名称> [--path <变更内文件>]
truss change stage <名称> --rule <文件> [--refresh <当前指纹>]
truss change stage <名称> --unit <单元ID> --to <目标路径>
truss change publish <名称>
truss impact [--change <名称>] [--base <Git引用>] [--review]
truss check [--change <名称>] [--base <Git引用>] [--review] [--run [--force] | --receipt <回执文件>]
truss tool <动作ID> <工具名> [工具参数...]
```

变更名以小写字母或数字开头，其余字符允许小写字母、数字和连字符。`archive` 是保留目录。已归档的变更仍可按原名查询。带空格的目标、路径和关键词用引号包裹。

## 专业能力

宿主按已安装技能的描述匹配请求。动作按七个领域归组。

`truss change show <名称> --host codex` 按当前任务阶段 `phase` 和本地证据给出 `suggestedSkills`。把 codex 换成实际宿主，项目安装优先于全局安装。省略宿主时只列项目候选，`needsHostCheck: true` 表示还需核实来源。没有匹配项时返回 `[]`。可用 `truss init --skills quality` 选装三个质量专项。

`reasons` 是原因名数组。例如 `["stage", "repeated-bugfix"]` 表示阶段匹配且有重复修复线索。阶段取顶层 `phase`，复盘依据按 `action` 查对应的 `nextSteps` 项，查询变更时查 `acceptance.nextSteps`。主技能核实入口、条件与授权，同一任务复用已有判断。相同路径的两次修复可能根因不同，先写失败测试再实现也可能产生修订记录。

| 领域 | 动作 | 提供的判断 |
|---|---|---|
| product | `grilling` | 逐轮追问模糊需求，拷问设计或重构计划 |
| product | `prd` | 产品简报、PRD、增量需求提案，核查价值和验收标准 |
| architecture | `architecture` | 服务拆分与系统边界，新建工程骨架，从既有代码梳理架构 |
| architecture | `poc` | 技术可行性、集成、性能和成本假设的实验设计与实跑 |
| architecture | `engineering` | 查找、组合和改进可复用的工程模式 |
| architecture | `plan` | 生成和修订开发计划，拆分任务、分析依赖与并行条件、核对验收覆盖 |
| architecture | `apply` | 按需求直接实施或接续计划，逐批编码、验证和更新任务进度 |
| design | `design` | 设计系统提炼，交互原型与 Pencil 画布，视觉还原核查 |
| contracts | `api-data` | API、OpenAPI、Electron IPC 与事件契约，数据模型、Schema、索引与迁移 |
| contracts | `implspec` | 页面、服务、模块的实现规范，规则引用、状态转换与布局核实 |
| testing | `testing` | 测试设计与执行，缺陷回归、不变量证明与属性测试 |
| testing | `qa` | 浏览器 QA、交互体验验收、基线对比与缺陷复测 |
| review | `review` | 代码审查、指定差异内的精简改动、独立复核 |
| quality | `mistake-to-guard` | 从重复纠错中找出共同根因，用历史错误验证新约束 |
| quality | `faster-100x` | 获准优化后复用可比基线，实测热点和架构提速收益 |
| quality | `halve-codebase` | 明确要求系统性瘦身时，在授权范围内精简并验证等价 |

单独使用时可直接给目标、源码和验收条件。例如“从源码补齐退款服务规范”由 `implspec` 定位入口与调用者，有单元清单时直接沿用。“能否快十倍”由 `poc` 交付实验证据。已有原文足够时直接引用，需要定位项目资料时用 `truss context`。

CLI 从内置主技能和专业技能各自的 `scripts/` 目录直接发现公开工具。只有直属的常规 `.mjs` 文件可作为入口，工具名由小写英文字母组成，单词间用单个连字符分隔。`*.test.mjs`、符号链接和子目录中的文件均不公开。参数原样传给工具，路径相对当前工作目录。

| 动作 | 工具 |
|---|---|
| main | `check-specs` |
| plan | `check-plan` |
| architecture | `check-baseline` |
| design | `build`、`fonts`、`serve`、`web-qa`、`style-detect` |
| implspec | `production`、`check-module-format`、`check-service-format`、`check-view-format`、`check-view-layout`、`merge-unit-spec`、`build-view-prototype` |
| prd | `check-proposal` |

在本仓库根目录可用视频混剪示例练习只读查询和专项检查。示例包含项目规范、两份历史变更和原型。历史任务勾选反映当时的记录。

```sh
node bin/truss.mjs change list --root examples/video-mixer
node bin/truss.mjs change show project-rename-copy --root examples/video-mixer
node bin/truss.mjs tool main check-specs --root examples/video-mixer/truss
node bin/truss.mjs tool architecture check-baseline --root examples/video-mixer/truss
```

上面常规命令的 `--root` 指向项目，两个专项工具的 `--root` 指向规范工作区。工具 ID 见表中第一列，例如 `plan` 对应 `truss-plan`，`main` 对应主技能。

## 项目资料与检索

空项目初始化后会有宿主指引、项目配置和六份 YAML 模板。其他目录随首份内容产生。

| 路径 | 内容 | 维护者 |
|---|---|---|
| `truss/config.yaml` | 项目默认 Schema、验收规则、检查命令和影响范围 | 人或 Agent |
| `truss/schemas/<名称>.yaml` | `feature`、`api-change`、`ui-change`、`data-migration`、`bugfix` 和通用模板 `default` | 初始化补齐缺少的文件，团队按需维护 |
| `truss/specs/` | 已生效的长期规则与实现单元主规范 | Agent，`publish` 写入 |
| `truss/specs/index.md` | 单元索引 | Agent，`publish` 核对 |
| `truss/knowledge/` | 有实测依据的项目经验 | Agent |
| `truss/poc/<主题>/` | 验证卡、实验代码、轮次记录、附件和汇总报告 | Agent 与 POC 运行器 |
| `truss/changes/<name>/` | 进行中的变更 | CLI 维护含产物信息的 `change.md`，Agent 编写交付文件 |
| `truss/changes/archive/<日期>-<name>/` | 归档资料，发布结果按 `state` 核实 | `publish` 移动 |

`truss context` 在查询时从实际文件提取标题、正文、路径和引用，不维护索引缓存。

| 来源 | 范围 |
|---|---|
| `spec` | `truss/specs/**/*.md`，要求正文非空且 `status` 为 `effective` 或缺省 |
| `knowledge` | `truss/knowledge/**/*.md`，`status` 为 `active`、`effective` 或缺省 |
| `change` | `truss/changes/**/*.md`，含归档目录 |
| `poc` | `truss/poc/*/poc-report.md`，按报告中的相对链接追溯实验依据 |
| `project` | `**/README*.md` 与 `**/{docs,handbook,adr}/**/*.md`，Git 项目只取可见文件 |

默认来源是 `spec`、`knowledge`、`poc` 和 `project`，`--source all` 加上 `change`，`--change <name>` 只读指定变更。查询词按中文分词后匹配标题、路径、标签和正文，命中标题权重加倍，省略查询词时返回来源内的全部文档。`--limit` 默认 10。规范和知识文档的 `paths`、`tags`、`evidence`、`dependencies` 字段类型不符时返回 `CONTEXT`。
`truss context --source poc <关键词>` 查找实验结论。实验资料独立于业务改动，记录实验轮次和报告不会使已有的业务检查证据过期。

指定 `--path <文件>` 时，结果限定在与该文件相关的文档。声明了 `paths` 的文档按 `paths` 匹配，未声明 `paths` 的文档要在正文里引用或提到该文件。文档本身就是该路径时直接入选。

```sh
truss context 退款 --source spec --limit 5
truss context --source knowledge --path src/orders/refund.ts
truss context --source poc 幂等
truss context --change refund 退款
truss context --source all 退款
```

`total` 为命中总数，`results` 为当前返回的记录。先按 `path` 和 `line` 回查原文，沿 `references` 查看相邻依据。需要定位未完成的方案时带 `--change`。查项目现行行为时优先看 `spec` 及调用方。

规范和知识文档的文件头可以声明适用范围。将下例保存到 `truss/knowledge/refund.md`，根据项目替换证据路径与实际依赖版本，并在第二条分隔线下填写结论、适用条件和复验步骤。

```yaml
---
title: 退款金额舍入
status: effective
paths: [src/orders/**]
tags: [refund]
evidence: [test/payment.js]
dependencies: {sdk: '^1.1.0'}
---
```

`evidence` 指向的文件不存在，或 `dependencies` 里的版本与根 `package.json` 声明不一致时，结果的 `needsReview` 为 `true`，`reviewReasons` 列出原因。

路径中含 `private`、`secret`、`secrets`、`credentials`、`node_modules`、`vendor` 这些片段的文件不参与检索。

## 配置验收规则

在项目根目录的 `truss/config.yaml` 中声明检查。已有 `package.json` 且定义了 `scripts.test` 时，CLI 在没有匹配检查或存在未覆盖改动时会选取 `npm test`。其他项目可以直接配置项目已有的测试入口。下例假设项目已提供两个 npm 脚本。

```yaml
checks:
  refund-tests:
    command: [npm, run, test:refund]
    inputs: [src/orders/**, tests/orders/**, package.json, package-lock.json]
  client-tests:
    command: [npm, run, test:client]
rules:
  refund:
    paths: [src/orders/**, tests/orders/**]
    contracts: [api/refund.openapi.yaml]
    consumers: [src/client/**]
    checks: [refund-tests, client-tests]
    review: true
```

| 配置项 | 如何填写 |
|---|---|
| `checks.<id>.command` | 非空参数数组，首项是可执行文件。复杂流程放进项目已有的脚本入口。 |
| `checks.<id>.inputs` | 可选的输入路径模式，决定证据复用范围。省略时按完整候选版本核对。 |
| `rules.<id>.paths` | 必填的非空项目相对路径模式列表。 |
| `contracts`、`consumers` | 可选的契约与消费方路径。与 `paths` 中任意一项命中都会触发该规则。 |
| `rules.<id>.checks` | 非空检查 ID 数组，每个 ID 都应在 `checks` 中定义。 |
| `rules.<id>.review` | 设为 `true` 时，该规则命中后要求独立复核。 |

用 `truss impact` 查看实际命中的检查。改动公共契约时为它声明匹配规则。Git 基线与当前配置存在差异时，CLI 同时考虑两个版本的要求。检查在含待发布规则的情况下使用隔离候选目录，共享项目根的 `node_modules`。此类检查需要能在独立目录运行，依赖的数据应进入候选输入。

## 日常小修

宿主 Agent 按项目指引判断是否跟踪。已明确归属的工作沿用原 Change。局部问题可以在本次独立修复和验证时，直接处理即可。比如修复按钮重复提交并补一条回归测试，项目配置的默认 Schema 只在创建 Change 时参与选择。

用户要求跟踪、需要跨会话接续、多个模块要协调交付，或涉及公共契约变更、存量数据迁移和长期规范发布时，创建 Change。排查中发现这些情况时，先把已有修改、验证结果和剩余工作记入对应变更，再继续实施。

即时修复后先查看影响，再执行检查，最后一条命令演示如何只读复查证据。

```sh
truss impact
truss check --run
truss check
```

Git 项目可用 `--base main` 指定集成分支，首次创建长期变更时可以用 `truss change create refund --goal '支持多次部分退款' --base main` 绑定。基线前进时合入最新目标再验收。无 Git 项目按当前可见文件评估，省略 `--base`。

`impact` 的返回包含这些字段。

| 字段 | 含义 |
|---|---|
| `base` | 比较起点，干净工作区的首次检查取上一次提交 |
| `changed` | 起点以来的改动文件，含未跟踪文件 |
| `affected` | 命中的规则及各自命中的文件、契约和消费者 |
| `requiredChecks` | 必检项 |
| `review` | 是否需要独立复核 |
| `unresolved` | 待澄清项 |

`check` 在 `impact` 的基础上返回 `version`（候选输入版本）、`reviewVersion`（复核绑定版本）、`results`、`completed` 和 `errors`。退出码 0 表示全部通过。单独运行 `check` 只读核对证据，`executed` 和 `reused` 均为空。

传入 `--change <name>` 时，`check` 额外返回两个非阻断数组（未传 `--change` 时不返回）：

| 字段 | 含义 |
|---|---|
| `affectedKnowledge` | 生效知识中 `paths`（glob）或 `evidence` 命中本次 `changed` 文件的条目，含 `path`、`title`、`matchedFiles` |
| `staleKnowledge` | 生效知识中触发复核的条目（如 `evidence` 文件缺失或 `dependencies` 声明版本漂移），含 `path`、`title`、`reviewReasons` |

两者只扫描 `truss/knowledge/` 中 `status` 为缺失、`active` 或 `effective` 的条目，无命中或无知识目录时为 `[]`。它们不影响 `ok`、`version` 和 `reviewVersion`，可按需据此核实并更新旧知识。

`check --run` 逐项复用当前工作树内版本、命令和日志均有效的成功证据。实跑项见 `executed`，复用项见 `reused`。例如修复客户端后再次执行 `truss check --change refund --run`，若文档检查的输入未变，结果可能包含以下字段。

```json
{"executed":["client"],"reused":["docs"],"nextSteps":[]}
```

外部服务状态等未纳入输入的因素发生变化，或要求全部重新实测时，使用 `truss check --change refund --run --force`。实际执行会更新复核版本。

按顺序处理 `nextSteps` 中的必需步骤。先处理 `update-base`（合入目标基线）、`resolve-policy`（补齐映射）或 `retry-snapshot`（稳定候选）。按 `repair-check` 的检查名核对失败日志并修复，再与 `run-checks` 指出的缺失或过期项一起执行一次 `--run`。仅剩 `request-review` 时直接进入[独立复核](#独立复核)。

`check --change` 与 `change publish` 同样接受 `--host <宿主>`，在 `nextSteps` 末尾列出 `blocking: false` 的复盘建议。查询已有验收结果时可查 `acceptance.nextSteps`。这些动作与 `suggestedSkills` 共用同一组证据。验收看 `ok`，发布条件看 `change show` 的 `state`。

- `repeated-bugfix` 表示本次涉及的同一文件或实现单元累计有至少两个独立的 `bugfix`，当前修复也计一次。按 `matches` 回查变更名。Git 归档以有比较基线的实改路径为准，缺少快照时查计划的文件声明。模块依据登记或变更目录下的单元 ID。
- `rework` 表示同一检查命令有日志可核对的非零退出，随后输入版本变化并通过。`checks` 中的 `from` 和 `to` 固定指向失败版本与首次修复版本。后续正常通过沿用这对版本。再次失败并修复后更新，同版重试不产生新事件。

证据按输入版本缓存。检查声明 `inputs` 后，范围外的改动可以复用已有结果。关联文件、变更设计或规则草稿变动会让对应证据变成 `stale`。

| `results[].status` | 下一步 |
|---|---|
| `passed` | 核对其余必检项和 `unresolved` |
| `missing` | 执行检查或补齐复核回执，确认日志可读 |
| `stale` | 核实输入或命令变化，对当前候选重新验收 |
| `failed` | 读取 `evidence.log`，核对 `command`、`exit` 和 `signal`，修正后重跑 |

## 独立复核

命中 `review: true` 的规则、修改公共契约或改变验收配置都可能要求独立复核。自动识别的路径包括 `**/*openapi*`、`**/*.proto`、`**/migrations/**`、`**/schema.prisma`、`**/*.graphql` 和 `**/*.graphqls`。也可在创建变更时加 `--review`，或执行检查时主动绑定。

```sh
truss check --change refund --run --review
```

如果普通检查均已通过、`unresolved` 为空，且只剩 `independent-review` 为 `missing`，此时返回 `ok: false` 是等待回执的信号。把本次输出、原始日志、实际代码差异和验收条件交给独立评审者。

需要独立复核时，把 `reviewVersion` 交给未参与本次设计与实施的一方，核对实际差异和原始日志后提供 JSON 回执。`verdict` 只接受 `PASS`，字段缺失或取值不符时返回 `INVALID`。本次没有复核要求时，提交回执不会产生 `independent-review` 项。

```json
{"version":"检查输出中的 reviewVersion","reviewer":"复核者身份","verdict":"PASS","findings":"复核范围、结论和证据引用"}
```

```sh
truss check --change refund --receipt truss/changes/refund/evidence/review.json
truss check --change refund
```

上例使用评审者提供的真实回执。回执放在变更的 `evidence/` 下，避免写入回执本身改变候选版本。即时任务使用项目外的回执文件，并在两次命令中都指定 `--review`，例如 `truss check --review --receipt /path/to/review.json`。

回执版本与当前 `reviewVersion` 不符时返回 `STALE_REVIEW`。同一候选全部复用时保留有效复核。候选版本改变或实跑任何检查后，按新版本独立复核。复核人的独立性由宿主和团队验证，CLI 只核对版本、字段和已有检查结果。

## 跨会话变更

跨模块、跨会话或需要发布规范的工作按名称保存变更。新项目默认 `schema: auto`，Agent 创建前读取 `truss change schema`，先匹配场景预设。下面用退款需求演示终端里的显式选择。

```sh
truss change schema
truss change create refund --goal '支持多次部分退款' --schema feature --include api,data-model
truss change show refund
```

此例先写提案，再并行准备接口与数据模型，最后依次编写测试用例和计划。项目需要统一采用新功能模板时，在 `truss/config.yaml` 设置 `schema: feature`。

需要定制产物或执行项目 Auto 约束时，使用 `--schema auto`。直接运行 CLI 并省略 `--schema` 时，CLI 读取项目默认值。返回 `define-schema` 后，结合 `presets`、`registry`、`constraints` 编写并提交本次定义。`registry` 汇总内置与项目级技能，出现同名候选时由 Agent 选择 `source`。详见[五种内置预设与 Auto 教程](custom-schema.md)。

```text
truss/changes/refund/
├── change.md                          目标、基线、产物依赖或 Auto 定义、复核要求、发布登记、证据
├── design.md、proposal.md、testcase.md  候选设计与需求依据
├── plan.md                            执行清单
├── units/<unit-id>/spec.md            单元规范，完整或增量
├── units/<unit-id>/prototype.html     页面单元原型
├── rules/<文件>.md                    待发布规则草稿
└── evidence/                          独立复核回执
```

`change.md` 的目标、起始提交、目标分支、复核要求、产物配置和正文参与验收。修改依赖或 Auto 定义会使旧证据过期。`check --run` 和 `check --receipt` 写回 `evidence` 前核对最新输入。YAML 注释、发布登记、发布标志与证据更新不影响验收版本。YAML 语法错误按报错中的文件路径、行号和列号修复。

已知名称直接查询目标和状态。按任务引用读原文，缺少依据时再用 `truss context --change refund 退款上限` 定位。名称未知或需要总览时用 `truss change list`。只接续唯一匹配的受管活跃变更。指定名称找不到、目标不符或有歧义时请用户确认，禁止自动改选或新建。已归档记录只供追溯，发布中断按原名恢复。查询进度只读。

```sh
truss change show refund
```

`change list` 按目录分组，`progress` 给出任务总数、完成数和剩余数。`change show` 的 `files` 相对该变更目录。`truss-apply` 用 `plan.ready` 选取下一批，按 `plan.tasks` 的编号、标题、行号、文件与引用回查原文，按 `plan.blocked` 核实等待原因。实测后核对原文再勾选，重读进度。

| state | 处理方式 |
|---|---|
| planning | 确定交付范围，按需编写计划 |
| blocked | 根据错误、依赖和计划诊断修正输入 |
| implementing | 按就绪批次继续执行 |
| verifying | 检查 `acceptance` 里的未决项和证据状态 |
| publishable | 验收有效，按用户要求进入发布预检 |
| interrupted | 核实中断原因，按原变更名重跑发布 |
| archived | 查询历史交付记录 |
| unmanaged | 核实目录归属和缺失的变更记录 |

宿主需要实施技能时，运行 `truss doctor --host codex --skills id:apply`。`handoffs` 按宿主返回缺失或需修复的能力及安装参数，处理后从同一变更接续。

### 声明产物依赖与修订

Auto 变更用 `truss change schema <名称> --file <定义文件>` 提交定义。修订以 `change show` 的 `artifacts` 和已有的 `decisions` 为底稿，提交完整定义时追加 `--revision <schemaRevision>`。项目语义规则逐条记录判断和理由，路径规则由 CLI 根据实际改动核对。缺少定义或项目必需项会阻止验收和发布。

命名模板由 Agent 判断 `when`，CLI 按 ID 生成清单并检查 `required` 和依赖。用 `truss change create login-ui --goal '调整登录页' --schema default --include prototype` 选择原型，模板自动加入必需的计划。需要新增接口时运行 `truss change scope login-ui --include api`。

`skill`、`template`、`instruction` 和 `validate` 可分别省略。`skill` 可以建议第三方技能，宿主缺少该技能时提示并自主完成。`change show` 的 `dependencies.items` 给出建议技能、模板位置、补充要求及专项校验结果。`repair-artifacts` 表示要按 `validation.errors` 修订产物，再重新验收。详见[可选配置与示例](custom-schema.md#分别指定技能模板要求和校验器)。

三种模式都把本次选定的产物放在 `change.md` 的 `artifacts`。每项保存输出文件 `output` 和直接前置路径 `deps`。命名模板的当前候选见 `change show` 的 `candidates`。以下是路径映射模板的编译结果。

```yaml
schema: refund-flow
artifacts:
  api.md: {output: api.md, deps: [proposal.md]}
  design.md: {output: design.md, deps: [proposal.md]}
  plan.md: {output: plan.md, deps: [api.md, design.md]}
```

用 `truss change scope refund --add-dep plan.md:review.md` 让计划等待评审文件。换用 `--remove-dep plan.md:review.md` 可移除关系并保留文件。两个选项都可重复。

如列表提示 `ARTIFACT` 且缺少统一清单，旧归档可按目录查阅原文。进行中的变更需按当前格式重建清单。CLI 只从 `change.md` 读取产物声明。

`dependencies.items` 列出文件及其直接阻塞，`dependencies.batches` 给出补齐顺序。此例从缺少全部文件开始，先写提案，再并行准备接口和设计，最后编写计划。缺失或循环依赖会阻断发布。

用 `truss change show refund --path api.md` 查看 `impact.files` 和 `impact.tasks`。按声明与任务引用查下游，核实未声明的语义影响，修订测试与计划，重新打开需要复验的任务，再用 `check --change refund` 核对证据。

### 登记发布目标

整份规则用 `--rule` 登记，目标是 `truss/specs/` 下相对路径的 Markdown 文件，不能是 `index.md`。

```sh
truss change stage refund --rule refund.md
```

返回 `draft`、`dest`、`current` 和 `baseline`。`current` 是登记时刻目标文件的指纹，目标尚不存在时为 `absent`。首次登记时会把目标原文复制到 `rules/refund.md` 作为草稿，草稿已存在时保留内容。别的变更先改了同一目标时，`impact` 和 `check` 报 `CONFLICT`，此时 `change stage` 照常返回最新的 `current` 和原基线。

处理方式是对照 `dest` 的生效原文合并草稿，把这次返回的 `current` 传给 `--refresh` 更新基线，再重新运行 `check --change <name> --run`。`--refresh` 传入的值与当前指纹不符时返回 `CONFLICT`，需要重新运行 `change stage` 查看最新值。

新增实现单元用 `--unit` 登记，同时需要在 `truss/specs/index.md` 登记该单元。

```sh
truss change stage refund --unit order-service-refund --to features/refund/order-service-refund.md
```

修改已有主规范写成增量规范，标题以「（增量）」结尾，由索引定位基准，不需要登记目标。新单元目标必须尚不存在。

索引表格的必需列是「单元 ID」和「主规范」，可选列是「类型」「状态」「原型」。类型取 `view`、`service`、`module`，缺省时按单元 ID 中的片段推断。状态取 `active`、`deprecated` 或 `replaced-by:<目标ID>`。主规范的一级标题要包含单元 ID 且不以「（增量）」结尾。

### 验收与发布

```sh
truss impact --change refund
truss check --change refund --run
truss change publish refund
```

`check --change <name> --run --review` 或 `--base <ref>` 追加持久要求，只读查询收到新增约束时返回 `READ_ONLY`。

用户要求完整交付或发布时执行 `publish`。在锁内核对依赖、验收、计划和索引登记，在隔离目录预演链接改写、单元合并、原型与规则写入，检查候选规范。复核输入后正式归档和写入，回读索引、记录证据与基线。核对 `ok`、`archivedAs`、`dir`、`rewrittenLinks`、`units`、`rules`、`indexErrors` 和 `evidence`，以及非阻断的 `affectedKnowledge` 和 `staleKnowledge`（含义同 `check --change`）。发布后按[归档与同步](../skills/truss/references/publication.md)按需更新命中的旧知识、同步项目权威文档或沉淀可复用经验，无新增时直接结束。

验收不通过时 `publish` 直接返回 `check` 的结果。`plan.md` 存在时，任务未全部完成返回 `INCOMPLETE`。单元未在索引登记为指向目标路径的活跃主规范时返回 `UNIT_INDEX`。

中断后用原命令重跑。目录已在归档位置时跳过移动，已合并的单元返回 `skipped`，已写入的规则按内容一致跳过。

发布后规则出现在 `truss context --source spec` 的结果里，变更出现在 `change list` 的 `archived` 中。

### 生成与校验开发计划

向宿主说明“用 truss-plan 根据 refund 变更的需求、实现规范和代码生成开发计划，标明可并行任务”。[计划技能](../skills/truss-plan/SKILL.md) 引导 Agent 编写 `truss/changes/refund/plan.md` 并校验。变更目录有计划时，`publish` 会检查格式和完成度。单独校验用以下命令。

```sh
truss tool plan check-plan truss/changes/refund
```

任务写成清单项，编号在分组标题 `## N. 标题` 下用 `N.M`，不分组时用 `N.`。任务项可以带「文件」「依赖」「引用」「技能」「验证」字段，「文件」是项目内的具体路径，「依赖」写前置编号或「无（可并行）」，「引用」写成 `文件路径 :: "锚点"`。

返回 `total`、`done`、`groups`，无错误时附带 `ready`（当前可并行派发的任务）和 `blocked`（等待中的任务及等待的组、任务或文件冲突）。变更目录有 `testcase.md` 时返回 `coverage`，`units/*/prototype.html` 存在时返回 `sceneCoverage`，两者都列出未被任何任务引用的用例和画面。见[计划模板](../skills/truss-plan/references/plan-template.md)与[计划示例](../skills/truss-plan/references/examples.md)。

## 自我维护

Agent 在交付后判断一条经验该维护在哪里。

| 发现的内容 | 维护位置 |
|---|---|
| 当前项目特有的行为或限制 | `truss/knowledge/` 或项目原有文档 |
| 已确认的长期业务规则 | `truss/specs/`，经变更发布 |
| 跨项目可复用的工程模式 | `truss-engineering` 的 `patterns/` |
| 某个专业技能遗漏的判断 | 对应技能的 SKILL.md 或 references |
| 检查器放过可由输入确定的反例 | 对应脚本和它的回归用例 |

源码仓库可写时直接修订，只持有安装副本时给出目标位置和可直接采纳的修订。同一份证据只复盘一次。

## 常见返回码

| 代码 | 触发条件 | 处理 |
|---|---|---|
| `COMMAND` / `ACTION` / `ARGUMENT` | 命令、子命令或必填参数无效 | 按 `fix` 修正 |
| `SKILL` | 技能目录名、`name`、描述或正文不合规 | 核对目录名与 frontmatter |
| `RESOURCE` | 技能引用的资料缺失或路径无效 | 从引用所在的 Markdown 核对相对路径，确认目标在本技能目录内，且本技能或主技能有对应文件 |
| `SCHEMA_REQUIRED` / `SCHEMA_DECISION` | Auto 缺少定义或项目语义规则判断 | 提交定义，逐条核对 `decisions` 的条件原文、结论和依据 |
| `ARTIFACT_SOURCE` | 产物来源有多个候选或指定来源无效 | 从 `change schema` 的 `registry` 中选择并填写 `source` |
| `TOOL` | 未找到指定的公开工具，或工具被信号中断 | 按 `fix` 核对技能 ID、可用工具或运行环境 |
| `LINK` | 受管路径指向工作区外或经过软链 | 使用真实目录 |
| `SOURCE` / `LIMIT` / `PATH` / `CONTEXT` | 检索参数无效，或文档文件头字段类型不符 | 按 `fix` 修正 |
| `BASE` | 基线引用无法解析 | 使用指向已有提交的引用 |
| `CHANGE` / `MISSING` / `EXISTS` / `GOAL` | 变更名不合法、不存在、已存在，或缺少目标 | 用 `change list` 核对，`--goal` 指明目标 |
| `RULE` / `RULE_TARGET` | 规则目标路径无效，或被单元主规范与原型占用 | 指定 `specs` 下非 `index.md` 的 Markdown |
| `CONFLICT` | 定义版本、规则基线、索引或归档目录冲突 | 按 `fix` 合并后重试。修订 Auto 时重读 `schemaRevision` |
| `READ_ONLY` | 只读查询试图新增验收要求 | 改用 `check --run` |
| `PENDING` / `STALE_REVIEW` | 复核缺少有效实测，或回执版本不符 | 完成检查后重新取得复核 |
| `PLAN` / `INCOMPLETE` | 计划格式有误或任务未完成 | 按报告修正 `plan.md` |
| `ARTIFACT` / `ARTIFACT_CYCLE` | 缺少声明的文件或依赖成环 | 用 `change show` 看补齐批次，按报错路径消除循环 |
| `SCHEMA` / `ARTIFACT_ID` / `ARTIFACT_REQUIRED` | 模板、绑定或产物范围错误 | 核对当前模板和已选清单，恢复必需项及其前置 |
| `UNIT_PROTO` / `UNIT_TITLE` | 原型登记或主规范标题与单元不一致 | 核对索引、HTML 路径与一级标题中的单元 ID |
| `BROKEN_LINK` / `BROKEN_ANCHOR` | 发布预检发现无效链接或锚点 | 按 `where` 核实正式规范、单元引用及归档后的相对路径 |
| `UNIT` / `UNIT_BASE` / `UNIT_INDEX` / `UNIT_TARGET` | 单元目录、基准、索引登记或发布目标有问题 | 按 `fix` 修正后重跑 |
| `BLOCKED` | `check` 结果含未通过项或待澄清项 | 处理 `unresolved` 和未通过项 |
| `ARCHIVE_PROGRESS_CONFLICT` | 归档进度记录与实际文件不符 | 保留现场，核对输入、目标和已合并内容后重跑 |
| `INVALID` | 输入未通过结构校验 | 按 `message` 修正字段 |
| `ELOCKED` | 另一个写入进程持有锁 | 等待当前写入结束后重试同一命令 |

## 排查问题

| 现象 | 检查和恢复方法 |
|---|---|
| 终端能运行，Agent 找不到命令 | 在宿主终端运行 `node -v`、`npm root --global` 和 `truss --help`，核实使用同一套 Node 与 npm 环境。出现 `RegExp.escape is not a function` 时切换到 Node.js 24 或更高版本并重新打开会话。 |
| 找不到计划或实施技能 | 在实际安装范围执行 `truss doctor --host codex --skills plan,apply`，用户级加 `--global`。按 `handoffs[].command` 修复并复查。 |
| 安装遇到定制冲突 | 按 `files` 或错误路径备份定制资料，核实需保留的内容，移开冲突文件后重新安装。 |
| `impact` 成功但验收受阻 | 检查 `unresolved`、检查定义和消费方覆盖，随后用相同变更名执行 `check --run`。 |
| 已经勾完任务，仍显示待验收 | 用 `check --change <名称>` 查看 `nextSteps`。仅缺复核时直接交独立复核者核验。 |
| 发布预检失败 | 打开 `errors` 指向的目标，核对规则、单元、原型和链接。修订草稿或索引后重新验收，再按原名发布。 |
| 目录已移动，状态为 `interrupted` | 保留 `archive-progress.json` 和待写文件。核对错误及人工改动后重跑 `change publish <名称>`，用 `ok` 和 `change show` 确认最终状态。 |

## 仓库开发

```sh
npm install --no-package-lock
npm test
node scripts/sync-skills.mjs --check
node scripts/sync-skills.mjs --test
```

`npm test` 跑 `test/*.test.mjs`。`node scripts/sync-skills.mjs --check` 校验本地受管副本，`--test` 跑全部技能脚本的测试。发布包内容由 `package.json` 的 `files` 决定，`npm pack` 后在隔离目录安装可以核实四宿主的选装和按需读取。技能目录与通用资料的维护规则见 [维护说明](extending.md)。
