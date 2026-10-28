# PR/MR 评论发布规则（--comment）

仅在传入 `--comment` 参数时读取并执行。将第五阶段生成的最终问题清单发送至 PR 或 MR 页面。

## GitHub PR

1. **优先使用行内评论工具**：调用 `mcp__github_inline_comment__create_inline_comment`，每条问题单独发一条行内评论。
   - **代码修改建议块（suggestion block）使用条件**：只有当单处代码修改就能完整修复该问题时，才附带可直接提交采纳的建议块；需要跨多处或多步修改才能修复的问题，只写问题描述。
2. **命令行降级**：无法使用行内评论工具时，改用 `gh api repos/{owner}/{repo}/pulls/{pr}/comments`。
3. **终端兜底**：若上述工具均不可用，则在终端直接打印问题清单，并向用户说明评论未能发出。

## GitLab MR

1. **默认发汇总评论**：直接执行 `glab mr note <iid> -m "<正文>"` 发送一条汇总评论。
2. **按需发送行内讨论**：仅当用户明确要求逐行评论时，才调用 `glab api projects/:id/merge_requests/:iid/discussions` 接口逐条发送。

## 发送约束与执行顺序

- **禁止重复发送**：每条问题只发一次评论，严禁重复发送。
- **非 PR/MR 目标处理**：若当前审查目标并非 PR/MR（例如本地未提交改动或单个文件路径），则在终端打印清单并说明 `--comment` 未生效。
- **与 `--fix` 同用时的顺序**：同时传入 `--fix` 与 `--comment` 时，先按 [fix.md](fix.md) 在工作区完成代码修复，再发送评论。
