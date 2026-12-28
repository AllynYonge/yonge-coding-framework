// 设计系统查看页：读取 build/index.json、DESIGN.md、单元 README 与单元文件夹里的预览，所有分区由数据生成。
// 用 serve.mjs 打开时，DESIGN.md 与单元 README 的每个章节面板可直接编辑，自动保存回文件。
// 双击 index.html（file://）也能看：浏览器不允许 fetch 本地文件，数据改从 build.mjs 生成的 offline-data.js 取，此时只读。
import { marked } from 'marked';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

const $ = (sel) => document.querySelector(sel);
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
};
const md = (text) => {
  const box = h('div', { class: 'v-md' });
  box.innerHTML = marked.parse(text);
  return box;
};
const OFFLINE = location.protocol === 'file:' ? window.__DS_OFFLINE__ : null;
// 相对于风格目录（web/ 的上一层）的路径，用来在离线快照里查文件
const styleRoot = new URL('../', location.href).href;
const relOf = (url) => decodeURIComponent(new URL(url, location.href).href.slice(styleRoot.length));
const offlineText = (rel) => {
  if (!(rel in OFFLINE.texts)) throw new Error(`offline-data.js 里没有 ${rel}：它是 build.mjs 之后新增的文件，重跑 build.mjs 后再打开`);
  return OFFLINE.texts[rel];
};
const getText = async (p) => {
  if (OFFLINE) return offlineText(relOf(p));
  const r = await fetch(p);
  if (!r.ok) throw new Error(`读取 ${p} 失败（${r.status}）`);
  return r.text();
};
const iconBase = new URL('_viewer/icons/', location.href).href;
const iconUrl = (name) => (OFFLINE ? `url("data:image/svg+xml,${encodeURIComponent(OFFLINE.icons[name])}")` : `url(${iconBase}${name}.svg)`);
const ic = (name) => h('i', { class: 'v-ic', style: `--ic:${iconUrl(name)}` });
const NAV_ICON = {
  overview: 'book-open', colors: 'palette', typography: 'type', spacing: 'move-horizontal', radius: 'square-round-corner',
  shadows: 'layers', size: 'maximize', layout: 'layout-grid', motion: 'timer', components: 'component',
  frameworks: 'panels-top-left', screens: 'monitor', assets: 'image', files: 'folder',
};

const fail = (e) => {
  $('#v-main').replaceChildren(h('div', { class: 'v-error' }, String(e.message || e)));
  document.body.dataset.route = 'error';
};

let index, design;
try {
  if (location.protocol === 'file:' && !OFFLINE) throw new Error('找不到 _viewer/offline-data.js：重跑 build.mjs 后再打开');
  [index, design] = await Promise.all([getText('../build/index.json').then(JSON.parse), getText('../DESIGN.md')]);
} catch (e) {
  fail(e);
  throw e;
}
// serve.mjs 提供写入接口时面板可编辑；用其他静态服务器打开时这个请求是 404，页面保持只读；file:// 下浏览器不允许写本地文件，也只读
const editable = !OFFLINE && (await fetch('../__edit')).ok;
$('.v-search .v-ic').style.setProperty('--ic', iconUrl('search'));

// ---------- 状态：模式、衍生方向、灰度，同步到地址栏查询参数 ----------
const directions = index.files.filter((f) => /^web\/directions\/[^/]+\.css$/.test(f)).map((f) => f.slice(15, -4));
const query = new URLSearchParams(location.search);
const state = { theme: query.get('theme') || index.defaultMode, direction: query.get('direction') || 'base', gray: query.has('gray') };
if (!index.modes.includes(state.theme)) fail(new Error(`?theme=${state.theme} 不在 modes（${index.modes.join('、')}）里`));
if (state.direction !== 'base' && !directions.includes(state.direction)) fail(new Error(`?direction=${state.direction} 没有对应的 web/directions/${state.direction}.css`));

// 方向覆盖文件用绝对地址注入：预览分散在各单元文件夹里，相对层级不同
const directionHref = (d) => new URL(`directions/${d}.css`, location.href).href;
function styleDoc(doc) {
  doc.documentElement.dataset.theme = state.theme;
  if (state.direction === 'base') delete doc.documentElement.dataset.direction;
  else doc.documentElement.dataset.direction = state.direction;
  doc.getElementById('v-direction')?.remove();
  if (state.direction !== 'base') {
    doc.head.append(Object.assign(doc.createElement('link'), { id: 'v-direction', rel: 'stylesheet', href: directionHref(state.direction) }));
  }
}
function applyState() {
  styleDoc(document);
  document.documentElement.classList.toggle('v-gray', state.gray);
  syncModeCells();
  for (const f of frames.keys()) if (f.isConnected && f.contentDocument?.head) styleDoc(f.contentDocument);
  const q = new URLSearchParams();
  if (state.theme !== index.defaultMode) q.set('theme', state.theme);
  if (state.direction !== 'base') q.set('direction', state.direction);
  if (state.gray) q.set('gray', '');
  history.replaceState(null, '', `${location.pathname}${q.size ? '?' + q.toString().replace(/=(&|$)/g, '$1') : ''}${location.hash}`);
}

