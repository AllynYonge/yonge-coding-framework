---
goal: 项目根目录直接展示 truss 工作区，初始化与已有资料使用一致的可见路径
start: 67519a6de7aa82e24c01ce65ce576fc8a7806b19
review: false
schema: data-migration
artifactPolicy:
  data-model:
    output: data-model.md
    required: true
    skill: truss-api-data
  testcase:
    output: testcase.md
    required: true
    skill: truss-testing
    instruction: 覆盖存量数据一致性、重复执行和中断恢复
    requires:
      - data-model
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    instruction: 写明迁移顺序、切换条件和恢复步骤
    requires:
      - testcase
---
