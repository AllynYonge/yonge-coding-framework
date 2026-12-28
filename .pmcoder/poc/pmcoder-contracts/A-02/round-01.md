---
card: A-02
round: 1
status: passed
opened_at: '2026-12-26T19:30:10'
plan:
  approach: 动态发现同名规范，以 Markdown 标题查询区分生效原文与变更资料
  basis: Q20 和 Q21 要求单一权威来源及生效边界
  expected: 两类均命中，生效源唯一，移出后无生效命中，重建结果一致
  method: 读取视频混剪服务规范的正式及变更版本，检查标题和位置
plan_sha256: 0a8507b79ad64131031f6d305781e7ebdbf781d06c0f9e6ad16b6cc4ea7f801d
---

# A-02 同名任务资料与生效规范的查询隔离 · 第 1 轮

## 运行记录

### round-01-正式-01-核查来源隔离 · 正式运行 · 退出码 0

- 说明：原文发现、遮蔽与重建
- 开始：2026-12-26T19:30:11
- 命令：`node run.mjs`
- 复现参数：`{"corpus": "examples/video-mixer/.pmcoder", "subject": "mixer-service-project", "query": "重命名工程"}`
- 环境：Linux-7.0.0-44-generic-x86_64-with-glibc2.39 · commit f36afa0（实验目录有未提交改动）
- 数据：无
- 结束：2026-12-26T19:30:11
- 附件：[round-01-正式-01-核查来源隔离.log](<round-01.files/round-01-正式-01-核查来源隔离.log>)

代码：

本记录的第一次运行，完整代码如下：

新增 `run.mjs`

```mjs
import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const require = createRequire(path.join(root, 'skills/pmcoder-write-plans/scripts/package.json'));
const { unified } = require('unified');
const { default: remarkParse } = require('remark-parse');
const { toString: title } = require('mdast-util-to-string');
const parser = unified().use(remarkParse);
const { corpus, subject, query } = JSON.parse(readFileSync(process.env.POC_PARAMS, 'utf8'));
const cwd = path.resolve(root, corpus);

function discover() {
  const files = globSync('**/spec.md', { cwd });
  return files.filter(file => path.basename(path.dirname(file)) === subject).sort();
}

function search(files) {
  const hits = { active: [], tasks: [] };
  for (const file of files) {
    const tree = parser.parse(readFileSync(path.join(cwd, file), 'utf8'));
    const source = file.split(path.sep)[0];
    const group = { specs: 'active', changes: 'tasks' }[source];
    if (!group) throw new Error(file);
    for (const node of tree.children) {
      if (node.type !== 'heading' || !title(node).includes(query)) continue;
      hits[group].push({ file, heading: title(node), line: node.position.start.line });
    }
  }
  return hits;
}

const files = discover();
const first = search(files);
const removed = search(files.filter(file => !first.active.some(hit => hit.file === file)));
const rebuilt = search(discover());
console.log(JSON.stringify({ node: process.version, files, first, removed, rebuilt }, null, 2));
if (files.length < 2 || !first.tasks.length || first.active.length !== 1 ||
    removed.active.length || !removed.tasks.length || JSON.stringify(first) !== JSON.stringify(rebuilt)) {
  process.exitCode = 1;
}
```

日志末尾 20 行：

```text
      }
    ]
  },
  "rebuilt": {
    "active": [
      {
        "file": "specs/features/video-mixer/units/mixer-service-project/spec.md",
        "heading": "3.5 重命名工程 (ID: SVC-008)",
        "line": 59
      }
    ],
    "tasks": [
      {
        "file": "changes/archive/2026-10-25-project-rename-copy/specs/mixer-service-project/spec.md",
        "heading": "3.5 重命名工程 (ID: SVC-008)（新增）",
        "line": 27
      }
    ]
  }
}
```

## 判定

**达标（passed）。** 本轮验证了视频混剪示例中按顶层目录区分来源、按 Markdown 标题子串查询和从原文重建的行为。遮蔽通过筛选输入清单完成。自然语言召回、并行发布和写入原子性需独立测量。

各项实测值见[正式运行日志](<round-01.files/round-01-正式-01-核查来源隔离.log>)。

- 发现 `mixer-service-project` 的 3 份原文，其中正式规范 1 份、历史变更 2 份，满足至少两版的要求（第 3–7 行）。
- 查询「重命名工程」时，生效范围仅命中正式规范第 59 行的 SVC-008，任务范围命中 `2026-10-25-project-rename-copy` 变更第 27 行的同名标题，各 1 条（第 8–23 行）。
- 从清单移出正式规范后，生效范围命中 0 条，任务范围仍命中原来的 1 条（第 24–33 行）。
- 重新发现文件并解析原文后，两类结果的路径、标题和行号均与首次查询逐项一致（第 34–49 行对照第 8–23 行）。

已核对：代码调用 Node glob、unified 和 remark-parse 读取真实示例，命中数可从附件逐条复算，执行方法符合计划，Linux 和 Node.js v24.16.0 符合验证卡要求，记录无计划或卡片变更提示，仅采信 1 次正式运行。

下一轮建议：本卡结束验证，进入可行性报告。
