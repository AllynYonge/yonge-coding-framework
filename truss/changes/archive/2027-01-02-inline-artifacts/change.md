---
goal: 用 change.md 统一管理产物依赖、Auto 定义与验收证据，支持字段级合并和旧变更读取
start: a7d7f1658fc43e1440946e6b51f42980b9217126
review: false
schema: feature
artifactPolicy:
  proposal:
    output: proposal.md
    required: true
    skill: truss-prd
  api:
    output: api.md
    when: 变更接口契约
    skill: truss-api-data
    requires:
      - proposal
  data-model:
    output: data-model.md
    when: 调整持久化模型
    skill: truss-api-data
    requires:
      - proposal
  prototype:
    output: prototype.html
    when: 需要验证交互
    skill: truss-design
    requires:
      - proposal
  testcase:
    output: testcase.md
    required: true
    skill: truss-testing
    requires:
      - proposal
    after:
      - api
      - data-model
      - prototype
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    requires:
      - testcase
artifacts:
  proposal.md: []
  testcase.md:
    - proposal.md
    - api.md
    - data-model.md
  plan.md:
    - testcase.md
  api.md:
    - proposal.md
  data-model.md:
    - proposal.md
evidence:
  - id: npm:test
    hash: 869f7e472a554cda58c45e5df5d4edc8b4297a2c54cd618773b6fe0e897ce6d8
    version: e43d609c9df36083ba4f43fc9a11d4bdc6bc070a3e62d67640108cb93650c41e
    exit: 0
---