// ---------- 单元预览框架 ----------
// 两种排版方式：
//   fluid   整页：宽度跟随容器（组件总览与详情、页面框架图）
//   scaled  按预览页 <meta name="viewport" content="width=N"> 声明的宽度排版，再整体缩放到容器宽度（屏幕）
// 框架高度取预览页内容高度；不依赖 iframe 的 load 事件（它要等字体等外部资源）。
const frames = new Map();
const releaseFrames = () => {
  for (const e of frames.values()) e.ro?.disconnect();
  frames.clear();
};

function frame(src, mode) {
  const f = h('iframe', { class: 'v-frame', title: src, tabindex: '-1', scrolling: 'no' });
  if (OFFLINE) f.srcdoc = offlineDoc(src);
  else f.src = src;
  const wrap = h('div', { class: `v-stage is-${mode}` }, f);
  const entry = { wrap, mode, width: null, ro: null };
  frames.set(f, entry);
  requestAnimationFrame(() => boot(f, entry));
  return wrap;
}
// file:// 下预览用 srcdoc 内嵌（父页才能读到它的内容来撰高、切主题）：
// 加 <base> 让相对路径继续指向预览自己所在的文件夹；普通外部脚本换成快照里的内联脚本；
// file:// 不允许加载外部模块脚本，web/ 下的 JS 模块用快照里打包好的版本，通过 import map 提供给预览里的 import 和 <script type="module" src>；
// 图标以 window.__DS_ICONS__ 传给 shared.js（它在 file:// 下不能 fetch 图标文件）
function offlineDoc(src) {
  const url = new URL(src, location.href);
  const doc = new DOMParser().parseFromString(offlineText(relOf(url)), 'text/html');
  doc.head.prepend(h('base', { href: new URL('.', url).href }));
  const moduleUrls = {};
  for (const [rel, text] of Object.entries(OFFLINE.modules)) {
    const abs = new URL(rel, styleRoot).href;
    moduleUrls[abs] = `data:text/javascript;charset=utf-8,${encodeURIComponent(`const __ds_module_url = ${JSON.stringify(abs)};\n${text}`)}`;
  }
  if (Object.keys(moduleUrls).length) {
    const importMap = doc.createElement('script');
    importMap.type = 'importmap';
    importMap.textContent = JSON.stringify({ imports: moduleUrls }).replaceAll('<', '\\u003c');
    doc.head.prepend(importMap);
  }
  for (const s of doc.querySelectorAll('script[src]')) {
    if (s.type === 'module') {
      const abs = new URL(s.getAttribute('src'), url).href;
      if (!(abs in moduleUrls)) throw new Error(`offline-data.js 里没有模块 ${relOf(abs)}：它是 build.mjs 之后新增的文件，重跑 build.mjs 后再打开`);
      s.removeAttribute('src');
      s.textContent = `import ${JSON.stringify(abs)};`;
      continue;
    }
    const text = offlineText(relOf(new URL(s.getAttribute('src'), url)));
    if (text.includes('</script')) throw new Error(`${s.getAttribute('src')} 里有 </script，无法内联到预览里`);
    s.removeAttribute('src');
    s.textContent = text;
  }
  const icons = Object.fromEntries(Object.entries(OFFLINE.texts).filter(([p]) => /^assets\/icons\/[^/]+\.svg$/.test(p)).map(([p, t]) => [p.split('/').pop().replace(/\.svg$/, ''), t]));
  const inject = doc.createElement('script');
  inject.textContent = `window.__DS_ICONS__ = ${JSON.stringify(icons).replaceAll('<', '\\u003c')};`;
  doc.head.prepend(inject);
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}
function boot(f, entry) {
  if (frames.get(f) !== entry) return;
  const d = f.contentDocument;
  const loaded = d && (OFFLINE ? d.location.href === 'about:srcdoc' : d.location.pathname === new URL(f.src).pathname);
  if (loaded && d.readyState !== 'loading' && d.body) setup(f, entry, d);
  else requestAnimationFrame(() => boot(f, entry));
}
function failFrame(f, entry, message) {
  entry.ro?.disconnect();
  frames.delete(f);
  entry.wrap.replaceChildren(h('div', { class: 'v-error' }, message));
  entry.wrap.style.height = 'auto';
  entry.wrap.classList.add('is-ready');
}
function setup(f, entry, d) {
  const name = f.title;
  styleDoc(d);
  if (entry.mode === 'scaled') {
    const width = /width=(\d+)/.exec(d.querySelector('meta[name="viewport"]')?.content ?? '')?.[1];
    if (!width) return failFrame(f, entry, `${name} 缺少 <meta name="viewport" content="width=数字">`);
    entry.width = Number(width);
  }
  entry.ro = new ResizeObserver(() => layout(f, entry, d));
  entry.ro.observe(d.body);
  entry.ro.observe(entry.wrap);
  layout(f, entry, d);
  entry.wrap.classList.add('is-ready');
}
function layout(f, entry, d) {
  const { wrap, width } = entry;
  const avail = wrap.clientWidth;
  f.style.width = `${width ?? avail}px`;
  const natural = Math.ceil(d.body.scrollHeight);
  f.style.height = `${natural}px`;
  const scale = width ? avail / width : 1;
  f.style.transform = scale === 1 ? '' : `scale(${scale})`;
  f.style.left = width && width < avail ? `${(avail - width) / 2}px` : '0';
  wrap.style.height = `${Math.ceil(natural * scale)}px`;
}
const previewMode = (kind) => (kind === 'screens' ? 'scaled' : 'fluid');

