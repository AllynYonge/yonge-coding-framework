import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mergePrototype } from './merge-unit-spec.mjs';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const build = path.join(here, 'build-view-prototype.mjs');

const SPEC = `# 工程列表 (list-view)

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

function unit({ scenes = SCENE_OK, spec = SPEC, source = '' } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'view-build-'));
  const dir = path.join(root, '.pmcoder/changes/alpha/units/list-view');
  mkdirSync(dir, { recursive: true });
  // build-view-prototype.mjs 向上找 .git 确定项目根，临时目录需要占位
  mkdirSync(path.join(root, '.git'), { recursive: true });
  writeFileSync(path.join(root, '.pmcoder/changes/alpha/proposal.md'), '# 变更\n\n## 四、各能力详述\n\n### FEAT-1：列表\n\n#### 业务规则\n\n- BR-01：可以打开工程\n');
  writeFileSync(path.join(dir, 'spec.md'), spec);
  writeFileSync(path.join(dir, 'prototype.html'), proto(scenes).replace('<main id="scenes">', `${source}\n<main id="scenes">`));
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
  assert.equal(json.diff.comparable, false);
  rmSync(root, { recursive: true, force: true });
});

test('随技能分发的原型模板可直接填入业务画面并构建', (t) => {
  const { root, dir } = unit();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  styleDir(root);
  const template = readFileSync(path.join(here, '../templates/prototype.html'), 'utf8');
  const start = template.indexOf('<template id="scene-source">');
  const end = template.indexOf('<main id="scenes">');
  assert.ok(start >= 0 && end > start);
  const page = template.slice(0, start) + template.slice(end).replace('<main id="scenes">', '<main id="scenes">' + SCENE_OK);
  writeFileSync(path.join(dir, 'prototype.html'), page);
  const { json } = run([dir], { cwd: root });
  assert.equal(json.ok, true, JSON.stringify(json.errors));
  assert.deepEqual(json.annoIndex.ProjectCard, ['PAGE-001@ready']);
});

test('原型嵌入真实渲染结果，组件修改后拒用旧快照', (t) => {
  const { root, dir } = unit({ scenes: SCENE_OK.replace('data-anno="ProjectCard"', 'data-production="card"') });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  styleDir(root);
  const source = path.join(root, 'card.html');
  writeFileSync(source, '<span data-anno="ProjectCard">已渲染订单</span>');
  const config = path.join(dir, 'components.json');
  writeFileSync(config, JSON.stringify({ card: { files: ['card.html'], html: 'rendered.html' } }));
  const renderer = path.join(here, 'production.mjs');
  const rendered = spawnSync(process.execPath, [renderer, config, process.execPath, '--input-type=module', '-e',
    "import {copyFileSync} from 'node:fs'; copyFileSync('card.html','rendered.html')"], { cwd: root, encoding: 'utf8' });
  assert.equal(rendered.status, 0, rendered.stderr + rendered.stdout);
  assert.equal(JSON.parse(rendered.stdout).written, true);
  const args = [dir, '--components', config];
  const built = run(args, { cwd: root });
  assert.equal(built.code, 0, built.err + built.out);
  assert.match(readFileSync(path.join(dir, 'prototype.html'), 'utf8'), /已渲染订单/);
  writeFileSync(source, '更改');
  const stale = run(args, { cwd: root });
  assert.notEqual(stale.code, 0);
  assert.match(stale.err + stale.out, /重新渲染/);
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
  const previous = path.join(root, 'previous.json');
  writeFileSync(previous, JSON.stringify(first));
  const second = run([dir, '--previous', previous], { cwd: root }).json;
  assert.deepEqual(second.diff, { comparable: true, changed: ['PAGE-001@empty'], removed: [], related: [] });
  assert.equal(second.ok, true, JSON.stringify(second.errors));
  assert.equal(first.hashes['PAGE-001@ready'], second.hashes['PAGE-001@ready'], '未改动的画面 hash 必须保持一致');
  assert.notEqual(first.hashes['PAGE-001@empty'], second.hashes['PAGE-001@empty'], '改动过的画面 hash 必须变化');
  rmSync(root, { recursive: true, force: true });
});

test('复审对照新旧组件与删除项，共享样式或单元变化时不能仅凭画面摘要判断', (t) => {
  const { root, dir } = unit();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  styleDir(root);
  const first = run([dir], { cwd: root }).json;
  const previous = path.join(root, 'previous.json');
  const compare = (changes, ...args) => {
    writeFileSync(previous, JSON.stringify({ ...first, ...changes }));
    const { json } = run([dir, '--previous', previous, ...args], { cwd: root });
    assert.equal(json.ok, true, JSON.stringify(json.errors));
    return json.diff;
  };
  const old = { hashes: { ...first.hashes, deleted: 'old' }, annoIndex: { OldCard: ['PAGE-001@ready'] } };
  assert.deepEqual(compare(old, '--component', 'OldCard', '--component', 'ProjectCard'),
    { comparable: true, changed: [], removed: ['deleted'], related: ['PAGE-001@ready'] });
  for (const change of [{ ok: false }, { visualHash: 'old' }, { unit: 'other' }]) {
    assert.equal(compare(change).comparable, false);
  }
  assert.equal(compare({}, '--component', 'Unknown').comparable, false);
});

test('含 iconify-icon 与固定外链图的高保真原型仍支持局部画面复审', (t) => {
  const { root, dir } = unit({
    scenes: `<section class="scene" data-scene="PAGE-001@ready">
  <div class="vw-screen">
    <div data-anno="ProjectCard"><iconify-icon icon="lucide:film"></iconify-icon><img src="https://picsum.photos/seed/demo/400/300" alt="cover">就绪</div>
  </div>
