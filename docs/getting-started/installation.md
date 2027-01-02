# 安装、宿主接入与团队协作

Truss CLI 基于 Node.js 24 运行，支持 **Codex**、**Claude Code**、**Pi** 和 **OpenCode** 四种宿主，可以在单个项目内独立接入，也可以在用户目录建立跨项目共享技能池。

---

## 环境要求

| 依赖 | 是否必需 | 说明 |
|---|---|---|
| Node.js `>= 24` | **必需** | CLI 与全部内置脚本依赖 Node 24（如 `RegExp.escape`）。使用 nvm 等版本管理器时，需确认 Agent 启动终端时的默认 Node 版本也是 24+。 |
| Google Chrome / Chromium | 可选 | 仅在运行设计系统视觉检查（`web-qa`、`style-detect`）或页面布局测量（`check-view-layout`）时需要，可用环境变量 `CHROME_PATH` 指定路径。 |
| `uv` | 可选 | 仅在运行 `truss-poc` Python 实验脚本时需要。 |

安装后可随时运行 `truss doctor`，检查 `environment` 中的环境探测结果。

---

## 安装 Truss CLI

在 Truss 源码仓库根目录执行：

```sh
node -v
npm install --no-package-lock
npm install --global .
truss --help
```

`truss --help` 输出包含 7 个顶层命令即表示安装成功。

> **离线或独立包安装**：本地目录全局安装默认链接到源码目录，需保留源码与 `node_modules`。如果需要脱离源码目录独立安装，先打包再全局安装：
>
> ```sh
> npm pack
> npm install --global ./truss-1.0.0.tgz
> ```

---

## 接入目标项目

进入目标项目根目录，按使用的宿主执行初始化与只读诊断：

```sh
cd /path/to/your-project
truss init --host codex
truss doctor --host codex
```

使用其他宿主时，将 `codex` 替换为 `claude`、`pi`、`opencode` 或 `all`。

### 四大宿主路径对照

| 宿主 | 受管指引文件 | 项目级技能目录（相对项目根） | 全局技能目录（相对用户主目录 `~`） |
|---|---|---|---|
| `codex` | `AGENTS.md` | `.agents/skills/` | `.agents/skills/` |
| `claude` | `CLAUDE.md` | `.claude/skills/` | `.claude/skills/` |
| `pi` | `AGENTS.md` | `.pi/skills/` | `.pi/agent/skills/` |
| `opencode` | `AGENTS.md` | `.opencode/skills/` | `.config/opencode/skills/` |

省略 `--host` 时，CLI 根据项目内已有的宿主目录（`.codex`/`.agents`、`.claude`、`.pi`、`.opencode`）自动识别；空项目默认使用 `codex`（若仅有 `CLAUDE.md` 且无 `AGENTS.md` 则选 `claude`）。

`truss init` 一步完成四件事：
1. 向宿主指引文件写入受管指引段落。
2. 创建或保留 `truss/config.yaml`（新项目写入 `schema: auto`）。
3. 补齐 `truss/schemas/` 下的 5 套场景预设与 `default.yaml`（已配置 `schema` 的老项目不会恢复你主动删除的模板）。
4. 安装所选技能及随包资料；在 Git 项目中，自动把安装的框架技能目录追加到 `.gitignore`。

完成后重启宿主会话或重新加载技能，使新技能生效。

---

## 四种安装方式

### 1. 交互式选装（默认）

在交互式终端运行 `truss init` 且不传 `--skills` 时，会弹出多选菜单：
- 首次初始化默认全选；重跑时预选当前范围内已安装的技能（仅全局安装的技能在项目选择器中默认不勾选）。
- 空格切换、回车确认；取消全部勾选时只初始化指引、配置与模板。
- 在脚本、管道等非交互环境下直接按默认参数执行并输出纯 JSON。

### 2. 按领域或动作精确选装

```sh
# 按动作 ID 选装（自动附带主技能 truss）
truss init --host codex --skills api-data,plan,apply

# 按领域名选装整个质量领域（faster-100x、halve-codebase、mistake-to-guard）
truss init --host codex --skills quality

# 精确选择与领域同名的单个动作，使用 id:<动作>
truss init --host codex --skills id:architecture

# 仅初始化项目指引、配置与模板，不安装本地技能
truss init --host codex --skills none
```

