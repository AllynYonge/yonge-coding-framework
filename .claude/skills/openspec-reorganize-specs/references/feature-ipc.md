# {{module}} — IPC 接口规范

<!-- 整合变更目录下 ipc.md 中该模块对应的接口定义到此文件 -->
<!-- 此文件描述模块的当前全貌，每次同步时补充缺失或更新变更的部分 -->

## 变更历史

<!-- 每次同步时追加一条记录，记录来源变更和日期 -->

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| {{date}} | [{{change-name}}]({{ipc-path}}) | {{本次整合的内容概要}} |

## Channel 总览

| Channel | 类型 | 方向 | 用途 |
|---------|------|------|------|
| {{channel}} | Query/Command/Event | renderer→main / main→renderer | {{purpose}} |

## 接口详细定义

<!-- 每个 channel 的请求/响应载荷、事件 payload、错误模型 -->

### {{channel-1}}

**类型**：{{Query/Command/Event}}

**请求载荷**：
```typescript
{{request-type}}
```

**响应载荷**：
```typescript
{{response-type}}
```

**错误场景**：
- {{error-1}}

---

### {{channel-2}}

{{...}}

