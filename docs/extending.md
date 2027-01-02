# 维护 Truss 技能

公共行为写在 `skills/truss/SKILL.md`。每个动作用 `skills/<技能名>/SKILL.md` 声明同名 name、自然语言 description、metadata.domain 和以英文逗号分隔的 metadata.inputs，声明了 `metadata.domain` 的目录即注册为可分发的专业技能，不声明的目录属于仓库自用。名称、领域和工具名允许小写字母、数字与连字符。沿用 `truss-` 前缀的技能，id 是去掉前缀后的部分；无前缀的技能，id 就是目录名。同一 id 不能重复。正文包含独立判断、触发条件、交付边界、反例和验证要求。目录名和动作名需一致。

每种内置产物类型由一个技能声明。单独使用时能从需求和项目补齐必要输入，协作时复用适用的结果与证据，达到交付目标即停。需要其他运行环境时写明依赖，独立任务与 Truss 受管检查分别说明。

同目录的 `references/`、`templates/`、`patterns/`、`agents/` 和 `assets/` 随选装分发。专业方法和独立运行所需的工具放在本技能内，如 `[ADR](references/adr.md)` 和实验运行器。安装器递归解析相对当前文件的链接，优先取本目录文件，通用资料可从主技能同路径复制。目标缺失或路径越界时拒绝安装。

内置主技能（`main`）和专业技能（`<id>`）的公开工具由 CLI 直接从各自的 `scripts/` 目录发现。将入口写成该目录直属的常规文件 `scripts/<工具名>.mjs`，工具名须匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，例如 `check-plan`。在调用方目录运行 `truss tool <id> <工具名> [参数]`。

`*.test.mjs`、符号链接和子目录中的文件均不公开。技能内部模块放在本技能的 `scripts/lib/`，如 `skills/truss-implspec/scripts/lib/rule-refs.mjs`。跨技能公共模块放在仓库根目录的 `lib/`，如 `lib/spec-index.mjs`。依赖随主包安装。在仓库根目录运行 `node scripts/sync-skills.mjs --test`，自动发现并运行各技能的 `scripts/*.test.mjs`。

`init` 在项目级写入宿主指引、项目配置、初始模板，并安装或刷新所选技能。`--global` 只管理用户目录技能池。宿主指引注入 Truss 仓库根目录的 `AGENTS.md` 全文，去掉源文件自身的受管标记。npm 包中缺少该软链接时，读取其目标文件 `CLAUDE.md`。在项目或全局安装范围重跑 `init` 刷新，再用 `doctor` 检查。全局操作均加 `--global`。

## 阶段挂载

内置、项目和全局安装的自定义技能都可在 `SKILL.md` 的 `metadata` 下声明 `attach`。例如在实施阶段提示宿主核对退款时序。

```yaml
metadata:
  attach:
    stages: [implementing]
    when: 退款存在并发重试或重复入账风险
```

`attach` 只接受这两个字段。`stages` 为非空、无重复的数组，成员限 `planning`、`implementing`、`verifying`、`publishable`。`when` 用非空短句描述任务条件，由宿主判断。

`change show`、`check --change` 和 `change publish` 可用 `--host` 指定 codex、claude、pi 或 opencode。按宿主安装目录读取入口，包括目录软链。目录名与 `name` 保持一致。同名项目入口先于全局入口生效，再按 `phase` 筛选。项目声明无效时查 `suggestionErrors`，同名全局声明仍被遮蔽。

省略宿主时只扫描项目的四个宿主目录。同名技能优先展示首个阶段匹配入口，并标记 `needsHostCheck`。用实际宿主重新查询，核实 `source`、安装范围 `scope` 和 `when` 后再调用。一次发现中指向同一文件的入口复用解析结果，保留各自的宿主和报错路径。再次查询会重读自定义声明。

## 产物声明

支持 Auto 的专业技能在 `SKILL.md` 开头的 `metadata.artifacts` 下声明产物。每个类型写明 `output` 和适用条件 `when`，可附 `template`、`instruction` 和 `validate.tool`。例如在 `metadata` 下与 `domain`、`inputs` 同级写入以下内容。

```yaml
  artifacts:
    service-spec:
      output: units/{unit-id}/spec.md
      when: 服务行为、状态或异常分支需要单元规范
      validate: {tool: check-service-format}
```

一个技能可以注册多个类型，见[实现规范技能](../skills/truss-implspec/SKILL.md)。`truss change schema` 读取内置技能和项目根目录下 `.agents/skills`、`.claude/skills`、`.pi/skills`、`.opencode/skills` 中的 `<技能名>/SKILL.md`。项目技能用 `name` 和 `metadata.artifacts` 声明来源及产物，模板路径可相对技能目录填写。发现范围限定在内置包和当前项目。源码仓库用 `node bin/truss.mjs change schema` 检查注册结果。

同一技能的相同声明合并展示。一个类型有多个候选时，`registry` 中该项为数组。Agent 根据适用条件、团队约定和可用能力选择，原样复制候选的 `source`。能唯一定位时也可以用 `skill`。例如团队的 `team-rpc` 和内置技能都提供 `api`，可在 [Auto 定义](custom-schema.md)中这样选用。

```yaml
artifacts:
  contract:
    type: api
    source: .agents/skills/team-rpc/SKILL.md
    reason: 明确团队 RPC 消息的兼容规则
    consumer: 服务调用方
```

跨技能交接用 `truss doctor --host <宿主> --skills id:<动作>` 检查实际入口与资源，验证 `handoffs` 在缺失、定制和修复场景下的结果。阶段判断使用 `change show`，新增产物依赖时按变更声明前置文件。接续任务的测试需覆盖用户调整计划、证据过期与中途失败后的恢复。

1. 用一条真实请求确定用户期望的交付边界。检查相近动作的描述，确保单项设计、完整交付与独立复核可分别触发。
2. 在 `SKILL.md` 中核对描述、输入和方法。方法应能单独使用，按需引用项目原文，核实已有规则和待实施方案的归属。
3. 修改 `skills/` 后运行 `node scripts/sync-skills.mjs`，更新各专业技能内通用资料的受管实体副本，再运行 `node scripts/sync-skills.mjs --check` 只读校验。同步前核对 `.truss-files.json` 中的摘要，遇到定制冲突先核实并保留定制内容。`.agents/skills/` 和 `.claude/skills/` 通过目录链接加载技能，仓库自用的 project-context 独立注册。
4. 通过 `truss check --run` 核对 `npm:test` 的执行证据，跟踪变更时追加 `--change <名称>`。在隔离目录安装 `npm pack` 产物，核实四宿主的选装、发现、按需读取和更新。对行为变更用真实任务核对交付物、遗漏项和实测依据。