// ---------- 分区：tokens 分区由 semantic 分组决定，没有的分组不出现；全部 tokens 分区排在同一个页面里 ----------
const TOKEN_SECTIONS = [
  ['colors', 'Colors', ['color']],
  ['typography', 'Typography', ['font', 'font-size', 'font-weight', 'line-height']],
  ['spacing', 'Spacing', ['space', 'border-width']],
  ['radius', 'Radius', ['radius']],
  ['shadows', 'Shadows', ['shadow']],
  ['size', 'Size', ['size']],
  ['layout', 'Layout', ['layout']],
  ['motion', 'Motion', ['motion']],
];
const groups = index.tokens.semantic;
const known = new Set(TOKEN_SECTIONS.flatMap(([, , gs]) => gs));
const tokenSections = [
  ...TOKEN_SECTIONS.map(([id, title, gs]) => ({ id, title, groups: gs.filter((g) => groups[g]) })),
  ...Object.keys(groups).filter((g) => !known.has(g)).map((g) => ({ id: g, title: g, groups: [g] })),
].filter((s) => s.groups.length);

const { components, frameworks } = index.units;
const screens = frameworks.flatMap((f) => f.screens.map((s) => ({ ...s, framework: f })));
const assets = index.files.filter((f) => f.startsWith('assets/'));
const SECTIONS = [
  { id: 'overview', title: 'Overview', render: overview },
  ...tokenSections.map((s) => ({ ...s, tokens: true, render: tokensPage })),
  { id: 'components', title: 'Components', wide: true, render: componentGrid, items: components, detail: (u) => unitDetail('components', u) },
  { id: 'frameworks', title: 'Frameworks', wide: true, render: () => listPage('frameworks', frameworks), items: frameworks, detail: (u) => unitDetail('frameworks', u) },
  { id: 'screens', title: 'Screens', wide: true, render: () => listPage('screens', screens), items: screens, detail: screenDetail },
  ...(assets.length ? [{ id: 'assets', title: 'Assets', render: assetsPage }] : []),
  { id: 'files', title: 'Files', render: filesPage, detail: fileDetail },
];

function buildNav() {
  const nav = $('#v-nav');
  for (const s of SECTIONS) {
    if (s.id === tokenSections[0]?.id) nav.append(h('div', { class: 'v-nav-head' }, 'Tokens'));
    if (s.id === 'components') nav.append(h('div', { class: 'v-nav-head' }, '单元'));
    const link = h('a', { class: 'v-nav-link', href: `#/${s.id}`, 'data-route': s.id }, ic(NAV_ICON[s.id] ?? 'hash'), s.title);
    if (!s.items?.length) {
      nav.append(link);
      continue;
    }
    nav.append(h('div', { class: 'v-nav-group', 'data-section': s.id }, link,
      h('div', { class: 'v-nav-sub' }, s.items.map((u) => h('a', { href: `#/${s.id}/${u.en}`, 'data-route': `${s.id}/${u.en}` }, u.name || u.en)))));
  }
}
function searchNav(text) {
  const q = text.trim().toLowerCase();
  const nav = $('#v-nav');
  nav.classList.toggle('is-searching', q !== '');
  for (const a of nav.querySelectorAll(':scope > .v-nav-link')) a.hidden = q !== '';
  for (const g of nav.querySelectorAll('.v-nav-group')) {
    let any = false;
    for (const a of g.querySelectorAll('.v-nav-sub a')) {
      const hit = q === '' || `${a.textContent} ${a.dataset.route}`.toLowerCase().includes(q);
      a.hidden = !hit;
      any ||= hit;
    }
    g.hidden = q !== '' && !any;
  }
}

