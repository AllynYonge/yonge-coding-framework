---
name: project-context
description: |
  读取项目上下文并维护知识库。读取：当前变更产物、功能模块主规范、架构规范、POC 报告、知识库（工程知识与业务知识），返回回答与引用；范围是主题或自然语言问题时，在检索目录中做关键词与向量混合检索。沉淀：把踩坑经验、技巧与业务知识（业务背景、平台规则、客户约束、决策原因）整理为结构化知识文档，存入 openspec/specs/knowledge/。
  其他 pmcoder 技能在动笔前调用本技能读取；编码、需求与方案设计任务涉及已有模块、组件、库或业务领域时，也应先用本技能查一遍，按任务需要选择来源，读到够用即停。流程中产生踩坑经验、技巧或业务知识时直接调用本技能沉淀，用户没有明说也应触发。
  触发词：查知识、搜knowledge、有没有关于X的经验、找经验、查文档、项目现状、已有规范、配置检索目录、向量化目录、沉淀知识、记录踩坑、记录技巧、trick、业务知识、记录业务规则背景/知识、保存项目知识、记录项目知识、整理知识库、精简文档、合并文档。
---
# 项目上下文：读取与知识沉淀

| 操作 | 什么时候 | 怎么做 |
|---|---|---|
| 读取 | 调用方要了解项目现状、已有规范或经验 | 按下文「输入」至「检索项目上下文」执行 |
| 沉淀 | 流程中产生踩坑经验、技巧或业务知识，或用户要求记录、更新知识 | 按 [references/deposit.md](references/deposit.md) 执行 |
| 整理 | 读取或沉淀时发现知识文档需要整理，或用户要求整理知识库 | 按 [references/curate.md](references/curate.md) 先列出建议，用户同意后执行 |

读取的目的：复用已有的术语、实体、状态枚举和约定，避免把已有内容当成空白重新定义；提前发现冲突；避免重复踩坑、重复问用户。读到够用为止，不预加载。

## 输入

| 参数 | 含义 |
|---|---|
| 任务 | 调用方要完成什么，一句话 |
| 范围 | 变更名、模块名、单元 ID、组件或技术主题；缺省时从用户请求推断，推断不出就向调用方说明缺什么 |
| 来源 | `change`、`feature`、`architecture`、`poc`、`knowledge` 中的一项或多项（各来源的路径见「读取规则」的「来源表」）；用户直接提问（如"有没有关于 X 的经验"）时取 `knowledge` |

## 选择执行方式

任务、范围、来源三项确定后，在动手前决定由谁执行，执行中不再切换（已读入主会话的内容不会因为改派而移出）。委派不减少总消耗：子代理要重做同样的检索，再加上派发与交接，总 token 与耗时都高于直接执行。它只减少落进主会话的原文；这部分在调用方后续每一轮都会再发送一遍，所以只有原文量大、调用方在本会话里还有较长的后续工作时，委派才划算。拿不准时直接执行。

- **主代理直接执行**：范围是单个问题、术语、标识或已知路径，一次检索或按路径读取就能拿到答案；或者调用方拿到结果后很快结束。
  - 按「读取规则」执行，不必读取 `agents/context-searcher.md`。只有来源包含 `change` 或范围里有变更名时，才运行 `openspec list --json` / `openspec status --change "<变更名>" --json` 取得变更目录。
  - 按「输出格式」返回「回答」「引用」。
  - 需要用户选择或补充配置时，直接询问用户或按 first-time-setup 完成设置，然后继续执行。
- **委派子代理**：范围要跨多个模块或来源汇总、比对多份文档，预计读入的原文会明显占用主会话上下文，且调用方在本会话里还有较长的后续工作。按「检索项目上下文」的委派调用卡派发。

返回结果只用于理解：冲突由调用方在自己的澄清环节解决；调用方要修改某个文件之前，必须重新读取该文件的当前内容。

## 读取规则

主代理直接执行与 `context-searcher` 子代理共用本节。检索的成本主要来自工具调用的轮数：每多一轮，已读的全部内容都会再发送一遍。所以先用一次能直接拿到答案原文的方式，不先列目录、再逐个打开文件。

**什么时候算查完**：范围划定要查的问题，任务只用来判断哪些内容相关。范围里的每个问题都有可引用的原文，或已确认在检索范围内没有，就停止并返回。对已经命中的内容再用 Grep、`sed` 核对，或沿着任务去查范围之外的主题，都不会让结论更可靠，只会增加轮数。配置、目录是否存在不必预先检查：`search.py` 会在输出里报告配置缺失与范围无效，出错时再按提示处理。

### 来源表

路径为默认值；`openspec status` 或 `openspec instructions` 返回了根目录字段（如 `changeRoot`、`specsRoot`）时以返回值为准。

