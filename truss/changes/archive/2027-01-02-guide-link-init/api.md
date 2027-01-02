# init --link 指引软链接口

`truss init [--host <宿主>] [--skills <选择|all|none>] [--global] [--link]` 与 `truss doctor [--host <宿主>] [--skills <选择>] [--global]` 供终端和自动化调用，输出 JSON。

## 兼容承诺

- 未传 `--link`、`--global`、框架源码仓自身的 `init` 行为不变：缺失指引新建普通文件并注入完整指引块，已有指引按原逻辑注入或刷新。
- 项目（非 `--global`、非源码仓）执行 `init --link` 时：
  - 指引入口 `lstat` 已存在（普通文件、有效软链、悬空软链别名）时，沿用 `guidePath` 解析与 `guideText` 注入逻辑，保留原文和既有软链。
  - 指引入口 `lstat` 不存在时，在该指引路径创建指向框架指引源文件 `guideSourcePath` 的文件软链（`symlink` 类型 `'file'`），不复制正文。`--skills none` 时同样生效。
  - `--host all --link` 下 `AGENTS.md` 与 `CLAUDE.md` 分别按各自存在性决定建软链或注入，互不合并。
- 软链指向 `guideSourcePath` 后，重跑 `truss init`、`truss init --link`、`truss doctor`（含默认 discover 模式）均将指引识别为 `current`，不写入框架指引源文件。

## 异常与边界

- `doctor` 只读：不创建软链、不写入指引；指引状态通过 `files` 返回，`ok` 汇总指引、技能与环境检查。
- 指引别名循环引用仍返回 `LINK`；既有软链或技能入口冲突仍在写入前整批中止，错误信息列出冲突路径，不修改 `guideSourcePath` 或 `skills/` 源码。
- 受影响调用方：`bin/truss.mjs` 的 JSON 消费方与通过软链读取 `AGENTS.md` / `CLAUDE.md` 的宿主。通过指向 `guideSourcePath` 的软链编辑文件会直接修改框架源文件。