// document.body.dataset.route 在渲染完成后等于当前路由，出错时为 error，供 web-qa.mjs 判断
async function route() {
  const [first, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const id = first || 'overview';
  const sub = rest.join('/');
  const s = SECTIONS.find((x) => x.id === id);
  const main = $('#v-main');
  document.body.dataset.route = 'loading';
  releaseFrames();
  try {
    if (!s) throw new Error(`没有分区「${id}」`);
    // tokens 分区共用一个页面：已经在这个页面上时只滚动，不重新渲染
    if (s.tokens && !sub) {
      if (!main.querySelector('.v-tokens')) {
        show(s, s.render());
        syncModeCells();
      }
      document.getElementById(`v-tsec-${id}`).scrollIntoView({ block: 'start' });
      markNav(id);
      document.body.dataset.route = id;
      return;
    }
    let view;
    if (!sub) view = await s.render();
    else if (s.items) {
      const u = s.items.find((x) => x.en === sub);
      if (!u) throw new Error(`${s.title} 里没有「${sub}」`);
      view = await s.detail(u);
    } else if (s.detail) view = await s.detail(sub);
    else throw new Error(`${s.title} 没有子页面`);
    show(s, view);
    markNav(sub ? `${id}/${sub}` : id);
    main.scrollTop = 0;
    document.body.dataset.route = sub ? `${id}/${sub}` : id;
  } catch (e) {
    fail(e);
  }
}
function show(s, view) {
  $('#v-main').replaceChildren(h('div', { class: `v-page${s.wide ? ' is-wide' : ''}` }, view));
}
function markNav(r) {
  for (const a of document.querySelectorAll('#v-nav a')) {
    if (a.dataset.route === r) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const id = r.split('/')[0];
  for (const g of document.querySelectorAll('.v-nav-group')) g.classList.toggle('is-open', g.dataset.section === id);
}
// 滚动 tokens 页面时，导航与地址跟随当前分区；滚到底时最后几个分区到不了顶部，保留已选中且仍可见的那个
function spyTokens() {
  const main = $('#v-main');
  const secs = [...main.querySelectorAll('.v-tsec')];
  if (!secs.length || document.body.dataset.route === 'loading') return;
  const top = main.getBoundingClientRect().top;
  const offset = (x) => x.getBoundingClientRect().top - top;
  let cur = secs.filter((x) => offset(x) <= 120).at(-1) ?? secs[0];
  if (main.scrollTop + main.clientHeight >= main.scrollHeight - 2) {
    const visible = secs.filter((x) => offset(x) < main.clientHeight);
    cur = visible.find((x) => x.dataset.section === document.body.dataset.route) ?? visible.at(-1);
  }
  const id = cur.dataset.section;
  if (id === document.body.dataset.route) return;
  markNav(id);
  document.body.dataset.route = id;
  history.replaceState(null, '', `${location.pathname}${location.search}#/${id}`);
}
const head = (title, lede, ...extras) => h('header', { class: 'v-head' },
  h('h1', {}, title), lede ? h('p', {}, lede) : null, extras.map((x) => h('p', {}, x)));
// 页面封面：和 Overview 的封面同款面板，只放标题与说明
const cover = (title, lede, ...extras) => h('section', { class: 'v-cover is-solo' },
  h('div', {}, h('h1', {}, title), lede ? h('p', {}, lede) : null, extras.filter(Boolean).map((x) => h('p', {}, x))));
// 按二级标题切成多块，每块一个面板；第一个二级标题之前的内容自成一块。src 是内容所在的文件（相对风格目录），给出且页面可编辑时面板可以直接修改
const sheets = (tokens, src) => {
  const parts = [];
  for (const t of tokens) {
    if (t.type === 'heading' && t.depth === 2) parts.push([]);
    else if (!parts.length) parts.push([]);
    parts.at(-1).push(t.raw);
  }
  return parts.filter((p) => p.join('').trim()).map((p) => {
    const raw = p.join('');
    const box = md(raw);
    if (src && editable) editSheet(box, src, raw);
    return h('section', { class: 'v-sheet' }, box);
  });
};

// ---------- 网页内编辑 ----------
// 面板内容改动后，把这一块转回 Markdown，连同原文一起发给 serve.mjs；服务端只替换这一段，其余章节原样保留
const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '*' });
td.use(gfm);
// 列表项用 "- " / "1. " 前缀、嵌套缩进与前缀等宽，和文档现有写法一致
td.addRule('listItem', {
  filter: 'li',
  replacement(content, node) {
    const parent = node.parentNode;
    const prefix = parent.nodeName === 'OL' ? `${(Number(parent.getAttribute('start')) || 1) + [...parent.children].indexOf(node)}. ` : '- ';
    const body = content.replace(/^\n+/, '').replace(/\n+$/, '\n').replace(/\n(?=[^\n])/g, `\n${' '.repeat(prefix.length)}`);
    return prefix + body + (node.nextSibling && !/\n$/.test(body) ? '\n' : '');
  },
});
document.execCommand('defaultParagraphSeparator', false, 'p');

