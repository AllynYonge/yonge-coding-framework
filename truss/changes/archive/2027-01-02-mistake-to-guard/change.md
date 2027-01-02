---
goal: 精简常驻规则，将根因治理与不变量验证纳入日常流程，按任务阶段和宿主统一筛选技能，合并本地复盘证据，由主技能按授权调度，专业技能独立交付并按需复用结果
start: 379d11c9ccffbaad4c122174c16dbf786a518c60
review: false
schema: feature
artifacts:
  proposal:
    output: proposal.md
    required: true
    skill: truss-prd
    deps: []
  testcase:
    output: testcase.md
    required: true
    skill: truss-testing
    deps:
      - proposal.md
      - api.md
      - data-model.md
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    deps:
      - testcase.md
  api:
    output: api.md
    skill: truss-api-data
    deps:
      - proposal.md
  data-model:
    output: data-model.md
    skill: truss-api-data
    deps:
      - proposal.md
evidence:
  - id: npm:test
    hash: 72f498efd3f8c2634ffdf32e3948d3f84c93a65ac2db63b8567c4544b0f481b2
    version: 62d727b3637c91ace551e94222d240f1c10b7a7cb130a4962c18d34392db3b7c
    exit: 0
---
范围覆盖技能分发、阶段推导、宿主发现、变更查询、验收与发布响应及演进台账。按 skill-boundaries.md 统一调度，单次请求复用技能解析与生命周期判断，稳定复盘事件并按类型引用证据。保持门禁与常驻指引篇幅，不增加持久化调度记录。
五组职责按交付目标划界。独立使用时从项目取证，组合时交接已有结果。沿用 CLI 接口、受管验收和项目知识目录约定。
