import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const build = path.join(here, 'build-view-prototype.mjs');

const SPEC = `# 工程列表 页面实现规范(list-view)

## 1. 阅读指引

**页面目标：** 列出全部工程并打开其中一个。

| 编号 | 名称 | 类型 | 打开条件 | 关闭条件 |
|:---|:---|:---|:---|:---|
| PAGE-001 | 工程列表页 | 页面 | 应用启动 | 打开工程 |

**上游依据：** 无

## 2. 页面数据需求

| 实体 | 字段 | 含义与取值 | 页面用途 |
|:---|:---|:---|:---|
| \`Project\` | \`name\` | 工程名称 | 卡片标题 |

## 3. 状态模型

### 3.1 状态取值

状态流转见 \`proposal.md\` 第三章。

| 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|
| \`READY\` | 列表就绪 | 可以打开工程 |

### 3.2 状态画面

| 画面 | 名称 | 展示的状态 |
|:---|:---|:---|
| PAGE-001@ready | 就绪 | \`READY\` |

## 4. 组件结构与分工

\`\`\`text
ProjectList
  ├── ProjectCard
\`\`\`

## 5. 界面元素

| 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|
| \`ProjectCard\` | 工程卡片 | \`Project.name\` | 始终显示 | E-CARD-01 | — |

## 6. 操作与时序

### 6.1 用户操作

| 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|
| E-CARD-01 | 打开工程 | 无 | — | 跳转编辑页 | — |

### 6.2 页面生命周期与系统事件

| 时机 | 页面行为 |
|:---|:---|
| 进入页面 | 拉取工程列表 |

### 6.3 待确认信息

无。
`;

// 手写区可替换的骨架：scenes 为 #scenes 内的内容
const proto = (scenes) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>list-view · 交互原型</title>
<style id="viewer-style"></style>
<style id="scene-fonts"></style>
<style type="text/tailwindcss" id="scene-style"></style>
</head>
<body>
<main id="scenes">
${scenes}
</main>
<script type="application/json" id="spec-data"></script>
<script id="viewer-script"></script>
</body>
</html>
`;

const SCENE_OK = `<section class="scene" data-scene="PAGE-001@ready">
  <div class="vw-screen bg-bg text-text">
    <div class="p-4" data-anno="ProjectCard">工程卡片</div>
  </div>
</section>`;

function unit({ scenes = SCENE_OK, spec = SPEC } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'view-build-'));
  const dir = path.join(root, 'openspec/changes/alpha/specs/list-view');
  mkdirSync(dir, { recursive: true });
  // build-view-prototype.mjs 向上找 .git 确定项目根，临时目录需要占位
  mkdirSync(path.join(root, '.git'), { recursive: true });
  writeFileSync(path.join(root, 'openspec/changes/alpha/proposal.md'), '# 变更\n\n## 四、各能力详述\n\n### CAP-1：列表\n\n#### 业务规则\n\n- BR-01：可以打开工程\n');
  writeFileSync(path.join(dir, 'spec.md'), spec);
  writeFileSync(path.join(dir, 'prototype.html'), proto(scenes));
  return { root, dir };
}

const run = (args, opts = {}) => {
  const r = spawnSync(process.execPath, [build, ...args], { encoding: 'utf8', ...opts });
  return { code: r.status, out: r.stdout, err: r.stderr, json: r.stdout ? JSON.parse(r.stdout) : null };
};

const styleDir = (root) => {
  const s = path.join(root, 'design-styles/alpha/build');
  mkdirSync(s, { recursive: true });
  writeFileSync(path.join(root, 'design-styles/manifest.json'), JSON.stringify({ active: 'alpha' }));
  writeFileSync(path.join(s, 'tailwind-theme.css'), '@theme {\n  --color-bg: #111;\n  --color-text: #eee;\n}\n');
  return s;
};

test('合法原型：ok 为 true，输出 lines、annoIndex 与 hashes', () => {
  const { root, dir } = unit();
  styleDir(root);
  const { json } = run([dir], { cwd: root });
  assert.equal(json.ok, true, JSON.stringify(json.errors));
  assert.deepEqual(Object.keys(json.lines.items), ['PAGE-001@ready']);
  assert.equal(json.lines.items['PAGE-001@ready'].length, 2);
  assert.deepEqual(json.annoIndex.ProjectCard, ['PAGE-001@ready']);
  assert.equal(json.hashes['PAGE-001@ready'].length, 12);
  rmSync(root, { recursive: true, force: true });
});

test('标签未闭合：报 PROTO_HTML_INVALID，行号指向原型文件，且不写入文件', () => {
  const { root, dir } = unit({ scenes: `<section class="scene" data-scene="PAGE-001@ready">\n  <div class="vw-screen">\n    <span data-anno="ProjectCard">未闭合\n  </div>\n</section>` });
  styleDir(root);
  const before = readFileSync(path.join(dir, 'prototype.html'), 'utf8');
  const { json } = run([dir], { cwd: root });
  assert.equal(json.ok, false);
  assert.equal(json.written, false);
  const err = json.errors.find((e) => e.code === 'PROTO_HTML_INVALID');
  assert.ok(err, JSON.stringify(json.errors));
  assert.match(err.where, /prototype\.html 第 \d+ 行/);
  assert.match(err.message, /close-order/);
  assert.equal(readFileSync(path.join(dir, 'prototype.html'), 'utf8'), before, '校验失败时不得写入文件');
  rmSync(root, { recursive: true, force: true });
});

test('重复 id 与非法嵌套：都报 PROTO_HTML_INVALID', () => {
  const { root, dir } = unit({
    scenes: `<section class="scene" data-scene="PAGE-001@ready">
  <div class="vw-screen">
    <div id="dup" data-anno="ProjectCard">a</div>
    <p><div id="dup">b</div></p>
  </div>
