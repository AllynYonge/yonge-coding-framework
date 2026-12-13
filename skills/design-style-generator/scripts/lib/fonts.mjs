// 网页字体的共用逻辑：fonts.mjs（全量下载）、serve.mjs（按需缓存）、build.mjs（核对）都用它。
// 字体来自 Fontsource；FONTSOURCE_API、FONTSOURCE_CDN 环境变量可以换成别的地址（测试用本地服务器）。

import fs from 'node:fs';
import path from 'node:path';

export const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'emoji', 'math']);
const API = process.env.FONTSOURCE_API || 'https://api.fontsource.org/v1/fonts';
const CDN = process.env.FONTSOURCE_CDN || 'https://cdn.jsdelivr.net/npm/@fontsource';

// tokens 用到的字体族（去掉通用字体名）与字重；tokens 是 { type, values: { 模式: 值 } } 的列表
export function wantedFonts(tokens) {
  const used = (type) => [...new Set(tokens.filter((t) => t.type === type).flatMap((t) => Object.values(t.values).flat()))];
  return { families: used('fontFamily').filter((f) => !GENERIC.has(f)).sort(), weights: used('fontWeight').sort((a, b) => a - b) };
}

// 从 build/index.json 读 semantic token，算出要的字体
export const wantedFromIndex = (index) => wantedFonts(Object.values(index.tokens.semantic).flatMap((g) => g.tokens));

export const readFontsIndex = (fontsDir) => {
  const p = path.join(fontsDir, 'fonts.json');
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
};
// fonts.json 是否按当前 tokens 生成
export const isCurrent = (fontsIndex, wanted) => !!fontsIndex && JSON.stringify(fontsIndex.requested) === JSON.stringify(wanted);

const getJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} 返回 ${res.status}`);
  return res.json();
};

// 在 Fontsource 里查每个字体族，列出每个字重的字符分片（faces）和要下载的文件（files：本地相对路径 → 在线地址）
export async function planFonts(wanted) {
  const found = await Promise.all(wanted.families.map(async (family) => {
    const hit = (await getJson(`${API}?family=${encodeURIComponent(family)}`)).find((f) => f.family === family);
    return hit ? { family, meta: await getJson(`${API}/${hit.id}`) } : { family };
  }));
  const families = [];
  const faces = [];
  const files = {};
  for (const { family, meta } of found) {
    if (!meta) continue;
    const weights = wanted.weights.filter((w) => meta.variants[w]?.normal);
    families.push({ family, id: meta.id, version: meta.npmVersion, license: meta.license, weights, missingWeights: wanted.weights.filter((w) => !weights.includes(w)) });
    files[`${meta.id}/LICENSE`] = `${CDN}/${meta.id}@${meta.npmVersion}/LICENSE`;
    for (const w of weights) {
      // unicodeRange 的键是分片名（字符分片写成 [4]），没有字符范围的整包文件不用
      for (const [key, range] of Object.entries(meta.unicodeRange)) {
        const subset = key.replace(/^\[(.*)\]$/, '$1');
        const rel = `${meta.id}/${meta.id}-${subset}-${w}-normal.woff2`;
        files[rel] = meta.variants[w].normal[subset].url.woff2;
        faces.push({ family, weight: w, rel, range });
      }
    }
  }
  return { requested: wanted, families, skipped: found.filter((f) => !f.meta).map((f) => f.family), faces, files };
}

// 写 fonts.css、fonts.json、README.md。每个分片先找本地文件，本地没有时浏览器改用在线地址
export function writeFontsIndex(fontsDir, plan, complete) {
  fs.mkdirSync(fontsDir, { recursive: true });
  const css = plan.faces.map((f) => `@font-face {\n  font-family: '${f.family}';\n  font-style: normal;\n  font-display: swap;\n  font-weight: ${f.weight};\n  src: url(./${f.rel}) format('woff2'), url(${plan.files[f.rel]}) format('woff2');\n  unicode-range: ${f.range};\n}\n`).join('\n');
  fs.writeFileSync(path.join(fontsDir, 'fonts.css'), `/* 由 design-style-generator 根据 tokens.json 用到的字体生成，请勿手改。每个分片先用本地文件，本地没有时用 Fontsource 在线地址。许可证见各字体目录的 LICENSE。 */\n\n${css}`);
  fs.writeFileSync(path.join(fontsDir, 'fonts.json'), JSON.stringify({
    _comment: '由 design-style-generator 生成，请勿手改。requested 是生成时 tokens 用到的字体族与字重；complete 表示 files 里的文件已全部下载到本地。',
    requested: plan.requested, complete, families: plan.families, skipped: plan.skipped, files: plan.files,
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(fontsDir, 'README.md'), [
    '# 字体',
    '',
    '由 design-style-generator 生成，请勿手改。网页里引用 `assets/fonts/fonts.css`；字体文件按字符分片，浏览器只下载页面用到的分片，本地没有的分片改用 Fontsource 在线地址。',
    '',
    complete ? '全部分片已下载到本地。' : '分片还没有全部下载到本地：用 serve.mjs 打开预览时会自动补全，也可以运行 `fonts.mjs` 一次下载完。复制到其他项目前先确认 `fonts.json` 的 `complete` 为 `true`。',
    '',
    '| 字体 | 字重 | 许可证 | 目录 |',
    '|---|---|---|---|',
    ...plan.families.map((r) => `| ${r.family} | ${r.weights.join('、')}${r.missingWeights.length ? `（没有 ${r.missingWeights.join('、')}）` : ''} | ${r.license} | \`${r.id}/\` |`),
    ...(plan.skipped.length ? ['', `未下载（Fontsource 没有收录，只在本机安装了它的设备上显示）：${plan.skipped.join('、')}`] : []),
    '',
  ].join('\n'));
}

// 下载一个文件：先写临时文件再改名，中断后不会留下半个文件；几个进程同时下载同一个文件也不会冲突
export async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`返回 ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}-${Math.random().toString(36).slice(2)}.part`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
}
