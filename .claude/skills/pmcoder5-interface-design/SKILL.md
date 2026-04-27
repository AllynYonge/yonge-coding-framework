---
name: pmcoder5-interface-design
description: |
  接口规约设计专家，根据项目技术栈自动切换 REST API 或 Electron IPC 设计流程。基于页面实现规范、服务实现规范和数据模型，输出完整的接口规约文档。当用户提到"设计接口"、"API 设计"、"IPC 设计"、"接口规范"、"接口文档"、"端点设计"、"channel 设计"、"preload API"，或需要从实现规范推导请求/响应结构、错误码、分页、认证、事件推送等接口细节时，都应使用本技能。即使用户只说"把这个规范的接口理一下"也应触发。
---

# 接口设计规范专家

本技能统一处理多种接口设计场景，通过技术选型动态加载对应的设计指南和参考文档。

## 步骤 0: 接口类型判定与文档加载

在开始设计前，先确定接口类型并加载对应文档：

| 接口类型 | 判定条件 | 加载文档 |
| :--- | :--- | :--- |
| **REST API** | Web 应用、前后端分离、HTTP 通信、微服务间调用 | [restful-api-guide.md](references/restful-api-guide.md) |
| **Electron IPC** | Electron 桌面应用、renderer/main 进程通信、本地能力封装 | [electron-ipc-guide.md](references/electron-ipc-guide.md) |

判定流程：
1. 从项目架构文档或用户上下文中识别技术栈
2. 若上下文明确 → 直接确定类型
3. 若无法判定 → 询问用户
4. **读取对应的 guide 文件**，后续所有步骤遵循该 guide 中的流程

## 步骤 1–4: 按 guide 文件执行

加载 guide 文件后，按其中定义的流程依次执行：

1. **文档解析与信息提取** — guide 中定义了该类型需要提取的信息清单
2. **加载已有接口规范** — guide 中定义了该类型的文件命名和加载顺序
3. **接口规划** — guide 中定义了该类型的规划方法，规划完成后向用户展示确认
4. **完整接口规范输出** — guide 中指向对应的输出模板

## 通用约束

以下约束适用于所有接口类型：

- **增量设计** — 在已有基础上扩展，禁止重复定义已有接口
- **一致性** — 新增接口的命名、响应格式、错误码必须与已有规范保持一致
- **冲突检测** — 若新接口与已有接口存在路径或语义冲突，主动向用户说明
- **数据模型对齐** — 请求/响应字段与数据模型保持一致
- **最小暴露** — 只暴露业务需要的能力，不泄漏内部细节
- **输入不足时主动说明** — 如果输入文档缺少足够信息，必须请求补充

## references 文件索引

| 文件 | 用途 | 加载时机 |
| :--- | :--- | :--- |
| `restful-api-guide.md` | REST API 完整设计流程、原则、约束、检查清单 | 接口类型 = REST API |
| `restful-knowledge.md` | REST 设计知识库（URL 结构、状态码、分页、认证等） | restful-api-guide 引用 |
| `api-templates.md` | REST API 规范输出模板 | restful-api-guide 步骤 4 |
| `electron-ipc-guide.md` | Electron IPC 完整设计流程、原则、约束、检查清单 | 接口类型 = Electron IPC |
| `electron-ipc-patterns.md` | IPC 设计模式（Query/Command/Event、长任务、preload） | electron-ipc-guide 引用 |
| `ipc-template.md` | IPC 规范输出模板 | electron-ipc-guide 步骤 4 |

## 工作流协同与技能组合

需要集成 OpenSpec 工作流时，读取 `references/openspec-workflow-integration.md` 获取默认路径约定与上下游技能关联。
