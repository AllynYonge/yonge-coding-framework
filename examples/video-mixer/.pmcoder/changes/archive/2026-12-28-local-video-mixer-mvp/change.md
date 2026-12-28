---
goal: 支持本地创建混剪工程、编排卡槽、填入素材并导出 MP4 成品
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
units:
  mixer-view-project-list: features/video-mixer/units/mixer-view-project-list/mixer-view-project-list.md
  mixer-view-editor: features/video-mixer/units/mixer-view-editor/mixer-view-editor.md
  mixer-service-project: features/video-mixer/units/mixer-service-project/mixer-service-project.md
  mixer-service-export: features/video-mixer/units/mixer-service-export/mixer-service-export.md
rules:
  api.md: 33152:d72f9b0474d8fbb2733bbb1ec3f38783a676b3e0fad92b3e89e693b93d240c11
  data-model.md: 33152:d0f76d9ab38d969b17382440ade701821af9ad06736463442cc343629924e572
evidence:
  - id: specs
    hash: 7d00378e7e4263c0b5ed81c75acdd4bf5404ae2554039ba24e219bfda51fddad
    version: 2f3c922a51f54f755b3c6386ede5737aefa17312a9e4df90ef8a53ec4d7dbb07
    exit: 0
---
