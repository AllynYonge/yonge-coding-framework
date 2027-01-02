---
goal: 将命名模板、路径映射与 Auto 编译为 change.md 唯一选中产物快照，统一修订、验收和发布读取
start: 762a44e2387a0be5fd36f47d0a7c350088c27196
review: false
schema: default
artifacts:
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    deps: [api.md, data-model.md, testcase.md]
  api:
    output: api.md
    skill: truss-api-data
    deps: []
  data-model:
    output: data-model.md
    skill: truss-api-data
    deps: []
  testcase:
    output: testcase.md
    skill: truss-testing
    deps: [api.md, data-model.md]
evidence:
  - id: npm:test
    hash: 52450ff1570083a79ff2a35fe85a7ed6546c7547f1807d6d773213ad00fd9344
    version: cbb6afc2c791eac004c4d4e2f802bbc2bb3ff47f0612029d79cdc6a575c7c55d
    exit: 0
---
