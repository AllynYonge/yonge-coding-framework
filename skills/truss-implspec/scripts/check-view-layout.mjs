import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

// 用法：node check-view-layout.mjs <实现单元目录> [--proto <原型 html>] [--scene <画面编号>...] [--viewports 1920,1440,1280] [--shot <输出目录>]
// 用无头浏览器渲染 prototype.html，逐个画面 × 逐个视口测量布局，输出可判定的 report：
//   overflow 画面出现横向溢出、escape 元素越出画面边界、overlap 同级子元素重叠、console 运行时异常、image 图片加载失败、icon 图标未解析
// 只读：不修改 prototype.html；--shot 只在指定目录写截图
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1

// 画面按 1920 宽排版，查看器按舞台宽度缩放（--vw-zoom）；测量必须在 zoom 为 1 时进行，否则包围盒全被缩放
// 放大窗口直到 zoom 达到 1，此时 getBoundingClientRect 与布局像素一致
const LAUNCH = [{ channel: 'chrome' }, {}];
// Tailwind 浏览器运行时按相对路径解析 @import（tailwindcss/theme、tailwindcss/utilities），在 file:// 下必然 404，与画面无关
const TW_NOISE = /tailwindcss\/(?:theme|utilities|preflight)/;
const noisy = (text, url = '') => TW_NOISE.test(text) || TW_NOISE.test(url);

