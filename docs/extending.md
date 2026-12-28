# 维护 PMCoder 技能

公共行为写在 `skills/pmcoder/SKILL.md`。每个动作用 `skills/pmcoder-<id>/SKILL.md` 声明同名 name、自然语言 description、metadata.domain 和以英文逗号分隔的 metadata.inputs。正文包含独立判断、触发条件、交付边界、反例和验证要求。目录名和动作名需一致。

同目录 references、templates、patterns、agents 和 assets 随选装分发。正文按适用条件链接相对路径。跨技能资料由所属技能或 skills/_shared 维护，resources.json 的 shared 将安装路径映射到相对 skills 的源文件。tools 列出公开工具名，同目录 `scripts/<工具名>.mjs` 由 `pmcoder tool <id> <工具名> [参数]` 在调用方目录运行。公共模块放在 `skills/_shared/scripts/`，依赖随主包安装。`scripts/*.test.mjs` 由 `sync-skills.mjs --test` 自动发现。

主技能正文首个二级标题之前的通用说明随 init 写入宿主指引。相对资料链接放在后续章节，随 install 分发。

支持 Auto 的专业技能在 `SKILL.md` 开头的 `metadata.artifacts` 下声明产物。每个类型写明 `output` 和适用条件 `when`，可附 `template`、`instruction` 和 `validate.tool`。例如在 `metadata` 下与 `domain`、`inputs` 同级写入以下内容。

```yaml
  artifacts:
    service-spec:
      output: units/{unit-id}/spec.md
      when: 服务行为、状态或异常分支需要单元规范
      validate: {tool: check-service-format}
```

一个技能可以注册多个类型，见[实现规范技能](../skills/pmcoder-implspec/SKILL.md)。`pmcoder change schema` 读取内置技能和项目根目录下 `.agents/skills`、`.claude/skills`、`.pi/skills`、`.opencode/skills` 中的 `<技能名>/SKILL.md`。项目技能用 `name` 和 `metadata.artifacts` 声明来源及产物，模板路径可相对技能目录填写。发现范围限定在内置包和当前项目。源码仓库用 `node bin/pmcoder.mjs change schema` 检查注册结果。

同一技能的相同声明合并展示。一个类型有多个候选时，`registry` 中该项为数组。Agent 根据适用条件、团队约定和可用能力选择，原样复制候选的 `source`。能唯一定位时也可以用 `skill`。例如团队的 `team-rpc` 和内置技能都提供 `api`，可在 [Auto 定义](custom-schema.md)中这样选用。

```yaml
artifacts:
  contract:
    type: api
    source: .agents/skills/team-rpc/SKILL.md
    reason: 明确团队 RPC 消息的兼容规则
    consumer: 服务调用方
```

跨技能交接用 `pmcoder doctor --host <宿主> --skills id:<动作>` 检查实际入口与资源，验证 `handoffs` 在缺失、定制和修复场景下的结果。阶段判断使用 `change show`，新增产物依赖时按变更声明前置文件。接续任务的测试需覆盖用户调整计划、证据过期与中途失败后的恢复。

1. 用一条真实请求确定用户期望的交付边界。检查相近动作的描述，确保单项设计、完整交付与独立复核可分别触发。
2. 在 `SKILL.md` 中核对描述、输入和方法。方法应能单独使用，按需引用项目原文，核实已有规则和待实施方案的归属。
3. 新增技能或共享资料映射时运行 `node skills/pmcoder/scripts/sync-skills.mjs`，再加 `--check` 校验。`.agents/skills/` 和 `.claude/skills/` 按目录链接到 `skills/`。共享资料按 shared 映射在技能内注册相对链接。仓库维护使用的 project-context 独立注册。
4. 执行 `npm test`。在隔离目录安装 `npm pack` 产物，核实四宿主的选装、发现、按需读取和更新。对行为变更用真实任务核对交付物、遗漏项和实测依据。
