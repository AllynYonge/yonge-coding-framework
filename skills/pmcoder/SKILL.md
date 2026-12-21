---
name: pmcoder
description: |
  按用户目标匹配预设开发流程或按实际需求动态搭配独立技能；也支持环境自检、技能依赖安装、跨项目部署，以及基于用户提供的参考资料、实战反馈或演进诉求迭代完善本 AI coding 工作流框架（覆盖编排与缺口策略、预设流程、独立技能及契约/模板/子代理、工程模式）。用户说 pmcoder、继续、下一步、查进度、开始处理待办、自检环境、部署技能、想开发或改进一个项目（未点名单个具体技能），或提供相关信息要求迭代、扩展、重构本工作流框架时使用。
---

# 按目标编排研发流程

严守本轮交付目标与授权停止边界：只要求分析、方案或某一阶段文档时交付该阶段产物即停；要求单步时只做一步；已确认的选择沿用。用户已提前调用单个技能产出合格文档或代码时，直接复用并从剩余缺口接续。

## 1. 意图分流与了解现状

项目待办由 [pmcoder-todo](../pmcoder-todo/SKILL.md) 管理。记录、查询、整理或调整待办时直接调用并交付。研发中用户明确延期的事项随时交给它记录，随后回到主线。用户要求开始处理某条待办时，读取原文作为本轮目标，按下方流程推进。

