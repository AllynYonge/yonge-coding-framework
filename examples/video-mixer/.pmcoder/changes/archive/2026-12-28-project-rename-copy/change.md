---
goal: 在工程列表中重命名和复制工程，保留副本的卡槽结构与素材引用
start: null
review: false
schema: default
artifactPolicy:
  proposal:
    output: proposal.md
    when: 新增或修改业务需求，需要明确范围和验收标准
    skill: pmcoder-prd
  api:
    output: api.md
    when: 新增或修改接口、IPC 或事件契约
    skill: pmcoder-api-data
    after:
      - proposal
  data-model:
    output: data-model.md
    when: 改变数据结构、索引或迁移方式
    skill: pmcoder-api-data
    after:
      - proposal
  prototype:
    output: prototype.html
    when: 需要表达页面布局或交互变化
    skill: pmcoder-design
    after:
      - proposal
  testcase:
    output: testcase.md
    when: 需要独立设计业务规则、边界或回归用例
    skill: pmcoder-testing
    after:
      - proposal
      - api
      - data-model
      - prototype
  plan:
    output: plan.md
    required: true
    skill: pmcoder-plan
    after:
      - proposal
      - api
      - data-model
      - prototype
      - testcase
rules:
  api.md: 33152:c4021950d1648fb864ac517726562bbc4c79a4f4cf88520f39d221d0f48f8412
  data-model.md: 33152:d1d0c09c3b7b2b2c384ea01067083d1bbe091be0b8e79ecf3ae4c09504f00f05
evidence:
  - id: specs
    hash: 619bc36b40ee53884b420c13a9e5cf4e4f1bb9f443e62e43db77ea6e9ff05cc2
    version: faa169ca664a1f2f17a0b57f8be6b05e08698a2d26c2a6ac62c61fc9ba8f1541
    exit: 0
---
