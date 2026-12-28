import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const layout = path.join(here, 'check-view-layout.mjs');

// 最小可见原型：查看器脚本与样式由本用例自带，只覆盖布局测量需要的部分
const PROTO = (scenes) => `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>t</title>
<style>
  html, body { margin: 0; }
  .scene { display: none; }
  .scene.is-active { display: block; }
  .scene > :not(.vw-marker) { width: var(--vw-w, 1920px); zoom: var(--vw-zoom, 1); }
  .vw-screen { width: var(--vw-w, 1920px); min-height: var(--vw-min-h, 1080px); background: #111; color: #eee; }
  .row { display: flex; }
</style></head>
<body>
<header class="vw-top"><div class="vw-viewports"><button title="按 1920×1080 查看">1920</button><button title="按 1440×900 查看">1440</button><button title="按 1280×800 查看">1280</button></div></header>
<main id="scenes">${scenes}</main>
<script>
  const VIEWPORTS = [[1920, 1080], [1440, 900], [1280, 800]];
  let vp = VIEWPORTS[0];
  const root = document.documentElement;
  const scenes = [...document.querySelectorAll('[data-scene]')];
  const nav = document.createElement('nav');
  for (const el of scenes) {
    const b = document.createElement('button');
    b.dataset.sceneBtn = el.dataset.scene;
    b.textContent = el.dataset.scene;
    b.onclick = () => show(el.dataset.scene);
    nav.append(b);
  }
  document.body.prepend(nav);
  const fit = () => {
    root.style.setProperty('--vw-w', vp[0] + 'px');
    root.style.setProperty('--vw-min-h', vp[1] + 'px');
    root.style.setProperty('--vw-zoom', String(Math.min(1, (window.innerWidth - 60) / vp[0])));
  };
  [...document.querySelectorAll('.vw-viewports button')].forEach((b, i) => {
    b.onclick = () => { vp = VIEWPORTS[i]; fit(); };
  });
  function show(id) {
    for (const el of scenes) el.classList.toggle('is-active', el.dataset.scene === id);
    for (const b of nav.querySelectorAll('[data-scene-btn]')) b.setAttribute('aria-current', String(b.dataset.sceneBtn === id));
  }
  fit();
  window.addEventListener('resize', fit);
  show(scenes[0].dataset.scene);
</script>
</body></html>
`;

const ok = `<section class="scene" data-scene="PAGE-001@ready"><div class="vw-screen"><div class="row"><div style="width:200px">a</div><div style="width:200px">b</div></div></div></section>`;

function project(scenes) {
  const dir = mkdtempSync(path.join(tmpdir(), 'view-layout-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'prototype.html'), PROTO(scenes));
  return dir;
}

const run = (args) => {
  const r = spawnSync(process.execPath, [layout, ...args], { encoding: 'utf8', timeout: 120000 });
  return { code: r.status, json: r.stdout ? JSON.parse(r.stdout) : null, err: r.stderr };
};

const browserUsable = () => {
  const dir = project(ok);
  const r = run(['--proto', path.join(dir, 'prototype.html'), '--viewports', '1920']);
  rmSync(dir, { recursive: true, force: true });
  return r.json?.errors?.every((e) => e.code !== 'BROWSER_MISSING') ?? false;
};

test('无参数：提示用法', () => {
  const r = run([]);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.errors[0].code, 'ARG_MISSING');
});

test('文件不存在：FILE_MISSING', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'view-layout-'));
  const r = run([dir]);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.errors[0].code, 'FILE_MISSING');
  rmSync(dir, { recursive: true, force: true });
});

test('布局成立的画面：ok 为 true，逐视口报告 clean', { skip: !browserUsable() && '没有可用的 Chromium 内核' }, () => {
  const dir = project(ok);
  const r = run(['--proto', path.join(dir, 'prototype.html'), '--viewports', '1920,1280']);
  assert.equal(r.json.ok, true, JSON.stringify(r.json.errors));
  assert.equal(r.json.checked, 2);
  assert.equal(r.json.clean, 2);
  assert.equal(r.json.zoom, 1, '测量前必须把缩放拉回 1');
  assert.deepEqual(r.json.scenes.map((s) => s.viewport).sort(), [1280, 1920]);
  rmSync(dir, { recursive: true, force: true });
});

