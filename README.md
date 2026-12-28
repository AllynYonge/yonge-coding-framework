# PMCoder

PMCoder 为编程 Agent 提供按需加载的专业方法、项目知识检索、变更影响分析和交付验收。CLI 使用 Node.js 24，支持 Codex、Claude Code、Pi 和 OpenCode。

[完整使用手册](docs/usage.md) · [从空目录完成一次交付](docs/usage.md#从空目录完成一次交付) · [常见返回码](docs/usage.md#常见返回码)

从本仓库安装，在目标项目根目录接入。

```sh
npm install --no-package-lock
npm install --global .
cd /path/to/project
pmcoder init --host codex
pmcoder install --host codex
pmcoder doctor --host codex
```

`init` 写入宿主指引。`install` 首次默认安装全部技能，可按领域或动作选装，加 `--global` 可跨项目使用。升级安装包后在对应范围重跑 `pmcoder install`，按各宿主的选装记录刷新。宿主按技能描述匹配请求，可直接告诉 Agent “给订单增加部分退款，保持已有客户端可用”。

新项目默认使用 Auto Schema。局部修复可直接验证。需要跟踪时，Agent 先匹配框架自带的新功能、接口、页面、数据迁移、缺陷修复预设，范围不符时再动态设计。用 `pmcoder change schema` 查看预设和可选产物，用 `pmcoder change show <name>` 查看本次决定和依赖。[预设与 Auto 教程](docs/custom-schema.md)

专业技能在 [skills/](skills/) 中独立维护，覆盖产品、架构、交互设计、技术契约、测试、审查六个领域。每份 SKILL.md 直接提供判断方法，按需引用指南、模板和专项工具。CLI 从技能元数据发现动作，计算受影响契约并核对实测证据。

在仓库根目录运行 `npm install --no-package-lock` 和 `npm test` 开发验证。用 `node bin/pmcoder.mjs` 调用工作树 CLI。Codex 和 Claude 的技能目录通过相对软链接直接读取 `skills/`，编辑正文和资料即时生效。新增技能或共享资料映射时，运行 `node skills/pmcoder/scripts/sync-skills.mjs` 注册链接，加 `--check` 检查一致性。详见[技能维护说明](docs/extending.md)。

[重构方案问答](docs/pmcoder-redesign.md) · [从一个任务开始](docs/quickstart.md) · [项目配置与验收](docs/pmcoder-workflow.md)
