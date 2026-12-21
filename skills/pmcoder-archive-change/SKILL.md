---
name: pmcoder-archive-change
description: |
  核对交付、同步 `$ROOT/specs/` 长期规范资产、归档已完成的本地变更或接续中断的归档同步。支持归档变更、批量归档、仅校验（`--validation-only`）。
  当用户说"归档变更""把这个变更归档""收尾变更""批量归档""检查规范一致性""继续中断的归档"时使用。合并、推送或清理 git 分支与工作树用 `pmcoder-cleanup-development-branch`。
---

# 同步资产与归档

这两个动作可分别执行。用户只要求更新文档或检查一致性时，在对应结果交付后停止。运行本技能 `scripts/` 下的脚本前，首次使用或缺少 `node_modules` 时执行 `npm install --no-package-lock --no-audit --no-fund --prefix "<本技能目录>/scripts"`（或运行 `node "<pmcoder 目录>/scripts/sync-skills.mjs" --install`）。`--validation-only` 只读，不安装依赖、不改状态、不执行归档或状态变更动作：运行 `node "<本技能目录>/scripts/check-specs.mjs" --root "<$ROOT>"` 检查主规范与已归档目录的站内链接、锚点与索引一致性（缺少 `scripts/node_modules` 时直接报告缺依赖与安装命令并跳过该脚本）；若校验对象含活跃变更或指定范围，同时结合 `workspace.mjs status`、业务单元只读预检及代码-规范一致性核对，最后报告不一致的文件、依据及建议。

按[长期规范的组织与定位](references/artifact-scope.md#长期规范的组织与定位)读取项目索引。校验脚本共用同级 `pmcoder-write-implspec/scripts/spec-index.mjs`，需同时准备该技能及其依赖。只读校验涉及已登记的活跃主规范时，按[验收与接续](references/feature-spec-sync.md#验收与接续)对指定 ID 运行基线检查。全量核查主规范时检查索引中全部活跃单元。仅架构、纯内部改造或尚未首建主规范的新增单元按实际范围检查。缺少脚本或依赖时列明未验项和准备方式。

## 1. 核对结果

- 按[本地跟踪](../pmcoder-write-plans/SKILL.md#本地跟踪)用 `list` 和 `status <name>` 定位当前变更。只处理用户指定或目标唯一匹配的变更。批量归档按依赖顺序串行，每个变更须完成归档移动、资产同步与一致性校验后再进入下一个；同一模块存在顺序冲突时先核实；中途任一变更预检或校验失败时停止后续变更，汇报已完成与未完成列表。
- 核实 `ok: true` 且 `done = total > 0`。按实施技能的 [变更接续](../pmcoder-subagent-apply-change/references/change-resume.md) 核对任务检查结果。普通归档须有任务且全部完成。按 [审查与接续依据](../pmcoder-subagent-apply-change/references/execution.md) 确认当前版本的组审查和终审范围；缺少要求的独立审查时停止归档。核对实际改动、用户要求、审查、测试和验收；仅复用仍适用的结论。缺失或冲突时保留活跃变更，报告已完成项和待处理项。
- 接续已移动的变更时直接定位已确认的归档路径，核对其中的任务、证据和实际产出，按下方业务同步说明继续。不要重新移动目录。

## 2. 同步长期资产

同步时若有尚未复盘的已验证工程经验，按 [工程模式](../pmcoder-engineering/SKILL.md) 的迭代流程处理。已处理的证据直接复用。

按[规范归属与交付范围](references/artifact-scope.md)核对受影响的长期资产，按[规范资产同步](references/feature-spec-sync.md)完成移动前预检。需要归档永久链接的写入（单元主规范合并、模块共享规范、功能索引与变更日志）在归档移动后执行。若项目另行维护外部使用文档（如 `README` 中的 CLI 参数或公开 API 示例），随本次实际改变的事实同步更新，避免长期文档指向临时变更目录。

归档移动前，统一列出拟同步与已同步的长期资产、验证证据及未决项，取得明确归档授权；已有授权且范围不变时直接沿用。

## 3. 保存历史

- 核实每份单元规范增量均有对应的合并方式，存在未知格式时停止。预检和授权通过后运行 `node "<pmcoder-write-plans 目录>/scripts/workspace.mjs" archive "<name>"`，沿用 status 的增量参数。核对返回的 `path`、原始资料和实际文件；冲突时保留现场。
- 移动完成后，按[规范资产同步](references/feature-spec-sync.md)完成单元合并、共享文档更新与「验收与接续」中的全部适用检查。中断时报告归档位置、已完成项和待办项。全部通过后给出归档位置、资产变化及验证结果。