const pending = new Set(); // 有未保存、保存中或保存失败内容的面板
let saveChain = Promise.resolve();
const SAVE_DELAY = 1000;

function refreshSync() {
  const btn = $('#v-sync');
  const all = [...pending];
  const failed = all.find((s) => s.error);
  const state = failed ? 'error' : all.some((s) => s.saving) ? 'saving' : all.length ? 'dirty' : 'synced';
  btn.hidden = false;
  btn.dataset.state = state;
  btn.title = failed?.error ?? '';
  btn.textContent = { error: '保存失败，点击重试', saving: '保存中…', dirty: '未保存', synced: '已同步' }[state];
}
const enqueue = (sheet) => {
  clearTimeout(sheet.timer);
  saveChain = saveChain.then(() => save(sheet));
};
// 面板的块列表：每个块是一个渲染出来的顶层元素（html）和它在文件里的原文（raw，包含后面的空白）。
// 元素数量和 Markdown 块数量对不上时返回 null，保存时整块面板重新转换
function blocksOf(raw, box) {
  const blocks = [];
  let lead = '';
  for (const t of marked.lexer(raw)) {
    if (t.type !== 'space') blocks.push({ raw: lead + t.raw }), (lead = '');
    else if (blocks.length) blocks.at(-1).raw += t.raw;
    else lead += t.raw;
  }
  if (blocks.length !== box.children.length) return null;
  blocks.forEach((b, i) => { b.html = box.children[i].outerHTML; });
  return blocks;
}
const ws = (s) => s.match(/\s*$/)[0];
// 只把改动过的块转回 Markdown：与原内容相同的开头和结尾块原样保留，文件里未动的行一个字节都不变
function patchedText(sheet) {
  const cur = [...sheet.box.children];
  const orig = sheet.blocks ?? [{ raw: sheet.old, html: null }];
  let a = 0;
  while (a < orig.length && a < cur.length && orig[a].html === cur[a].outerHTML) a++;
  let z = 0;
  while (z < orig.length - a && z < cur.length - a && orig.at(-1 - z).html === cur.at(-1 - z).outerHTML) z++;
  const head = orig.slice(0, a).map((b) => b.raw).join('');
  const tail = orig.slice(orig.length - z).map((b) => b.raw).join('');
  const mid = orig.slice(a, orig.length - z);
  const wrap = h('div', {}, cur.slice(a, cur.length - z).map((e) => e.cloneNode(true)));
  const body = td.turndown(wrap).replaceAll('\u00a0', ' ').trim();
  if (!body) return tail ? head + tail : head.trimEnd() + ws(sheet.old);
  if (mid.length) return head + body + ws(mid.at(-1).raw) + tail;
  // 纯插入：与前后块之间留一个空行
  const gap = !head ? '' : head.endsWith('\n\n') ? '' : head.endsWith('\n') ? '\n' : '\n\n';
  return head + gap + body + (tail ? '\n\n' : ws(sheet.old)) + tail;
}

