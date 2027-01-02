# 从零完成一次交付

用 10 分钟在一个空目录跑通 Truss 的完整闭环：**初始化 → 登记目标与计划 → 编码验证 → 确定性验收 → 发布规范并回查**。本练习只依赖 Node.js 24 和已安装的 `truss` CLI。

---

## 第一步：建立项目并配置检查入口

```sh
mkdir truss-demo
cd truss-demo
truss init --host codex --skills plan,apply,testing
truss doctor --host codex
```

确认 `doctor` 输出 `"ok": true`。

打开生成的 `truss/config.yaml`，保留 `schema: auto`，追加下面的检查命令和影响规则，把实现文件、测试文件和待发布规范绑定到同一条检查：

```yaml
schema: auto
checks:
  search-test:
    command: [node, --test, search.test.mjs]
rules:
  search:
    paths: [search.mjs, search.test.mjs, truss/specs/search.md]
    checks: [search-test]
```

---

## 第二步：登记变更目标与编写计划

新项目默认使用 `schema: auto`（直接向 Agent 提需求时，Agent 会自动匹配内置预设或动态定义产物）。这里为了演示最清晰的手工闭环，显式选择只需要 `plan.md` 的 `default` 模板，并登记一条将要发布到规范库的规则：

```sh
truss change create search --goal '搜索词去掉首尾空白，保留中间空格' --schema default
truss change stage search --rule search.md
```

1. 打开 `stage` 返回的草稿文件 `truss/changes/search/rules/search.md`（首次登记时 `current` 为 `absent`），写入目标规则：

```markdown
# 搜索词处理

搜索前移除首尾空白，保留词间的空格。全空白输入得到空字符串。
```

2. 创建 `truss/changes/search/plan.md`（实际开发中可直接让 `truss-plan` 自动生成）：

```markdown
# 搜索词处理

- [ ] 1. 实现搜索词标准化
  文件：search.mjs
  依赖：无
  引用：rules/search.md :: "搜索词处理"
  验证：调用 normalizeQuery，核对两端空白和词间空格。
- [ ] 2. 覆盖普通输入和全空白输入
  文件：search.test.mjs
  依赖：1
  验证：运行 node --test search.test.mjs，断言全部通过。
```

3. 校验计划格式并查看变更状态：

```sh
truss tool plan check-plan truss/changes/search
truss change show search
```

此时应看到 `state` 为 `implementing`、`progress.remaining` 为 `2`、`plan.ready` 为 `["1"]`（任务 2 等待任务 1）。哪怕此时关闭会话，下一次只需运行 `truss change show search` 就能无缝接续。

---

## 第三步：实现并逐项验证

1. 在项目根目录创建 `search.mjs`：

```js
export function normalizeQuery(value) {
  return value.trim();
}
```

验证任务 1（预期输出 `red  tea`，中间保留两个空格）：

```sh
node --input-type=module -e "import { normalizeQuery } from './search.mjs'; console.log(normalizeQuery('  red  tea  '))"
```

确认通过后，把 `truss/changes/search/plan.md` 中任务 1 的 `[ ]` 改为 `[x]`。再次运行 `truss change show search`，会看到 `plan.ready` 推进为 `["2"]`。

2. 创建测试文件 `search.test.mjs`：

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeQuery } from './search.mjs';

test('保留词间空格，去掉首尾空白', () => {
  assert.equal(normalizeQuery('  red  tea  '), 'red  tea');
  assert.equal(normalizeQuery('   '), '');
});
```

运行测试：

```sh
node --test search.test.mjs
```

通过后勾选任务 2 并保存 `plan.md`。再次执行 `truss change show search`，`state` 变为 `verifying`，进度为 `2/2`。

> 计划文件内容参与验收证据版本计算，请先勾选完计划，再运行整体验收。

---

## 第四步：确定性验收、发布与回查

```sh
truss impact --change search
truss check --change search --run
truss change show search
```

核对输出：
- `requiredChecks` 包含 `search-test`，`unresolved` 为空；
- `check` 返回 `ok: true`；
- `change show` 的 `state` 进入 `publishable`。

执行发布与归档，并用 `truss context` 回查生效规范与历史变更：

```sh
truss change publish search
truss change show search
truss context --source spec 搜索词
truss context --change search 搜索词
```

你会看到：
- 变更目录已自动移入 `truss/changes/archive/<日期>-search/`，`state` 为 `archived`；
- 规则草稿已正式写入 `truss/specs/search.md`，第一条 `context` 直接命中生效规范；
- 第二条 `context` 可随时追溯当时做这项决策的计划与草稿。

---

## 在日常对话中让 Agent 执行

日常开发不需要手工敲这些命令。项目接入宿主后，直接用自然语言发给 Agent 即可：

- **日常小修**：“修复登录按钮重复点击问题并补一条组件测试，完成后验收。”（Agent 直接改完并跑 `truss impact` / `truss check --run`）
- **完整跟踪**：“跟踪订单导出功能，需要下载接口和回归用例，完成后验收并发布规范。”（Agent 自动匹配预设或 Auto Schema 建 Change 并推进）
- **单项交付**：“用 `truss-api-data` 设计退款接口和数据模型，只交付设计和样例。”（Agent 交付后即停，不擅自编码或发布）

---

## 探索更完整的真实样例

Truss 源码仓库自带一份多单元、含增量规范与原型的项目资产样例 `examples/video-mixer/`，可在仓库根目录用只读命令直接体验：

```sh
node bin/truss.mjs change list --root examples/video-mixer
node bin/truss.mjs change show project-rename-copy --root examples/video-mixer
node bin/truss.mjs context 重命名工程 --source spec --root examples/video-mixer
node bin/truss.mjs tool main check-specs --root examples/video-mixer/truss
node bin/truss.mjs tool architecture check-baseline --root examples/video-mixer/truss
```

接下来可以阅读：
- [日常开发与变更生命周期](../guides/daily-workflow.md)
- [工作流 Schema 与场景预设](../guides/workflows-and-schemas.md)
