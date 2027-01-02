# 缺失指引软链接收

按 [CLI 契约](api.md) 在 `test/hosts.test.mjs` 验证以下场景。

| 编号 | 操作 | 预期 |
| --- | --- | --- |
| 1 | 项目无 `AGENTS.md`，`truss init --link` | `AGENTS.md` 为指向 `guideSourcePath` 的文件软链；重跑 `init`、`init --link`、`doctor` 均为 `current` 且 `doctor.ok` 为 true；框架源文件内容不变 |
| 2 | 项目已有 `AGENTS.md` 普通文件，`truss init --link` | 保留原文并注入指引块，仍是普通文件，不替换为软链 |
| 3 | 项目已有悬空软链别名，`truss init --link` | 保留别名软链，按原逻辑向解析目标注入指引 |
| 4 | `--host all --link` 且 `AGENTS.md`、`CLAUDE.md` 均缺失 | 两个文件各自成为指向 `guideSourcePath` 的独立软链 |
| 5 | `--host all --link` 且一个已存在、另一个缺失（两种组合） | 已存在的按原逻辑注入且保持原类型，缺失的创建软链 |
| 6 | `--link --skills none` 且指引缺失 | 不安装技能，缺失指引仍创建指向 `guideSourcePath` 的软链 |
| 7 | 缺失指引但未传 `--link` | 新建普通文件并注入完整指引块（默认行为回归） |
| 8 | `--link` 创建软链后以默认 discover 模式（省略 `--host`）运行 `doctor` / `init` | 兼容指向 `guideSourcePath` 的软链，指引识别为 `current` 且不修改框架源文件 |
| 9 | 运行全部既有测试与 `sync-skills --check` | 既有复制、软链技能、别名、全局与源码仓用例全部通过 |
