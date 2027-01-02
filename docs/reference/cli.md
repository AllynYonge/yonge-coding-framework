# CLI 命令与机器契约参考

Truss CLI（`truss`）运行在 Node.js 24 及以上版本。常规命令默认以当前工作目录为项目根，可用 `--root <已存在目录>` 指向其他项目。

自动化脚本和上游 Agent 只需读取**进程退出码**与**标准输出 JSON**即可判断下一步动作：

- 退出码 `0` 且 `ok: true`：命令成功或验收通过。
- 退出码 `1` 且 `ok: false`：参数错误、状态冲突、验收未通过或写锁占用。此时查看 `errors[]`（含 `code`、`message`、`fix`）、已完成项 `completed` 以及 `nextSteps`。
- 特例：在交互式终端运行 `truss init` 且未传 `--skills` 时，会弹出多选列表并在完成后打印一行摘要；管道、非 TTY 环境或显式传入 `--skills` 时保持纯 JSON 输出。
- `truss tool <id> <name> [args...]` 将工具名之后的参数原样透传给对应脚本，由脚本自身决定工作目录参数、输出格式和退出码。

---

## 命令总览

| 命令 | 用途 |
|---|---|
| `truss --help` | 列出顶层命令与关键子命令用法 |
| `truss init` | 写入宿主受管指引、项目配置、初始模板，并安装或刷新所选技能 |
| `truss doctor` | 只读检查宿主入口、受管资料、技能状态与运行环境 |
| `truss tool <id> <name> [args...]` | 在当前目录执行主技能或内置专业技能的公开工具 |
| `truss context [query]` | 按关键词与路径动态检索项目规范、知识、POC、文档或变更原文 |
| `truss change list\|create\|schema\|show\|scope\|stage\|publish [name]` | 管理跨会话变更的创建、Schema 定义、状态查看、范围调整、目标登记与归档发布 |
| `truss impact` | 按实际改动计算受影响规则、契约、消费者、必检项与复核要求 |
| `truss check` | 只读核对验收证据；加 `--run` 执行必检项；加 `--receipt` 核验独立复核回执 |

---

## 全局与命令参数速查

```text
truss --help
truss init [--host <宿主>] [--skills <列表|all|none>] [--global] [--link] [--root <目录>]
truss doctor [--host <宿主>] [--skills <列表>] [--global] [--root <目录>]
truss tool <id> <name> [工具参数...]
truss context [关键词] [--source <来源>] [--change <名称>] [--path <文件>] [--limit <正整数>] [--root <目录>]
truss change list [--root <目录>]
truss change create <名称> --goal <目标> [--schema <名称>] [--include <产物ID列表>] [--base <Git引用>] [--review] [--root <目录>]
truss change schema [--root <目录>]
truss change schema <名称> --file <定义文件> [--revision <schemaRevision>] [--root <目录>]
truss change show <名称> [--path <变更内文件>] [--host <宿主>] [--root <目录>]
truss change scope <名称> [--include <产物ID列表>] [--exclude <产物ID列表>] [--add-dep 文件:前置文件] [--remove-dep 文件:前置文件] [--root <目录>]
truss change stage <名称> --rule <specs相对文件> [--refresh <当前指纹>] [--root <目录>]
truss change stage <名称> --unit <单元ID> --to <specs相对路径> [--root <目录>]
truss change publish <名称> [--host <宿主>] [--root <目录>]
truss impact [--change <名称>] [--base <Git引用>] [--review] [--root <目录>]
truss check [--change <名称>] [--base <Git引用>] [--review] [--run [--force] | --receipt <回执文件>] [--host <宿主>] [--root <目录>]
```

命名约定：
- 变更名、Schema 名称、产物 ID：匹配 `^[a-z0-9][a-z0-9-]*$`；变更名不能为保留名 `archive`。已归档变更仍可按原名查询。
- 单元 ID：匹配 `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`。
- 包含空格的目标、关键词或路径用引号包裹。

---

## 命令详解

### `truss init`

初始化或刷新目标项目的宿主接入与技能安装。

