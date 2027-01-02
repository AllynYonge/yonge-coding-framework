---
goal: truss init --link 在项目缺失宿主指引文件时创建指向框架指引源文件的软链，已存在指引保持注入
start: f9341443e902f832ed8638342ab3a6bc912719fa
review: false
schema: api-change
artifactPolicy:
  api:
    output: api.md
    required: true
    skill: truss-api-data
    instruction: 标明兼容承诺、错误语义及受影响的调用方
  testcase:
    output: testcase.md
    required: true
    skill: truss-testing
    requires:
      - api
  plan:
    output: plan.md
    when: 需要协调多个调用方的上线次序
    skill: truss-plan
    requires:
      - testcase
evidence:
  - id: npm:test
    hash: b1d3e8d04660c16d557d1dabbda04a33fd7b14b2cd4f7c1d7f941418f36c8d4d
    version: 68fcf706f62fb4adbe33e3c85d25453b553d3c55c239d1abc0ac10c9c42c2b9d
    exit: 0
---
