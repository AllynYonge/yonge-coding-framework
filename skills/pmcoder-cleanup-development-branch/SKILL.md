---
name: pmcoder-cleanup-development-branch
description: |
  功能分支或工作树上的开发已完成、需要决定如何合入时使用，处理完后清理工作树。
  当用户说"收尾分支""合并分支""清理工作树""把这个分支合回去""提个 PR 然后清理""finish this branch"时使用。
  归档本地变更本身用 `pmcoder-archive-change`。
---

# 收尾开发分支与清理工作树

将已完成的功能分支按用户选择合入、提 PR、保留或丢弃，并按一致规则处理关联的 git 工作树。

## 1. 确认基准分支

先记录当前功能分支 `<feature-branch>`，检测其基准分支（如 `main` 或 `master`），并确认当前是否处于独立工作树及主仓库路径：

```bash
git branch --show-current
git merge-base HEAD main 2>/dev/null || git merge-base HEAD master 2>/dev/null
git worktree list
```

存在多个基准分支候选或无法唯一确定时，先向用户确认基准分支名称。

## 2. 呈现四个收尾选项

直接给出这 4 个固定选项并等待选择，禁止改用开放式提问或附带长篇解释：

1. 本地合并回 `<base-branch>` 并清理分支与工作树
2. 推送远端并创建 Pull Request（默认保留工作树以响应评审修改）
3. 原样保留分支与工作树（稍后自行处理）
4. 丢弃当前分支与工作树

## 3. 按选择执行

### 选项 1：本地合并

1. 若当前在独立工作树中，先切换到主仓库目录，再执行 `git checkout <base-branch> && git pull`。
2. 合并功能分支：`git merge <feature-branch>`。
3. 在合并后的结果上运行项目验证测试；测试失败时暂停并报告，禁止清理工作树或删除分支。
4. 测试通过后，若存在独立工作树先按第 4 步移除，再执行 `git branch -d <feature-branch>`。

### 选项 2：推送并创建 PR

1. 推送分支到远端：`git push -u origin <feature-branch>`。
2. 通过 `gh pr create` 创建 PR，附上变更摘要与验证清单。
3. **默认保留工作树**以便响应评审意见；仅当用户明确要求同时移除时，先离开该工作树目录再按第 4 步移除。

### 选项 3：原样保留

汇报当前分支名与工作树路径（若存在独立工作树），不做合并、推送或删除。

### 选项 4：丢弃改动

1. 执行前列出将被永久删除的分支名、提交列表与工作树路径（若存在），要求用户明确回复 `discard` 确认。
2. 收到确切确认后，按所处环境清理：
   - 存在独立工作树时：先切回主仓库目录并按第 4 步移除该工作树。
   - 位于主仓库且当前停留在 `<feature-branch>` 时：先执行 `git checkout <base-branch>`。
3. 执行 `git branch -D <feature-branch>` 删除分支。

## 4. 清理工作树

仅当存在关联的独立工作树，且执行**选项 1**、**选项 4**（或**选项 2** 中用户明确要求移除）时执行；普通功能分支直接跳过，禁止对主仓库执行 `git worktree remove`。执行前必须已离开待移除的工作树目录：

```bash
git worktree remove "<worktree-path>"
```

## 关键约束

- 合并后必须运行测试验证，未通过前禁止清理工作树或删除分支。
- 移除独立工作树前必须先离开该目录，并在删除对应功能分支前完成移除。
- 丢弃分支前必须拿到用户明确的 `discard` 确认。
- 未经用户明确要求，禁止强制推送（`git push --force`）。
- 与 `pmcoder-using-git-worktrees` 配对使用，清理其创建的隔离工作树。
