# 维护 PMCoder 技能

公共行为写在 `skills/pmcoder/SKILL.md`。宿主指引和主技能共用该正文。触发条件、输入、所属领域和方法路径写在 `domains/catalog.json`，专业判断、依据、交付物与反例写在对应的方法文件。确定性计算、校验与批量操作由 CLI 实现。

1. 用一条真实请求确定用户期望的交付边界。检查相近动作的描述，确保单项设计、完整交付与独立复核可分别触发。
2. 用 `node bin/pmcoder.mjs skill <id>` 检查输入和方法。方法应能单独使用，按需引用项目原文，核实已有规则和待实施方案的归属。
3. 运行 `node skills/pmcoder/scripts/sync-skills.mjs` 同步仓库入口，再加 `--check` 校验。仓库维护使用的 project-context 独立注册。同步后的动作从工作树读取方法。
4. 执行 `npm test`。在隔离目录安装 `npm pack` 产物，核实四宿主的选装、发现、按需读取和更新。对行为变更用真实任务核对交付物、遗漏项和实测依据。
