---
goal: 支持本地创建混剪工程、编排卡槽、填入素材并导出 MP4 成品
units:
  mixer-view-project-list: features/video-mixer/units/mixer-view-project-list/spec.md
  mixer-view-editor: features/video-mixer/units/mixer-view-editor/spec.md
  mixer-service-project: features/video-mixer/units/mixer-service-project/spec.md
  mixer-service-export: features/video-mixer/units/mixer-service-export/spec.md
---
# 本地混剪工程与导出

[提案](proposal.md)定义了从创建工程到导出成品的操作流程。[工程列表](units/mixer-view-project-list/spec.md)和[编辑器](units/mixer-view-editor/spec.md)通过 [IPC 契约](ipc.md)访问[工程数据服务](units/mixer-service-project/spec.md)和[导出服务](units/mixer-service-export/spec.md)。[数据模型](data-model.md)定义工程、卡槽与片段之间的关系。

[实施计划](plan.md)
