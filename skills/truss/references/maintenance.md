# 项目维护与安装诊断

## 项目事实与知识

从项目根目录按术语、路径和已有标识查重。`truss context <关键词>` 默认覆盖生效规范、项目知识、POC 报告与项目文档，`--source knowledge|spec|poc|project` 限定来源，`--source change --change <名称>` 限定变更。查询结果是定位线索，继续核实原文、调用方、版本和验证结果。

已有权威文档时按[资料归属](artifact-scope.md)更新原文。长期目标或取舍发生变化时，按[项目目标与决策原则](project-decisions.md)核实确认依据和失效范围。相同触发条件和结论合并到原条目，条件不同则写清分界。已有规则与实测冲突时指出双方依据、影响和待核实条件。

确有复用价值且缺少记录时，在获准维护的项目知识目录写入触发条件、判断、已验证做法、证据位置和失效条件。`truss/knowledge/` 的文件头可用 `paths`、`tags`、`evidence` 数组和 `dependencies` 映射限定范围，证据路径相对项目根，依赖值按 package.json 的声明填写。

`needsReview` 出现时按 `reviewReasons` 核对变化，依据失效时重跑相关验证。更新后用原问题和目标路径回查。

## 规范与变更

已确认的行为变化沿实际依赖检查接口、数据定义、使用方、示例和测试，只更新受影响的承诺。规则草稿遇到 CONFLICT 时重新 `change stage`，对照 dest 合并 draft，用本次 current 追加 `--refresh <current>` 后重新验收。发布时查[归档与同步](publication.md)。

## 安装诊断

在对应安装范围执行 `truss doctor --host <宿主>`，全局加 `--global`。对照返回的 skills、files 和 environment 与实际入口，区分技能未选装、受管资料缺失、用户定制冲突及执行环境缺失。

`truss init` 写入宿主指引、项目配置、初始模板，并安装或刷新所选技能。新增技能用 `truss init --host <宿主> --skills id:<动作>`，刷新已有安装直接重跑 `truss init --host <宿主>`；只初始化项目骨架用 `--skills none`，全局安装与刷新加 `--global`。遇到摘要冲突时先核实并保留定制内容，再刷新并用 `doctor` 复查。

资料缺失时，从引用所在的 Markdown 核对本技能内的相对路径。安装时优先使用自有文件，缺少时从主技能 `skills/truss/` 按同一相对路径复制，递归检查 Markdown 引用。两处都缺失或引用越界时拒绝安装。

在框架源码仓库修订 `skills/` 后，运行 `node scripts/sync-skills.mjs` 更新本地受管实体副本，运行 `node scripts/sync-skills.mjs --check` 只读校验。修复后从原宿主重读资料并复验最初失败的操作。