追加新技能不会删掉之前已装的技能。全量领域与动作 ID 见 [专业技能与公开工具参考](../reference/skills-and-tools.md)。

### 3. 跨项目全局技能池（`--global`）

在多个项目复用同一套技能时，先全局安装一次，再到各项目执行普通 `truss init`：

```sh
# 1. 安装到用户目录全局技能池（只管理技能，不写项目指引和配置）
truss init --global --host claude
truss doctor --global --host claude

# 2. 进入各个项目初始化骨架（检测到该宿主已有全局主技能时，自动跳过本地复制）
cd /path/to/project-a
truss init --host claude
```

需要强制在某个项目内覆盖本地副本时，显式传入 `--skills all` 或指定动作列表。

### 4. 目录软链安装（`--link`）

希望框架更新直接生效，而不想在项目内保留复制副本时，使用 `--link`：

```sh
# 项目级软链（指向框架 skills/ 目录的绝对路径）
truss init --link --host codex --skills plan,apply

# 全局级软链
truss init --global --link --host claude
```

- 已有软链的宿主重跑 `truss init`（即使不带 `--link`）仍保持软链模式。
- 在项目级使用 `--link` 时，若 `AGENTS.md` 或 `CLAUDE.md` 尚不存在，会同步创建指向框架指引源的文件软链；若指引文件已存在，则保留原文件并只注入受管块。
- 注意：通过软链编辑技能或指引文件会直接改写框架源文件；目标位置已被普通目录、文件或悬空软链占用时，整批安装会中止以防误覆。

---

## 受管指引边界与团队多宿主协作

团队正式落地 1.0.0 时，把握以下三条边界即可平滑共存：

### 1. 团队自定义规则写在哪里才不会被覆盖？

`truss init` 只管理指引文件中以下标记之间的段落：

```markdown
<!-- truss:start -->
... 由 Truss 维护的内容 ...
<!-- truss:end -->
```

- **安全区**：你在标记**上方或下方**编写的团队规范、业务约定、架构约束，在重跑 `truss init` 刷新升级时都会原样保留。
- **保护机制**：每个受管技能的 `SKILL.md` 尾部带 `<!-- truss:sha256 ... -->` 校验标记，随包资料由 `.truss-files.json` 记录摘要。如果你手动改过受管副本，重跑 `init` 会报 `conflict` 并**整批放弃写入**，不会静默覆盖你的改动。
- 如项目已有 `AGENTS.md` 与 `CLAUDE.md` 互相软链为别名，`init` 会按真实目标合并写入一次并保留软链（软链允许指向项目外，但循环软链会报 `LINK`）。

### 2. 同一个仓库里有成员用 Claude Code、有人用 Codex / Pi 怎么办？

- 用 `truss init --host all --skills none`（或只提交 `AGENTS.md` / `CLAUDE.md`、`truss/config.yaml`、`truss/schemas/`）建立统一的项目骨架与指引。
- 成员各自按自己的宿主在本地执行 `truss init --host <自己的宿主>` 或走 `--global` 全局技能池。
- `truss init` 已自动把项目内的受管技能目录写入 `.gitignore`，成员的本地技能副本互不干扰，也不会污染 Git 提交。

### 3. 哪些文件提交到 Git？

- **应提交**：`AGENTS.md` / `CLAUDE.md`（非本机 `--link` 软链）、`truss/config.yaml`、`truss/schemas/`、`truss/specs/`、`truss/knowledge/`、`truss/changes/archive/`。
- **不提交**：项目内自动忽略的受管技能目录，以及 `.git/truss/` 中的验收缓存、日志与锁文件。详细清单见 [配置与目录规范](../reference/configuration.md#truss-工作区目录与-git-协作规范)。

---

## 升级与健康诊断

升级 Truss CLI 版本后，在原来的安装范围重跑 `init` 并用 `doctor` 核验即可：

```sh
# 项目级刷新与诊断
truss init --host codex
truss doctor --host codex

# 全局技能池刷新与诊断
truss init --global --host claude
truss doctor --global --host claude
```

若 `doctor` 的 `handoffs` 列表非空，直接执行其中给出的 `command` 即可补齐或修复缺失技能。常见诊断错误处理见 [CLI 参考 — 高频故障排查](../reference/cli.md#高频故障排查)。
