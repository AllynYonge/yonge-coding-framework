# OpenSpec 工具链对 spec.md 的强依赖与 requirement.md 失效根因剖析

> 本文档深入解析 OpenSpec 官方原生工具链的工作机制，阐明为什么在只有 `requirement.md` 而缺少 `spec.md` 时底层工具链会失效，以及当前框架选择以第二轨（功能模块与架构体系）为主的架构权衡。

---

## 一、背景与问题引出

在规范驱动开发（Spec-Driven Development）落地过程中，团队通常会演进出两类文档诉求：

1. **官方第一轨：标准能力规范（`specs/<capability>/spec.md`）**
   采用 Gherkin/BDD 风格的 `WHEN / THEN / AND` 结构化语法，颗粒度极细，强约束单个业务需求的行为边界。
2. **框架第二轨：功能模块需求规范（`specs/features/<module>/requirement.md`）**
   采用 Markdown 表格形式（功能名称、关键业务规则、优先级、变更来源），按业务域（Domain）精炼概括模块全貌。

开发者和产品经理在日常查阅时往往发现 `requirement.md` 的表格总览更加清晰直观，容易产生一个疑问：
> **既然我们已经有了信息更丰富的 `requirement.md` 以及整套功能模块，为什么不能彻底省去官方原版的 `spec.md`？如果强行只保留 `requirement.md`，会导致什么后果？**

结论是：**如果完全不生成或删除了 `spec.md`，OpenSpec 原生 CLI 及其上下游测试工具链将全线失效。**

---

## 二、底层工具链失效机制深度剖析（源码证据）

### 1. `openspec list --specs` 统计归零

#### 现象
运行 `openspec list --specs` 或 `openspec show` 时，终端输出为空，已持久化的能力总数为 0。

#### 底层源码根因
OpenSpec CLI 底层的规范发现机制位于 `@fission-ai/openspec/dist/utils/spec-discovery.js` 中的 `discoverSpecFiles` 函数：

```typescript
// @fission-ai/openspec/dist/utils/spec-discovery.js
export async function discoverSpecFiles(specsRoot) {
  const walk = async (dir, segments) => {
    /* 递归遍历目录 */
    for (const entry of entries) {
      if (entry.isDirectory()) {
        await walk(path.join(dir, entry.name), [...segments, entry.name]);
      } else if (entry.name === 'spec.md' && segments.length > 0) {
        // 关键判断：硬编码严格匹配文件名必须为 spec.md
        const specFile = path.join(dir, entry.name);
        results.push({ id: segments.join('/'), specFile });
      }
    }
  };
}
```

* **解析**：CLI 在递归扫描 `openspec/specs/` 目录时，**硬编码只收集名为 `spec.md` 的文件**。所有的 `requirement.md`、`feature-arch.md`、`data-model.md` 都会被底层过滤器当成非规范杂文直接跳过。

---

### 2. `openspec validate --specs` 校验崩溃与瘫痪

#### 现象
运行 `openspec validate --specs` 时无法完成正常校验，或报告缺失必须章节。

#### 底层源码根因
OpenSpec 验证器基于 Zod 构建了极严格的类型模式（`SpecSchema` 与 `RequirementSchema`，位于 `@fission-ai/openspec/dist/core/schemas/`）：

```typescript
// SpecSchema 定义
export const SpecSchema = z.object({
  name: z.string().min(1),
  overview: z.string().min(1, 'Spec must have a Purpose'),
  requirements: z.array(RequirementSchema)
    .min(1, 'Spec must have at least one requirement')
});

// RequirementSchema 定义
export const RequirementSchema = z.object({
  text: z.string().min(1),
  scenarios: z.array(ScenarioSchema)
    .min(1, 'Requirement must have at least one scenario')
});
```

* **解析**：
  1. CLI 解析器要求需求必须以 **三级标题** `### Requirement: <名称>` 声明；
  2. 每个需求下方必须包含至少一个以 **四级标题** `#### Scenario: <场景名>` 声明的测试场景；
  3. `requirement.md` 采用的是人类阅读友好的 Markdown 表格结构，完全不包含上述机器语法标记，Zod Schema 解析不到任何合法 Requirement，校验器会直接报错。

---

### 3. `openspec-verify-change` 无法进行覆盖率验证

#### 现象
在变更准备归档前运行验证技能时，报告中总是显示：
```markdown
| Dimension    | Status                                  |
|--------------|-----------------------------------------|
| Completeness | 0 reqs, Not verified                    |
| Correctness  | Not applicable (no ADDED/MODIFIED reqs) |
```

