# 验收规则、影响分析与独立复核

Truss 不靠 Agent“口头保证测试通过”。交付前由 CLI 根据实际 Git 改动、项目验收规则和候选输入指纹，确定性地计算必检项、执行检查、校验日志哈希，并在高影响变更中强制引入独立复核。

---

## 一、配置项目验收规则

在项目根目录的 `truss/config.yaml` 中声明检查命令（`checks`）和路径映射规则（`rules`）：

```yaml
checks:
  refund-tests:
    command: [npm, run, test:refund]
    inputs: [src/orders/**, tests/orders/**, package.json, package-lock.json]
  client-tests:
    command: [npm, run, test:client]

rules:
  refund:
    paths: [src/orders/**, tests/orders/**]
    contracts: [api/refund.openapi.yaml]
    consumers: [src/client/**]
    checks: [refund-tests, client-tests]
    review: true
```

核心规则：
- **三类路径任一命中即触发**：改动命中 `paths`、`contracts` 或 `consumers` 中的任一模式，就会把该规则声明的 `checks` 加入必检项，并把契约和消费方一并列在 `affected` 中提醒检查。
- **默认兜底 `npm:test`**：若项目根目录的 `package.json` 定义了 `scripts.test`，当改动未命中任何规则，或存在未被任何规则覆盖的改动文件时，CLI 自动加入 `npm:test`。
- **公共契约强约束**：改动命中 `**/*openapi*`、`**/*.proto`、`**/migrations/**`、`**/schema.prisma`、`**/*.graphql`、`**/*.graphqls` 时，CLI 自动要求独立复核（`review: true`）；若该契约文件未被任何 `rules` 覆盖，还会进入 `unresolved` 阻断通过，迫使团队补齐契约测试规则。
- **防篡改规则检查**：如果当前工作树修改了 `truss/config.yaml`，CLI 会同时读取 Git 基线版本与当前版本的配置并合并两者的必检项（同名命令变更时自动附加 `baseline-<id>` 检查），同时强制开启 `review: true`。

