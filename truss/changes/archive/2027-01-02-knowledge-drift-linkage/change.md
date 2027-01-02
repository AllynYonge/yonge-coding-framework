---
goal: check --change 与 change publish 非阻断输出受影响知识与旧知识漂移清单，并补充发布沉淀指引
start: 8cc85ef15dfe07008247cd685e4ae667368f30c6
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
    hash: 5ce8d2e98ad31ee54bc05149ec359327ca6ccd04dafdc92c0d73454c492cbaed
    version: afdb5e51d765191f4833243856b7dc71bc800d572327003d256e82ce17767035
    exit: 0
---
