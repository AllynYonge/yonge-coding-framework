---
goal: 在工程列表中重命名和复制工程，保留副本的卡槽结构与素材引用
start: null
review: false
schema: default
artifacts:
  proposal:
    output: proposal.md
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
    skill: truss-testing
    deps: [proposal.md, api.md, data-model.md]
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    deps: [proposal.md, api.md, data-model.md, testcase.md]
rules:
  api.md: 33152:c4021950d1648fb864ac517726562bbc4c79a4f4cf88520f39d221d0f48f8412
  data-model.md: 33152:d1d0c09c3b7b2b2c384ea01067083d1bbe091be0b8e79ecf3ae4c09504f00f05
evidence:
  - id: specs
    hash: 619bc36b40ee53884b420c13a9e5cf4e4f1bb9f443e62e43db77ea6e9ff05cc2
    version: faa169ca664a1f2f17a0b57f8be6b05e08698a2d26c2a6ac62c61fc9ba8f1541
    exit: 0
---
