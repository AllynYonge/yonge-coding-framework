# Truss

Truss 为编程 Agent 提供按需加载的专业方法、项目知识检索、变更影响分析和交付验收。CLI 使用 Node.js 24，支持 Codex、Claude Code、Pi 和 OpenCode。

[完整使用手册](docs/usage.md) · [从空目录完成一次交付](docs/usage.md#从空目录完成一次交付) · [常见返回码](docs/usage.md#常见返回码)

从本仓库安装，在目标项目根目录接入。

```sh
npm install --no-package-lock
npm install --global .
cd /path/to/project
truss init --host codex
truss doctor --host codex
```

`truss init` 一步完成宿主指引、项目配置、初始模板和技能安装。在交互式终端运行且未传 `--skills` 时，每次都会弹出技能列表。首次默认全选，重跑时预选当前安装范围内已装的技能；非交互环境或传入 `--skills` 时按参数执行，支持领域/动作名、`all` 与 `none`。加 `--global` 可将技能安装到用户目录跨项目共用，项目选择器默认不勾选仅全局安装的技能。升级或补装技能时，在原安装范围重跑 `truss init`，再用 `doctor` 检查。宿主按技能描述匹配请求，可直接告诉 Agent “给订单增加部分退款，保持已有客户端可用”。

新项目默认使用 Auto Schema。局部修复可直接验证。需要跟踪时，Agent 先匹配框架自带的新功能、接口、页面、数据迁移、缺陷修复预设，范围不符时再动态设计。用 `truss change schema` 查看预设和可选产物，用 `truss change show <name>` 查看本次决定和依赖。[预设与 Auto 教程](docs/custom-schema.md)

专业技能在 [skills/](skills/) 中独立维护，覆盖产品、架构、交互设计、技术契约、测试、审查、质量七个领域。每份 SKILL.md 直接提供判断方法，按需引用指南、模板和专项工具。CLI 从技能元数据发现动作，从内置主技能和专业技能各自的 `scripts/` 目录直接发现公开工具，计算受影响契约并核对实测证据。

通用资料由[主技能](skills/truss/)维护。各技能的 Markdown 用本技能内的相对路径引用资料；安装时优先使用自有文件，缺少时从主技能按同一相对路径复制，并递归检查引用。目标缺失或路径越界时拒绝安装。

在仓库根目录运行 `npm install --no-package-lock` 和 `npm test` 开发验证。用 `node bin/truss.mjs` 调用工作树 CLI。修改 `skills/` 后，运行 `node scripts/sync-skills.mjs` 更新各专业技能内通用资料的受管实体副本，运行 `node scripts/sync-skills.mjs --check` 校验。同步前核对摘要，遇到定制冲突停止写入。详见[技能维护说明](docs/extending.md)。

[重构方案问答](docs/truss-redesign.md) · [从一个任务开始](docs/quickstart.md) · [项目配置与验收](docs/truss-workflow.md)
