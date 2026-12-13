# OpenSpec Workflow Reference

技能启动时按以下步骤获取任务和上下文：

## 0. 选择 Store 与检查项目

- 用户指定了 store 或工作内容位于某个 store 中 → `openspec store list --json` 获取 store id，之后所有读写规范和变更的命令都带上 `--store <id>`
- 运行 `openspec list --json`，即使非零退出也读取 JSON。对各命令的 `recovery: agent` 在授权范围内按 `fix` 修复，说明并重试；失败、权限不足或 `recovery: user` 则展示 `message` 和 `fix` 并停止。再按 SKILL.md 的状态规则处理 `root`。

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
- `blocked` → 按 `instruction` 提示恢复后暂停；未初始化或无活跃变更时按 SKILL.md 判断敏捷模式
- `all_done` → 恭喜，建议 archive
- 其他 → 继续执行

## 4. 读取上下文

读取 `contextFiles` 中列出的所有文件（proposal, specs, design, tasks 等）。

## 5. 完成标记

每个任务完成后按 `sourcePath` 和 `line` 核对并勾选，刷新 apply 进度。生命周期动作只使用首次响应，执行时机见 SKILL.md 的 Step 1 和 Step 4。

## 6. 完成后

所有任务完成后，显示：

```
## 实施已完成
**变更：** <change-name>
**模式：** <schema-name>
**进度：** N/N 个任务已完成 ✓
所有任务已完成！可对该变更进行归档。
```

建议用户执行 archive。

## 7. 暂停时

```
## 暂停实施  
**变更：** <change-name>  
**模型：** <schema-name>  
**进度：** 已完成 N/M 个任务  

### 遇到问题  
<description>  

**可选操作：**  
1. <option 1>  
2. <option 2>  

请选择下一步操作：
```
