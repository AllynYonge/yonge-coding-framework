---
goal: 支持本地创建混剪工程、编排卡槽、填入素材并导出 MP4 成品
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
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    deps: [proposal.md, api.md, data-model.md]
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
