---
goal: 用 change.md 统一管理产物依赖、Auto 定义与验收证据，支持字段级合并和旧变更读取
start: a7d7f1658fc43e1440946e6b51f42980b9217126
review: false
schema: feature
artifacts:
  proposal:
    output: proposal.md
    required: true
    skill: truss-prd
    deps: []
  api:
    output: api.md
    skill: truss-api-data
    deps: [proposal.md]
  data-model:
    output: data-model.md
    skill: truss-api-data
    deps: [proposal.md]
  testcase:
    output: testcase.md
    required: true
    skill: truss-testing
    deps: [proposal.md, api.md, data-model.md]
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    deps: [testcase.md]
evidence:
  - id: npm:test
    hash: 869f7e472a554cda58c45e5df5d4edc8b4297a2c54cd618773b6fe0e897ce6d8
    version: e43d609c9df36083ba4f43fc9a11d4bdc6bc070a3e62d67640108cb93650c41e
    exit: 0
---