1. **管理与框架任务直达**（不探查业务源码，执行完毕即停）：
   - **只读查进度**（`pmcoder status` / 查进度）：按 [本地跟踪](../pmcoder-write-plans/SKILL.md#本地跟踪) 运行 `workspace.mjs list` 与 `status <name>`，仅报告目标、已完成项、阻塞与下一步，禁止初始化、建变更、勾选或写入任何文件。
   - **环境自检、装依赖与部署**：按第 6 节运行 `doctor.mjs` 或 `sync-skills.mjs`（`--install` / `--deploy` / `--check`；研发途中环境或脚本依赖存疑时同此）。
   - **演进工作流框架自身**：用户提供资料、实战反馈或演进诉求要求修改本框架时，直接转入第 5 节。
2. **研发任务了解现状与路由前澄清**：
   - 检查工作区状态（按 `workspace.mjs list` / `status <name>` 定位活跃变更与已有产物、查看是否存在 `$ROOT/specs/`）及直接关联的入口文件。
   - 存在 `$ROOT/todos/` 时，按 `pmcoder-todo` 查找与目标或当前变更相关的活跃事项。只提示直接相关的候选，按用户确认的范围推进。优先接续已关联的活跃变更，确定纳入变更后交由该技能关联。
   - **仅当诉求模糊到无法判断变更性质（即无法判定是否新增单元或改变对外接口与规则，无法在第 2 节与第 3 节间分流）时**，先调用 [pmcoder-grilling](../pmcoder-grilling/SKILL.md) 收敛完成路由所需的目标与边界；路径确定后，将已确认结论与未决项交给命中路径，下游沿用已有结论，只追问影响当前交付的未决项。其他需求细化、技术实测与受影响源码/规范/工程模式深读均在选定路径内按需执行。

## 2. 匹配预设流程（套用标准流程）

按「先判已有变更接续、再判新任务适用条件」的顺序核对预设流程：

1. **续跑已有变更**（用户说“继续”或指定 `$ROOT/changes/<name>/`）：变更目录内含 `proposal.md` 或 `specs/` 时，进入 `spec-driven-feature`，按[规范归属与交付范围](../pmcoder-archive-change/references/artifact-scope.md)核实所需交付物，再从首个未完成节点接续；仅含纯内部改造 `tasks.md` 时转入第 3.1 节接续。
2. **新发起研发任务**：对照下表「适用条件」判定。当对外接口与规则边界或是否启用规范存在歧义（例如项目尚无 `$ROOT/specs/` 时，需确认“走预设为本次受影响单元首建 `spec.md`”“先跑 `pmcoder-init-codebase` 初始化规范”或“免规范直改”）时，先一句话向用户确认路线。
3. **加载与执行纪律**：命中后**只按需读取命中的单份 `workflows/<preset-id>.md`**，结合 [project-context](../project-context/SKILL.md)、[pmcoder-engineering](../pmcoder-engineering/SKILL.md) 与第 3 节末「研发影响核查与验证交接」表推进（途中遇预设外阻塞可临时插入对应独立技能解决后回主线）。未命中时不读取预设文件，进入第 3 节。

| 预设 ID | 适用条件 | 流程定义 |
|---|---|-------------------------------------------------------------------- |
| `spec-driven-feature` | 发起**新功能或契约变更**：新增实现单元（页面 `view`、服务 `service`、模块 `module`），或修改已有单元的对外接口与规则、交互行为与核心规则（单/多单元、端到端落地或推进至 `proposal.md` / `spec.md` / `tasks.md` 指定阶段即停均适用；尚无 `$ROOT/specs/` 时可为受影响单元首建完整 `spec.md`） | [workflows/spec-driven-feature.md](workflows/spec-driven-feature.md) |

## 3. 按实际需求动态搭配（非预设研发任务）

未命中预设流程时，深入读取受影响源码、测试与既有规范，按需调用 [project-context](../project-context/SKILL.md) 补查项目事实与知识库、用 [pmcoder-engineering](../pmcoder-engineering/SKILL.md) 匹配工程模式（存在不成立即推翻方案的技术前提时先调 [pmcoder-poc](../pmcoder-poc/SKILL.md) 实测），按「任务形态 × 目标缺口」分三路调用独立技能闭环：

1. **对外接口与规则零变化的纯内部改造**（缺陷修复、性能优化、代码清理、跨模块内部重构——不新增单元、不改变对外接口与规则及业务规则，不写增量 `spec.md`）：
   - **单会话直达**（局部缺陷修复、小范围内部清理，以及用户明确要求免规范的一次性小改动）：不建变更目录，直接修改代码、跑通回归测试，按需调用 [code-review](../code-review/SKILL.md) / [simplify](../simplify/SKILL.md) 后交付。
   - **跨会话与并行跟踪**（跨模块内部重构、数据迁移或分批改造）：动手前先向用户对齐「保持不变的对外接口与规则、根因或基线证据、技术路线与验证方式」；通过 `workspace.mjs create <name>` 建变更目录，由 [pmcoder-write-plans](../pmcoder-write-plans/SKILL.md) 生成 `tasks.md`（顶部写明保持不变的对外接口与规则与模式 ID，跨组共享内部接口由前置组先写入文件并通过 `[依赖: N]` 衔接），按需用 [pmcoder-using-git-worktrees](../pmcoder-using-git-worktrees/SKILL.md) 隔离工作树，最后由 [pmcoder-subagent-apply-change](../pmcoder-subagent-apply-change/SKILL.md) 推进实施与独立审查。
2. **架构规划与既有代码库初始化规范**：
   - 跨服务/跨进程结构关系、通信机制与部署运维 → [pmcoder-design-sys-arch](../pmcoder-design-sys-arch/SKILL.md)
   - 单代码仓目录分层、模块划分与技术栈选型 → [pmcoder-build-appframework](../pmcoder-build-appframework/SKILL.md)
   - 既有无规范代码库全库逆向建立 `$ROOT/specs/` 基线规范 → [pmcoder-init-codebase](../pmcoder-init-codebase/SKILL.md)（仅在需一次性盘点存量代码初始化规范时调用；单次新功能/契约变更可直接走第 2 节为受影响单元首建 `spec.md`）
3. **独立专项验证、资产补齐与质量治理**（不发起新变更链路，针对既有代码或单点环节抽取 1～N 个独立技能组合）：
   - 独立技术可行性验证 → [pmcoder-poc](../pmcoder-poc/SKILL.md)
   - 设计风格系统建立 / `.pen` 画布视觉稿 → [design-style-generator](../design-style-generator/SKILL.md) / [pmcoder-design-proto](../pmcoder-design-proto/SKILL.md)
   - 为已有代码单独补齐或修订规范资产 → 按[规范归属与交付范围](../pmcoder-archive-change/references/artifact-scope.md)将目标及命中项交给 [pmcoder-write-implspec](../pmcoder-write-implspec/SKILL.md) / [pmcoder-write-api](../pmcoder-write-api/SKILL.md) / [pmcoder-write-datamodel](../pmcoder-write-datamodel/SKILL.md) / [pmcoder-write-testcase](../pmcoder-write-testcase/SKILL.md)
   - 补写或修复单测、集成测试与 E2E → [pmcoder-test-runner](../pmcoder-test-runner/SKILL.md)
   - 代码缺陷审查 / 代码精简清理 / 真实浏览器交互走查 → [code-review](../code-review/SKILL.md) / [simplify](../simplify/SKILL.md) / [qa](../qa/SKILL.md)

### 研发影响核查与验证交接（第 2、3 节共用）

从一次真实操作追到最后一个可观察结果，核对直接调用方、持久数据、失败残留状态及现有测试，只处理命中的风险，并将核实事实与证明要求交接给下游设计、实施与验证环节（未验证的关键假设先取证；超出授权的事项说明后果与待决项）：

| 命中的变化 | 先核实什么 | 交付如何证明 |
|---|---|---|
| 角色权限、业务状态或金额变化 | 谁能发起，哪些状态允许，重复请求、失败补偿和审计如何处理 | 正常、拒绝、重复和恢复路径各有可观察结果 |
| 新技术、第三方依赖、效果或性能承诺 | 哪个假设失败会推翻方案，已有实测是否覆盖目标环境 | 用真实依赖、代表性输入和事先定义的阈值做判断 |
| 新建工程或改变模块、进程、服务边界 | 所有权、通信方向、部署约束和部分失败 | 从调用方验证超时、进程退出、资源回收和重连 |
| 接口或存储变化 | 现有依赖方、旧数据、兼容期、并发写入与迁移中断 | 契约测试、旧数据升级和恢复演练 |
| 异步、并发或共享状态 | 谁拥有任务，何时取消，乱序回调能否覆盖新状态，重试是否产生重复副作用（匹配 `safe-retry` 等模式并对齐状态所有权） | 重复提交、取消与完成竞争、重启后状态最终对齐 |
| 用户可见交互或布局 | 现有设计系统、页面状态、目标设备、视觉依据 | 原型检查后，实施计划还需覆盖真实应用还原与交互 |
| 工具、框架、公共库或 Agent 的外部行为 | 真实调用方式、自动化依赖方、旧版本与宿主差异（匹配 `library-extension-contract` / `cli-automation-contract` / `agent-workflow-contract`） | 以真实入口验证兼容、失败反馈和接续 |
| 多条规则交织或故障成本高 | 关键硬性约束、边界组合和未覆盖分支 | 对照范围检查实际执行、遗漏、跳过与冲突 |

## 4. 完成、授权与经验复盘

- 实际验证发现可跨项目复用的新解法、反例或模式缺口时，当前主代理按 [pmcoder-engineering](../pmcoder-engineering/SKILL.md) 的迭代流程自动复盘；项目特有踩坑交给 `project-context` 沉淀。
- 交付时给出实际结果、实测证据、未验证项与剩余风险；已跟踪任务可在 `tasks.md` 末尾记录命令、审查范围与本次变更的接续事项。将相关待办和验证证据交给 `pmcoder-todo` 按原目标核销，只读任务仅报告。
- 归档前展示受影响的 `$ROOT/specs/` 长期资产与验证证据，仅在获得明确归档授权后调用 [pmcoder-archive-change](../pmcoder-archive-change/SKILL.md) 统一同步至 `$ROOT/specs/`；分支合入、推送与清理须另行授权后调用 [pmcoder-cleanup-development-branch](../pmcoder-cleanup-development-branch/SKILL.md)。

## 5. 迭代与演进工作流框架

当用户提供相关信息（外部参考资料、实战痛点与坏例复盘、架构演进诉求或其他输入）要求迭代、扩展或重构本工作流框架时，按需读取 [框架迭代与扩展规范](references/extending.md)：先提炼本质问题并确定改在哪个层级（编排与缺口策略、预设流程、独立技能及契约/模板/子代理、工程模式），给出取舍说明与连锁影响盘点，经用户确认方案后按改动规模分级落地，最后运行 `node "<本技能目录>/scripts/sync-skills.mjs" --check` 及对应测试完成验证闭环。

## 6. 自带管理与自检脚本（零依赖）

以下脚本均基于 Node.js 24 标准库、零第三方依赖，随本技能目录一并迁移可用：

| 脚本与命令 | 用途 | 适用环境 |
|---|---|---|
| [scripts/doctor.mjs](scripts/doctor.mjs)：`node "<本技能目录>/scripts/doctor.mjs" --root "<项目目录>"` | 检查 Node 版本、项目目录、工作区（遵循 `PMCODER_ROOT`）、已安装技能、脚本依赖就绪状态及 Chrome / `uv` 可选工具 | 框架仓库 & 业务项目 |
| [scripts/sync-skills.mjs](scripts/sync-skills.mjs) `--check` | 校验 `pmcoder` 预设路由表与 `workflows/*.md` 双向对齐、预设内技能引用存在性、`pmcoder-engineering` 模式索引与 `patterns/` 对齐；框架仓库内额外校验软链、`README.md` 登记及零 `package-lock.json` | 框架仓库 & 已迁移技能池 |
| `sync-skills.mjs --install [--force]` | 扫描同级含 `scripts/package.json` 的技能，按需逐个执行跳过 lockfile 安装（`npm install --no-package-lock`），已装项默认跳过 | 框架仓库 & 已迁移技能池 |
| `sync-skills.mjs --deploy "<目标路径>" [--mode copy\|symlink] [--skills a,b]` | 将全部或指定技能拷贝（自动排除 `node_modules`）或软链部署到目标项目 `.agents/skills/`，保留目标项目已有其他技能 | 跨项目迁移分发 |
| `sync-skills.mjs`（无参默认） | 同步框架仓库 `.agents/skills/*`、`.claude/skills/*`、`AGENTS.md` 与 `.claude/CLAUDE.md` 相对软链并清理失效项 | 框架仓库 |
| `sync-skills.mjs --test` | 自动补齐依赖并运行框架全量测试与校验套件 | 框架仓库 |