| 参数 | 说明 |
|---|---|
| `--host <宿主>` | 取 `codex`、`claude`、`pi`、`opencode` 或 `all`。省略时按项目已有目录自动检测，空项目默认 `codex`（仅存在 `CLAUDE.md` 且无 `AGENTS.md` 时选 `claude`）。 |
| `--skills <值>` | 逗号分隔的领域名、动作 ID 或 `id:<动作>`；支持 `all` 与 `none`。`--global` 模式下不能为 `none`。 |
| `--global` | 在当前用户主目录管理跨项目共享技能池，不写入项目指引、配置和模板。 |
| `--link` | 用目录软链指向框架源码 `skills/<目录>`；项目级（非 `--global`、非源码仓）指引缺失时同步创建指向框架指引源的文件软链。仅 `init` 支持此参数。 |

返回关键字段：`hosts`、`skills`、`schema`（项目级）、`skippedGlobalSkills`（因已有全局安装而跳过本地复制的宿主）、`files`（每项含 `path` 与 `status`）。

### `truss doctor`

只读检查当前安装范围的宿主指引、技能入口、受管资料与运行环境。

| 参数 | 说明 |
|---|---|
| `--host <宿主>` | 同 `init`。项目级省略时覆盖项目内所有已发现的受管指引。 |
| `--skills <值>` | 检查指定技能是否就绪；缺失或损坏时在 `handoffs` 给出修复命令。 |
| `--global` | 检查用户级全局技能池。 |

返回关键字段：
- `ok`：所有受管文件为 `current` 或 `external`，且所有 `required: true` 的环境检查通过时为 `true`。
- `files[]`：每份受管文件的 `path` 和 `status`（`current`、`missing`、`outdated`、`obsolete`、`conflict`、`external`）。
- `environment[]`：检查项含 `node`（必需，`>= 24`）、`workspace`（`truss` 存在但非目录时报错）、`browser`（可选，按 `CHROME_PATH` → 系统 Chrome/Chromium → Playwright 缓存 → `PATH` 顺序探测）与 `uv`（可选）。
- `handoffs[]`：缺失或资料异常技能的逐宿主修复建议，含可直接执行的 `command` 数组。

### `truss tool`

```sh
truss tool <id> <name> [args...]
```