</section>`,
  });
  styleDir(root);
  const { json } = run([dir], { cwd: root });
  assert.equal(json.ok, false);
  const rules = json.errors.filter((e) => e.code === 'PROTO_HTML_INVALID').map((e) => e.message.split('：')[0]);
  assert.ok(rules.includes('no-dup-id'), rules.join(','));
  // <p> 里放 <div> 会被解析器隐式闭合，无论是 no-implicit-close 还是 close-order，都是同一类结构性错误
  assert.ok(rules.some((r) => r === 'no-implicit-close' || r === 'close-order'), rules.join(','));
  rmSync(root, { recursive: true, force: true });
});

test('画面内容变化只改变该画面的 hash', () => {
  const { root, dir } = unit({
    scenes: `${SCENE_OK}
<section class="scene" data-scene="PAGE-001@empty">
  <div class="vw-screen">
    <div data-anno="ProjectCard">空</div>
  </div>
</section>`,
    spec: SPEC.replace('| PAGE-001@ready | 就绪 | `READY` |', '| PAGE-001@ready | 就绪 | `READY` |\n| PAGE-001@empty | 空 | `READY` |'),
  });
  styleDir(root);
  const first = run([dir], { cwd: root }).json;
  assert.equal(first.ok, true, JSON.stringify(first.errors));
  const changed = readFileSync(path.join(dir, 'prototype.html'), 'utf8').replace('<div data-anno="ProjectCard">空</div>', '<div data-anno="ProjectCard">空的</div>');
  writeFileSync(path.join(dir, 'prototype.html'), changed);
  const second = run([dir], { cwd: root }).json;
  assert.equal(second.ok, true, JSON.stringify(second.errors));
  assert.equal(first.hashes['PAGE-001@ready'], second.hashes['PAGE-001@ready'], '未改动的画面 hash 必须保持一致');
  assert.notEqual(first.hashes['PAGE-001@empty'], second.hashes['PAGE-001@empty'], '改动过的画面 hash 必须变化');
  rmSync(root, { recursive: true, force: true });
});

test('组件名索引覆盖标注的元素键形式', () => {
  const { root, dir } = unit({
    scenes: `<section class="scene" data-scene="PAGE-001@ready">
  <div class="vw-screen">
    <div data-anno="ProjectCard.open">卡片</div>
  </div>
</section>`,
    spec: SPEC.replace('| `ProjectCard` | 工程卡片 |', '| `ProjectCard.open` | 工程卡片 |'),
  });
  styleDir(root);
  const { json } = run([dir], { cwd: root });
  assert.equal(json.ok, true, JSON.stringify(json.errors));
  assert.deepEqual(json.annoIndex['ProjectCard.open'], ['PAGE-001@ready']);
  assert.deepEqual(json.annoIndex.ProjectCard, ['PAGE-001@ready']);
  rmSync(root, { recursive: true, force: true });
});
