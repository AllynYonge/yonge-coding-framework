---
goal: 统一最终验收、分离计划进度、按新证据修订产物并增强本机会话复盘
start: e85420e21ef565d580be7527c13b62aa8e16afc8
review: false
schema: default
artifactPolicy:
  proposal:
    output: proposal.md
    when: 新增或修改业务需求，需要明确范围和验收标准
    skill: truss-prd
  api:
    output: api.md
    when: 新增或修改接口、IPC 或事件契约
    skill: truss-api-data
    after:
      - proposal
  data-model:
    output: data-model.md
    when: 改变数据结构、索引或迁移方式
    skill: truss-api-data
    after:
      - proposal
  prototype:
    output: prototype.html
    when: 需要表达页面布局或交互变化
    skill: truss-design
    after:
      - proposal
  testcase:
    output: testcase.md
    when: 需要独立设计业务规则、边界或回归用例
    skill: truss-testing
    after:
      - proposal
      - api
      - data-model
      - prototype
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    after:
      - proposal
      - api
      - data-model
      - prototype
      - testcase
artifacts:
  plan.md: []
evidence:
  - id: npm:test
    hash: a2abe75def5f167d0045a26f24aafcf8ec808e5db1e5b70f0bfc2bdc22243262
    version: b636098d3712714970a304699265a3d8b041c6cfce37e5264765634accfb79d0
    exit: 0
---