async function save(sheet) {
  if (!sheet.dirty && !sheet.error) return;
  sheet.dirty = false;
  sheet.error = null;
  sheet.saving = true;
  refreshSync();
  const text = patchedText(sheet);
  try {
    if (text !== sheet.old) {
      const r = await fetch('../__edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: sheet.src, old: sheet.old, text }) });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      // 概览页每次从内存里的 design 重新渲染，要跟文件保持一致
      if (sheet.src === 'DESIGN.md') design = design.replace(sheet.old, () => text);
      sheet.old = text;
      sheet.blocks = blocksOf(text, sheet.box);
    }
  } catch (e) {
    sheet.error = e.message;
    sheet.dirty = true;
  }
  sheet.saving = false;
  if (!sheet.dirty) pending.delete(sheet);
  refreshSync();
}
// 选中文字后 Ctrl/⌘ + E：包成行内代码；光标在代码里则取消。用 execCommand 保留撤销历史
function toggleCode() {
  const sel = getSelection();
  if (!sel.rangeCount) return;
  const code = (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement).closest('code');
  if (code) {
    sel.getRangeAt(0).selectNode(code);
    document.execCommand('insertText', false, code.textContent);
  } else if (!sel.isCollapsed) {
    document.execCommand('insertHTML', false, h('code', {}, sel.toString()).outerHTML);
  }
}
function editSheet(box, src, raw) {
  const sheet = { src, old: raw, box, blocks: blocksOf(raw, box), dirty: false, saving: false, error: null, timer: 0 };
  box.contentEditable = 'true';
  box.spellcheck = false;
  box.setAttribute('role', 'textbox');
  box.setAttribute('aria-multiline', 'true');
  box.setAttribute('aria-label', box.querySelector('h2')?.textContent ?? `${src} 开头`);
  box.addEventListener('input', () => {
    sheet.dirty = true;
    pending.add(sheet);
    clearTimeout(sheet.timer);
    sheet.timer = setTimeout(() => enqueue(sheet), SAVE_DELAY);
    refreshSync();
  });
  box.addEventListener('focusout', () => { if (sheet.dirty) enqueue(sheet); });
  // 粘贴只接受纯文本，避免带入外部网页的样式和标签
  box.addEventListener('paste', (e) => {
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });
  box.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'e') {
      e.preventDefault();
      toggleCode();
    }
  });
}

// ---------- Overview：封面 + DESIGN.md 全文，每个二级章节一块面板 ----------
// 一级标题和第一个二级标题之前的引用已经显示在封面里，正文不再重复
function overview() {
  const body = [];
  let lede = null;
  let seenSection = false;
  for (const t of marked.lexer(design)) {
    if (t.type === 'heading' && t.depth === 1) continue;
    if (t.type === 'heading' && t.depth === 2) seenSection = true;
    else if (!seenSection && !lede && t.type === 'blockquote') {
      lede = t.text.trim();
      continue;
    }
    body.push(t);
  }
  const colors = groups.color?.tokens ?? [];
  const radii = groups.radius?.tokens ?? [];
  const radius = radii.length ? `var(${radii[Math.floor(radii.length / 2)].cssVar})` : '0';
  const facts = `${components.length} 组件 · ${frameworks.length} 框架 · ${screens.length} 屏幕 · 版本 ${index.version}`;
  return h('div', {},
    h('section', { class: 'v-cover' },
      h('div', {}, h('h1', {}, index.name), lede ? h('p', {}, lede) : null, h('div', { class: 'v-facts' }, facts)),
      h('div', { class: 'v-palette', style: `--v-r:${radius}` }, colors.map((t) => h('i', { style: `background:var(${t.cssVar})`, title: t.cssVar })))),
    sheets(body, 'DESIGN.md'));
}

