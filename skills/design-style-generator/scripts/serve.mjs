#!/usr/bin/env node
// serve.mjs — 以 design-styles/ 为根启动本地静态服务器，打开风格的查看页 <slug>/web/。
// 用法：node serve.mjs <design-styles 目录> [--slug <风格>] [--port <端口>] [--no-open]
//   不给 --slug 时打开 manifest.json 的 active 风格；端口默认 4600，被占用时向上找空闲端口。
// 标准输出最后一行是 JSON：{ step, outcome, url, root }。Ctrl+C 停止。
// web-qa.mjs 通过 import { serve } 复用同一个服务器。
// 字体：请求 <风格>/assets/fonts/ 时，fonts.css 缺失或与 tokens 不一致就重新生成；本地没有的分片从 Fontsource 取回、存到本地再返回；
//   风格的字体还没全部下载时，在后台运行 fonts.mjs 补全。联网失败时返回 502，并在标准错误输出里说明。
// 网页内编辑：<风格>/__edit 接受 GET（探测，200 表示可编辑）和 POST {path, old, text}（把 path 文件里唯一的 old 段落换成 text，随后重跑 build.mjs；
//   build 报错时恢复原文并返回 422 与错误列表）。只允许 DESIGN.md、components/*/README.md、frameworks/*/README.md，只接受同源请求。

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sirv from 'sirv';
import { wantedFromIndex, readFontsIndex, isCurrent, planFonts, writeFontsIndex, download } from './lib/fonts.mjs';

const FONT_URL = /^\/([^/]+)\/assets\/fonts\/([^?]*)/;
const EDIT_URL = /^\/([a-z0-9-]+)\/__edit$/;
const EDITABLE_FILE = /^(DESIGN\.md|(components|frameworks)\/[a-z0-9-]+\/README\.md)$/;
const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const pending = new Map(); // 正在进行的生成与下载，同一件事只做一次
const backgroundStarted = new Set();
const once = (key, job) => {
  if (!pending.has(key)) pending.set(key, job().finally(() => pending.delete(key)));
  return pending.get(key);
};

// 字体请求先经过这里：确保 fonts.css 按当前 tokens 生成、请求的分片在本地，然后交给静态文件服务
async function prepareFont(root, slug, rel) {
  const styleDir = path.join(root, slug);
  const indexPath = path.join(styleDir, 'build', 'index.json');
  if (!fs.existsSync(indexPath)) return;
  const fontsDir = path.join(styleDir, 'assets', 'fonts');
  const wanted = wantedFromIndex(JSON.parse(fs.readFileSync(indexPath, 'utf8')));
  if (!isCurrent(readFontsIndex(fontsDir), wanted)) await once(`plan:${slug}`, async () => writeFontsIndex(fontsDir, await planFonts(wanted), false));
  const fontsIndex = readFontsIndex(fontsDir);
  // 每种 tokens 只启动一次后台补全；tokens 改了字体后会再启动
  const job = `${slug}:${JSON.stringify(wanted)}`;
  if (!fontsIndex.complete && !backgroundStarted.has(job)) {
    backgroundStarted.add(job);
    spawn(process.execPath, [fileURLToPath(new URL('./fonts.mjs', import.meta.url)), styleDir], { detached: true, stdio: 'ignore' }).unref();
  }
  const url = fontsIndex.files[rel];
  const file = path.join(fontsDir, rel);
  if (url && !fs.existsSync(file)) await once(`file:${file}`, () => download(url, file));
}

// ---------- 网页内编辑 ----------
const reply = (res, status, body) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});
const runBuild = (styleDir) => new Promise((resolve) => {
  execFile(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), styleDir], (error, stdout, stderr) => {
    const lines = stdout.trim().split('\n');
    resolve({ ok: !error, errors: error ? (JSON.parse(lines.at(-1)).errors ?? []) : [], stderr });
  });
});
// 保存按顺序执行：每次都是读文件、替换、build 的整套动作
let editQueue = Promise.resolve();

async function applyEdit(styleDir, rel, old, text) {
  const file = path.join(styleDir, rel);
  const current = fs.readFileSync(file, 'utf8');
  const at = current.indexOf(old);
  if (at < 0) return [409, { error: `${rel} 已在别处改动，找不到这一段的原文。刷新页面后再编辑` }];
  if (current.indexOf(old, at + 1) >= 0) return [409, { error: `这一段在 ${rel} 里出现了多次，无法确定要改哪一处` }];
  fs.writeFileSync(file, current.slice(0, at) + text + current.slice(at + old.length));
  const built = await runBuild(styleDir);
  if (built.ok) return [200, { ok: true }];
  fs.writeFileSync(file, current);
  await runBuild(styleDir);
  return [422, { error: `build.mjs 校验未通过，已恢复原文：${built.errors.join('；') || built.stderr.trim()}`, errors: built.errors }];
}

