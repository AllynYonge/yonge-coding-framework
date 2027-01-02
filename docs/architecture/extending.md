# 扩展契约：自定义技能、产物、阶段挂载与工具

Truss 支持在不修改框架源码的情况下，通过项目级或用户级自定义技能扩展产物类型、阶段挂载规则与团队专属流程；也支持按统一契约为框架新增内置专业技能与公开工具。

如果你想参与 Truss 源码仓库自身的本地开发、同步受管副本与运行全套测试，请直接阅读仓库根目录的 [CONTRIBUTING.md](../../CONTRIBUTING.md)。

---

## 一、技能目录与 `SKILL.md` 契约

每个专业技能是一个独立目录 `<技能名>/`，根目录包含 `SKILL.md`，随包资料放在以下五个受管资源目录中：
`references/`、`templates/`、`patterns/`、`agents/`、`assets/`。

### Frontmatter 规范

```yaml
---
name: team-rpc
description: 设计或评审团队内部 RPC 契约、错误码与灰度兼容策略。
metadata:
  domain: contracts
  inputs: 调用方,接口契约,兼容约束
  attach:
    stages: [planning, verifying]
    when: 涉及跨服务内部 RPC 协议变更
  artifacts:
    api:
      output: api.md
      when: 需要明确团队 RPC 消息的兼容规则
      template: templates/rpc-contract.md
      instruction: 必须写明向前兼容与旧版本降级策略
---

# 团队 RPC 契约设计
...
```

规则约束：
- **目录名与 `name` 一致**：路径必须为 `<name>/SKILL.md`，`name`、`domain`、工具名与动作 ID 均匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$`。
- **可分发判定**：在框架源码 `skills/` 中，声明了 `metadata.domain` 的目录注册为可分发专业技能；未声明的属于仓库自用技能。沿用 `truss-` 前缀时，动作 ID 为去掉 `truss-` 后的部分；无前缀时 ID 即目录名。动作 ID 不可重复。
- **`metadata.inputs`**：英文逗号分隔的非空输入项列表。
- **正文结构**：聚焦独立判断方法、触发条件、交付边界、常见反例与验证要求，确保单项使用时自洽、协作时复用上下游证据。
- **资源引用**：Markdown 中的相对路径链接必须指向本技能的上述五个资源目录内。安装时优先取本技能自有文件，缺失时从主技能 `skills/truss/` 按相同相对路径复制并递归检查引用；目标两处均缺失或路径越界则拒绝安装。

---

## 二、阶段挂载（`metadata.attach`）

任何内置技能、项目自定义技能（位于 `.agents/skills`、`.claude/skills`、`.pi/skills`、`.opencode/skills`）或全局自定义技能，都可以声明 `metadata.attach`，让 CLI 在对应任务阶段自动推荐该技能。

```yaml
metadata:
  attach:
    stages: [implementing]
    when: 退款存在并发重试或重复入账风险
```

约束与发现顺序：
- `attach` 仅允许 `stages` 与 `when` 两个键：
  - `stages`：非空、无重复数组，取值限于 `planning`、`implementing`、`verifying`、`publishable`。
  - `when`：非空短句，由主技能在运行时结合任务语义核实是否触发。
- 在 `change show`、`check --change`、`change publish` 中传入 `--host <宿主>` 时，CLI 扫描该宿主的项目技能目录与全局技能目录（支持目录软链）：
  - 同名技能**项目级优先于全局级**（即便项目级声明语法报错，也会记录到 `suggestionErrors` 并遮蔽同名全局声明）。
  - 省略 `--host` 时仅扫描项目的四个宿主目录，并标记 `needsHostCheck: true`，提示主技能按实际宿主复核 `source`、`scope` 与 `when`。

---

## 三、自定义产物注册（`metadata.artifacts`）

支持 Auto Schema 的项目自定义技能或内置技能，在 `SKILL.md` 的 `metadata.artifacts` 下声明产物类型：

```yaml
metadata:
  artifacts:
    service-spec:
      output: units/{unit-id}/spec.md
      when: 服务行为、状态或异常分支需要单元规范
      template: templates/service-spec.md
      instruction: 明确幂等键与终态清理规则
      validate:
        tool: check-service-format
```

要点：
- **发现范围**：`truss change schema` 读取内置技能与当前项目四个宿主目录下的 `<技能名>/SKILL.md`，汇总为 `registry`。
- **一个技能可注册多个类型**（例如 `truss-implspec` 注册了 `module-spec`、`service-spec`、`view-spec`）。
- **模板路径解析**：`template` 相对项目技能目录、项目根目录或内置技能随包目录解析。
- **多来源同名候选**：当项目自定义技能（如 `team-rpc`）与内置技能（如 `truss-api-data`）注册了同一个产物类型（如 `api`）时，`registry.api` 返回候选数组。在 Auto 定义文件中通过 `source` 明确选用哪一个来源：

```yaml
artifacts:
  contract:
    type: api
    source: .agents/skills/team-rpc/SKILL.md
    reason: 明确团队 RPC 消息的兼容规则
    consumer: 服务调用方
```

若该产物类型只有一个候选或 `skill` 可唯一定位，可省略 `source`；若存在多个候选却未唯一定位，CLI 返回 `ARTIFACT_SOURCE` 并列出全部可选 `source`。

---

## 四、公开 CLI 工具契约（`truss tool`）

内置主技能（`main`）与专业技能（`<id>`）的公开工具由 CLI 直接从各自目录的 `scripts/` 发现：

- **公开入口**：`scripts/<工具名>.mjs` 直属常规文件，工具名须匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$`（如 `check-plan.mjs` 对应 `truss tool plan check-plan`）。
- **不公开文件**：`*.test.mjs`、符号链接以及子目录中的文件均不暴露为工具。
- **模块分层**：
  - 单技能内部辅助模块放在 `skills/<目录>/scripts/lib/`；
  - 跨技能公共模块放在仓库根目录 `lib/`（如 `lib/spec-index.mjs`）。
- **自动化调用契约**：公开工具运行在调用方的当前工作目录，参数原样透传。推荐输出结构化 JSON（失败时返回退出码 `1` 并附带 `errors[]`，每条含 `code`、`where`、`message`、`fix`），让调用方和 Agent 无需读源码即可决定下一步。

---

## 五、扩展工作流 Schema 与工程模式

- **自定义项目工作流 Schema**：在项目根目录的 `truss/schemas/<名称>.yaml` 添加命名模板或固定文件清单即可，无需改动框架。带顶层 `when` 与 `artifacts` 的模板会自动加入 `truss change schema` 的 `presets` 列表。详见 [工作流 Schema 与场景预设](../guides/workflows-and-schemas.md)。
- **扩充跨项目工程模式**：`truss-engineering` 的模式文件按主题存放在 `patterns/<分类>/<ID>.md`（文件名去掉 `.md` 即稳定模式 ID），并在 `truss-engineering/SKILL.md` 的模式索引表中登记适用条件。仅属于单个项目的经验留在业务仓的 `truss/knowledge/`，不写入共享模式库。
- **校验自定义扩展**：
  - 使用 `truss doctor --host <宿主>` 校验入口与资源完整性；
  - 使用 `truss change schema` 核实自定义 `metadata.artifacts` 与项目预设是否被正确发现；
  - 使用 `truss change show <名称> --host <宿主>` 核实自定义 `metadata.attach` 是否在预期阶段触发。