export async function checkViewLayout({ unitDir, protoPath, onlyScenes = [], viewports = [1920, 1440, 1280], shotDir = '' }) {
  const unit = unitDir ? path.basename(path.resolve(unitDir)) : path.basename(path.dirname(path.resolve(protoPath)));
  const resolvedProto = protoPath ? path.resolve(protoPath) : path.join(path.resolve(unitDir), 'prototype.html');
  const errors = [];
  const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });

  if (!existsSync(resolvedProto)) {
    return { ok: false, mode: 'layout', unit, errors: [{ code: 'FILE_MISSING', where: resolvedProto, message: '文件不存在', fix: '先运行 build-view-prototype.mjs 构建原型' }] };
  }

  const browser = await (async () => {
    for (const opt of LAUNCH) {
      try {
        return await chromium.launch(opt);
      } catch {}
    }
    return null;
  })();
  if (!browser) {
    return { ok: false, mode: 'layout', unit, errors: [{ code: 'BROWSER_MISSING', where: 'playwright-core', message: '找不到可用的 Chromium 内核浏览器', fix: '安装 Google Chrome，或运行 npx playwright install chromium 后再执行' }] };
  }

  const scenesReport = [];
  let zoom = 1;
  try {
    const URL = pathToFileURL(resolvedProto).href;
    const page = await browser.newPage({ viewport: { width: 1400, height: 1200 } });
    const consoleErrors = [];
    const failedRequests = [];
    page.on('console', (m) => void (m.type() === 'error' && !noisy(m.text(), m.location().url) && consoleErrors.push(`${m.text()} @ ${m.location().url.split('/').pop()}:${m.location().lineNumber}`)));
    page.on('pageerror', (e) => void consoleErrors.push(`页面异常：${e.message}`));
    page.on('requestfailed', (r) => void (!noisy(r.url()) && failedRequests.push(`${r.failure()?.errorText} ${r.url()}`)));

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    // 逐步放大窗口，直到 --vw-zoom 到 1（1920 画面在 2700 宽窗口下即可满尺寸）
    for (const width of [1400, 2000, 2400, 2700, 3000, 3400]) {
      await page.setViewportSize({ width, height: 1200 });
      await page.waitForTimeout(150);
      zoom = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vw-zoom')) || 1);
      if (zoom >= 0.999) break;
    }
    zoom = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vw-zoom')) || 1);
    if (zoom < 0.999) fail('LAYOUT_ZOOM_UNRESOLVED', 'prototype.html', `放大窗口后画面仍被缩放（--vw-zoom=${zoom.toFixed(3)}），无法按布局像素测量`, '确认查看器样式未被改动；--vw-zoom 由 viewer.js 按舞台宽度计算');

    const allScenes = await page.evaluate(() => [...document.querySelectorAll('[data-scene-btn]')].map((b) => b.dataset.sceneBtn));
    if (!allScenes.length) fail('LAYOUT_NO_SCENE', 'prototype.html', '查看器没有列出任何画面', '确认 build-view-prototype.mjs 构建成功，且 spec.md「状态画面」表有画面');
    const targets = onlyScenes.length ? allScenes.filter((id) => onlyScenes.includes(id)) : allScenes;
    for (const id of onlyScenes) if (!allScenes.includes(id)) fail('LAYOUT_SCENE_UNKNOWN', `--scene ${id}`, '原型中没有这个画面', '改成「状态画面」表中存在的画面编号');

    const probe = (sceneId) => page.evaluate((id) => {
      const root = document.querySelector(`[data-scene="${id}"]`);
      const screen = root?.querySelector('.vw-screen');
      if (!screen) return { error: '画面根元素 .vw-screen 不存在' };
      const sr = screen.getBoundingClientRect();
      // 祖先带 overflow 非 visible 的元素由浏览器裁剪，不算越界
      const clipped = (n) => {
        for (let a = n.parentElement; a && a !== screen; a = a.parentElement) {
          const o = getComputedStyle(a);
          if (o.overflowX !== 'visible' || o.overflowY !== 'visible') return true;
        }
        return false;
      };
      const describe = (n) => {
        const cls = String(n.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 4).join('.');
        const anno = n.getAttribute('data-anno');
        return `<${n.tagName.toLowerCase()}${anno ? ` data-anno="${anno}"` : ''}${cls ? ` class="${cls}"` : ''}>`;
      };
      const escape = [];
      for (const n of screen.querySelectorAll('*')) {
        const r = n.getBoundingClientRect();
        if (!r.width || !r.height || clipped(n)) continue;
        const over = Math.max(r.right - sr.right, sr.left - r.left);
        if (over > 1) escape.push({ el: describe(n), over: Math.round(over) });
      }
      const overlap = [];
      for (const c of screen.querySelectorAll('*')) {
        const cs = getComputedStyle(c);
        if (cs.display !== 'flex' && cs.display !== 'grid') continue;
        const kids = [...c.children].filter((k) => {
          const ks = getComputedStyle(k);
          if (ks.position === 'absolute' || ks.position === 'fixed') return false;
          if (ks.display === 'none' || ks.visibility === 'hidden') return false;
          const r = k.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        });
        for (let i = 0; i < kids.length; i++) {
          for (let j = i + 1; j < kids.length; j++) {
            const a = kids[i].getBoundingClientRect();
            const b = kids[j].getBoundingClientRect();
            const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (ox > 1 && oy > 1 && !kids[i].contains(kids[j]) && !kids[j].contains(kids[i])) {
              overlap.push({ parent: describe(c), a: describe(kids[i]), b: describe(kids[j]), ox: Math.round(ox), oy: Math.round(oy) });
            }
          }
        }
      }
      const images = [...screen.querySelectorAll('img')].filter((i) => i.naturalWidth === 0).map((i) => i.getAttribute('src')?.slice(0, 80) ?? '(无 src)');
      const icons = [...screen.querySelectorAll('iconify-icon')].filter((i) => !i.shadowRoot?.querySelector('svg')).map((i) => i.getAttribute('icon') ?? '(无 icon 属性)');
      return { clientWidth: screen.clientWidth, scrollWidth: screen.scrollWidth, escape: escape.slice(0, 8), overlap: overlap.slice(0, 8), images, icons };
    }, sceneId);

    for (const vw of viewports) {
      const btn = await page.$(`.vw-viewports button[title^="按 ${vw}"]`);
      if (!btn) {
        fail('LAYOUT_VIEWPORT_UNKNOWN', `--viewports ${vw}`, '查看器没有这个视口宽度', '只能取 1920、1440、1280，对应 @9xl:、@8xl:、@7xl: 容器查询');
        continue;
      }
      await btn.click();
      await page.waitForTimeout(200);
      for (const id of targets) {
        await page.click(`[data-scene-btn="${id}"]`);
        await page.waitForTimeout(180);
        const r = await probe(id);
        const where = `prototype.html ${id} @${vw}`;
        if (r.error) {
          fail('LAYOUT_NO_SCREEN', where, r.error, '每个画面里放一个 <div class="vw-screen">');
          continue;
        }
        if (r.clientWidth !== vw) fail('LAYOUT_WIDTH_MISMATCH', where, `画面宽度是 ${r.clientWidth}px，与视口 ${vw} 不一致`, '检查查看器视口切换是否正常；画面宽度由 --vw-w 设定');
        if (r.scrollWidth > r.clientWidth + 1) {
          const worst = r.escape.length ? `；越界元素：${r.escape.map((e) => `${e.el} 超出 ${e.over}px`).join('、')}` : '';
          fail('LAYOUT_OVERFLOW', where, `画面横向溢出 ${r.scrollWidth - r.clientWidth}px${worst}`, '改用 flex 收缩、min-w-0 或 truncate，把内容压进视口；设计规范禁止主工作区横向滚动');
        } else if (r.escape.length) {
          fail('LAYOUT_ESCAPE', where, `元素越出画面边界：${r.escape.map((e) => `${e.el} 超出 ${e.over}px`).join('、')}`, '调整该元素的宽度、定位或改用容器查询变体，使它在当前视口内不越界');
        }
        for (const o of r.overlap) fail('LAYOUT_OVERLAP', where, `同级元素重叠：${o.parent} 下 ${o.a} 与 ${o.b} 重叠 ${o.ox}×${o.oy}px`, '检查间距与负外边距，或把重叠的元素改为绝对定位并注明层级');
        for (const src of r.images) fail('LAYOUT_IMAGE_FAILED', where, `图片加载失败：${src}`, '改用可访问的图片地址（如 https://picsum.photos/seed/{词}/{宽}/{高}）；离线环境改用内联 data:image/svg+xml');
        for (const icon of r.icons) fail('LAYOUT_ICON_MISSING', where, `图标未解析：${icon}`, '确认图标名存在于该图标集，且打开原型时能访问 CDN');
        scenesReport.push({ scene: id, viewport: vw, clientWidth: r.clientWidth, scrollWidth: r.scrollWidth, escape: r.escape.length, overlap: r.overlap.length });
        if (shotDir) {
          await page.screenshot({ path: path.join(shotDir, `${id.replace(/[@]/g, '_')}@${vw}.png`), fullPage: false }).catch(() => {});
        }
      }
    }

    for (const e of [...new Set(consoleErrors)]) fail('LAYOUT_CONSOLE_ERROR', 'prototype.html', `浏览器控制台报错：${e}`, '修正画面或脚本中的运行时错误；图标、图片加载失败也会出现在这里');
    for (const r of failedRequests) fail('LAYOUT_REQUEST_FAILED', 'prototype.html', `资源加载失败：${r}`, '改为可访问的地址，或从画面中移除该资源');
  } finally {
    await browser.close();
  }

  const clean = scenesReport.filter((s) => !s.escape && !s.overlap && s.scrollWidth <= s.clientWidth + 1);
  return {
    ok: errors.length === 0,
    mode: 'layout',
    unit,
    proto: resolvedProto,
    zoom,
    viewports,
    scenes: scenesReport,
    clean: clean.length,
    checked: scenesReport.length,
    errors,
  };
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  let unitArg = '';
  let protoArg = '';
  let shotDir = '';
  const onlyScenes = [];
  let viewports = [1920, 1440, 1280];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--proto' && argv[i + 1]) protoArg = argv[++i];
    else if (argv[i] === '--scene' && argv[i + 1]) onlyScenes.push(argv[++i]);
    else if (argv[i] === '--viewports' && argv[i + 1]) viewports = argv[++i].split(',').map(Number).filter((n) => n > 0);
    else if (argv[i] === '--shot' && argv[i + 1]) shotDir = argv[++i];
    else if (!argv[i].startsWith('--') && !unitArg) unitArg = argv[i];
  }
  if (!unitArg && !protoArg) {
    console.log(JSON.stringify({ ok: false, mode: 'layout', unit: '', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: '用法：node check-view-layout.mjs <实现单元目录> [--proto <原型 html>] [--scene <画面编号>...] [--viewports 1920,1440,1280] [--shot <输出目录>]' }] }, null, 2));
    process.exit(1);
  }
  const report = await checkViewLayout({ unitDir: unitArg, protoPath: protoArg, onlyScenes, viewports, shotDir });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
