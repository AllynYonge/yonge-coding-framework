(() => {
  const data = JSON.parse(document.getElementById('spec-data').textContent);
  const annoById = new Map(data.annotations.map((a) => [a.id, a]));
  const sceneById = new Map(data.scenes.map((s) => [s.id, s]));
  const known = new Set([...data.pages.map((p) => p.id), ...sceneById.keys(), ...Object.keys(data.rules), ...Object.keys(data.events)]);
  const ID_RE = /((?:[a-z0-9][a-z0-9-]*:)?FEAT-\d+\/BR-\d+|E-[A-Z]+-\d+|PAGE-\d+(?:-\d+)*(?:@[a-z][a-z0-9-]*)?|待确认)/;
  // 规则编号写作「变更名:FEAT-x/BR-yy」；只有本单元所在变更的规则能跳到「业务方案」标签页，其他变更的规则只显示悬停说明
  const isOwnRule = (id) => !!data.ownChange && id.startsWith(`${data.ownChange}:`);

  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    el.append(...kids.filter((k) => k != null));
    return el;
  };

  // 把正文里的编号变成可点击链接，把「待确认」高亮
  function linkify(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest('a, pre, code, script, style, button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) if (ID_RE.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
    // split 使用带捕获组的正则时，编号本身也会保留在结果数组中
    for (const node of nodes) {
      const frag = document.createDocumentFragment();
      for (const part of node.nodeValue.split(ID_RE)) {
        if (part === '待确认') frag.append(h('mark', { class: 'vw-open' }, part));
        else if (known.has(part)) frag.append(h('a', { class: 'vw-id', href: `#${part}`, 'data-ref': part }, part));
        else if (part) frag.append(part);
      }
      node.replaceWith(frag);
    }
    return root;
  }

  const scenesRoot = document.getElementById('scenes');
  const sceneEls = [...scenesRoot.querySelectorAll('[data-scene]')];
  const annoEls = (scene, id) => [...(scene.matches(`[data-anno="${id}"]`) ? [scene] : []), ...scene.querySelectorAll(`[data-anno="${id}"]`)];

  // —— 外框 ——
  const tabProto = h('button', { role: 'tab', 'aria-selected': 'true', onclick: () => setTab('proto') }, '原型');
  const tabDoc = h('button', { role: 'tab', 'aria-selected': 'false', onclick: () => setTab('doc') }, '规范文档');
  // 「业务方案」标签页：展示上游 proposal.md；没有 proposal.md 时不显示
  const tabProposal = data.proposalHtml ? h('button', { role: 'tab', 'aria-selected': 'false', onclick: () => setTab('proposal') }, '业务方案') : null;
  const markerToggle = h('button', { class: 'vw-toggle', 'aria-pressed': 'true', onclick: toggleMarkers }, '标注 开');
  const navToggle = h('button', { class: 'vw-toggle', 'aria-pressed': 'true', title: '快捷键 [', onclick: () => toggleSide('nav') }, '导航 开');
  const panelToggle = h('button', { class: 'vw-toggle', 'aria-pressed': 'true', title: '快捷键 ]', onclick: () => toggleSide('panel') }, '说明 开');
  // 画面按选中的视口宽度排版，高度按常见屏幕比例取值
  const VIEWPORTS = [[1920, 1080], [1440, 900], [1280, 800]];
  let viewport = VIEWPORTS[0];
  const viewportBtns = VIEWPORTS.map((vp) => h('button', { 'aria-pressed': String(vp === viewport), title: `按 ${vp[0]}×${vp[1]} 查看`, onclick: () => setViewport(vp) }, String(vp[0])));
  document.body.prepend(
    h('header', { class: 'vw-top' },
      h('span', { class: 'vw-unit' }, data.unit),
      data.delta ? h('span', { class: 'vw-delta', title: '只包含本次新增和修改的画面，其余画面见主规范原型' }, '增量原型') : null,
      h('div', { class: 'vw-tabs', role: 'tablist' }, tabProto, tabDoc, tabProposal),
      h('div', { class: 'vw-viewports', role: 'group', 'aria-label': '视口宽度' }, ...viewportBtns),
      h('span', { class: 'vw-spacer' }),
      navToggle,
      panelToggle,
      markerToggle,
    ),
  );

  const nav = h('nav', { class: 'vw-nav', 'aria-label': '状态画面' });
  nav.append(h('div', { class: 'vw-nav-tools' }, h('button', { class: 'vw-side-close', onclick: () => toggleSide('nav') }, '◂ 收起导航')));
  for (const page of data.pages) {
    const list = data.scenes.filter((s) => s.page === page.id);
    if (!list.length) continue;
    const summary = h('summary', {},
      h('div', { class: 'vw-nav-title' }, h('span', {}, page.id), page.name),
      h('span', { class: 'vw-nav-arrow' }, '▶'),
    );
    const sceneBtns = list.map((s) => h('button', { class: 'vw-scene-btn', 'data-scene-btn': s.id, onclick: () => showScene(s.id) }, h('span', {}, s.title), h('code', {}, s.id.split('@')[1])));
    nav.append(
      h('details', { class: 'vw-nav-group', 'data-page-group': page.id, open: 'true' },
        summary,
        h('div', { class: 'vw-nav-list' }, ...sceneBtns),
      ),
    );
  }
  const stage = h('div', { class: 'vw-stage' });
  const panel = h('aside', { class: 'vw-panel', 'aria-label': '标注说明' });
  const navHandle = h('button', { class: 'vw-handle vw-handle-nav', onclick: () => toggleSide('nav') }, '▸ 状态画面');
  const panelHandle = h('button', { class: 'vw-handle vw-handle-panel', onclick: () => toggleSide('panel') }, '◂ 标注说明');
  scenesRoot.replaceWith(h('div', { class: 'vw-shell' }, nav, stage, panel, navHandle, panelHandle));

  // 当前画面与选中的标注；fitScene 在初始化时就会读取 current，必须先声明
  let current = null;
  let selected = null;

  // 收起或展开左侧导航 / 右侧说明；顶栏开关、侧栏按钮、边缘把手、快捷键共用
  function toggleSide(side) {
    const hidden = document.body.classList.toggle(side === 'nav' ? 'vw-hide-nav' : 'vw-hide-panel');
    const btn = side === 'nav' ? navToggle : panelToggle;
    btn.setAttribute('aria-pressed', String(!hidden));
    btn.textContent = `${side === 'nav' ? '导航' : '说明'} ${hidden ? '关' : '开'}`;
  }
  stage.append(scenesRoot);

  // 画面宽度固定为视口宽度，缩小到舞台可用宽度；不放大
  function fitScene() {
    const style = getComputedStyle(stage);
    const avail = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const root = document.documentElement.style;
    root.setProperty('--vw-w', `${viewport[0]}px`);
    root.setProperty('--vw-min-h', `${viewport[1]}px`);
    root.setProperty('--vw-zoom', String(Math.min(1, avail / viewport[0])));
    // 切换视口后画面缩放到同一宽度，外框尺寸可能不变，ResizeObserver 不会触发，这里主动重新定位标注
    if (current) requestAnimationFrame(renderMarkers);
  }

  function setViewport(vp) {
    viewport = vp;
    viewportBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(VIEWPORTS[i] === vp)));
    fitScene();
  }

  // 舞台宽度变化（侧栏收起、窗口缩放）时重新计算缩放；画面尺寸变化（缩放、Tailwind 样式到达）时重新定位标注
  new ResizeObserver(fitScene).observe(stage);
  const sceneResize = new ResizeObserver(() => { if (current) renderMarkers(); });
  sceneEls.forEach((el) => sceneResize.observe(el));
  fitScene();

  const doc = h('article', { class: 'vw-doc' });
  const toc = h('nav', { class: 'vw-toc', 'aria-label': '文档目录' });
  document.body.append(h('div', { class: 'vw-docwrap' }, toc, doc));
  const propDoc = h('article', { class: 'vw-doc' });
  const propToc = h('nav', { class: 'vw-toc', 'aria-label': '业务方案目录' });
  // 从其他标签页跳到某条规则时显示「返回」按钮，回到跳转前的位置
  let returnTo = null;
  const backBtn = h('button', { class: 'vw-back', hidden: '', onclick: goBack }, '');
  if (data.proposalHtml) document.body.append(h('div', { class: 'vw-propwrap' }, propToc, propDoc, backBtn));
  document.body.dataset.tab = 'proto';

  // —— 原型 ——
  function showScene(id, { keepHash = false } = {}) {
    current = sceneEls.find((el) => el.dataset.scene === id) ?? sceneEls[0];
    for (const el of sceneEls) el.classList.toggle('is-active', el === current);
    for (const b of nav.querySelectorAll('[data-scene-btn]')) b.setAttribute('aria-current', String(b.dataset.sceneBtn === current.dataset.scene));
    const targetBtn = nav.querySelector(`[data-scene-btn="${current.dataset.scene}"]`);
    const pageGroup = targetBtn?.closest('details.vw-nav-group');
    if (pageGroup) pageGroup.open = true;
    if (!keepHash) history.replaceState(null, '', `#${current.dataset.scene}`);
    selected = null;
    closePopover();
    renderPanel();
    renderMarkers();
  }

  function sceneAnnos() {
    const ids = new Set([...(current.dataset.anno ? [current.dataset.anno] : []), ...[...current.querySelectorAll('[data-anno]')].map((e) => e.dataset.anno)]);
    return [...ids].map((id) => annoById.get(id)).filter(Boolean).sort((a, b) => a.n - b.n);
  }

  function renderMarkers() {
    current.querySelectorAll('.vw-marker').forEach((m) => m.remove());
    const box = current.getBoundingClientRect();
    const placed = [];
    for (const a of sceneAnnos()) {
      // 标记放在元素右上角，避开左侧的文字；与已放置的标记重叠时向左错开
      const r = annoEls(current, a.id)[0].getBoundingClientRect();
      let x = r.right - box.left;
      let y = r.top - box.top;
      while (placed.some(([px, py]) => Math.abs(px - x) < 18 && Math.abs(py - y) < 18)) x -= 20;
      placed.push([x, y]);
      current.append(
        h('button', {
          class: 'vw-marker', style: `left:${x}px;top:${y}px`, 'data-marker': a.id,
          'aria-label': `标注 ${a.n}：${a.element}`, title: a.element,
          onclick: (e) => { e.stopPropagation(); select(a.id); },
        }, String(a.n)),
      );
    }
    markSelected();
  }

  function refBox(kind, id) {
    if (kind === 'event') {
      const ev = data.events[id];
      return h('div', { class: 'vw-ref' },
        h('h4', {}, h('a', { class: 'vw-id', href: `#${id}`, 'data-ref': id }, id), ev.title),
        h('dl', {}, ...ev.fields.flatMap(([k, v]) => [h('dt', {}, k), h('dd', { html: v })])),
      );
    }
    return h('div', { class: 'vw-ref is-rule' },
      h('h4', {}, h('a', { class: 'vw-id', href: `#${id}`, 'data-ref': id }, id), '业务规则'),
      data.rules[id] ? h('div', { html: data.rules[id] }) : null,
    );
  }

  let popoverEl = null;
  let popoverTimer = null;
  let hideTimer = null;

  function clearTimers() {
    clearTimeout(popoverTimer);
    clearTimeout(hideTimer);
    popoverTimer = null;
    hideTimer = null;
  }

  function closePopover() {
    clearTimers();
    if (popoverEl) { popoverEl.remove(); popoverEl = null; }
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      closePopover();
    }, 200);
  }

  function cancelHide() {
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  function showRulePopover(id, triggerEl) {
    clearTimers();
    const ruleContent = data.rules[id];
    if (!ruleContent) return;

    if (popoverEl && popoverEl.dataset.ruleId === id) return;
    if (popoverEl) { popoverEl.remove(); popoverEl = null; }

    const closeBtn = h('button', { class: 'vw-x', 'aria-label': '关闭', onclick: closePopover }, '✕');
    const gotoDocBtn = isOwnRule(id) ? h('button', {
      class: 'vw-btn',
      onclick: () => {
        closePopover();
        openProposal(id);
      },
    }, '在业务方案中查看') : null;

    popoverEl = h('div', { class: 'vw-popover', role: 'dialog', 'aria-label': `${id} 业务规则`, 'data-rule-id': id },
      h('div', { class: 'vw-popover-head' },
        h('h4', {}, h('a', { class: 'vw-id', href: `#${id}` }, id), '业务规则'),
        closeBtn,
      ),
      h('div', { class: 'vw-popover-body', html: ruleContent }),
      gotoDocBtn ? h('div', { class: 'vw-popover-foot' }, gotoDocBtn) : null,
    );

    popoverEl.addEventListener('mouseenter', cancelHide);
    popoverEl.addEventListener('mouseleave', scheduleHide);

    document.body.append(popoverEl);

    const rect = triggerEl.getBoundingClientRect();
    const popWidth = 340;
    let left = rect.left;
    let top = rect.bottom + 8;

    if (left + popWidth > window.innerWidth - 16) {
      left = Math.max(16, window.innerWidth - popWidth - 16);
    }
    if (top + 220 > window.innerHeight - 16) {
      top = Math.max(16, rect.top - 228);
    }

    popoverEl.style.left = `${left}px`;
    popoverEl.style.top = `${top}px`;
  }

  function renderPanel() {
    const s = sceneById.get(current.dataset.scene);
    const annos = sceneAnnos();
    const expandAll = h('button', {
      onclick: () => {
        const hasClosedGroup = panel.querySelector('.vw-comp-group:not(.is-open)');
        const hasClosedItem = panel.querySelector('.vw-item:not(.is-open)');
        const open = hasClosedGroup || hasClosedItem;
        panel.querySelectorAll('.vw-comp-group').forEach((g) => g.classList.toggle('is-open', !!open));
        panel.querySelectorAll('.vw-item').forEach((i) => i.classList.toggle('is-open', !!open));
      },
    }, '全部展开 / 收起');

    // 按组件名（控件组）聚合标注
    const groups = new Map();
    for (const a of annos) {
      const compName = a.id.split('.')[0];
      if (!groups.has(compName)) groups.set(compName, []);
      groups.get(compName).push(a);
    }

    const groupEls = [...groups.entries()].map(([compName, compAnnos]) => {
      const groupEl = h('div', { class: 'vw-comp-group is-open', 'data-comp': compName });
      const toggleBtn = h('button', {
        class: 'vw-comp-head',
        onclick: () => groupEl.classList.toggle('is-open'),
      },
        h('span', { class: 'vw-comp-title' }, h('code', {}, compName), h('span', { class: 'vw-small' }, `(${compAnnos.length})`)),
        h('span', { class: 'vw-comp-arrow' }, '▶'),
      );
      const items = compAnnos.map((a) => {
        const head = h('button', {
          class: 'vw-item-head', 'aria-expanded': 'false',
          onclick: () => (selected === a.id ? item.classList.toggle('is-open') : select(a.id, { scroll: false })),
          onmouseenter: () => annoEls(current, a.id).forEach((e) => e.classList.add('vw-hover')),
          onmouseleave: () => annoEls(current, a.id).forEach((e) => e.classList.remove('vw-hover')),
        }, h('span', { class: 'vw-num' }, String(a.n)), h('span', {}, a.element), h('code', {}, a.id));
        const item = h('div', { class: 'vw-item', 'data-item': a.id },
          head,
          h('div', { class: 'vw-item-body' },
            a.fields.length ? h('dl', {}, ...a.fields.flatMap(([k, v]) => [h('dt', {}, k), h('dd', { html: v })])) : null,
            ...a.actions.map((id) => refBox('event', id)),
            ...a.rules.map((id) => refBox('rule', id)),
          ),
        );
        return item;
      });
      groupEl.append(toggleBtn, h('div', { class: 'vw-comp-body' }, ...items));
      return groupEl;
    });

    panel.replaceChildren(
      h('div', { class: 'vw-panel-head' },
        h('div', { class: 'vw-eyebrow' }, s.id),
        h('h2', {}, s.title),
        h('div', { class: 'vw-states', html: `展示的状态：${s.states}` }),
        h('div', { class: 'vw-panel-tools' }, h('span', {}, `本画面 ${annos.length} 个标注`), expandAll, h('button', { onclick: () => toggleSide('panel') }, '收起说明 ▸')),
      ),
      ...groupEls,
    );
    linkify(panel);
  }

  function select(id, { scroll = true } = {}) {
    selected = id;
    const item = panel.querySelector(`[data-item="${id}"]`);
    const compGroup = item?.closest('.vw-comp-group');
    if (compGroup) compGroup.classList.add('is-open');
    item?.classList.add('is-open');
    if (scroll) item?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    markSelected();
  }

  function markSelected() {
    current.querySelectorAll('.vw-hit').forEach((e) => e.classList.remove('vw-hit'));
    for (const m of current.querySelectorAll('.vw-marker')) m.classList.toggle('is-selected', m.dataset.marker === selected);
    for (const i of panel.querySelectorAll('.vw-item')) {
      i.classList.toggle('is-selected', i.dataset.item === selected);
      i.querySelector('.vw-item-head').setAttribute('aria-expanded', String(i.classList.contains('is-open')));
    }
    if (selected) annoEls(current, selected).forEach((e) => e.classList.add('vw-hit'));
  }

  function toggleMarkers() {
    const on = document.body.classList.toggle('vw-hide-markers');
    markerToggle.setAttribute('aria-pressed', String(!on));
    markerToggle.textContent = on ? '标注 关' : '标注 开';
  }

  // —— 文档 ——
  let docReady = false;
  function buildDoc() {
    doc.innerHTML = data.docHtml;
    for (const row of doc.querySelectorAll('tr[data-anno-row]')) {
      const id = row.dataset.annoRow;
      const scene = sceneEls.find((s) => annoEls(s, id).length);
      if (scene) row.cells[0].append(h('button', { class: 'vw-goto', title: '在原型中查看', onclick: () => gotoAnno(id) }, '↗'));
    }
    for (const hd of doc.querySelectorAll('h2, h3')) toc.append(h('a', { href: `#${hd.id}`, class: hd.tagName === 'H3' ? 'l3' : 'l2', onclick: (e) => { e.preventDefault(); hd.scrollIntoView({ behavior: 'smooth' }); } }, hd.textContent));
    linkify(doc);
    docReady = true;
  }

  let proposalReady = false;
  function buildProposal() {
    propDoc.innerHTML = data.proposalHtml;
    for (const hd of propDoc.querySelectorAll('h2, h3')) propToc.append(h('a', { href: `#${hd.id}`, class: hd.tagName === 'H3' ? 'l3' : 'l2', onclick: (e) => { e.preventDefault(); hd.scrollIntoView({ behavior: 'smooth' }); } }, hd.textContent));
    linkify(propDoc);
    proposalReady = true;
  }

  function setTab(tab, { keepReturn = false } = {}) {
    closePopover();
    if (tab === 'proposal' && !data.proposalHtml) tab = 'doc';
    if (tab === 'doc' && !docReady) buildDoc();
    if (tab === 'proposal' && !proposalReady) buildProposal();
    if (!keepReturn) { returnTo = null; backBtn.hidden = true; }
    document.body.dataset.tab = tab;
    tabProto.setAttribute('aria-selected', String(tab === 'proto'));
    tabDoc.setAttribute('aria-selected', String(tab === 'doc'));
    tabProposal?.setAttribute('aria-selected', String(tab === 'proposal'));
    if (tab === 'proto') requestAnimationFrame(renderMarkers);
  }

  // 规则编号跳到「业务方案」中对应的 BR 条目；记下来源位置供「返回」使用
  function openProposal(id) {
    if (!data.proposalHtml) return openDoc(id);
    const from = { tab: document.body.dataset.tab, y: window.scrollY };
    setTab('proposal');
    const target = document.getElementById(`rule-${id.slice(id.indexOf(':') + 1).replace('/', '-')}`);
    if (!target) return;
    if (from.tab !== 'proposal') {
      returnTo = from;
      backBtn.textContent = `← 返回${from.tab === 'doc' ? '规范文档' : '原型'}`;
      backBtn.hidden = false;
    }
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.classList.remove('vw-flash');
    void target.offsetWidth;
    target.classList.add('vw-flash');
  }

  function goBack() {
    const to = returnTo;
    if (!to) return;
    setTab(to.tab);
    requestAnimationFrame(() => window.scrollTo({ top: to.y }));
  }

  function openDoc(id) {
    setTab('doc');
    const target = document.getElementById(`ref-${id}`)?.closest('tr') ?? document.getElementById(`ref-${id}`);
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.classList.remove('vw-flash');
    void target.offsetWidth;
    target.classList.add('vw-flash');
  }

  function gotoAnno(id) {
    const scene = sceneEls.find((s) => annoEls(s, id).length);
    if (!scene) return;
    setTab('proto');
    showScene(scene.dataset.scene);
    select(id);
  }

  document.addEventListener('mouseover', (e) => {
    const link = e.target.closest('a[data-ref]');
    if (!link) return;
    const id = link.dataset.ref;
    if (id.includes('BR-')) {
      cancelHide();
      clearTimeout(popoverTimer);
      popoverTimer = setTimeout(() => {
        showRulePopover(id, link);
      }, 150);
    }
  });

  document.addEventListener('mouseout', (e) => {
    const link = e.target.closest('a[data-ref]');
    if (!link) return;
    const id = link.dataset.ref;
    if (id.includes('BR-')) {
      clearTimeout(popoverTimer);
      scheduleHide();
    }
  });

  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-ref]');
    if (!link) return;
    e.preventDefault();
    const id = link.dataset.ref;
    closePopover();
    if (sceneById.has(id)) {
      setTab('proto');
      showScene(id);
    } else if (data.rules[id]) {
      if (isOwnRule(id)) openProposal(id);
      else showRulePopover(id, link);
    } else {
      openDoc(id);
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === '[' || e.key === ']') && document.body.dataset.tab === 'proto' && !e.target.closest('input, textarea, [contenteditable]')) {
      toggleSide(e.key === '[' ? 'nav' : 'panel');
      return;
    }
    if (e.key === 'Escape') {
      if (popoverEl) {
        closePopover();
        return;
      }
      if (!selected) return;
      selected = null;
      markSelected();
    }
  });
  let raf = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(renderMarkers); });
  window.addEventListener('load', renderMarkers);

  const start = decodeURIComponent(location.hash.slice(1));
  if (annoById.has(start)) gotoAnno(start);
  else showScene(sceneById.has(start) ? start : data.scenes[0].id, { keepHash: !sceneById.has(start) });
})();
