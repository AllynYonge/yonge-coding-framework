# PMCoder

PMCoder 为编程 Agent 提供按需加载的专业方法、项目知识检索、变更影响分析和交付验收。CLI 使用 Node.js 24，支持 Codex、Claude Code、Pi 和 OpenCode。

从本仓库安装，在目标项目根目录接入。

```sh
npm install --global .
cd /path/to/project
pmcoder init --host codex
pmcoder install --host codex --skills api,testing,review
pmcoder doctor --host codex
```

`init` 写入宿主指引。`install` 按领域或动作安装独立技能，加 `--global` 可在同一宿主跨项目使用。用 `pmcoder skill` 查询能力和所需输入，用 `pmcoder skill api` 单独读取接口设计方法。可直接告诉 Agent “给订单增加部分退款，保持已有客户端可用”。

专业方法在 [domains/catalog.json](domains/catalog.json) 登记。产品、架构、交互设计、技术契约、测试、审查共六个领域。Agent 按目标选择动作，CLI 计算受影响契约并核对实测证据。

在仓库根目录运行 `npm install --no-package-lock` 和 `npm test` 开发验证。命令行可直接用 `node bin/pmcoder.mjs` 调用。修改入口或能力清单后，运行 `node skills/pmcoder/scripts/sync-skills.mjs` 同步 Codex 和 Claude 的仓库技能，加 `--check` 检查一致性。详见[技能维护说明](skills/pmcoder/references/extending.md)。

[重构方案问答](docs/pmcoder-redesign.md) · [从一个任务开始](docs/quickstart.md) · [项目配置与验收](docs/pmcoder-workflow.md)