完整字段规范见 [配置与目录规范](../reference/configuration.md#trussconfigyaml)。

---

## 二、预览影响与执行验收

### 1. 日常小修（即时模式）

```sh
# 预览起点以来的变动、受影响规则与必检项
truss impact

# 复用有效成功证据，并补跑缺失或过期检查
truss check --run

# 只读复查当前证据状态（不执行任何命令）
truss check
```

即时模式按工作树和当前分支自动记住上一次验收通过的起点（干净工作区首次检查对比 `HEAD^`）；也可以显式传 `--base <Git引用>` 指定比较基线（如 `--base main`）。无 Git 仓库按当前全部可见文件评估。

### 2. 跟踪变更（Change 模式）

```sh
truss impact --change refund
truss check --change refund --run
```

变更模式下额外保证三件事：
1. 比较起点固定为变更创建时记录的 `start` 提交（若绑定了 `--base`，会同时核对目标分支是否前进；落后时在 `nextSteps` 中提示 `update-base`）。
2. 先校验变更内声明的所有必需产物存在、非空且通过各自的 `validate.tool`（如 `check-proposal`、`check-plan`、单元规范检查器）。
3. 变更含待发布规则草稿（`rules/`）时，CLI 自动在隔离临时目录构造合并候选（共享项目根的 `node_modules`）并在候选目录里执行检查，提前验证“正式发布后的状态”。

---

## 三、证据版本、增量复用与防过期

Truss 为每次检查计算严格的输入指纹，彻底杜绝“改完代码没重跑测试，却拿旧绿灯交付”：

1. **全量候选版本 `version`**：覆盖比较基线、受影响规则、检查定义、候选工作树文件指纹及变更语义摘要（含 `goal`、`artifacts`、`decisions`、计划、设计和规则草稿；不含 YAML 注释、证据自身、`truss/knowledge/` 和 `truss/poc/`）。
2. **细粒度复用（`checks.<id>.inputs`）**：
   - 未声明 `inputs` 时，检查绑定全量候选 `version`，工作树内任一相关文件变动都会使旧证据过期（`stale`）。
   - 声明 `inputs` 后，该检查只绑定「命令 + `inputs` 命中文件 + 规则命中文件 + `config.yaml` + 变更输入 + 基线 + 目标」。修改无关模块时，`check --run` 会直接复用旧成功结果（列在 `reused`），只跑受影响的检查（列在 `executed`）。
3. **日志完整性校验**：每条缓存回执都记录原始日志路径与 SHA-256 哈希；日志被删除或篡改时自动降级为 `missing`。
4. **并发与中途修改保护**：检查执行期间若工作树文件被修改，CLI 检测到快照漂移后拒绝保存本轮证据，并在 `nextSteps` 给出 `retry-snapshot`。
5. **强制全量重跑**：外部环境或未声明在 `inputs` 中的依赖变化时，运行 `truss check --run --force`（或加 `--change <名称>`）忽略缓存全部实测。

### 读懂 `results[].status` 与 `nextSteps`

| `status` | 含义 | 处理方式 |
|---|---|---|
| `passed` | 当前输入版本与原始日志哈希全部匹配且退出码为 `0` | 检查其他必检项和 `unresolved` |
| `missing` | 尚未执行、日志丢失或缺少独立复核回执 | 运行 `check --run` 或导入复核回执 |
| `stale` | 关联文件、计划、规则草稿或检查命令已变化 | 核对改动并运行 `check --run` 重新验收 |
| `failed` | 命令非零退出或被信号中断 | 读取 `evidence.log` 定位失败原因，修复后重跑 |

始终按 `nextSteps` 从前到后处理阻塞项（`update-base` → `resolve-policy` → `retry-snapshot` → `repair-check` → `run-checks` → `request-review`）。末尾带 `blocking: false` 的复盘线索（`repeated-bugfix`、`rework`）仅用于触发根因治理，不阻断通过。

---

## 四、独立复核（`--review` 与 `--receipt`）

当命中以下任一条件时，`check` 会强制要求 `independent-review`：
- 命中配置了 `review: true` 的规则；
- 修改了公共契约文件（OpenAPI / proto / migrations / Prisma / GraphQL）；
- 修改了 `truss/config.yaml` 验收配置；
- 创建变更或执行检查时显式加了 `--review`（首次给已有变更追加 `--review` 需带 `--run` 持久化到 `change.md`）。

### 完整复核流程

1. **先让全部普通必检项通过**：

```sh
truss check --change refund --run --review
```

当 `unresolved` 为空、所有普通检查均为 `passed`、仅剩 `independent-review` 为 `missing` 时，复制输出中的 **`reviewVersion`**。

2. **交由独立一方审查并生成回执**：

将 `reviewVersion`、本次输出、原始检查日志（`results[].evidence.log`）、实际代码差异与验收条件交给**未参与本次设计与实施**的一方（独立评审者或隔离会话的 `truss-review`）。评审通过后输出回执 JSON（例如 `review-receipt.json`）：

```json
{
  "version": "<上一步 check 输出的 reviewVersion>",
  "reviewer": "reviewer-name-or-agent-id",
  "verdict": "PASS",
  "findings": "已核对退款幂等接口、迁移脚本、异常分支与测试原始日志，无阻塞缺陷。"
}
```

- `verdict` 仅接受 `"PASS"`；字段缺失或取值不符会报 `INVALID`。
- 只要重跑了普通检查或修改了候选代码，`reviewVersion` 就会变化，旧回执会立刻失效并报 `STALE_REVIEW`。

3. **导入并核验回执**：

```sh
truss check --change refund --receipt review-receipt.json
```

核验通过后返回 `ok: true`，变更状态进入 `publishable`，随后可执行 `truss change publish refund`。
