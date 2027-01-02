# 知识漂移确定性联动实施计划

## 验收标准

- `truss check --change <name>` 与 `truss change publish <name>` 返回 `affectedKnowledge`（`path`、`title`、`matchedFiles`）与 `staleKnowledge`（`path`、`title`、`reviewReasons`）。
- 仅扫描生效中（`status` 缺失、`active`、`effective`）的 `truss/knowledge/` 条目；`paths`（glob）或 `evidence` 命中 `changed` 进入 `affectedKnowledge`，`review()` 的 `needsReview` 原因进入 `staleKnowledge`。
- 两项信息严格非阻断：不影响 `ok`、`version`、`reviewVersion`，不新增 `settlement` 字段；无命中或无知识目录时返回空数组；未传 `--change` 的普通 `truss check` 返回结构不变。
- `skills/truss/references/publication.md` 说明发布后按需更新旧知识、权威文档与 `truss/knowledge/` 沉淀，无新增直接结束；`docs/usage.md`、`docs/design.md` 同步返回字段说明。

## 1. 实现与接线

- [x] 1.1 在 `lib/context.mjs` 导出 `knowledgeLinkage(root, changed)`，复用既有扫描、front-matter 校验、`effective` 与 `review()`。
- [x] 1.2 在 `lib/changes.mjs` 的 `checkChange`（`options.change` 存在时）与 `publish` 返回结果中并入两项非阻断清单。

## 2. 测试与文档

- [x] 2.1 在 `test/changes.test.mjs` 补充 `check --change` 与 `change publish` 的命中、漂移、非活跃过滤、非阻断、空数组与兼容性测试。
- [x] 2.2 更新 `skills/truss/references/publication.md`、`docs/usage.md`、`docs/design.md`。

## 3. 验收核对

- [x] 3.1 运行 `npm test`、`node scripts/sync-skills.mjs --check`、`git diff --check`、`git status -sb` 与 `check --change knowledge-drift-linkage --run`、`change show knowledge-drift-linkage`，停在 `publishable`，不执行 `publish` 与 Git 提交。
