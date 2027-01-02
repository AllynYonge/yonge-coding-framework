---
goal: check --change 与 change publish 非阻断输出受影响知识与旧知识漂移清单，并补充发布沉淀指引
start: 8cc85ef15dfe07008247cd685e4ae667368f30c6
review: false
schema: default
artifacts:
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    deps: []
evidence:
  - id: npm:test
    hash: 5ce8d2e98ad31ee54bc05149ec359327ca6ccd04dafdc92c0d73454c492cbaed
    version: afdb5e51d765191f4833243856b7dc71bc800d572327003d256e82ce17767035
    exit: 0
---
