# 归档与长期规范同步

按[资料归属](artifact-scope.md)定位长期原文。`truss change publish` 完成归档、单元合并、规则发布与证据记录，本文件描述发布前后的核对与同步。规范库与变更目录都在 `truss/` 下。

## 发布前核对写入范围

1. 从变更目标、提案、单元目录和实际差异列出新增、修改、停用和替换的单元。为每个单元确定来源、目标、状态、原型、关联契约与索引的唯一写入者。查找活跃变更引用同一基准的情况。漏登或重名时先核实真实身份。
2. 对增量运行 `truss tool implspec merge-unit-spec <单元目录> --base <主规范>` 预览合并结果。核实保留的规则、删除行的入站引用和原型画面。用相应的页面、服务或模块检查器验证格式。完整规范可按单元目录直接检查。
3. 新增单元用 `truss change stage <name> --unit <id> --to <specs 相对路径>` 登记目标，并在 `truss/specs/index.md` 登记单元 ID、类型、主规范与原型。存在 `plan.md` 时，发布前用 `truss tool plan check-plan <变更目录>` 核对计划的任务数、完成数、依赖与引用，并核实相应验证证据。

## 发布与部分失败

`truss change publish <name>` 在锁内核对产物依赖、验收、计划与登记，预演归档和合并，复核输入后移到 `truss/changes/archive/<日期>-<name>/`，合并主规范与原型，写入规则并更新登记基线。核对 ok、archivedAs、dir、rewrittenLinks、units、rules、indexErrors 与 evidence，以及每个单元的 dest、protoOut、skipped 和 staleDeltas。

`check --change <name>` 与 `publish` 还返回 `affectedKnowledge` 和 `staleKnowledge` 两个非阻断数组（无知识目录或无命中时为 `[]`）。`affectedKnowledge` 列出 `paths`（glob）或 `evidence` 命中本次 `changed` 文件的生效知识（`path`、`title`、`matchedFiles`）；`staleKnowledge` 列出依据需复核的生效知识（`path`、`title`、`reviewReasons`，如 `evidence` 文件缺失或 `dependencies` 声明版本漂移）。两者不影响 `ok`，未传 `--change` 的普通 `truss check` 不返回这两个字段。

部分失败时用原命令重跑。目录已在归档位置，publish 跳过移动。已合并的单元由归档目录的 `archive-progress.json` 识别并返回 skipped；规则文件已写入时按内容一致跳过。遇到 ARCHIVE_PROGRESS_CONFLICT 时保留进度记录，对比归档输入、已写内容和当前人工修改，解决冲突后再继续。遇到 UNIT_INDEX 时修正 `truss/specs/index.md` 后重跑。待写项从实际落盘状态确认，避免覆盖其他人的修改。

## 更新共享引用并回读

- 索引登记由 publish 核对，内容由 Agent 维护：唯一单元 ID、类型、状态、主规范和适用的原型，使用相对索引的真实文件链接。替换或停用时核实所有消费者的去向。按名称更新同一条变更记录，链接到实际归档依据。
- 更新功能说明中受影响的行为、角色、状态和页面入口。接口、数据和架构规则引用各自权威定义。按需使用 `truss-api-data` 和 `truss-implspec` 专业技能，保留未受影响的用户决定。
- 查看 `affectedKnowledge` 与 `staleKnowledge`，结合 `matchedFiles` 和 `reviewReasons` 回读对应知识原文。对结论已过期的条目按需更新做法、证据或依赖声明；依据失效且不再适用的条目按[项目维护](maintenance.md)标明状态或替代关系。`staleKnowledge` 是全局生效知识的复核提示，只处理与本次变更相关或已确认失效的条目，不要求一次清空。
- 由 Agent 自行判断是否还需同步项目既有权威文档（按[资料归属](artifact-scope.md)定位 README、docs 等原文），或将跨任务可复用的取舍与反例按[项目维护](maintenance.md)写入 `truss/knowledge/`。没有需要更新的旧知识或新增沉淀时直接结束。
- 用 `truss tool architecture check-baseline --root truss <单元ID>` 检查活跃主规范，核对 completed 与目标清单。页面重建后用 `truss tool implspec check-view-layout --proto <主原型>` 检查布局。运行 `truss tool main check-specs --root truss` 核对索引、链接和锚点。回读关键规则，并向调用者交付归档位置、已同步范围、残留冲突和实测记录。

## 示例：部分退款跨页面和服务发布

在 `truss/specs/index.md` 的对应业务分组内登记。主规范与原型列填相对索引的真实文件链接，每份主规范的一级标题包含对应单元 ID。状态使用 active、deprecated 或 replaced-by:目标ID。

```markdown
## 订单售后

| 单元 ID | 类型 | 主规范 | 状态 | 原型 |
|---|---|---|---|---|
| order-view-refund | view | 退款申请 | active | 退款申请原型 |
| order-service-refund | service | 额度预占 | active | — |
```

按项目已有分工更新相关章节，从用户行为追踪到架构决策、可见画面和变更依据。

```markdown
## 退款申请

客服对已支付订单申请部分退款。R-12 规定可退额为实付减去已退和在途预占。提交冲突后显示最新余额，保留输入供调整。

| 入口 | 画面 | 触发与恢复 |
|---|---|---|
| order-view-refund | 额度冲突画面 | 另一笔申请已预占额度，刷新后重新校验 |

## 架构决策

order-service-refund 在同一事务内校验余额并写预占。渠道调用超时时保留预占，按申请号查询终态。明确失败后释放，成功后转为已退。按同一申请号重试须返回同一笔记录。
```

原型索引链接到已构建的画面。仍待补齐的状态单列画面 ID、触发条件与原因。变更记录按实际归档日期、变更名称、概要、详情链接登记。详情链接相对该记录，指向变更目录内的单元规范。

```markdown
## partial-refund

| 范围 | 动作 | 影响 | 依据 |
|---|---|---|---|
| order-view-refund | 更新 | 增加额度冲突反馈 | 页面单元规范 |
| order-service-refund | 更新 | 增加在途预占与对账 | 服务单元规范 |
```