// ---------- tokens 页面：每个分区一块面板，每个分组一张「名称 | 值」表 ----------
// 有多种模式时颜色每种模式一列，色块显示这种模式下的真实颜色（见 syncModeCells）
function tokensPage() {
  return h('div', { class: 'v-tokens' }, tokenSections.map((s) => h('section', { class: 'v-tsec', id: `v-tsec-${s.id}`, 'data-section': s.id },
    h('h1', {}, s.title),
    s.groups.map((g) => tokenTable(s, g)),
    s.id === 'colors' ? palette() : null)));
}
function tokenTable(s, g) {
  const byMode = g === 'color' && index.modes.length > 1;
  const cols = byMode ? index.modes : ['值'];
  return h('div', { class: 'v-tgroup' },
    s.groups.length > 1 ? h('h2', {}, g) : null,
    h('p', {}, groups[g].description),
    h('table', { class: 'v-ttable' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '名称'), cols.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, groups[g].tokens.map((t) => h('tr', {},
        h('th', { scope: 'row' }, h('div', { class: 'v-tname' },
          h('code', {}, t.name),
          h('small', {}, `var(${t.cssVar})${t.tailwind ? ` · Tailwind ${t.tailwind}` : ''}`),
          h('span', {}, t.description))),
        byMode
          ? index.modes.map((m) => h('td', { 'data-mode': m }, h('div', { class: 'v-tvalue' }, h('i', { class: 'v-chip', style: `background:var(${t.cssVar})` }), h('code', {}, t.css[m]))))
          : h('td', {}, h('div', { class: 'v-tvalue' }, h('code', {}, valueText(t)), h('div', { class: 'v-sample' }, sample(g, t)))))))));
}
// 当前模式那一列跟随页面（衍生方向的覆盖也能生效），其余列在单元格上设 data-theme 切到各自的模式
function syncModeCells() {
  for (const td of document.querySelectorAll('td[data-mode]')) {
    if (td.dataset.mode === state.theme) delete td.dataset.theme;
    else td.dataset.theme = td.dataset.mode;
  }
}
const valueText = (t) => {
  const v = Object.entries(t.css);
  return new Set(v.map(([, x]) => x)).size > 1 ? v.map(([m, x]) => `${m} ${x}`).join(' / ') : v[0][1];
};
function sample(g, t) {
  const v = `var(${t.cssVar})`;
  switch (t.type) {
    case 'color': return h('div', { class: 'v-swatch', style: `background:${v}` });
    case 'shadow': return h('div', { class: 'v-box', style: `box-shadow:${v}` });
    case 'fontFamily': return h('span', { style: `font-family:${v};font-size:20px` }, 'Aa 设计风格 0123');
    case 'fontWeight': return h('span', { style: `font-weight:${v};font-size:20px` }, '字重 Aa 设计风格');
    case 'cubicBezier': return h('div', { class: 'v-track' }, h('i', { style: `transition-timing-function:${v}` }));
    case 'duration': return h('div', { class: 'v-track' }, h('i', { style: `transition-duration:${v}` }));
    case 'number': return g === 'line-height'
      ? h('p', { class: 'v-lh', style: `line-height:${v}` }, '行高样张：一段两行以上的文字用来观察行与行之间的距离，长度足够换行。')
      : h('span', {}, t.css[index.defaultMode]);
  }
  if (g === 'font-size') return h('span', { style: `font-size:${v}` }, '字号 Aa 设计风格');
  if (g === 'radius') return h('div', { class: 'v-box', style: `border-radius:${v}` });
  if (g === 'border-width') return h('div', { class: 'v-box', style: `border:${v} solid currentColor` });
  return h('div', { class: 'v-bar-sample', style: `width:min(${v}, 100%)` });
}
function palette() {
  const ramps = {};
  for (const t of index.tokens.primitive.filter((p) => p.type === 'color')) {
    const ramp = t.name.replace(/^primitive-color-/, '').replace(/-[^-]+$/, '');
    (ramps[ramp] ??= []).push(t);
  }
  if (!Object.keys(ramps).length) return null;
  return h('section', { class: 'v-group' }, h('h2', {}, '基础色板'), h('p', {}, 'primitive 色值，页面优先用上面的语义颜色。'),
    Object.entries(ramps).map(([ramp, ts]) => h('div', { class: 'v-ramp' }, h('code', {}, ramp),
      ts.map((t) => h('div', { class: 'v-ramp-cell', title: t.cssVar }, h('div', { class: 'v-swatch', style: `background:var(${t.cssVar})` }), h('small', {}, t.name.split('-').at(-1)))))));
}

// ---------- 单元 ----------
const CATEGORIES = ['表单与输入', '数据展示', '导航', '反馈', '浮层', '其他'];
const noPreview = (kind, u) => h('div', { class: 'v-empty' }, `还没有 ${kind === 'screens' ? `frameworks/${u.framework.en}/screens/${u.en}.html` : `${kind}/${u.en}/preview.html`}`);

// 总览里的一行：整行是进入详情页的链接，左侧是序号、名称、用途，右侧是和详情页相同的完整预览
const unitRow = (kind, u, list) => h('a', { class: 'v-row', href: `#/${kind}/${u.en}` },
  h('div', { class: 'v-row-info' },
    h('span', { class: 'v-row-idx' }, String(list.indexOf(u) + 1).padStart(2, '0')),
    h('h2', {}, u.name || u.en),
    u.name ? h('code', {}, u.en) : null,
    u.summary ? h('p', {}, u.summary) : null,
    u.framework ? h('p', {}, `框架：${u.framework.name}`) : null,
    h('span', { class: 'v-row-go' }, '查看详情 →')),
  h('div', { class: 'v-surface' }, u.preview ? frame(`../${u.preview}`, previewMode(kind)) : noPreview(kind, u)));

function componentGrid() {
  const cats = [...CATEGORIES, ...new Set(components.map((c) => c.category).filter((c) => !CATEGORIES.includes(c)))];
  return h('div', {}, head('Components'),
    cats.map((cat) => {
      const list = components.filter((c) => c.category === cat);
      if (!list.length) return null;
      return h('section', { class: 'v-group' },
        h('div', { class: 'v-cat' }, h('h2', {}, cat), h('span', {}, `${list.length} 个组件`)),
        list.map((u) => unitRow('components', u, components)));
    }));
}

