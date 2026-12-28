# 实现单元索引

## video-mixer

面向个人视频创作者的本地混剪客户端。用户用卡槽搭建出片结构，逐槽填入本地素材，填满后导出 MP4 成品。

[数据模型](data-model.md) · [接口契约](api.md)

| 单元 ID | 类型 | 主规范 | 状态 | 原型 |
|---|---|---|---|---|
| mixer-view-project-list | view | [工程列表](features/video-mixer/units/mixer-view-project-list/mixer-view-project-list.md) | active | [列表页](features/video-mixer/units/mixer-view-project-list/mixer-view-project-list.html) |
| mixer-view-editor | view | [工程编辑器](features/video-mixer/units/mixer-view-editor/mixer-view-editor.md) | active | [编辑页](features/video-mixer/units/mixer-view-editor/mixer-view-editor.html) |
| mixer-service-project | service | [工程数据服务](features/video-mixer/units/mixer-service-project/mixer-service-project.md) | active | — |
| mixer-service-export | service | [导出服务](features/video-mixer/units/mixer-service-export/mixer-service-export.md) | active | — |
