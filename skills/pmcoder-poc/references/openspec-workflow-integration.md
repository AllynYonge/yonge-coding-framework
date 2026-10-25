# 工作流协同与技能组合

本技能可独立使用，也可集成如下工作流进行协同使用。

## 集成 OpenSpec 工作流

### 默认路径约定

| 简称 | 默认路径 |
|------|----------|
| POC 报告目录 | `openspec/specs/poc/{主题}/`（主题使用语义化 kebab-case，如 `video-subtitle-extract`） |
| POC 报告 | `{POC 报告目录}/poc-report.md` |
| POC 实验代码目录 | `poc/{主题}/`（仓库根目录，与正式代码目录隔离；用户指定路径时以指定路径为实验根目录） |
| POC 验证卡 | `poc/{主题}/cards.md`（用户编辑，执行器读取） |
| POC 轮次记录 | `poc/{主题}/{A-xx}/round-NN.md`（每轮一份，附件在 `round-NN.files/`，每次运行一份 `{运行编号}.log`，如 `round-01-正式-01-全量测量.log`；试跑也记在本轮记录里，附件在不提交的 `trial.files/`） |
| POC 实验台 | `{实验根目录}/runner.py` + `index.html`，启动命令 `uv run poc/runner.py serve` |
| 验证库 | 项目之外的全局目录，默认 `~/.yonge/.yonge-skills/.pmcoder-poc/library/`，每份存档一个子目录 `{主题}-{编号}/`；位置配置见 SKILL.md「验证库」 |
| 架构规范目录 | `openspec/specs/architecture/` |
| 项目架构文档 | `{架构规范目录}/project/project-arch-spec.md` |
| 系统架构文档 | `{架构规范目录}/system/system-arch-spec.md` |
| 功能模块目录 | `openspec/specs/features/{module}/`（module 使用语义化 kebab-case，如 `project-management`、`video-export`） |
| 功能索引 | `openspec/specs/features/feature-index.md` |
| 知识库目录 | `openspec/specs/knowledge/` |

### 上下游技能关联

| 方向 | 技能 | 输入/输出 |
|------|------|-----------|
| **上游** | `pmcoder-grilling` | 输出：需求说明，其中「技术侧待确认」清单是技术假设的直接来源 |
| **上游** | `pmcoder-write-prd` | 输出：`proposal` 工作流 Step 2 选定的方案，其中「关键风险」是技术假设的直接来源；Step 3.1 前置检查在初始化架构文档前指引到本技能 |
| **本技能产出** | `pmcoder-poc` | 输出：技术可行性报告（假设判定、证据、总结论、移交清单）+ `poc/` 下的实验代码 |
| **下游** | `pmcoder-build-appframework` / `pmcoder-design-sys-arch` | 输入：可行性报告；选型结论作为 ADR「参考」章节的依据 |
| **下游** | `pmcoder-write-prd` | 输入：可行性报告；能力受限项作为 `proposal` 工作流 Step 3 版本范围与业务规则的调整依据 |
| **下游** | `pmcoder-write-plans` | 输入：可行性报告；有条件成立的条件作为平台约束显式处理；各实验目录 README 的「正式开发参考」作为对应任务的实现参考 |
| **下游** | `knowledge-deposit` | 输入：实验中的踩坑记录与技巧；报告完成后直接调用，存入知识库 |
