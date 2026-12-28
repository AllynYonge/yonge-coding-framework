---
card: A-01
round: 1
status: passed
opened_at: '2026-12-26T19:28:41'
plan:
  approach: 读取历史树与工作区内容，实跑计划工具回归并跨版本重放结果
  basis: Q22 要求验收证据匹配实际输入
  expected: 当前版本通过，版本错配、缺证据和缺输入均阻断
  method: 对照两个提交的四项输入，执行 Node 测试并记录各项判定
plan_sha256: e7204f3bcd435fbe96d3395e93d233beba49c84fc88b5000453e3050f01b5f78
---

# A-01 识别计划校验器变动导致的证据失效 · 第 1 轮

## 运行记录

### round-01-正式-01-版本证据核查 · 正式运行 · 退出码 0

- 说明：对照已提交版本与真实输入
- 开始：2026-12-26T19:28:42
- 命令：`node run.mjs`
- 参数：`{"base": "5491739", "target": "f36afa0", "scope": "skills/pmcoder-write-plans/scripts"}`
- 环境：Linux-7.0.0-44-generic-x86_64-with-glibc2.39 · commit f36afa0（实验目录有未提交改动）
- 数据：无
- 结束：2026-12-26T19:28:43
- 附件：[round-01-正式-01-版本证据核查.log](<round-01.files/round-01-正式-01-版本证据核查.log>)

代码：

本记录的第一次运行，完整代码如下：

新增 `run.mjs`

```mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const params = JSON.parse(readFileSync(process.env.POC_PARAMS, 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const root = git('rev-parse', '--show-toplevel');
const inputs = ['check-tasks.mjs', 'check-tasks.test.mjs', 'workspace.mjs', 'package.json'];
const files = inputs.map(name => path.join(params.scope, name));

function snapshot(ref) {
  const revision = git('rev-parse', '--verify', ref + '^{commit}');
  const blobs = git('rev-parse', ...files.map(file => revision + ':' + file)).split('\n');
  return { revision, entries: Object.fromEntries(files.map((file, i) => [file, blobs[i]])) };
}

function workingTree() {
  return Object.fromEntries(files.map(file => [file, git('hash-object', path.join(root, file))]));
}

function check(target, evidence) {
  if (!evidence) return { accepted: false, reason: 'missing' };
  const changed = files.filter(file => !target[file] || target[file] !== evidence.inputs[file]);
  return { accepted: evidence.exit === 0 && changed.length === 0, changed };
}

const base = snapshot(params.base);
const target = snapshot(params.target);
const before = workingTree();
const result = spawnSync(process.execPath, ['--test', '--test-reporter=spec', 'check-tasks.test.mjs'], {
  cwd: path.join(root, params.scope), stdio: 'inherit',
});
if (result.error) throw result.error;
const evidence = { inputs: before, exit: result.status };
const partial = { ...before };
delete partial[files[0]];
const checks = {
  working: check(workingTree(), evidence),
  target: check(target.entries, evidence),
  base: check(base.entries, evidence),
  missingEvidence: check(before, null),
  missingInput: check(partial, evidence),
};
console.log(JSON.stringify({ node: process.version, git: git('--version'), base, target, evidence, checks }, null, 2));
if (!checks.working.accepted || !checks.target.accepted || checks.base.accepted ||
    checks.missingEvidence.accepted || checks.missingInput.accepted) process.exitCode = 1;
```

日志末尾 20 行：

```text
    "base": {
      "accepted": false,
      "changed": [
        "skills/pmcoder-write-plans/scripts/check-tasks.mjs",
        "skills/pmcoder-write-plans/scripts/check-tasks.test.mjs",
        "skills/pmcoder-write-plans/scripts/workspace.mjs"
      ]
    },
    "missingEvidence": {
      "accepted": false,
      "reason": "missing"
    },
    "missingInput": {
      "accepted": false,
      "changed": [
        "skills/pmcoder-write-plans/scripts/check-tasks.mjs"
      ]
    }
  }
}
```

## 判定

**达标（passed）。** 结论限于本机已声明的四项输入。跨版本重放方向为将当前测试证据用于历史提交，缺输入场景为从待验清单中删除入口项。跨机器部署和跨宿主行为需另行验证。

各项实测值见[正式运行日志](<round-01.files/round-01-正式-01-版本证据核查.log>)。

- 回归测试 11 项全部通过，跳过 0 项，测试退出码为 0（第 1–19、48 行）。
- 当前提交 `f36afa0` 的四项文件哈希与测试证据逐项一致，工作区复验和当前提交复验均通过（第 32–58 行）。
- 历史提交 `5491739` 被阻断。入口 `check-tasks.mjs`、测试 `check-tasks.test.mjs` 和 `workspace.mjs` 共三项哈希不同，`package.json` 一致（第 23–47、59–66 行）。
- 缺失证据时拒绝放行，原因为 `missing`（第 67–70 行）。
- 待验清单缺失 `check-tasks.mjs` 时拒绝放行，返回该路径（第 71–76 行）。

已核对：真实调用 Git 和 Node 测试，测试计数和文件差异可从附件复算，运行做法符合计划，Linux、Git 2.43.0 和 Node.js v24.16.0 符合验证卡要求，记录无计划或卡片变更提示，仅采信 1 次正式运行。

下一轮建议：本卡结束验证，进入可行性报告。
