# Electron IPC 接口设计指南

本文件包含 Electron IPC 场景下的完整设计流程，由 SKILL.md 在判定接口类型为 Electron IPC 后加载。

## 适用边界

本指南面向 **Electron renderer / preload / main** 三层通信设计，重点处理：

- `ipcRenderer.invoke` / `ipcMain.handle` 类型的请求-响应调用
- `ipcRenderer.on` / `webContents.send` 类型的事件推送
- preload 暴露白名单 API
- 本地文件系统、数据库、ffmpeg、配置存储等敏感能力的安全封装

## 输入文档提取侧重

| 输入文档 | 可提取的关键信息 |
| :--- | :--- |
| 页面实现规范 | 「操作与时序」章「用户操作」表的「后端能力」列（调用需求、成功与失败后的处理）、「页面生命周期与系统事件」节（初始化请求、订阅事件、进度展示）、「页面数据需求」章 |
| 服务实现规范 | 主进程能力、任务执行流程、状态变更、异步处理、错误路径 |
| 数据模型规范 | 字段定义、实体结构、状态枚举、事件 payload 结构 |
| 需求文档 / PRD | 用户场景、权限边界、异常要求、时效预期 |

### 信息提取清单

- **能力域清单** — 如 `project`、`timeline`、`media`、`mixer`、`settings`
- **调用动作** — 从页面交互和服务流程中提取用户触发或系统触发的调用需求
- **数据结构** — 从数据模型提取请求参数、返回结果、事件 payload 的字段定义
- **交互模式** — 判定每个能力是只读查询、状态变更命令，还是异步事件通知
- **安全边界** — 提取哪些能力必须通过 preload 暴露、哪些不能直接暴露给 renderer
- **业务规则** — 影响参数校验、状态流转、错误恢复和幂等性的约束

## 加载已有规范

检查已有 IPC 规范文件（OpenSpec 工作流下默认搜索 `openspec/specs/features/*/ipc.md`，或用户指定的 IPC 规范目录）：

1. 使用 Glob 搜索 `openspec/specs/features/*/ipc.md`（或 `指定的IPC规范目录*.md`）
2. **若目录为空或不存在** → 跳过，从零设计
3. **若存在文件** → 按以下顺序阅读：
   - 先读 `ipc-index.md`（若有）— 了解全局 capability 和 channel 清单
   - 再读 `ipc-common.md`（若有）— 了解已有通用约定（错误模型、命名规则、结果包装）
   - 再读与当前功能相关的 `ipc-[capability].md` 文件

## 接口规划

1. **识别 capability** — 按业务域收敛 channel，如 `project.*`、`mixer.*`、`settings.*`
2. **判定 channel 类型** — 每个 channel 标记为 `Query` / `Command` / `Event`
3. **判定调用方向** — `renderer -> main`、`main -> renderer`、`preload -> renderer` 的暴露方式
4. **识别长任务** — 对导入、扫描、渲染、导出等耗时操作，显式设计启动、进度、完成与失败通知；取消与状态查询按需求范围设计：需求明确排除取消时不设取消接口，调用方能通过事件持续掌握任务状态时可不设状态查询（接口只承载需求范围内的能力，多出的接口会让下游实现越过需求边界）
5. **标注安全暴露策略** — 明确该能力是否通过 preload 暴露、是否需要参数校验、是否为内部保留 channel

向用户展示 **IPC Channel 规划表**，确认后再进入详细设计。

## 规范输出

参考 [ipc-template.md](ipc-template.md) 输出完整的 IPC 接口规约文档，至少包含：
- 通用约定（命名、结果包装、错误对象、事件推送规则）
- capability 索引
- channel 总览表
- 每个 capability 下的详细 channel 定义
- preload 暴露策略与安全说明

未指定文件写入路径时，默认保存至 `openspec/changes/{PR-name}/ipc.md`。

## 设计原则

| 原则 | 说明 |
| :--- | :--- |
| **能力域收敛** | channel 名称按 capability 聚合，避免散乱命名 |
| **交互模式清晰** | Query 只读、Command 有副作用、Event 负责异步通知 |
| **数据模型对齐** | payload 字段、状态枚举、错误码与数据模型和服务规范保持一致 |
| **最小暴露** | renderer 只能访问业务需要的白名单 API，不直连 Node / DB / ffmpeg |
| **长任务显式建模** | 长耗时任务必须设计进度与完成、失败通知；取消、状态查询在需求范围内时设计 |

> **Electron IPC 参考：** 设计时遵循 [electron-ipc-patterns.md](electron-ipc-patterns.md) 中的约定与模式。

## 关键约束

1. **命名一致** — channel 使用 `capability.action` 风格；payload 字段名与调用方单元规范的业务字段一致（页面规范「页面数据需求」章、服务规范处理流程），因为调用方代码直接使用这些字段；命名风格与数据模型列名不同时，在通用约定中写明对应关系（如 `projectId` ↔ `project_id`）
2. **类型显式** — 每个 channel 必须标注 `Query` / `Command` / `Event`
3. **错误标准化** — 使用统一错误对象，如 `{ code, message, details, retryable }`
4. **安全暴露标注** — 每个 channel 必须说明是否通过 preload 暴露、是否允许 renderer 调用
5. **参数校验前置** — main 进程入口必须进行 schema 校验或等价校验
6. **长任务闭环** — 长任务至少定义启动方式、状态流转、进度事件和失败回传方式
7. **事件语义明确** — 事件必须说明触发条件、payload 结构、订阅生命周期和去重要求

## 质量检查清单

- [ ] 所有能力域的核心 channel 已覆盖
- [ ] 每个 channel 有明确的类型、方向、调用语义和 payload 定义
- [ ] Query / Command / Event 的职责边界清晰，无混用
- [ ] 长任务场景已覆盖启动、进度、完成/失败通知，取消与状态查询和需求范围一致
- [ ] 错误对象和错误码格式全局一致
- [ ] preload 暴露 API 与主进程 channel 映射关系明确
- [ ] 字段命名与调用方单元规范一致，与数据模型列名的对应关系已写明
- [ ] channel 总览表与详细定义一致
- [ ] 安全边界、校验要求和敏感能力隔离已明确

## OpenSpec 路径约定

| 简称 | 默认路径 |
|------|----------|
| 模块级 IPC 接口规范 | `openspec/specs/features/{module}/ipc.md` |
| 变更期 IPC 接口规约 | `openspec/changes/{PR-name}/ipc.md` |