</section>
<section class="scene" data-scene="PAGE-001@empty">
  <div class="vw-screen">
    <div data-anno="ProjectCard"><iconify-icon icon="lucide:film"></iconify-icon>空</div>
  </div>
</section>`,
    spec: SPEC.replace('| PAGE-001@ready | 就绪 | `READY` |', '| PAGE-001@ready | 就绪 | `READY` |\n| PAGE-001@empty | 空 | `READY` |'),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  styleDir(root);
  const first = run([dir], { cwd: root }).json;
  assert.equal(first.ok, true, JSON.stringify(first.errors));
  assert.equal(first.externalAssets, true);
  const changed = readFileSync(path.join(dir, 'prototype.html'), 'utf8').replace('>空</div>', '>暂无数据</div>');
  writeFileSync(path.join(dir, 'prototype.html'), changed);
  const previous = path.join(root, 'previous.json');
  writeFileSync(previous, JSON.stringify(first));
  const second = run([dir, '--previous', previous], { cwd: root }).json;
  assert.equal(second.ok, true, JSON.stringify(second.errors));
  assert.equal(second.externalAssets, true);
  assert.deepEqual(second.diff, { comparable: true, changed: ['PAGE-001@empty'], removed: [], related: [] });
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

const SHARED_SOURCE = `<template id="scene-source">
  <div data-layout="list" class="vw-screen bg-bg text-text">
    <header class="p-4">公共顶栏</header>
    <main class="p-4"><slot name="content"></slot></main>
  </div>
  <section class="scene" data-scene="PAGE-001@ready" data-use-layout="list">
    <div data-fill="content"><button type="button" data-anno="ProjectCard">正常状态</button></div>
  </section>
  <section class="scene" data-scene="PAGE-001@empty" data-use-layout="list">
    <div data-fill="content"><button type="button" disabled data-anno="ProjectCard">空状态</button></div>
  </section>