async function handleEdit(root, slug, req, res) {
  const host = req.headers.host ?? '';
  const styleDir = path.join(root, slug);
  if (!LOCAL_HOST.test(host)) return reply(res, 403, { error: '只接受本机地址的请求' });
  if (!fs.existsSync(path.join(styleDir, 'build', 'index.json'))) return reply(res, 404, { error: `没有风格 ${slug}，或它还没有运行 build.mjs` });
  if (req.method === 'GET') return reply(res, 200, { editable: true });
  if (req.method !== 'POST') return reply(res, 405, { error: '只支持 GET 和 POST' });
  if (req.headers.origin !== `http://${host}`) return reply(res, 403, { error: '只接受同源页面的请求' });
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return reply(res, 415, { error: '请求体必须是 application/json' });
  try {
    const { path: rel, old, text } = JSON.parse(await readBody(req));
    if (typeof rel !== 'string' || !EDITABLE_FILE.test(rel)) return reply(res, 400, { error: `不允许编辑 ${rel}；可编辑：DESIGN.md、components/*/README.md、frameworks/*/README.md` });
    if (typeof old !== 'string' || !old.trim() || typeof text !== 'string') return reply(res, 400, { error: '需要非空的 old 和字符串 text' });
    const job = editQueue.then(() => applyEdit(styleDir, rel, old, text));
    editQueue = job.catch(() => {});
    const [status, body] = await job;
    reply(res, status, body);
  } catch (e) {
    console.error(`保存失败 ${req.url}：${e.message}`);
    reply(res, 500, { error: e.message });
  }
}

export async function serve(root, port = 4600) {
  const files = sirv(root, { dev: true });
  const handler = async (req, res) => {
    // 浏览器会自动请求 /favicon.ico，风格目录里没有它，返回空响应，免得控制台出现 404
    if (req.url === '/favicon.ico') return res.writeHead(204).end();
    const edit = req.url.match(EDIT_URL);
    if (edit) return handleEdit(root, edit[1], req, res);
    const font = req.url.match(FONT_URL);
    if (font) {
      try {
        await prepareFont(root, decodeURIComponent(font[1]), decodeURIComponent(font[2]));
      } catch (e) {
        console.error(`字体准备失败 ${req.url}：${e.cause?.code || e.message}（本地没有这个文件，在线也取不到；检查网络后重新打开）`);
        return res.writeHead(502).end();
      }
    }
    files(req, res);
  };
  for (let p = port; p < port + 50; p++) {
    const server = http.createServer(handler);
    const ok = await new Promise((resolve) => {
      server.once('error', () => resolve(false));
      server.listen(p, '127.0.0.1', () => resolve(true));
    });
    if (ok) return { server, url: `http://127.0.0.1:${p}/` };
  }
  throw new Error(`${port}～${port + 49} 端口都被占用，用 --port 指定其他端口`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
  const root = args.find((a, i) => !a.startsWith('--') && !['--slug', '--port'].includes(args[i - 1]));
  if (!root) {
    console.error('用法：node serve.mjs <design-styles 目录> [--slug <风格>] [--port <端口>] [--no-open]');
    process.exit(2);
  }
  const manifestPath = path.join(root, 'manifest.json');
  const slug = opt('--slug') || (fs.existsSync(manifestPath) && JSON.parse(fs.readFileSync(manifestPath, 'utf8')).active);
  if (!slug) {
    console.error(`找不到要打开的风格：${manifestPath} 没有 active，请用 --slug 指定`);
    process.exit(2);
  }
  if (!fs.existsSync(path.join(root, slug, 'web', 'index.html'))) {
    console.error(`${path.join(root, slug, 'web', 'index.html')} 不存在：这个风格没有网页产物，或还没运行 build.mjs`);
    process.exit(2);
  }
  const { url } = await serve(path.resolve(root), Number(opt('--port') || 4600));
  const page = `${url}${slug}/web/`;
  console.log(`查看页：${page}（Ctrl+C 停止）`);
  console.log(JSON.stringify({ step: 'serve', outcome: 'running', url: page, root: path.resolve(root) }));
  if (!args.includes('--no-open')) execFile(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [page]);
}