- `<id>` 为 `main`（主技能 `skills/truss`）或任意随包专业技能 ID（去掉 `truss-` 前缀，无前缀技能为目录名）。
- `<name>` 为该技能 `scripts/` 直属的 `.mjs` 文件名（不含 `.mjs`）。全部内置工具见 [技能与公开工具参考](skills-and-tools.md#公开工具清单)。

### `truss context`

按关键词和目标文件实时扫描并打分，不维护索引缓存。

| 参数 | 说明 |
|---|---|
| `[query]` | 检索词，按中文分词匹配标题、路径、标签、引用和正文，标题命中权重加倍。省略时返回来源内全部有效文档。 |
| `--source <来源>` | 取 `spec`、`knowledge`、`poc`、`project`、`change` 或 `all`。默认覆盖前四项（不含 `change`）。 |
| `--change <名称>` | 仅检索指定变更（覆盖进行中与归档目录）；传此参数时默认 `--source change`。 |
| `--path <文件>` | 限定与该相对路径相关的文档（匹配 `paths`、正文引用、正文提及或文件自身）。 |
| `--limit <正整数>` | 返回条数上限，默认 `10`。 |

返回关键字段：`total` 与 `results[]`。每条结果包含 `source`、`path`、`title`、`line`、`snippet`、`paths`、`tags`、`evidence`、`dependencies`、`references`、`needsReview`、`reviewReasons`、`score`。

### `truss change`

| 子命令 | 作用与关键参数 |
|---|---|
| `list` | 按活跃与归档分组列出 `truss/changes/` 下全部变更，含 `state`、`goal`、`progress`。 |
| `create <name>` | 创建变更目录和 `change.md`。必填 `--goal <目标>`；可选 `--schema <名称>`、`--include <产物ID列表>`（仅命名模板）、`--base <Git引用>`、`--review`。 |
| `schema` | 无参数时返回项目与内置的 `presets`、技能产物 `registry` 与 `constraints`。 |
| `schema <name> --file <yaml>` | 为 Auto 变更提交或修订产物定义；修订已有定义时须附 `--revision <schemaRevision>` 防并发覆盖。 |
| `show <name>` | 只读返回变更目标、阶段 `phase`、状态 `state`、`nextAction`、`files`、`dependencies`（`items` / `batches`）、`plan`（`tasks` / `ready` / `blocked`）、`progress`、`acceptance`、`suggestedSkills`、`schemaRevision`。传 `--path <变更内文件>` 计算修订影响 `impact.files` 和 `impact.tasks`；传 `--host <宿主>` 按当前宿主过滤推荐技能。 |
| `scope <name>` | 调整命名模板或路径映射变更的产物范围与依赖：`--include`、`--exclude`、`--add-dep 文件:前置文件`、`--remove-dep 文件:前置文件`（依赖选项可重复）。Auto 变更不可用 `scope`，改用 `change schema`。 |
| `stage <name>` | 登记发布目标：`--rule <specs相对文件>` 登记整份规则并建立草稿（基线冲突合并后加 `--refresh <current>`）；`--unit <单元ID> --to <specs相对路径>` 登记新增单元的发布目标。 |
| `publish <name>` | 在验收锁内复核依赖、验收、计划完成度与索引，隔离预演链接改写、单元合并与规则写入，通过后正式归档与写入，并输出 `archivedAs`、`dir`、`rewrittenLinks`、`units`、`rules`、`indexErrors`、`evidence` 以及非阻断的 `affectedKnowledge`、`staleKnowledge`。支持传 `--host <宿主>`。中断后按原变更名重试即可恢复。 |

### `truss impact`

只读分析改动范围与必检项。

| 参数 | 说明 |
|---|---|
| `--change <名称>` | 按变更记录的起点、目标分支、待发布规则和复核要求计算。 |
| `--base <Git引用>` | 指定比较基线（分支、标签或提交 ID）。 |
| `--review` | 强制在报告中启用独立复核要求。 |

返回关键字段：`base`、`changed`、`affected[]`（每项含 `id`、`hits`、`contracts`、`consumers`）、`requiredChecks`、`review`、`unresolved`。

### `truss check`

核对或执行验收检查，管理证据与独立复核回执。

| 参数 | 说明 |
|---|---|
| `--change <名称>` | 绑定指定变更，并校验变更内声明的必需产物与 `validate.tool`；同时附带非阻断字段 `affectedKnowledge`、`staleKnowledge`。 |
| `--base <Git引用>` | 绑定或指定比较基线。对已有变更首次绑定 `--base` 或 `--review` 必须带 `--run`。 |
| `--review` | 要求独立复核。 |
| `--run` | 复用有效成功证据并执行缺失或过期的必检项。 |
| `--force` | 仅可与 `--run` 组合，忽略缓存强制全量重跑所有必检项。 |
| `--receipt <文件>` | 核验并导入独立复核 JSON 回执文件（不可与 `--run` 混用预期行为；先完成普通检查再导入）。 |
| `--host <宿主>` | 结合 `--change` 按当前宿主筛选 `suggestedSkills` 与非阻断复盘提示。 |

---

## 机器输出契约、锁与 CI 集成

### 关键结构字段语义

- **`results[]`（`check` 输出）**：每项含 `id`、`status`（`passed` / `missing` / `stale` / `failed`）与 `evidence`（`command`、`version`、`exit`、`signal`、`log`、`hash`，返工时含 `rework`）。
- **`executed` / `reused`**：本轮实际执行的检查 ID 与复用的有效缓存 ID；只读 `check` 时两者均为空数组。
- **`nextSteps[]`**：有序的下一步动作列表。`blocking` 不为 `false` 的必需动作包括：`update-base`（合并最新基线）、`resolve-policy`（补齐检查配置）、`retry-snapshot`（检查期间文件变动，稳定后重跑）、`repair-check`（修复失败检查）、`run-checks`（补跑缺失或过期项）、`request-review`（提交独立复核回执）。末尾可能附带 `blocking: false` 的复盘提示（`repeated-bugfix`、`rework`）。
- **`suggestedSkills[]`**：按当前 `phase` 与复盘证据推荐的已安装技能，含 `skill`、`host`、`scope`、`source`、`when`、`reasons`；未传 `--host` 且存在本地候选时带 `needsHostCheck: true`。
- **独立复核回执格式（`--receipt`）**：

```json
{
  "version": "<check 输出中的 reviewVersion>",
  "reviewer": "评审者标识",
  "verdict": "PASS",
  "findings": "核查范围、关注点与结论"
}
```

### 并发锁机制

CLI 使用两层文件锁避免写入竞争：

1. **项目锁**（位于 Git 公共目录 `<git-common-dir>/truss.lock`，非 Git 项目位于 `$XDG_CACHE_HOME/truss/<root-sha256>/truss.lock`）：保护 `change.md` 写入与即时模式验收。
2. **验收锁**（位于工作树专属缓存目录 `<cache>/truss.lock`）：串行化带 `--change` 的验收与 `change publish`。执行外部检查命令期间保持验收锁、释放项目锁，允许其他进程登记规则或查询；写回证据前重新获取项目锁并复核语义摘要。

锁被占用时返回错误码 `ELOCKED`，等待当前写入结束后重试同一命令即可。

### CI 流水线集成

在 PR / CI 中可直接用 CLI 作为确定性门禁：

```sh
# 1. 在 CI 中按目标分支计算影响与必检项
truss impact --base origin/main

# 2. 执行必检项，退出码非 0 即阻断合并
truss check --base origin/main --run

# 3. 若跟踪了特定变更（校验产物、计划与必检项）
truss check --change refund --base origin/main --run
```

提示：
- CI 环境没有持久化本地缓存时，`check --run` 会自动执行全部 `requiredChecks`。
- 含独立复核要求的变更，可将独立评审环节生成的回执 JSON 作为制品传入，再运行 `truss check --change <name> --receipt review-receipt.json` 验证整体验收 `ok: true`。

---

## 错误码与高频排错

### 返回错误码速查

| 错误码 | 触发原因 | 处理方式 |
|---|---|---|
| `COMMAND` / `ACTION` / `ARGUMENT` | 命令、子命令或参数组合不合法 | 按 `fix` 提示或 `truss --help` 修正参数 |
| `HOST` | `--host` 传入了不支持的宿主名 | 选择 `codex`、`claude`、`pi`、`opencode` 或 `all` |
| `CANCELLED` | 交互式 `truss init` 被用户取消 | 重新运行或传入 `--skills` |
| `SKILL` / `SKILL_ATTACH` | 技能名、领域、`frontmatter` 或 `metadata.attach` 无效 | 核对可用领域/动作与 `SKILL.md` 头部声明 |
| `RESOURCE` | 技能内相对资源链接缺失或越界 | 确保链接目标在技能资源目录内，且本技能或主技能存在该文件 |
| `TOOL` | 公开工具不存在或执行时被信号中断 | 按 `fix` 核对技能 ID、可用工具名与运行环境 |
| `LINK` / `PATH` | 受管路径指向工作区外、含非法段或遇到循环/非法软链 | 改用项目内相对路径或核实软链目标 |
| `INPUT` | 扫描到非普通文件/软链（如特殊文件或子模块） | 将子仓库或特殊文件单独声明为检查输入 |
| `SOURCE` / `LIMIT` / `CONTEXT` | 检索参数无效，或文档文件头元数据字段类型错误 | 修正 `--source`、`--limit` 或对应 Markdown 的 YAML 头部 |
| `BASE` | 非 Git 仓库指定了 `--base`，或 Git 引用无法解析为提交 | 使用已有分支、标签或提交 ID |
| `CHANGE` / `MISSING` / `EXISTS` / `GOAL` | 变更名不合法、不存在、重名或缺少 `--goal` | 用 `truss change list` 核对名称，创建时提供 `--goal` |
| `SCHEMA` / `SCHEMA_REQUIRED` / `SCHEMA_DECISION` | Schema 文件缺失、语法非法，或 Auto 缺少定义/语义规则判断 | 补齐模板或通过 `change schema <name> --file` 提交完整定义与 `decisions` |
| `ARTIFACT` / `ARTIFACT_ID` / `ARTIFACT_SOURCE` / `ARTIFACT_REQUIRED` / `ARTIFACT_CYCLE` | 产物缺失、ID 不存在、多来源未指定 `source`、试图移除必需项或依赖成环 | 按 `change show` 的 `dependencies` 与 `change schema` 的 `registry` 修正 |
| `RULE` / `RULE_TARGET` | 规则目标非 `specs` 下普通 `.md`、正文无效，或路径被单元占用 | 指定 `truss/specs/` 下非 `index.md` 且未占用的 Markdown 路径 |
| `UNIT` / `UNIT_BASE` / `UNIT_INDEX` / `UNIT_TARGET` / `UNIT_PROTO` / `UNIT_TITLE` | 单元目录缺失 `spec.md`、索引未登记为活跃主规范、目标路径或标题不一致 | 按 `fix` 补齐 `truss/specs/index.md` 登记、目标路径或规范标题 |
| `PLAN` / `INCOMPLETE` | `plan.md` 格式校验失败或仍有未勾选任务 | 运行 `truss tool plan check-plan <变更目录>` 修复并完成全部任务 |
| `BROKEN_LINK` / `BROKEN_ANCHOR` | 发布预检发现无效链接或锚点 | 按报错 `where` 修复正式规范、单元引用或归档相对路径 |
| `READ_ONLY` | 只读命令试图新增持久约束，或试图修改已归档/发布中的变更 | 改用 `check --run` 追加约束，或新建变更 |
| `CONFLICT` | Auto 修订版本、规则基线、索引、归档重名或验收期间输入变化 | 重读最新状态合并后重试（规则冲突加 `--refresh <current>`；Auto 加 `--revision`） |
| `PENDING` / `STALE_REVIEW` | 普通检查未全通过就提交复核，或复核回执的 `version` 已过期 | 先让全部必检项通过，再用最新 `reviewVersion` 重新取得复核 |
| `BLOCKED` | `check` 存在未通过项或未解决的 `unresolved` | 按 `nextSteps` 逐项修复 |
| `ARCHIVE_PROGRESS_CONFLICT` | 发布中断恢复时 `archive-progress.json` 与磁盘文件摘要不一致 | 保留现场，核对目标文件与已合并内容后再重试发布 |
| `INVALID` | 通用结构或字段校验失败（如回执字段缺失、`verdict` 非 `PASS`） | 按 `message` 修正输入 |
| `YAML` | `change.md` 头部 YAML 语法或结构错误 | 按报错里的 `文件:行:列` 修复缩进、引号或映射格式 |
| `ELOCKED` | 另一进程正持有项目锁或验收锁 | 等待写入结束后重试同一命令 |

### 高频故障排查

| 现象 | 排查与恢复步骤 |
|---|---|
| 终端可用，但 Agent 提示找不到 `truss` 或报 `RegExp.escape is not a function` | 在宿主内建终端执行 `node -v`、`npm root --global` 和 `truss --help`，确认 Agent 使用 Node.js >= 24 的同一套环境，切换后重启会话。 |
| 宿主缺少计划或实施等技能 | 在对应安装范围执行 `truss doctor --host <宿主> --skills plan,apply`（全局加 `--global`），执行 `handoffs[].command` 并复查。 |
| 重跑 `init` 报定制冲突（`conflict`） | 核对 `files` 报告的冲突路径，备份并评估本地定制内容，移开冲突文件后重新运行 `init`。 |
| 勾选完所有任务，变更仍停在 `verifying` | 运行 `truss check --change <名称>` 查看 `nextSteps`。若仅缺 `independent-review`，提交独立复核回执即可。 |
| `change publish` 预检失败 | 查看返回 `errors` 指向的规则、单元、原型或链接问题，修正后重跑 `check --run`，再按原名发布。 |
| 发布中途失败，状态变为 `interrupted` | **不要删除**归档目录中的 `archive-progress.json` 与待写文件；解决失败原因后直接重跑 `truss change publish <名称>`，已写入单元会自动跳过。 |