| 来源 | 路径 | 按路径读取时怎么读 |
|---|---|---|
| `change` | `openspec/changes/{变更名}/` 下的 `proposal.md`、`specs/{unit-id}/spec.md`（unit-id 格式 `{domain}-{dev-type}-{feature}`；view 单元另有 `prototype.html`）、`data-model.md`、`api.md` / `ipc.md`、`testcase.md`、`tasks.md` | 先 `ls`，只读范围内的文件；同批产物优先于主规范。需要排查并行变更时，读 `openspec list --json` 里其他进行中变更中与范围重叠的产物 |
| `feature` | `openspec/specs/features/feature-index.md`，以及 `{module}/`（module 为语义化 kebab-case，如 `project-management`）下的 `requirement.md`、`feature-arch.md`、`data-model.md`、`api.md` / `ipc.md`、`units/{unit-id}/spec.md`（view 单元另有 `{unit-id}.html`） | 先读索引定位模块，再读该模块内范围所需的文件；新模块在索引中不存在时跳过 |
| `architecture` | `openspec/specs/architecture/project/project-arch-spec.md`（项目架构文档）、`system/system-arch-spec.md`（系统架构文档） | 存在才读，读与任务有关的章节 |
| `poc` | `openspec/specs/poc/{主题}/poc-report.md`（验证报告）；`poc/{主题}/` 下的 `cards.md` 与 `{假设编号}/README.md`（踩过的坑、正式开发参考、结论的适用条件） | 列目录后按技术主题定位 |
| `knowledge` | `openspec/specs/knowledge/` | 按 [references/knowledge.md](references/knowledge.md) 执行 |

### 读取方式

来源决定在哪里找，范围的形态决定怎么找。来源路径落在 EXTEND.md 的 `directories` 内才算「在检索目录内」；不确定时直接运行 `search.py`，它会报告范围是否有效。

| 范围形态 | 例子 | 在检索目录内 | 不在检索目录内 |
|---|---|---|---|
| 能直接对应到路径的标识 | 变更名、模块名、unit-id、文件路径 | 按来源表读取 | 按来源表读取 |
| 必须逐字命中的词 | 字段名、状态枚举、错误码、接口名、库名 | `search.py --mode keyword` | Grep |
| 主题或自然语言问题 | "退款为什么只支持整单"、"能不能同时导出两个工程" | `search.py`（混合检索） | 先读该来源的索引或目录，再按来源表定位 |

在检索目录内时，`search.py` 替代来源表里「先列目录、再读索引」的定位步骤，不要再用 `ls`、`find`、Grep 逐个排查。范围兼有多种形态时（如"prisma 迁移报错"），先用能直接定位的方式，不够再用下一行的方式。

```bash
uv run <本技能目录>/scripts/search.py "{问题}" [--path {来源路径}] [--filter {key=value}] [--mode keyword]
```

- 问题原样传入，保留否定、条件、时间等限定。多个来源都在检索目录内时不加 `--path`，一次检索覆盖全部；只查一个来源时用 `--path` 限定到该来源的路径。
- 返回的 `snippet` 是命中行附近的原文，`start_line`/`end_line` 是它在文件中的行号。片段已足以回答就直接作答；缺少指代、条件或因果时，按行号用 Read 的 `offset`/`limit` 读前后几十行，不要打开整份文档。
- 一次检索不够时，把缺口改写成更小、更具体的问题再检索；某一轮没有带来新的相关片段就停止。
- 报错、结果为空，或需要 `--filter` 与结果字段的完整说明时，再读 [references/search.md](references/search.md)。

读到标题以「（增量）」结尾的变更内 `spec.md` 时，先用 `openspec schema which "<schemaName>" --json` 取得 schema 目录，再运行 `node "<schema 目录>/scripts/merge-unit-spec.mjs" <实现单元目录>`，以合并后的完整规范作为上下文；增量本身就是本次变更的范围。

### 输出格式

```
检索状态：DONE

### 回答
- {直接回答任务的结论，每条末尾用 [n] 标出依据}

### 引用
- [n] `{path}` § {标题路径} L{起}-{止} — {支撑结论的原文摘录，名称和标识逐字保留}
```

- 「回答」只写任务需要的结论，没有可回答的内容时写「无」。结论必须由「引用」中的原文直接支撑；检索无结果只说明已检索范围内没有，不等于项目里没有。
- 「引用」只列去掉就答不全的条目，摘录只取支撑结论的那一句。没有则写「无」。
- 新读到的内容与调用方已掌握的信息、或已读文档之间，对同一事实的取值或规则相互矛盾且影响结论时，在「回答」里写明两处取值，各自标注引用编号。
- 读到的知识文档存在重复、冗长、过时或结构不符合 [references/knowledge-schema.md](references/knowledge-schema.md) 时，在末尾追加「### 整理线索」，每条写 `{path}` — {问题}；没有就省略。判断标准见 [references/curate.md](references/curate.md) 的「什么时候提出」。
- 无法完成时只输出两行：`检索状态：NEEDS_CONTEXT | BLOCKED` 与 `原因：{卡在哪里、已核实了什么、需要补充什么}`。

## 配置检索目录

`search.py` 检索依赖偏好配置，按顺序检查，命中第一个就停，不合并：

