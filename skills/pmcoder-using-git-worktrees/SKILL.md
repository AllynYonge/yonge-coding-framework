---
name: pmcoder-using-git-worktrees
description: |
  开始需要与当前工作区隔离的功能开发，或执行实现计划、本地变更之前，创建独立的 git 工作树。
  当用户说"开个 worktree""隔离开发""建个工作树""create a worktree"时使用。
  Orca 管理的工作树用 `orca-cli`；开发完成后收尾、清理分支用 `pmcoder-cleanup-development-branch`。
---

# 创建隔离的 Git 工作树

Git 工作树让多个分支在独立目录中并行开发，共享同一仓库历史且互不干扰。核心顺序：选定目录 → 安全核验 → 创建工作树 → 安装依赖 → 验证基线测试。

## 1. 选择工作树目录

按以下优先级确定目录位置：

1. **检查仓库内已有目录**：依次检查 `.worktrees/` 与 `worktrees/`；两者都存在时优先使用 `.worktrees/`。
2. **检查 `CLAUDE.md` / `AGENTS.md` 约定**：若项目文档已指定工作树目录，直接采用。
3. **询问用户**：以上均无约定时，让用户二选一：
   - `.worktrees/`（项目内隐藏目录）
   - `~/.local/share/pmcoder/worktrees/<项目名>/`（项目外全局目录）

## 2. 安全核验（仅项目内目录）

使用第 1 步选定的项目内工作树目录（如 `.worktrees/`、`worktrees/` 或项目文档指定目录）前，必须确认该目录已被 Git 忽略：

```bash
git check-ignore -q "<目标目录>"
```

若未被忽略，将对应目录写入 `.gitignore` 后继续创建工作树，并在汇报中提醒用户自行决定何时提交 `.gitignore` 变更；未经用户明确授权禁止自动执行 `git commit`。使用项目外全局目录时跳过本步。

## 3. 创建工作树

使用项目外全局目录时，`<项目名>` 取 `basename "$(git rev-parse --show-toplevel)"`；工作树目录名建议用短标识或将分支名中的 `/` 替换为 `-`，避免生成多余嵌套目录：

```bash
git worktree list
git worktree add "<工作树路径>" -b "<分支名>" "<base-branch>"
```

从当前 `HEAD` 切出时可省略 `<base-branch>`。目标分支已存在时先确认未被其他工作树占用，再省略 `-b` 与 `<base-branch>` 直接检出。

## 4. 初始化项目依赖

进入新建工作树目录，按项目实际配置文件自动安装依赖：

| 检测到文件 | 初始化命令 |
|---|---|
| `package.json` | 按锁文件选择 `npm install` / `pnpm install` / `bun install` |
| `Cargo.toml` | `cargo build` |
| `pyproject.toml` / `requirements.txt` | 按项目工具选择 `uv sync` / `poetry install` / `pip install -r requirements.txt` |
| `go.mod` | `go mod download` |

未检测到依赖声明时跳过本步。

## 5. 验证基线测试

在新建工作树中运行项目测试套件，确认开工前基线干净：

- **测试全部通过**：汇报工作树完整路径、分支名及通过数量，准备开工。
- **测试存在失败**：如实列出失败项并暂停，由用户决定先排查基线问题或继续开发。
- **无测试套件**：项目未配置测试套件时，在汇报中如实注明无可用基线测试，禁止静默跳过。

## 关键约束

- 项目内工作树目录必须通过 `git check-ignore` 校验后才能创建。
- 存在测试套件时禁止跳过基线测试，也禁止在基线失败时未经确认直接开始实现。
- 未经用户授权禁止自动提交 `.gitignore` 或其他文件。

## 协作衔接

- 开发前由 `pmcoder-subagent-apply-change` 或用户主动调用以建立隔离目录。
- 开发完成后配合 `pmcoder-cleanup-development-branch` 合入分支并清理工作树。
