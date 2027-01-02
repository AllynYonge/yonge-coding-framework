# 仓库开发与贡献指南

本指南面向 Truss 框架源码仓库的开发者与维护者。如果你想在业务项目中自定义技能、产物类型或工作流 Schema，请参阅 [扩展契约](docs/architecture/extending.md)。

---

## 本地环境与常用命令

依赖 Node.js 24 及以上版本。在仓库根目录执行：

```sh
# 安装依赖
npm install --no-package-lock

# 运行 CLI、元数据与文档一致性测试（test/*.test.mjs）
npm test

# 校验仓库内各宿主软链与专业技能受管副本的一致性（只读）
node scripts/sync-skills.mjs --check

# 运行各技能内的全部脚本测试与内置规范校验
node scripts/sync-skills.mjs --test
```

在源码仓内调试工作树 CLI，直接通过 `node bin/truss.mjs` 调用（例如 `node bin/truss.mjs change list --root examples/video-mixer`）。

---

## 维护 `skills/` 与同步受管副本

1. **技能分发边界**：
   - 在 `skills/<技能名>/SKILL.md` 中声明 `metadata.domain` 的目录注册为随包分发的专业技能；
   - 未声明 `metadata.domain` 的目录（`truss` 主技能除外，例如 `project-context`、`framework-evolve`）属于本源码仓自用，不进入 npm 发布包；
   - 新增可分发技能、资源目录或非 `truss-*` 前缀技能时，同步核对 `package.json` 的 `files` 清单。
2. **同步受管资料**：
   - 通用资料维护在 `skills/truss/`，各专业技能按相对路径引用；
   - 修改 `skills/` 下任意文件后，运行同步脚本更新 `.agents/skills/`、`.claude/skills/`、`.pi/skills/` 的目录链接与专业技能内通用资料的受管实体副本：

```sh
node scripts/sync-skills.mjs
node scripts/sync-skills.mjs --check
```

同步前会核对 `.truss-files.json` 中的摘要，遇到本地定制冲突立即停止写入以保护改动。

---

## 文档维护与演进约定

用户与架构文档全部位于 `docs/`，按读者意图分为四层（`getting-started/`、`guides/`、`reference/`、`architecture/`），由 [docs/README.md](docs/README.md) 统一导航。新增或修订文档遵循四条约定：

1. **保持最多两级目录**：统一使用 `docs/<层>/<主题>.md`，靠 `docs/README.md` 分组挂载，不建立更深层子目录。
2. **对外路径稳定**：已发布的文档文件名与路径尽量不改动，避免外部和项目内引用失效。
3. **单一事实源**：CLI 命令参数、配置字段、全量技能与工具清单只在 `docs/reference/` 写全，其他指南按需引用，不重复复制。
4. **代码与文档自动对齐**：`test/docs.test.mjs` 会自动校验全部文档的站内相对链接与锚点、校验 `package.json` 打包规则覆盖全部 `docs/` 文件，并核对 `docs/reference/` 中的技能、预设与公开工具清单与源码一致。修改命令、技能或工具后直接跑 `npm test` 即可发现漂移。

---

## 发布包验证

发布前在隔离临时目录验证真实打包产物，确保四宿主安装、选装与文档随包完整：

```sh
# 生成待发布 tarball 并检查包含文件清单
npm pack --dry-run
npm pack

# 在隔离目录中测试全局或本地安装、init 与 doctor
```

同时用 `examples/video-mixer/` 核对规范库与基线工具：

```sh
node bin/truss.mjs tool main check-specs --root examples/video-mixer/truss
node bin/truss.mjs tool architecture check-baseline --root examples/video-mixer/truss
```