| 路径 | 作用域 |
|---|---|
| `<cwd>/.yonge/.yonge-skills/.project-context/EXTEND.md` | 项目 |
| `~/.yonge/.yonge-skills/.project-context/EXTEND.md` | 用户 |

主代理不预先检查配置。子代理检索时发现 EXTEND.md 不存在或 `directories` 为空，会返回 `NEEDS_CONTEXT`；这时主代理按 [references/config/first-time-setup.md](references/config/first-time-setup.md) 收集检索目录和保存位置，写入 EXTEND.md 后重新派发。用户要求调整检索目录时同样按该文件执行。

**EXTEND.md 字段**：要索引的目录，以及向量模型、服务地址和相似度阈值。结构见 [references/config/preferences-schema.md](references/config/preferences-schema.md)。

**优先级**：CLI 参数 > EXTEND.md > 内置默认值

## 子代理通用调度协议

凡标有 `[委派子代理]` 的步骤，主代理**必须**按以下四步在独立子会话中执行，严禁在当前主会话直接代劳：

1. **按需读取子代理文件**：仅在执行到对应步骤时，读取该步骤指定的 `agents/<name>.md` 文件。
2. **解析调度与输入参数**：
   - 按该文件开头元数据与「1. 调度配置」设置模型档位（`inherit` / `fast` / `strong`，宿主不支持指定模型时回退为 `inherit`）、思考等级（`inherit` / `low` / `medium` / `high`，缺省为 `inherit`，宿主不支持指定思考等级时回退为 `inherit`；pi 中以 `:<等级>` 后缀附在 `subagent` 工具 `model` 参数的模型 ID 之后，如 `provider/id:high`）、上下文隔离（`inherit_context: false`）与文件读写权限。
   - 按「2. 上下文与任务输入」准备允许传递的具名槽位，严禁附带父会话历史或「禁止传递」列出的信息。子代理严禁向用户提问、严禁再次创建子代理。
3. **提取并发送纯提示词**：
   - 仅提取该文件第 4 节 ````prompt` 代码块内的文本，替换其中的 `[占位符]` 后，调用当前宿主环境的原生子代理工具（pi `subagent` / Claude Code `Agent` / Codex 内置子代理 / OpenCode `task`）创建独立任务。
   - 子代理文件不是宿主里已登记的代理，不要按文件名去找或去注册；把替换后的提示词作为任务交给宿主的通用代理。pi 中直接调用 `subagent({ agent: "delegate", task: <提示词>, model: "<模型 ID>:<思考等级>", async: false })`（模型 ID 在宿主中唯一时不必加 provider 前缀，不必为此查看模型配置）：`delegate` 不继承父会话上下文；调用方要拿到结果才能继续，所以同步等待。
   - **严禁**将 ````prompt` 代码块之外的主代理调度与闭环说明传给子代理。
4. **状态验收、去重与降级**：
   - 只采用子代理的最终输出，工具日志与中断前的部分输出不作为结果；等待超时或调度出错时保留原任务排查，不重复派发同一任务；结果用完后停止仍在运行且不再需要的子代理任务。
   - 按该文件「3. 结果验收与状态闭环」核验首行状态码并执行对应分支动作。
   - 若当前环境无法派发子代理，主代理仅使用「允许传递」的信息按同一份 `prompt` 自己执行，并向用户如实声明，严禁声称结果来自独立子代理。

## 检索项目上下文 `[委派子代理]`

- **子代理文件**：`agents/context-searcher.md`
- **触发条件**：「选择执行方式」判断为委派时派发
- **并发与权限**：单任务串行派发；被读取的文档只读，仅 `search.py` 可写入本技能的检索索引
- **传入槽位映射**：
  - `[TASK]` ← 「输入」表的任务
  - `[SCOPE]` ← 「输入」表的范围
  - `[SOURCES]` ← 「输入」表的来源
  - `[KNOWN_FACTS]` ← 调用方已掌握、需要比对冲突的信息，逐字摘录；没有填 `（空）`
  - `[SKILL_DIR]` ← 本技能目录的绝对路径
  - `[PROJECT_ROOT]` ← 当前项目根目录的绝对路径
  - `[USER_CHOICE]` ← 用户对上一次 `NEEDS_CONTEXT` 的答复；首次派发填 `（空）`
- **状态闭环与主流程出口**：按 `agents/context-searcher.md` 第 3 节完成状态验收后，把子代理返回的「回答」「引用」两个章节原样交给调用方，不再补读文件或扩充内容。返回格式以「读取规则」的「输出格式」为准。「整理线索」不交给调用方，由主代理按 [references/curate.md](references/curate.md) 处理。

---

再强调：默认由主代理直接执行；只有原文量大、且调用方还有较长后续工作时才委派 `context-searcher` 子代理；两种方式都只返回足以回答问题的回答与引用；读取时不修改被读取的文档，只维护 `.yonge/.yonge-skills/.project-context/` 下的配置与检索索引；沉淀时只写 `openspec/specs/knowledge/` 下的知识文档，每次写入都告知用户；整理会改动已有文档，必须先经用户同意。