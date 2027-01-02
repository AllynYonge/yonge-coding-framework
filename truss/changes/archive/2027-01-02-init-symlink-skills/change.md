---
goal: truss init --link 支持项目和全局技能目录软链，保留复制默认值及已装子集，诊断并保护冲突
start: a594e82bd118299edc897e058d436a43c3169ef5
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
    hash: a497b303ef2d014159cea91088996d5a29cf08cc91c901e69a586df92208cea8
    version: baa1081eccb6d4ff1edfbb86bdb7515c5f295fc91adc6db07117dda120815527
    exit: 0
---
