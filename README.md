# Truss

Truss 是面向编程 Agent（Codex、Claude Code、Pi、OpenCode）的工程开发框架，提供**按需加载的专业方法**、**基于项目原文的实时检索**与**交付前确定性验收**。CLI 运行在 Node.js 24 及以上版本。

[文档中心](docs/README.md) · [核心概念](docs/getting-started/overview.md) · [从零完成一次交付](docs/getting-started/quickstart.md) · [CLI 参考](docs/reference/cli.md) · [1.0.0 发布说明](CHANGELOG.md)

---

## 快速开始

在 Truss 源码仓库安装 CLI，随后在目标项目根目录接入宿主：

```sh
npm install --no-package-lock
npm install --global .
cd /path/to/your-project
truss init --host codex
truss doctor --host codex
```

支持宿主：`codex`、`claude`、`pi`、`opencode` 或 `all`。交互式终端执行 `truss init` 会弹出技能选择器，也可用 `--skills` 按领域或动作选装、加 `--global` 建立跨项目共享技能池、加 `--link` 软链本地源码。详见 [安装、宿主接入与团队协作](docs/getting-started/installation.md)。

接入后可直接向 Agent 提出任务，例如：“给订单增加部分退款，保持已有客户端可用”。日常小修直接改动并验收；需要跨会话跟踪或发布长期规范时，默认采用 Auto Schema，优先匹配 5 套内置场景预设（`feature`、`api-change`、`ui-change`、`data-migration`、`bugfix`），覆盖不了时动态定义产物。

---

## 核心能力

- **7 大领域、16 个随包专业技能与 16 个公开工具**：覆盖产品、架构、交互设计、技术契约、测试、审查与质量，按需加载，不占用常驻上下文。详见 [专业技能与公开工具参考](docs/reference/skills-and-tools.md)。
- **实时原文检索与知识防漂移**：`truss context` 不维护陈旧索引，自动核对 `evidence` 文件和 `package.json` 依赖版本并在变更验收与发布时标出漂移。详见 [项目决策、知识防漂移与能力演化](docs/guides/knowledge-and-evolution.md)。
- **统一变更模型与原子规范发布**：`change.md` 集中管理目标、产物依赖快照与证据摘要；`truss change publish` 先在隔离目录预演合并、链接改写与全库检查，中断后支持原名续跑恢复。详见 [日常开发与变更生命周期](docs/guides/daily-workflow.md)。
- **确定性验收与独立复核**：`truss impact` 与 `truss check --run` 按实际 Git 改动和 `truss/config.yaml` 计算必检项并绑定输入指纹；公共契约与高影响变更强制独立复核。详见 [验收规则、影响分析与独立复核](docs/guides/verification-and-review.md)。
- **内置设计系统与视觉 QA 闭环**：随包内置 `design-styles` 构建、本地预览、交互质检、色觉与布局测量工具链。详见 [设计系统、交互原型与视觉 QA](docs/guides/design-and-prototypes.md)。

---

## 文档导航

| 类别 | 文档 |
|---|---|
| **入门** | [核心概念与工作原理](docs/getting-started/overview.md) · [安装与宿主接入](docs/getting-started/installation.md) · [从零完成一次交付](docs/getting-started/quickstart.md) |
| **场景指南** | [日常开发与变更生命周期](docs/guides/daily-workflow.md) · [工作流 Schema 与场景预设](docs/guides/workflows-and-schemas.md) · [项目决策与知识演化](docs/guides/knowledge-and-evolution.md) · [验收规则与独立复核](docs/guides/verification-and-review.md) · [设计系统与视觉 QA](docs/guides/design-and-prototypes.md) |
| **参考手册** | [CLI 命令与机器契约](docs/reference/cli.md) · [配置与目录规范](docs/reference/configuration.md) · [专业技能与公开工具](docs/reference/skills-and-tools.md) |
| **原理与扩展** | [架构与设计原理](docs/architecture/design.md) · [扩展契约](docs/architecture/extending.md) · [仓库开发与贡献指南](CONTRIBUTING.md) |
