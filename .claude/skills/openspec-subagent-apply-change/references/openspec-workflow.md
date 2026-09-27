# OpenSpec Workflow Reference

技能启动时按以下步骤获取任务和上下文：

## 0. 选择 Store 与检查项目

- 用户指定了 store 或工作内容位于某个 store 中 → `openspec store list --json` 获取 store id，之后所有读写规范和变更的命令都带上 `--store <id>`
- 运行 `openspec list --json`，读取 `root` 字段，按 SKILL.md"处理 Blocked/缺失状态"处理

## 1. 选择 Change

- 用户指定 change name → 直接使用
- 上下文可推断 → 自动选择
- 仅一个活跃 change → 自动选择
- 模糊/多个 → `openspec list --json` 后用 AskUserQuestion 让用户选

宣布："Using change: <name>"

## 2. 获取状态和任务

```bash
openspec status --change "<name>" --json
openspec instructions apply --change "<name>" --json
```

解析返回的 JSON：
- `schemaName`: 工作流类型
- `planningHome`、`changeRoot`、`actionContext`: 规划范围与编辑边界
- `context`: 必须考虑的项目约束
- `operationGuidance`: 可选建议
- `missingArtifacts`: 缺失的工件 ID
- `contextFiles`: 需要读取的上下文文件列表
- `tasks`: 任务列表及状态
- `state`: 当前状态

## 3. 状态处理

- store 声明无法解析 → 停止，展示 `message` 和 `fix`
- `blocked` / openspec 未初始化 / 无活跃 change → 直接以敏捷模式继续，使用可用上下文（规则见 SKILL.md"处理 Blocked/缺失状态"）
- `all_done` → 恭喜，建议 archive
- 其他 → 继续执行

## 4. 读取上下文

读取 `contextFiles` 中列出的所有文件（proposal, specs, design, tasks 等）。

## 5. 完成标记

每完成一个任务，在 tasks 文件中将 `- [ ]` 改为 `- [x]`。

## 6. 完成后

所有任务完成后，显示：

```
## Implementation Complete
**Change:** <change-name>
**Schema:** <schema-name>
**Progress:** N/N tasks complete ✓
All tasks complete! Ready to archive this change.
```

建议用户执行 archive。

## 7. 暂停时

```
## Implementation Paused
**Change:** <change-name>
**Schema:** <schema-name>
**Progress:** N/M tasks complete
### Issue Encountered
<description>
**Options:**
1. <option 1>
2. <option 2>
What would you like to do?
```