test('横向溢出：LAYOUT_OVERFLOW', { skip: !browserUsable() && '没有可用的 Chromium 内核' }, () => {
  const dir = project(`<section class="scene" data-scene="PAGE-001@wide"><div class="vw-screen"><div style="width:2600px;height:8px"></div></div></section>`);
  const r = run(['--proto', path.join(dir, 'prototype.html'), '--viewports', '1920']);
  assert.equal(r.json.ok, false);
  const e = r.json.errors.find((x) => x.code === 'LAYOUT_OVERFLOW');
  assert.ok(e, JSON.stringify(r.json.errors));
  assert.match(e.where, /PAGE-001@wide @1920/);
  rmSync(dir, { recursive: true, force: true });
});

test('同级元素重叠：LAYOUT_OVERLAP', { skip: !browserUsable() && '没有可用的 Chromium 内核' }, () => {
  const dir = project(`<section class="scene" data-scene="PAGE-001@overlap"><div class="vw-screen"><div class="row"><div style="width:300px">a</div><div style="width:300px;margin-left:-200px">b</div></div></div></section>`);
  const r = run(['--proto', path.join(dir, 'prototype.html'), '--viewports', '1920']);
  const e = r.json.errors.find((x) => x.code === 'LAYOUT_OVERLAP');
  assert.ok(e, JSON.stringify(r.json.errors));
  assert.match(e.message, /重叠/);
  rmSync(dir, { recursive: true, force: true });
});

test('--scene 只测指定画面，未知画面报 LAYOUT_SCENE_UNKNOWN', { skip: !browserUsable() && '没有可用的 Chromium 内核' }, () => {
  const dir = project(ok + `<section class="scene" data-scene="PAGE-001@empty"><div class="vw-screen"><div>空</div></div></section>`);
  const only = run(['--proto', path.join(dir, 'prototype.html'), '--scene', 'PAGE-001@empty', '--viewports', '1920']);
  assert.equal(only.json.checked, 1);
  assert.deepEqual(only.json.scenes.map((s) => s.scene), ['PAGE-001@empty']);
  const unknown = run(['--proto', path.join(dir, 'prototype.html'), '--scene', 'PAGE-999@x', '--viewports', '1920']);
  assert.ok(unknown.json.errors.some((e) => e.code === 'LAYOUT_SCENE_UNKNOWN'), JSON.stringify(unknown.json.errors));
  rmSync(dir, { recursive: true, force: true });
});

test('图标已创建空 shadowRoot 但未渲染 svg 时报 LAYOUT_ICON_MISSING', { skip: !browserUsable() && '没有可用的 Chromium 内核' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'view-layout-'));
  const html = PROTO(`<section class="scene" data-scene="PAGE-001@icons"><div class="vw-screen"><iconify-icon icon="lucide:ok"></iconify-icon><iconify-icon icon="lucide:bad"></iconify-icon></div></section>`)
    .replace('<script>', `<script>
  customElements.define('iconify-icon', class extends HTMLElement {
    connectedCallback() {
      const r = this.attachShadow({ mode: 'open' });
      if (this.getAttribute('icon') === 'lucide:ok') r.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16"></svg>';
    }
  });\n`);
  writeFileSync(path.join(dir, 'prototype.html'), html);
  try {
    const r = run(['--proto', path.join(dir, 'prototype.html'), '--viewports', '1920']);
    assert.equal(r.json.ok, false);
    const iconErrors = r.json.errors.filter((e) => e.code === 'LAYOUT_ICON_MISSING');
    assert.equal(iconErrors.length, 1, JSON.stringify(r.json.errors));
    assert.match(iconErrors[0].message, /lucide:bad/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
