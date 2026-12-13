// 共享行为：图标注入、可操作的演示控件、工程编辑器（[data-mount]）、工程列表（[data-shelf]）、删除确认弹窗
const base = new URL('../', import.meta.url);
// 查看页在 file:// 下打开时不能 fetch 图标文件，由它把 {图标名: SVG 文本} 放在 window.__DS_ICONS__ 里
const iconSources = window.__DS_ICONS__ ?? Object.fromEntries(await Promise.all(
  (await (await fetch(new URL('build/index.json', base))).json()).files.filter((f) => /^assets\/icons\/[^/]+\.svg$/.test(f))
    .map(async (f) => [f.split('/').pop().replace(/\.svg$/, ''), await (await fetch(new URL(f, base))).text()])));
const ICON = {};
for (const [name, text] of Object.entries(iconSources)) {
  const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  const attrs = [...svg.attributes].filter((a) => a.name !== 'xmlns').map((a) => `${a.name}="${a.value}"`).join(' ');
  ICON[name] = `${attrs} aria-hidden="true">${svg.innerHTML}</svg>`;
}
const icon = (n, cls = '') => `<svg class="icon ${cls}" ${ICON[n]}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = (n, w = 2) => String(n).padStart(w, '0');
const tc = (ms) => { const s = Math.round(ms / 1000); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
const short = (ms) => { const t = Math.round(ms / 100); return `${pad(Math.floor(t / 600))}:${pad(Math.floor(t / 10) % 60)}.${t % 10}`; };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const STATUS = { DRAFT: '草稿', RENDERING: '渲染中', EXPORTED: '已导出', RENDER_FAILED: '渲染失败' };
const MOVIES = '/Users/linzhou/Movies/夜跑素材';
const statusIcon = (st) => (st === 'RENDERING' ? icon('dot') : st === 'EXPORTED' ? icon('ok') : st === 'RENDER_FAILED' ? icon('bad') : icon('film'));

// ---------- 静态样张里的图标占位 ----------
document.querySelectorAll('i[data-icon]').forEach((el) => { el.outerHTML = icon(el.dataset.icon, el.dataset.flip === undefined ? '' : 'flip'); });

// ---------- 删除确认弹窗：全页共用一个，打开后焦点在「取消」，Esc 或取消后焦点回到触发按钮 ----------
const dialog = document.createElement('dialog');
dialog.className = 'confirm';
dialog.id = 'confirmDelete';
dialog.setAttribute('aria-labelledby', 'confirmTitle');
dialog.innerHTML = `<div class="body"><h2 id="confirmTitle"></h2><p id="confirmText"></p></div>
  <div class="foot"><button class="btn btn-secondary" type="button" id="confirmCancel">取消</button><button class="btn btn-danger" type="button" id="confirmOk"></button></div>`;
document.body.append(dialog);
let pending = null;
const openConfirm = ({ title, text, ok, onOk, onCancel }) => {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmText').textContent = text;
  document.getElementById('confirmOk').textContent = ok;
  pending = { ok: onOk, cancel: onCancel };
  dialog.returnValue = '';
  dialog.showModal();
  document.getElementById('confirmCancel').focus();
};
document.getElementById('confirmOk').addEventListener('click', () => { const p = pending; pending = null; dialog.close('ok'); p?.ok(); });
const cancel = () => { const p = pending; pending = null; dialog.close('cancel'); p?.cancel(); };
document.getElementById('confirmCancel').addEventListener('click', cancel);
dialog.addEventListener('cancel', (e) => { e.preventDefault(); cancel(); });
document.querySelectorAll('[data-confirm-title]').forEach((btn) => btn.addEventListener('click', () => openConfirm({
  title: btn.dataset.confirmTitle, text: btn.dataset.confirmText, ok: btn.dataset.confirmOk,
  onOk: () => btn.focus(), onCancel: () => btn.focus()
})));

// ---------- 可操作的演示控件 ----------
document.querySelectorAll('.seg-ctl[role="radiogroup"]').forEach((g) => g.addEventListener('click', (e) => {
  const b = e.target.closest('[role="radio"]'); if (!b || b.disabled) return;
  g.querySelectorAll('[role="radio"]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
}));
document.querySelectorAll('.switch').forEach((s) => s.addEventListener('click', () => {
  const on = s.getAttribute('aria-checked') !== 'true';
  s.setAttribute('aria-checked', String(on));
  s.lastChild.textContent = on ? '开' : '关';
}));
document.querySelectorAll('.tabs').forEach((t) => t.addEventListener('click', (e) => {
  const b = e.target.closest('[role="tab"]'); if (!b || b.disabled) return;
  t.querySelectorAll('[role="tab"]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
}));
// 分页：容器写 data-pager，两端按钮在首页、末页时禁用，中间文字更新为「当前 / 总数」
document.querySelectorAll('[data-pager]').forEach((p) => {
  const [prev, next] = p.querySelectorAll('button');
  const label = p.querySelector('span');
  const total = +label.textContent.split('/')[1];
  let page = +label.textContent.split('/')[0];
  const sync = () => { label.textContent = `${page} / ${total}`; prev.disabled = page === 1; next.disabled = page === total; };
  prev.addEventListener('click', () => { page -= 1; sync(); });
  next.addEventListener('click', () => { page += 1; sync(); });
  sync();
});
// 选中组：容器写 data-select-group="<子项选择器>"，点击子项后只有它带 aria-current="true"
document.querySelectorAll('[data-select-group]').forEach((g) => g.addEventListener('click', (e) => {
  const b = e.target.closest(g.dataset.selectGroup); if (!b || b.disabled) return;
  g.querySelectorAll(g.dataset.selectGroup).forEach((x) => x.setAttribute('aria-current', String(x === b)));
}));

// ---------- 工程编辑器 ----------
const seed = () => ({
  name: '城市夜跑 Vlog · 第 3 期',
  status: 'DRAFT',
  slots: [
    { id: 's1', name: '开场 · 城市天际线', clips: [
      { id: 'c1', name: 'DJI_20260412_193522_0041.MP4', dir: `${MOVIES}/航拍`, dur: 8400, res: '3840×2160', ok: true },
      { id: 'c2', name: '城市延时_外滩_日落转夜景_最终调色版本_v3_导出给剪辑用.mov', dir: `${MOVIES}/延时/调色完成/2026-04-12 外滩机位 B`, dur: 12000, res: '3840×2160', ok: true } ] },
    { id: 's2', name: '出发', clips: [
      { id: 'c3', name: 'GX010231.MP4', dir: `${MOVIES}/运动相机`, dur: 6200, res: '2704×1520', ok: true },
      { id: 'c4', name: 'GX010232.MP4', dir: `${MOVIES}/运动相机`, dur: 4800, res: '2704×1520', ok: true },
      { id: 'c5', name: 'IMG_4471.MOV', dir: `${MOVIES}/手机`, dur: 3100, res: '1920×1080', ok: true } ] },
    { id: 's3', name: '河岸段', clips: [
      { id: 'c6', name: 'GX010235.MP4', dir: `${MOVIES}/运动相机`, dur: 9600, res: '2704×1520', ok: true },
      { id: 'c7', name: 'DJI_20260412_200410_0057.MP4', dir: `${MOVIES}/航拍`, dur: 11200, res: '3840×2160', ok: false },
      { id: 'c8', name: 'GX010236.MP4', dir: `${MOVIES}/运动相机`, dur: 5400, res: '2704×1520', ok: true },
      { id: 'c9', name: 'IMG_4480.MOV', dir: `${MOVIES}/手机`, dur: 4200, res: '1920×1080', ok: true } ] },
    { id: 's4', name: '坡道冲刺', clips: [
      { id: 'c10', name: 'GX010240.MP4', dir: `${MOVIES}/运动相机`, dur: 7300, res: '2704×1520', ok: true },
      { id: 'c11', name: 'GX010241.MP4', dir: `${MOVIES}/运动相机`, dur: 5900, res: '2704×1520', ok: true } ] },
    { id: 's5', name: '转场备用', clips: [] },
    { id: 's6', name: '结尾 · 配速回顾', clips: [
      { id: 'c12', name: '配速曲线_屏幕录制.mov', dir: `${MOVIES}/录屏`, dur: 9800, res: '1920×1080', ok: true },
      { id: 'c13', name: 'IMG_4492.MOV', dir: `${MOVIES}/手机`, dur: 6600, res: '1920×1080', ok: true } ] }
  ]
});

const slotState = (s) => {
  if (!s.clips.length) return 'EMPTY';
  const bad = s.clips.filter((c) => !c.ok).length;
  return bad === 0 ? 'FILLED' : bad === s.clips.length ? 'ALL_INVALID' : 'PARTIAL_INVALID';
};
const slotDur = (s) => s.clips.reduce((a, c) => a + c.dur, 0);
let uid = 100;

class Editor {
  constructor(root) {
    this.root = root;
    this.layout = root.dataset.layout;
    // 地址带 ?render=fail 时，导出会在中途失败，供 qa-interactions.mjs 检查失败后的恢复
    this.failNext = new URLSearchParams(location.search).get('render') === 'fail';
    this.reset();
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('keydown', (e) => this.onKey(e));
    root.addEventListener('change', (e) => this.onChange(e));
    root.addEventListener('dragstart', (e) => this.onDragStart(e));
    root.addEventListener('dragover', (e) => this.onDragOver(e));
    root.addEventListener('dragleave', (e) => e.target.closest?.('.slot-item')?.classList.remove('drop-before'));
    root.addEventListener('drop', (e) => this.onDrop(e));
  }
  reset() {
    clearInterval(this.timer);
    this.p = seed();
    this.sel = 's3';
    this.exp = { pct: 0, elapsed: 0, result: null, file: '' };
    this.undo = null;
    this.msg = { kind: '', text: '工程已打开 · 检测到 1 个失效片段，所在卡槽已标出' };
    this.render();
  }
  get locked() { return this.p.status === 'RENDERING'; }
  get slot() { return this.p.slots.find((s) => s.id === this.sel) || this.p.slots[0]; }
  checks() {
    const list = [];
    const empty = this.p.slots.filter((s) => slotState(s) === 'EMPTY');
    const bad = this.p.slots.filter((s) => ['PARTIAL_INVALID', 'ALL_INVALID'].includes(slotState(s)));
    if (!this.p.slots.length) list.push({ level: 'bad', text: '工程里还没有卡槽' });
    bad.forEach((s) => list.push({ level: 'bad', slot: s.id, text: `卡槽 ${this.p.slots.indexOf(s) + 1}「${s.name}」有 ${s.clips.filter((c) => !c.ok).length} 个片段失效` }));
    empty.forEach((s) => list.push({ level: 'warn', slot: s.id, text: `卡槽 ${this.p.slots.indexOf(s) + 1}「${s.name}」还没有片段` }));
    if (!list.length) list.push({ level: 'ok', text: `${this.p.slots.length} 个卡槽都已填好有效片段` });
    list.push({ level: 'ok', text: '保存位置可写入' });
    return list;
  }
  touch() { if (this.p.status === 'EXPORTED' || this.p.status === 'RENDER_FAILED') { this.p.status = 'DRAFT'; this.exp.result = null; } }
  say(kind, text) { this.msg = { kind, text }; }

  // ---------- 渲染 ----------
  render() {
    const focusKey = document.activeElement && this.root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const total = this.p.slots.reduce((a, s) => a + slotDur(s), 0);
    const clipCount = this.p.slots.reduce((a, s) => a + s.clips.length, 0);
    this.root.dataset.locked = String(this.locked);
    this.root.innerHTML = `
      ${this.topbar()}
      <div class="editor-body">
        ${this.sidebar(total)}
        ${this.workspace(total)}
        ${this.layout === 'reorder' ? '' : this.inspector()}
      </div>
      <footer class="statusbar">
        <div class="msg" role="status" aria-live="polite" data-kind="${this.msg.kind}">${this.msg.kind === 'ok' ? icon('ok') : this.msg.kind === 'bad' ? icon('bad') : ''}<span class="truncate">${esc(this.msg.text)}</span>${this.undo ? '<button class="link" type="button" data-key="undo" data-act="undo">撤销</button>' : ''}</div>
        <span class="facts">${this.p.slots.length} 卡槽 · ${clipCount} 片段 · ${tc(total)} · ${esc(this.res())} · ${esc(this.rate())}</span>
      </footer>`;
    if (focusKey) this.root.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
  }
  res() { return this.root.querySelector('[data-key="res"]')?.value || this._res || '1920×1080'; }
  rate() { return this._rate || '8000k'; }
  topbar() {
    const st = this.p.status;
    return `<header class="topbar">
      <button class="btn" type="button" data-key="back" data-act="back">${icon('back')}全部工程</button>
      <span class="sep" aria-hidden="true"></span>
      <span class="project-name truncate">${esc(this.p.name)}</span>
      <span class="status-tag" data-status="${st}">${statusIcon(st)}${STATUS[st]}</span>
      <span class="spacer"></span>
      <span class="hints"><span><kbd>Alt</kbd>+<kbd>↑↓</kbd> 移动卡槽</span><span><kbd>⌘</kbd><kbd>E</kbd> 导出</span></span>
    </header>`;
  }
  sidebar(total) {
    const L = this.locked;
    return `<nav class="pane" aria-label="卡槽">
      <div class="pane-head"><span class="caps">卡槽</span><span class="mono muted">${this.p.slots.length}</span></div>
      <div class="pane-body">
        <ol class="slot-list">${this.p.slots.map((s, i) => `<li class="slot-item" data-slot="${s.id}">
            <button class="slot-row" type="button" data-key="row-${s.id}" data-act="select" data-slot="${s.id}" aria-current="${s.id === this.sel}" ${L ? 'disabled' : ''} draggable="${!L}">${this.rowInner(s, i)}</button>
            <span class="slot-actions">
              <button class="icon-btn" type="button" data-key="up-${s.id}" data-act="move" data-dir="-1" data-slot="${s.id}" aria-label="上移卡槽「${esc(s.name)}」" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn" type="button" data-key="down-${s.id}" data-act="move" data-dir="1" data-slot="${s.id}" aria-label="下移卡槽「${esc(s.name)}」" ${i === this.p.slots.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button class="icon-btn" type="button" data-key="del-${s.id}" data-act="del-slot" data-slot="${s.id}" aria-label="删除卡槽「${esc(s.name)}」">${icon('trash')}</button>
            </span>
          </li>`).join('')}
        </ol>
        <div class="slot-sum"><span>总时长</span><span class="mono">${tc(total)}</span></div>
      </div>
      <div class="pane-foot"><button class="btn btn-secondary btn-block" type="button" data-key="add-slot" data-act="add-slot" ${L ? 'disabled' : ''}>${icon('plus')}添加卡槽</button></div>
    </nav>`;
  }
  rowInner(s, i) {
    const st = slotState(s), bad = s.clips.filter((c) => !c.ok).length;
    const meta = st === 'EMPTY' ? '<span>空 · 还没有片段</span>'
      : `<span>${s.clips.length} 个片段</span>${bad ? `<span class="bad">${icon('bad')}${st === 'ALL_INVALID' ? '全部失效' : `${bad} 个失效`}</span>` : ''}`;
    return `<span class="grip" aria-hidden="true">${icon('grip')}</span>
              <span class="idx">${pad(i + 1)}</span>
              <span class="text"><span class="name truncate" title="${esc(s.name)}">${esc(s.name)}</span><span class="meta">${meta}</span></span>
              <span class="dur">${short(slotDur(s))}</span>`;
  }
  ruler(total) {
    const secs = Math.max(total / 1000, 1);
    const step = [5, 10, 15, 30, 60].find((s) => secs / s <= 12) || 120;
    let ticks = '';
    for (let t = 0; t <= secs; t += step / 2) {
      const major = t % step === 0;
      ticks += `<span class="tick ${major ? 'major' : ''}" style="left:${(t / secs) * 100}%">${major ? `<span>${Math.floor(t / 60)}:${pad(t % 60)}</span>` : ''}</span>`;
    }
    const segs = this.p.slots.map((s, i) => {
      const st = slotState(s), d = slotDur(s);
      const label = st === 'EMPTY' ? '空' : st === 'FILLED' ? short(d) : `${short(d)} · 有失效`;
      return `<button class="seg" type="button" data-key="seg-${s.id}" data-act="select" data-slot="${s.id}" data-state="${st}" aria-current="${s.id === this.sel}" style="flex:${Math.max(d, 1)} 1 0" title="${esc(`${pad(i + 1)} ${s.name} · ${label}`)}" aria-label="${esc(`卡槽 ${i + 1} ${s.name}，${label}`)}" ${this.locked ? 'disabled' : ''}>
        <span class="seg-name truncate">${pad(i + 1)}${st === 'EMPTY' ? '' : ` ${esc(s.name)}`}</span><span class="seg-dur truncate">${label}</span></button>`;
    }).join('');
    return `<div class="ruler">
      <div class="ruler-head"><span class="caps">结构</span><span class="muted">按时长比例排列，空卡槽以虚框占位</span><span class="total" aria-label="总时长">${tc(total)}</span></div>
      <div class="ticks" aria-hidden="true">${ticks}</div>
      <div class="track">${segs}</div>
    </div>`;
  }
  workspace(total) {
    const s = this.slot, L = this.locked;
    if (!s) return `<section class="pane workspace">${this.ruler(total)}<div class="empty-state"><h4>工程里还没有卡槽</h4><p>先添加一个卡槽，再往里面放素材片段。</p><button class="btn btn-secondary" type="button" data-key="add-slot-2" data-act="add-slot">${icon('plus')}添加卡槽</button></div></section>`;
    const i = this.p.slots.indexOf(s), bad = s.clips.filter((c) => !c.ok).length;
    const rows = s.clips.map((c, j) => `<tr data-bad="${!c.ok}">
        <td class="num">${pad(j + 1)}</td>
        <td><span class="file">${icon(c.ok ? 'film' : 'bad')}<span class="fname truncate" title="${esc(c.name)}">${esc(c.name)}</span></span></td>
        <td class="muted truncate" title="${esc(c.dir)}">${esc(c.dir)}</td>
        <td class="res">${c.ok ? c.res : '—'}</td>
        <td class="dur">${short(c.dur)}</td>
        <td><div class="ops">${c.ok ? '' : `<span class="problem">文件已移动或删除</span><button class="link" type="button" data-key="relink-${c.id}" data-act="relink" data-clip="${c.id}" ${L ? 'disabled' : ''}>重新定位…</button>`}
          <span class="row-tools">
            <button class="icon-btn" type="button" data-key="cup-${c.id}" data-act="move-clip" data-dir="-1" data-clip="${c.id}" aria-label="上移片段 ${esc(c.name)}" ${j === 0 || L ? 'disabled' : ''}>${icon('up')}</button>
            <button class="icon-btn" type="button" data-key="cdown-${c.id}" data-act="move-clip" data-dir="1" data-clip="${c.id}" aria-label="下移片段 ${esc(c.name)}" ${j === s.clips.length - 1 || L ? 'disabled' : ''}>${icon('down')}</button>
            <button class="icon-btn" type="button" data-key="crm-${c.id}" data-act="rm-clip" data-clip="${c.id}" aria-label="移除片段 ${esc(c.name)}" ${L ? 'disabled' : ''}>${icon('trash')}</button>
          </span></div></td>
      </tr>`).join('');
    return `<section class="pane workspace" aria-label="卡槽内容">
      ${this.ruler(total)}
      <div class="pane-body">
        <div class="slot-head"><span class="idx">${pad(i + 1)}</span>
          <input class="name-input" data-key="slot-name" data-act="rename" aria-label="卡槽名称" value="${esc(s.name)}" maxlength="40" ${L ? 'disabled' : ''}>
          <button class="btn btn-secondary" type="button" data-key="add-clip" data-act="add-clip" ${L ? 'disabled' : ''}>${icon('plus')}添加片段</button>
        </div>
        <div class="slot-meta"><span>${s.clips.length} 个片段</span><span class="mono">${short(slotDur(s))}</span>${bad ? `<span class="problem-note">${bad} 个片段失效，修复或移除后才能导出</span>` : ''}</div>
        ${L ? `<div class="lock-banner">${icon('lock')}正在渲染，编辑已锁定；渲染结束后自动解锁</div>` : ''}
        ${s.clips.length ? `<div class="clipbar" aria-hidden="true">${s.clips.map((c) => `<span data-bad="${!c.ok}" style="flex:${c.dur} 1 0"></span>`).join('')}</div>
        <table class="clips"><colgroup><col style="width:56px"><col><col style="width:30%"><col style="width:112px"><col style="width:88px"><col style="width:300px"></colgroup>
          <thead><tr><th class="caps">#</th><th class="caps">文件</th><th class="caps">位置</th><th class="caps">分辨率</th><th class="caps" style="text-align:right">时长</th><th><span class="caps" style="display:block;text-align:right">操作</span></th></tr></thead>
          <tbody>${rows}</tbody></table>`
        : `<div class="empty-state"><h4>这个卡槽还没有片段</h4><p>添加一个或多个本地视频，片段按添加顺序播放，并使用素材的完整时长。工程只记录文件位置，不复制素材。</p><button class="btn btn-secondary" type="button" data-key="add-clip-2" data-act="add-clip" ${L ? 'disabled' : ''}>${icon('plus')}添加片段</button></div>`}
      </div>
    </section>`;
  }
  inspector() {
    const L = this.locked, checks = this.checks(), blocking = checks.filter((c) => c.level !== 'ok').length;
    const fname = `${this.p.name}_20260424-1942`;
    const resOpts = ['1920×1080', '1280×720', '3840×2160'].map((v) => `<option ${v === (this._res || '1920×1080') ? 'selected' : ''}>${v}</option>`).join('');
    const rateOpts = ['8000k', '12000k', '4000k'].map((v) => `<option ${v === (this._rate || '8000k') ? 'selected' : ''}>${v}</option>`).join('');
    let action;
    if (L) {
      const remain = Math.max(0, Math.round((this.exp.elapsed / Math.max(this.exp.pct, 1)) * (100 - this.exp.pct)));
      action = `<div class="progress" aria-busy="true"><div class="progress-top"><span class="caps">渲染中</span><span class="pct">${this.exp.pct}%</span></div>
        <div class="bar" role="progressbar" aria-label="导出进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${this.exp.pct}"><span style="width:${this.exp.pct}%"></span></div>
        <div class="progress-meta">已用 ${tc(this.exp.elapsed * 1000)} · 剩余约 ${tc(remain * 1000)}</div></div>`;
    } else if (this.exp.result === 'done') {
      action = `<div class="result" data-kind="done"><div class="title">${icon('ok')}已导出</div><p class="mono">${esc(this.exp.file)}</p>
        <div class="actions"><button class="btn btn-secondary" type="button" data-key="reveal" data-act="reveal">${icon('folder')}在访达中显示</button></div></div>
        <button class="btn btn-primary btn-block" type="button" data-key="export" data-act="export">${icon('export')}再次导出</button>`;
    } else if (this.exp.result === 'failed') {
      action = `<div class="result" data-kind="failed" role="alert"><div class="title">${icon('bad')}渲染失败</div>
        <p>素材「DJI_20260412_200410_0057.MP4」在渲染途中被移动，未生成成品文件。把素材放回原位置或重新定位后，再次导出即可。</p></div>
        <button class="btn btn-primary btn-block" type="button" data-key="export" data-act="export" ${blocking ? 'disabled' : ''}>${icon('export')}重新导出</button>`;
    } else {
      action = `<button class="btn btn-primary btn-block" type="button" data-key="export" data-act="export" ${blocking ? 'disabled aria-describedby="exportWhy"' : ''}>${icon('export')}导出 MP4</button>
        ${blocking ? `<p class="export-note" id="exportWhy">还有 ${blocking} 个问题，处理后才能导出</p>` : '<p class="export-note">每次导出都生成新文件，不覆盖之前的结果</p>'}`;
    }
    return `<aside class="pane inspector" aria-label="导出">
      <div class="pane-head"><span class="caps">导出</span></div>
      <div class="pane-body">
        <div class="group">
          <div class="field"><label for="fn-${this.layout}">文件名</label><input id="fn-${this.layout}" data-key="fname" value="${esc(fname)}" ${L ? 'disabled' : ''}></div>
          <div class="field-row">
            <div class="field"><label for="res-${this.layout}">分辨率</label><select id="res-${this.layout}" data-key="res" data-act="res" ${L ? 'disabled' : ''}>${resOpts}</select></div>
            <div class="field"><label for="rate-${this.layout}">码率</label><select id="rate-${this.layout}" data-key="rate" data-act="rate" ${L ? 'disabled' : ''}>${rateOpts}</select></div>
          </div>
          <div class="field"><span class="label">格式</span><span class="readonly">MP4 · H.264</span></div>
          <div class="field"><span class="label">保存位置</span><div class="path-row"><span class="readonly truncate" title="/Users/linzhou/Desktop/导出">~/Desktop/导出</span><button class="btn btn-secondary" type="button" data-key="pick-dir" data-act="pick-dir" ${L ? 'disabled' : ''}>选择…</button></div></div>
        </div>
        <div class="group">
          <span class="caps">导出前检查</span>
          <ul class="checks">${checks.map((c) => `<li data-level="${c.level}">${icon(c.level === 'ok' ? 'ok' : c.level === 'warn' ? 'warn' : 'bad')}<span>${esc(c.text)}</span>${c.slot && !L ? `<button class="link" type="button" data-key="go-${c.slot}" data-act="select" data-slot="${c.slot}">定位</button>` : '<span></span>'}</li>`).join('')}</ul>
        </div>
        <div class="group">${action}</div>
      </div>
    </aside>`;
  }

  // ---------- 交互 ----------
  find(clipId) { for (const s of this.p.slots) { const j = s.clips.findIndex((c) => c.id === clipId); if (j >= 0) return [s, j]; } return [null, -1]; }
  moveSlot(id, dir) {
    const a = this.p.slots, i = a.findIndex((s) => s.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    this.touch(); this.say('ok', `「${a[j].name}」移到第 ${j + 1} 位`);
  }
  onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    // 撤销只对最近一次可恢复的移除有效，任何其他操作后失效
    const undo = this.undo;
    this.undo = null;
    if (act === 'undo') {
      if (undo.clip) { const s = this.p.slots.find((x) => x.id === undo.slot); s.clips.splice(undo.index, 0, undo.clip); this.say('ok', `已恢复片段「${undo.clip.name}」`); }
      else { this.p.slots.splice(undo.index, 0, undo.slotObj); this.sel = undo.slotObj.id; this.say('ok', `已恢复卡槽「${undo.slotObj.name}」`); }
      this.touch();
    }
    else if (act === 'select') { this.sel = b.dataset.slot; if (b.matches('.link')) setTimeout(() => this.root.querySelector(`[data-key="row-${this.sel}"]`)?.focus()); }
    else if (act === 'move') this.moveSlot(b.dataset.slot, +b.dataset.dir);
    else if (act === 'add-slot') { const id = `s${++uid}`; this.p.slots.push({ id, name: `卡槽 ${this.p.slots.length + 1}`, clips: [] }); this.sel = id; this.touch(); this.say('ok', `已添加卡槽 ${this.p.slots.length}`); }
    else if (act === 'del-slot') return this.askDelete(b.dataset.slot, b);
    else if (act === 'add-clip') { const s = this.slot; s.clips.push({ id: `c${++uid}`, name: `GX0102${50 + uid % 40}.MP4`, dir: `${MOVIES}/运动相机`, dur: 4000 + (uid % 7) * 900, res: '2704×1520', ok: true }); this.touch(); this.say('ok', `已向「${s.name}」添加 1 个片段`); }
    else if (act === 'relink') { const [s, j] = this.find(b.dataset.clip); s.clips[j].ok = true; s.clips[j].dir = `${MOVIES}/航拍/已整理`; this.touch(); this.say('ok', `已重新定位「${s.clips[j].name}」· 卡槽「${s.name}」${slotState(s) === 'FILLED' ? '已恢复' : '仍有失效片段'}`); }
    else if (act === 'rm-clip') { const [s, j] = this.find(b.dataset.clip); const [c] = s.clips.splice(j, 1); this.undo = { slot: s.id, index: j, clip: c }; this.touch(); this.say('ok', `已从「${s.name}」移除「${c.name}」，素材文件未改动`); }
    else if (act === 'move-clip') { const [s, j] = this.find(b.dataset.clip); const k = j + +b.dataset.dir; [s.clips[j], s.clips[k]] = [s.clips[k], s.clips[j]]; this.touch(); this.say('ok', `片段移到第 ${k + 1} 位`); }
    else if (act === 'export') return this.startExport();
    else if (act === 'reveal') this.say('ok', '已在访达中显示导出文件');
    else if (act === 'pick-dir') this.say('', '已打开系统的位置选择对话框（演示）');
    else if (act === 'back') this.say('', '返回工程列表（演示）');
    else return;
    this.render();
  }
  onChange(e) {
    const t = e.target;
    if (t.dataset.act === 'rename') { const v = t.value.trim(); if (v) { this.slot.name = v; this.touch(); this.say('ok', '卡槽名称已保存'); } this.render(); }
    if (t.dataset.act === 'res') { this._res = t.value; this.render(); }
    if (t.dataset.act === 'rate') { this._rate = t.value; this.render(); }
  }
  onKey(e) {
    const row = e.target.closest('.slot-row');
    if (!row || this.locked) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? -1 : 1;
    if (e.altKey) { this.moveSlot(row.dataset.slot, dir); this.sel = row.dataset.slot; }
    else { const a = this.p.slots, i = a.findIndex((s) => s.id === row.dataset.slot), n = a[i + dir]; if (!n) return; this.sel = n.id; this.render(); this.root.querySelector(`[data-key="row-${n.id}"]`)?.focus(); return; }
    this.render();
  }
  onDragStart(e) { const row = e.target.closest?.('.slot-row'); if (!row) return; this.dragId = row.dataset.slot; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', this.dragId); }
  onDragOver(e) { const it = e.target.closest?.('.slot-item'); if (!it || !this.dragId) return; e.preventDefault(); this.root.querySelectorAll('.drop-before').forEach((n) => n.classList.remove('drop-before')); it.classList.add('drop-before'); }
  onDrop(e) {
    const it = e.target.closest?.('.slot-item'); if (!it || !this.dragId) return; e.preventDefault();
    const a = this.p.slots, from = a.findIndex((s) => s.id === this.dragId); const [m] = a.splice(from, 1);
    const to = a.findIndex((s) => s.id === it.dataset.slot); a.splice(to < 0 ? a.length : to, 0, m);
    this.dragId = null; this.sel = m.id; this.touch(); this.say('ok', `「${m.name}」移到第 ${a.indexOf(m) + 1} 位`); this.render();
  }
  askDelete(id, trigger) {
    const s = this.p.slots.find((x) => x.id === id);
    const remove = (undoable) => { const i = this.p.slots.indexOf(s); this.p.slots.splice(i, 1); if (this.sel === id) this.sel = (this.p.slots[i] || this.p.slots[i - 1] || {}).id; if (undoable) this.undo = { index: i, slotObj: s }; this.touch(); this.say('ok', `已删除卡槽「${s.name}」`); this.render(); };
    if (!s.clips.length) return remove(true);
    openConfirm({
      title: `删除卡槽「${s.name}」？`,
      text: `卡槽内 ${s.clips.length} 个片段的引用会一起移除，本地素材文件不受影响。删除后无法恢复。`,
      ok: '删除卡槽',
      onOk: () => { remove(false); this.root.querySelector(`[data-key="row-${this.sel}"]`)?.focus(); },
      onCancel: () => (trigger.isConnected ? trigger : this.root.querySelector(`[data-key="del-${id}"]`))?.focus()
    });
  }
  startExport() {
    this.p.status = 'RENDERING';
    this.exp = { pct: 0, elapsed: 0, result: null, file: '' };
    this.say('', '开始渲染 · 编辑已锁定');
    this.render();
    this.root.querySelector('[data-key="back"]')?.focus();
    const tick = () => {
      this.exp.pct = Math.min(100, this.exp.pct + (reduce ? 25 : 4));
      this.exp.elapsed += reduce ? 4 : 1;
      if (this.failNext && this.exp.pct >= 64) {
        clearInterval(this.timer); this.p.status = 'RENDER_FAILED'; this.exp.result = 'failed';
        const s = this.p.slots.find((x) => x.clips.some((c) => c.name.endsWith('0057.MP4')));
        if (s) s.clips.find((c) => c.name.endsWith('0057.MP4')).ok = false;
        this.say('bad', '渲染失败：有素材在渲染途中被移动，详见右侧导出面板');
      } else if (this.exp.pct >= 100) {
        clearInterval(this.timer); this.p.status = 'EXPORTED'; this.exp.result = 'done';
        this.exp.file = `~/Desktop/导出/${this.p.name}_20260424-1942.mp4`;
        this.say('ok', `导出完成 · 用时 ${tc(this.exp.elapsed * 1000)}`);
      }
      this.render();
    };
    this.timer = setInterval(tick, reduce ? 400 : 160);
  }
}

document.querySelectorAll('[data-mount]').forEach((el) => new Editor(el));

// ---------- 工程列表（网格货架） ----------
document.querySelectorAll('[data-shelf]').forEach((root) => {
  const projects = [
    { name: '城市夜跑 Vlog · 第 3 期', status: 'DRAFT', updated: '今天 19:42', slots: [20.4, 14.1, [30.4, 'bad'], 13.2, [1, 'empty'], 16.4] },
    { name: '城市夜跑 Vlog · 第 2 期', status: 'EXPORTED', updated: '今天 11:05', slots: [18, 22, 12] },
    { name: '周末骑行 · 环湖 42 公里全程记录（含补给点与日落段落的完整版本）', status: 'RENDERING', updated: '昨天 22:17', slots: [12, 30, 26, 18, 9, 21, 15] },
    { name: '开箱：运动相机三款对比', status: 'RENDER_FAILED', updated: '昨天 16:40', slots: [8, [14, 'bad'], 11, 10] },
    { name: '城市夜跑 Vlog · 第 1 期', status: 'EXPORTED', updated: '4 月 12 日', slots: [25, 19, 21, 14] },
    { name: '新建工程 3', status: 'DRAFT', updated: '4 月 10 日', slots: [] },
    { name: '配速训练日志 · 间歇跑', status: 'DRAFT', updated: '4 月 8 日', slots: [[1, 'empty'], 6, 9] }
  ];
  const role = (r) => root.querySelector(`[data-role="${r}"]`);
  const grid = role('grid'), msg = role('msg');
  const render = () => {
    let total = 0;
    grid.innerHTML = projects.map((p, i) => {
      const secs = p.slots.reduce((a, s) => a + (Array.isArray(s) ? (s[1] === 'empty' ? 0 : s[0]) : s), 0);
      total += secs;
      const bar = p.slots.length ? p.slots.map((s) => Array.isArray(s) ? `<span style="flex:${s[0]} 1 0" data-${s[1] === 'bad' ? 'bad' : 'empty'}="true"></span>` : `<span style="flex:${s} 1 0"></span>`).join('') : '<span data-empty="true" style="flex:1 1 0"></span>';
      const st = p.status;
      return `<div class="shelf-item">
        <button class="card" type="button" data-key="proj-${i}" title="${esc(p.name)}">
          <span class="c-title truncate">${esc(p.name)}</span>
          <span class="minibar" aria-hidden="true">${bar}</span>
          <span class="c-meta"><span class="status-tag" data-status="${st}">${statusIcon(st)}${STATUS[st]}</span><span class="mono">${tc(secs * 1000)}</span></span>
          <span class="c-meta"><span>${p.slots.length ? `${p.slots.length} 个卡槽` : '还没有卡槽'}</span><span>${esc(p.updated)}</span></span>
        </button>
        <button class="icon-btn del" type="button" data-del="${i}" aria-label="删除工程「${esc(p.name)}」" ${st === 'RENDERING' ? 'disabled' : ''}>${icon('trash')}</button>
      </div>`;
    }).join('');
    role('count').textContent = `${projects.length} 个工程`;
    role('facts').textContent = `${projects.length} 个工程 · 合计 ${tc(total * 1000)}`;
  };
  const say = (text) => { msg.dataset.kind = 'ok'; msg.innerHTML = `${icon('ok')}<span class="truncate">${esc(text)}</span>`; };
  grid.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del && !del.disabled) {
      const i = +del.dataset.del, p = projects[i];
      return openConfirm({
        title: `删除工程「${p.name}」？`, text: '工程的卡槽和片段引用会被删除，本地素材文件和已导出的视频不受影响。删除后无法恢复。', ok: '删除工程',
        onOk: () => { projects.splice(i, 1); render(); say(`已删除工程「${p.name}」`); grid.querySelector(`[data-key="proj-${Math.min(i, projects.length - 1)}"]`)?.focus(); },
        onCancel: () => grid.querySelector(`[data-del="${i}"]`)?.focus()
      });
    }
    const card = e.target.closest('.card');
    if (card) { grid.querySelectorAll('.card').forEach((c) => c.removeAttribute('aria-current')); card.setAttribute('aria-current', 'true'); msg.dataset.kind = ''; msg.innerHTML = `<span class="truncate">打开工程「${esc(card.title)}」（演示）</span>`; }
  });
  role('new').addEventListener('click', () => {
    projects.unshift({ name: `新建工程 ${projects.length + 1}`, status: 'DRAFT', updated: '刚刚', slots: [] });
    render(); say('已新建工程，进入编辑页后添加卡槽（演示）');
  });
  render();
});
