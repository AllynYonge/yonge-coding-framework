# 重复纠错防护

- [x] 1. 精简常驻入口，明确分流与退役条件
  文件：CLAUDE.md
  引用：testcase.md :: "TC-01"
  验证：核对文字边界、行数、编号和宿主摘要。
- [x] 2. 内化实施、验证和评审底线，分发三个质量专项
  文件：skills/truss-apply/SKILL.md, skills/truss-architecture/SKILL.md, skills/truss-testing/SKILL.md, skills/truss-testing/references/verification.md, skills/truss-review/SKILL.md, skills/faster-100x/SKILL.md, skills/halve-codebase/SKILL.md, skills/mistake-to-guard/SKILL.md, package.json, test/skills.test.mjs, lib/presets/bugfix.yaml, skills/framework-evolve/scripts/review-usage.mjs
  引用：testcase.md :: "TC-02", testcase.md :: "TC-03", testcase.md :: "TC-05"
  验证：核实源码与宿主软链、四宿主选装、安装包内容和方法归属。
- [x] 3. 更新使用文档和试用记录
  文件：truss/evolution/records.md, docs/design.md, docs/usage.md, docs/extending.md
  依赖：1, 2, 4, 5
  引用：testcase.md :: "TC-04"
  验证：运行复盘脚本测试和单日统计，核对解析字段及来源。
- [x] 4. 一次判定状态和阶段，按真实路径复用宿主技能解析
  文件：lib/lifecycle.mjs, lib/hosts.mjs, lib/skills.mjs, lib/auto-schema.mjs, lib/changes.mjs, bin/truss.mjs, test/skills.test.mjs, test/changes.test.mjs
  依赖：2
  引用：testcase.md :: "TC-06", testcase.md :: "TC-09", testcase.md :: "TC-11"
  验证：核对声明校验、复制与链接安装、全局与项目优先级、单次读取和验收调用次数。
- [x] 5. 固定返工事件身份，按原因名引用动作证据
  文件：lib/changes.mjs, lib/gate.mjs, skills/truss/SKILL.md, skills/truss-apply/SKILL.md, test/changes.test.mjs
  依赖：4
  引用：testcase.md :: "TC-07", testcase.md :: "TC-08", testcase.md :: "TC-10", testcase.md :: "TC-12"
  验证：隔离项目实测连续修订、事件替换、原因与动作关联及门禁不变。

- [x] 6. 按交付结果划定五组职责，专业技能独立工作
  文件：skills/truss/SKILL.md, skills/truss-architecture/SKILL.md, skills/truss-architecture/references/discovery.md, skills/truss-implspec/SKILL.md, skills/truss-implspec/references/delta.md, skills/truss-implspec/references/module-spec-guide.md, skills/truss-implspec/references/service-spec-guide.md, skills/truss-implspec/references/view-spec-guide.md, skills/truss-plan/SKILL.md, skills/truss-plan/references/examples.md, skills/truss-apply/SKILL.md, skills/truss-poc/SKILL.md, skills/faster-100x/SKILL.md, skills/truss-review/SKILL.md, skills/halve-codebase/SKILL.md, skills/project-context/SKILL.md, skills/project-context/references/knowledge.md, skills/project-context/references/deposit.md
  依赖：5
  引用：testcase.md :: "TC-13", testcase.md :: "TC-14"
  验证：核对无框架输入、已有依据、只读请求与实施授权的停止条件。
- [x] 7. 核验独立安装与产物归属，同步使用说明及试用记录
  文件：test/skills.test.mjs, test/hosts.test.mjs, test/skill-resources.test.mjs, docs/design.md, docs/extending.md, docs/usage.md, truss/evolution/records.md, truss/knowledge/2026-12-28-skill-package-provenance.md, skills/truss-poc/references/experiment.md, skills/truss-architecture/.truss-files.json, skills/truss-architecture/references/artifact-scope.md
  依赖：6
  引用：testcase.md :: "TC-15"
  验证：单项安装后隔离资源，检查交付资料、触发条件与归属，运行分发和复盘测试。

## 验证

运行 truss check --change mistake-to-guard --run，核对 npm:test 日志与工作流状态。用 git diff --check 和文件清单检查交付范围。