function listPage(kind, list) {
  const title = { frameworks: 'Frameworks', screens: 'Screens' }[kind];
  return h('div', {}, cover(title), list.map((u) => unitRow(kind, u, list)));
}

async function unitDetail(kind, u) {
  // README 开头的一级标题和第一段（即 summary）已显示在封面，正文里去掉
  const readme = (await getText(`../${u.readme}`)).replace(/^#\s[^\n]*\n+[^\n]*(\n[^\n]+)*\n*/, '');
  return h('div', {},
    cover([u.name, h('code', {}, u.en)], u.summary,
      kind === 'frameworks' ? ['屏幕：', u.screens.map((s, i) => [i ? '、' : '', h('a', { href: `#/screens/${s.en}` }, s.en)])] : null),
    h('section', { class: 'v-sheet is-bare' },
      h('div', { class: 'v-surface' }, u.preview ? frame(`../${u.preview}`, previewMode(kind)) : noPreview(kind, u))),
    sheets(marked.lexer(readme), u.readme));
}

function screenDetail(s) {
  return h('div', {},
    cover(s.en, null, ['框架：', h('a', { href: `#/frameworks/${s.framework.en}` }, s.framework.name)]),
    h('section', { class: 'v-sheet is-bare' },
      h('div', { class: 'v-surface' }, s.preview ? frame(`../${s.preview}`, previewMode('screens')) : noPreview('screens', s))));
}

// ---------- Assets / Files ----------
async function assetsPage() {
  const byGroup = {};
  for (const f of assets) (byGroup[f.split('/')[1]] ??= []).push(f);
  const parts = [];
  for (const [g, fs] of Object.entries(byGroup)) {
    const readme = fs.find((f) => f.endsWith('/README.md'));
    parts.push(h('section', { class: 'v-sheet' }, h('h2', {}, g),
      readme ? md(await getText(`../${readme}`)) : null,
      h('div', { class: 'v-assets' }, fs.filter((f) => /\.(svg|png|jpe?g|webp|gif)$/i.test(f)).map((f) =>
        h('figure', {}, h('img', { src: `../${f}`, alt: f.split('/').at(-1) }), h('figcaption', {}, f.split('/').at(-1)))))));
  }
  return h('div', {}, cover('Assets'), parts);
}

function filesPage() {
  return h('div', {}, cover('Files'),
    h('section', { class: 'v-sheet' },
      h('ul', { class: 'v-files' }, index.files.map((f) => h('li', {},
        /\.(md|json|css|js|mjs)$/.test(f) ? h('a', { href: `#/files/${f}` }, f) : h('a', { href: `../${f}`, target: '_blank' }, f))))));
}

async function fileDetail(p) {
  if (!index.files.includes(p)) throw new Error(`文件清单里没有 ${p}`);
  const text = await getText(`../${p}`);
  return h('div', {}, cover(p),
    p.endsWith('.md') ? sheets(marked.lexer(text)) : h('section', { class: 'v-sheet' }, h('pre', { class: 'v-code' }, text)));
}

// ---------- 启动 ----------
function segment(box, key, options) {
  const sync = () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.value === state[key])); };
  box.append(...options.map((o) => h('button', { type: 'button', 'data-value': o, 'aria-pressed': 'false' }, o)));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state[key] = b.dataset.value;
    sync();
    applyState();
  });
  sync();
  box.hidden = false;
}
if (document.body.dataset.route !== 'error') {
  document.title = `${index.name} · 设计系统`;
  $('#v-title').textContent = index.name;
  $('#v-slug').textContent = index.slug;
  if (index.modes.length > 1) segment($('#v-theme-ctl'), 'theme', index.modes);
  if (directions.length) segment($('#v-dir-ctl'), 'direction', ['base', ...directions]);
  const gray = $('#v-gray');
  gray.setAttribute('aria-pressed', String(state.gray));
  gray.addEventListener('click', () => {
    state.gray = !state.gray;
    gray.setAttribute('aria-pressed', String(state.gray));
    applyState();
  });
  $('#v-search').addEventListener('input', (e) => searchNav(e.target.value));
  $('#v-main').addEventListener('scroll', spyTokens, { passive: true });
  $('#v-sync').addEventListener('click', (e) => {
    if (e.currentTarget.dataset.state === 'error') for (const s of pending) if (s.error) enqueue(s);
  });
  addEventListener('beforeunload', (e) => { if (pending.size) e.preventDefault(); });
  buildNav();
  applyState();
  addEventListener('hashchange', route);
  route();
}