#### 底层源码根因
验证技能 `openspec-verify-change` 的核验算法高度依赖正则表达式锚点：
1. **需求扫描**：抓取 `specs/<capability>/spec.md` 中的 `### Requirement:` 并在代码库中全局搜索匹配的函数名、关键字与符号；
2. **场景断言匹配**：抓取 `#### Scenario:` 下的 `WHEN ... THEN ...`，在测试目录（`tests/`）中寻找对应的测试用例（如 `test('Scenario name', ...)`）；
3. **断言缺失**：若第一轨缺失，验证技能扫描不到任何结构化的需求与场景锚点，无法判定代码是否达标，只能降级为“未验证（Not verified）”。

---

### 4. 自动化测试生成器无法提取确定性用例

#### 现象
调用 `pmcoder7-writing-testcase`、Playwright E2E 或单元测试生成任务时，生成的测试代码往往过于宽泛或逻辑缺失。

#### 底层机理
* **结构化断言映射**：
  标准的 `spec.md` 场景具备确定性的代码转换规则：
  ```markdown
  #### Scenario: 密码错误达到5次锁定
  - WHEN 用户输入第5次错误密码
  - THEN 接口返回 403 状态码
  - AND 返回信息包含 "Account locked"
  ```
  AI 可以机械、精确地将其转译为可执行测试脚本：
  ```typescript
  test('密码错误达到5次锁定', async () => {
    // WHEN 映射为用户动作
    const res = await api.login({ password: 'wrong' });
    // THEN / AND 映射为严格断言
    expect(res.status).toBe(403);
    expect(res.data.message).toContain('Account locked');
  });
  ```
* **表格概括的局限**：
  `requirement.md` 的表格通常只记录一行：“*关键业务规则：连续输错5次锁定15分钟*”。该文本缺乏明确的触发条件（WHEN）和可验证断言（THEN），测试生成器只能靠主观推测去补全测试逻辑，极易产生误测或漏测。

---

## 三、框架选择以“第二轨（功能模块与架构全貌）”为主的权衡

既然第一轨对官方工具有这么多好处，为什么我们的核心框架（`yonge-vibecoding-framework`）在日常开发中依然选择以**第二轨（架构与功能模块）**作为主要沉淀载体？

这是在“开发效率、认知负载与工程完备性”之间权衡后的务实选择：

| 考量维度 | 第一轨（官方 spec.md） | 第二轨（框架功能模块体系） |
|---|---|---|
| **认知负荷** | 极重。大型系统动辄上千行 WHEN/THEN，人类很难通览业务逻辑 | 极轻。通过 Domain 分组，按表格一览业务全貌与优先级 |
| **工程全貌** | **严重缺失**。接口定义、数据库模型、时序图随归档被抛弃 | **高度完备**。维护 `api.md`、`data-model.md`、`ui-wireframe.md` 活文档 |
| **变更追踪** | 无历史追溯。只能看最新快照，不知道某个逻辑因何需求引入 | 详尽记录。文件末尾包含「变更历史」，可逆向追溯每一次 PR 变更 |
| **维护成本** | 高。每次微小变动都需修改多层嵌套的用例场景 | 低。以功能模块为单位增量沉淀，开发体验敏捷流畅 |

**核心结论**：在实际业务落地中，**让研发和产品能随时看清模块全貌、查阅数据模型和接口总账**的价值，远远大于维护冰冷的 BDD 用例。因此框架默认选择了以功能模块体系为主的同步策略。

---

## 四、未来演进与平滑兼顾建议

如果未来某个核心业务模块（例如计费、认证、权限等高危模块）确实需要接入官方 `openspec validate` 规则校验或自动化 BDD 测试工具链，推荐采用以下策略：

1. **分级管理（核心模块保留第一轨）**：
   - 对于普通功能模块，继续遵循第二轨，通过 `openspec-sync-specs` 维护模块与架构文档；
   - 对于核心高危能力，在变更时额外保留 `specs/<capability>/spec.md`，写清 `#### Scenario:` 验收标准。
2. **轻量桥接**：
   - 在需要使用自动化测试生成器（`pmcoder7-writing-testcase`）前，可直接让 Agent 从现有的 `requirement.md` 和 `api.md` 中提取规则，逆向输出一份结构化的 `spec.md` 用于测试生成，而无需人工繁琐编写。
3. **保持环境感知**：
   - 无论采用哪种轨道，所有规范路径必须始终基于动态的 `<planningHome.root>` 构建，避免任何代码路径硬编码，以确保多仓库与独立 Store 场景下的环境一致性。
