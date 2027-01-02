# 统一产物快照

- [x] 1. 三种输入编译为选中产物，接续、调整与验收共用快照
  引用：testcase.md :: "TC-01", testcase.md :: "TC-02"
  验证：运行 test/changes.test.mjs，核对落盘、修订、拒绝写入及验收行为。
- [x] 2. 对齐技能和文档，核对历史边界与项目接续
  依赖：1
  引用：testcase.md :: "TC-03"
  验证：查询本仓库和示例变更列表，检查上下文与技能同步。

## 验证

运行 npm test、node scripts/sync-skills.mjs --check、git diff --check 和 node bin/truss.mjs check --change unified-artifacts --run。工作区交总控验收。