</template>`;
const SHARED_SPEC = SPEC.replace('| PAGE-001@ready | 就绪 | `READY` |', '| PAGE-001@ready | 就绪 | `READY` |\n| PAGE-001@empty | 空 | `READY` |');

const sharedUnit = (source = SHARED_SOURCE) => {
  const fixture = unit({ scenes: '', source, spec: SHARED_SPEC });
  styleDir(fixture.root);
  return fixture;
};

test('公共布局：生成完整画面、保留编写区、重复构建 hash 稳定', () => {
  const { root, dir } = sharedUnit();
  try {
    const first = run([dir]).json;
    assert.equal(first.ok, true, JSON.stringify(first.errors));
    const file = path.join(dir, 'prototype.html');
    const output = readFileSync(file, 'utf8');
    assert.match(output, /<template id="scene-source">/);
    const rendered = output.slice(output.indexOf('<main id="scenes">'));
    assert.equal((rendered.match(/公共顶栏/g) ?? []).length, 2);
    assert.doesNotMatch(rendered, /data-use-layout|data-fill|<slot/);
    assert.deepEqual(first.annoIndex.ProjectCard, ['PAGE-001@empty', 'PAGE-001@ready']);
    assert.ok(first.lines.source.layouts.list);
    assert.ok(first.lines.source.items['PAGE-001@empty']);
    const second = run([dir]).json;
    assert.equal(second.ok, true, JSON.stringify(second.errors));
    assert.deepEqual(first.hashes, second.hashes);
    assert.equal(readFileSync(file, 'utf8'), output, '重复构建不得累积画面或改变编写区');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('公共布局修改影响所有引用画面的 hash，局部差异只影响本画面', () => {
  const { root, dir } = sharedUnit();
  try {
    const file = path.join(dir, 'prototype.html');
    const first = run([dir]).json;
    writeFileSync(file, readFileSync(file, 'utf8').replace('公共顶栏', '工程顶栏'));
    const shared = run([dir]).json;
    assert.equal(shared.ok, true, JSON.stringify(shared.errors));
    for (const id of Object.keys(first.hashes)) assert.notEqual(first.hashes[id], shared.hashes[id]);
    writeFileSync(file, readFileSync(file, 'utf8').replace('正常状态', '正常状态更新'));
    const local = run([dir]).json;
    assert.equal(local.ok, true, JSON.stringify(local.errors));
    assert.notEqual(local.hashes['PAGE-001@ready'], shared.hashes['PAGE-001@ready']);
    assert.equal(local.hashes['PAGE-001@empty'], shared.hashes['PAGE-001@empty']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

for (const [name, source, code] of [
  ['引用缺失', SHARED_SOURCE.replace('data-use-layout="list"', 'data-use-layout="missing"'), 'LAYOUT_NOT_FOUND'],
  ['缺少填充', SHARED_SOURCE.replace('data-fill="content"', 'data-fill="other"'), 'LAYOUT_FILL_MISSING'],
  ['多余填充', SHARED_SOURCE.replace('data-fill="content"', 'data-fill="other"'), 'LAYOUT_FILL_UNKNOWN'],
  ['重复布局', SHARED_SOURCE.replace('</template>', '<div class="vw-screen" data-layout="list"></div></template>'), 'LAYOUT_NAME_INVALID'],
  ['重复画面', SHARED_SOURCE.replace('PAGE-001@empty', 'PAGE-001@ready'), 'LAYOUT_SCENE_DUPLICATE'],
  ['重复区域', SHARED_SOURCE.replace('<slot name="content"></slot>', '<slot name="content"></slot><slot name="content"></slot>'), 'LAYOUT_SLOT_INVALID'],
  ['非法源嵌套', SHARED_SOURCE.replace('公共顶栏</header>', '<b>公共顶栏</header>'), 'PROTO_HTML_INVALID'],
  ['展开后重复 ID', SHARED_SOURCE.replace('公共顶栏', '<span id="shared-id">公共顶栏</span>'), 'PROTO_HTML_INVALID'],
  ['孤立内容', SHARED_SOURCE.replace('<template id="scene-source">', '<template id="scene-source"><p>未归属内容</p>'), 'LAYOUT_SOURCE_INVALID'],
  ['嵌套布局', SHARED_SOURCE.replace('<div data-layout="list"', '<aside><div data-layout="list"').replace('  <section class="scene"', '  </aside><section class="scene"'), 'LAYOUT_SOURCE_INVALID'],
  ['未归属文字', SHARED_SOURCE.replace('data-use-layout="list">', 'data-use-layout="list">未归属文字'), 'LAYOUT_FILL_INVALID'],
  ['slot 内有内容', SHARED_SOURCE.replace('<slot name="content"></slot>', '<slot name="content">未知默认值</slot>'), 'LAYOUT_SLOT_INVALID'],
]) {
  test(`公共布局错误 ${name}：阻断写入`, () => {
    const { root, dir } = sharedUnit(source);
    try {
      const file = path.join(dir, 'prototype.html');
      const before = readFileSync(file, 'utf8');
      const result = run([dir]);
      assert.equal(result.code, 1, result.err);
      assert.equal(result.json.ok, false);
      assert.ok(result.json.errors.some((e) => e.code === code), JSON.stringify(result.json.errors));
      assert.equal(result.json.written, false);
      assert.equal(readFileSync(file, 'utf8'), before);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}

test('公共布局归档合并：保留新画面，重建不会被旧编写区覆盖', () => {
  const { root, dir } = sharedUnit();
  try {
    const file = path.join(dir, 'prototype.html');
    assert.equal(run([dir]).json.ok, true);
    const base = readFileSync(file, 'utf8');
    const delta = proto(SCENE_OK.replace('工程卡片', '已修改的画面'));
    const merged = mergePrototype(base, delta, SHARED_SPEC);
    assert.equal(merged.ok, true);
    assert.doesNotMatch(merged.html, /id="scene-source"/);
    writeFileSync(file, merged.html);
    const rebuilt = run([dir]).json;
    assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt.errors));
    assert.match(readFileSync(file, 'utf8'), /已修改的画面/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('公共布局浏览器渲染与布局测量：两个状态均保留顶栏与自身差异', async () => {
  const { root, dir } = sharedUnit();
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    assert.equal(run([dir]).json.ok, true);
    const page = await browser.newPage();
    await page.goto(new URL(`file://${path.join(dir, 'prototype.html')}`).href);
    assert.equal(await page.locator('#scenes header').count(), 2);
    assert.equal(await page.locator('button[data-anno="ProjectCard"]').count(), 2);
    assert.equal(await page.locator('[data-scene="PAGE-001@empty"] button[data-anno="ProjectCard"]').isDisabled(), true);
    const layout = spawnSync(process.execPath, [path.join(here, 'check-view-layout.mjs'), dir], { encoding: 'utf8' });
    const result = JSON.parse(layout.stdout);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.checked, 6);
  } finally {
    await browser.close();
    rmSync(root, { recursive: true, force: true });
  }
});
