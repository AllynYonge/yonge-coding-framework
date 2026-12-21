# 变更接续

按[本地跟踪](../../pmcoder-write-plans/SKILL.md#本地跟踪)运行 `list` 与 `status <name>`，核对项目和变更，并使用返回的 `changeRoot` 读取任务、相关设计和验证记录。引用当前增量变更时，同级安装的 `pmcoder-write-implspec` 会自动探测；安装在其他目录时传入 `--implspec-dir`；阅读增量单元规范时运行 `pmcoder-write-implspec` 的 `scripts/merge-unit-spec.mjs` 获取合并后的完整规范以理解任务。

缺计划时交给规划技能。检查失败先解决 errors，成功后对照原文核实 total、done、ready 和 blocked。按[执行协议](execution.md)核对审查和实际证据，逐项验证后勾选，再刷新 status。全部勾选后仍需核实终审、资产和验收。中断时记录已完成项、阻塞及接续依据。
