# Node.js 原生测试报告

项目使用 `node:test` 时，将 test-plan.json 的 framework 设为 `node`，测试名带 TC 编号。从项目根目录执行，`change` 为变更目录，`raw` 为本轮全新的报告相对路径，`testfile` 为测试文件。

```sh
node "$SKILL_DIR/scripts/run-tests.mjs" "$SCHEMA_DIR" "$change" . "$raw" node --test --test-reporter="$SKILL_DIR/scripts/node-reporter.mjs" "$testfile"
```

报告器从测试事件读取名称、文件和状态。跳过及待办用例均记为 skipped。核对漏跑、失败和跳过项，按技能的执行证据步骤验证版本。
