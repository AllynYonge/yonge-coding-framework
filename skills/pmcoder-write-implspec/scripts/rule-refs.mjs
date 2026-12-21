import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import { toString as mdText } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';
import GithubSlugger from 'github-slugger';

// 规则引用：spec.md 中指向 proposal.md 的 FEAT-x、FEAT-x/BR-yy 一律写成「变更名:FEAT-x/BR-yy」
// FEAT、BR 编号只在各自的 proposal.md 内有效，不同变更的编号会重复，变更名指明出处
// 变更名取 changes/ 下的目录名；归档后目录名带日期前缀，变更名取去掉日期的部分

export const REF = /(?<![\w-])(?:([a-z0-9][a-z0-9-]*):)?(FEAT-\d+(?:\/BR-\d+)?|BR-\d+)/g;

const parse = (src) => unified().use(remarkParse).use(remarkGfm).parse(src);
const start = (n) => n.position.start.offset;
const end = (n) => n.position.end.offset;

export const changeName = (dirName) => dirName.replace(/^\d{4}-\d{2}-\d{2}-/, '');

export function workspaceRoot(from) {
  let candidate = null;
  for (let d = path.resolve(from); ; d = path.dirname(d)) {
    if (path.basename(d) === 'specs' && existsSync(path.join(d, 'index.md'))) return path.dirname(d);
    if (path.basename(d) === 'changes' && path.basename(path.dirname(d)) !== 'changes') candidate ??= path.dirname(d);
    if (path.basename(d) === 'features' && path.basename(path.dirname(d)) === 'specs') candidate ??= path.resolve(d, '../..');
    if (path.dirname(d) === d) return candidate;
  }
}

// 独立目录中的规范按 PMCODER_ROOT 环境变量定位工作区根目录
export function envWorkspaceRoot(cwd = process.cwd()) {
  if (!process.env.PMCODER_ROOT) return null;
  const candidate = path.resolve(cwd, process.env.PMCODER_ROOT);
  return existsSync(candidate) ? candidate : null;
}

// 文件所在的变更：changes/{name}/ 或 changes/archive/{日期-name}/ 之下；主规范等其他位置返回 null
export function ownChange(file) {
  const root = workspaceRoot(file);
  if (!root) return null;
  const parts = path.relative(root, path.resolve(file)).split(path.sep);
  if (parts[0] !== 'changes') return null;
  const at = parts[1] === 'archive' ? 2 : 1;
  if (parts.length <= at + 1) return null;
  return { name: changeName(parts[at]), dir: path.join(root, ...parts.slice(0, at + 1)) };
}

// 变更名对应的目录：进行中的变更与已归档的变更各算一个
export function findChange(workspace, name) {
  const root = path.join(workspace, 'changes');
  const archive = path.join(root, 'archive');
  const hits = [];
  if (name !== 'archive' && existsSync(path.join(root, name))) hits.push(path.join(root, name));
  if (existsSync(archive)) for (const e of readdirSync(archive, { withFileTypes: true })) if (e.isDirectory() && changeName(e.name) === name) hits.push(path.join(archive, e.name));
  return hits;
}

const ruleHtml = (src) => String(unified().use(remarkParse).use(remarkGfm).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeStringify, { allowDangerousHtml: true }).processSync(src)).trim();

// proposal.md 中的能力与规则：FEAT 编号 -> GitHub 风格锚点（按全文标题顺序生成，重名标题的后缀与渲染器一致）；FEAT-x/BR-yy -> 规则正文 HTML
// 能力是标题以 FEAT-x 开头的一至三级标题，规则是其下以「BR-yy：」开头的列表项
export function readProposal(changeDir) {
  const file = path.join(changeDir, 'proposal.md');
  if (!existsSync(file)) return null;
  return { file, ...proposalRules(readFileSync(file, 'utf8')) };
}

export function proposalRules(md) {
  const slugger = new GithubSlugger();
  const anchors = new Map();
  const rules = new Map();
  const duplicates = [];
  let feat = '';
  visit(parse(md), (n) => {
    if (n.type === 'heading') {
      const slug = slugger.slug(mdText(n));
      if (n.depth > 3) return;
      feat = mdText(n).match(/^(FEAT-\d+)/)?.[1] ?? '';
      if (feat && anchors.has(feat)) duplicates.push(feat);
      if (feat) anchors.set(feat, slug);
    } else if (n.type === 'listItem' && feat) {
      const p = n.children[0];
      const raw = p?.type === 'paragraph' ? md.slice(start(p), end(p)) : '';
      const wrapped = raw.match(/^(?:(\*\*|__|`)(BR-\d+)\1\s*[：:]|(\*\*|__)(BR-\d+)[：:]\s*\3)\s*([\s\S]*)$/);
      const openWrap = !wrapped && raw.match(/^(\*\*|__)(BR-\d+)[：:]\s*([\s\S]*)$/);
      const plain = !wrapped && !openWrap && raw.match(/^(BR-\d+)[：:]\s*([\s\S]*)$/);
      const brId = wrapped ? (wrapped[2] || wrapped[4]) : openWrap ? openWrap[2] : plain?.[1];
      const body = wrapped ? wrapped[5] : openWrap ? `${openWrap[1]}${openWrap[3]}` : plain?.[2];
      if (brId) {
        const key = `${feat}/${brId}`;
        if (rules.has(key)) duplicates.push(key);
        rules.set(key, ruleHtml(body));
      }
    }
  });
  return { anchors, rules, duplicates };
}

// 收集文本与行内代码中的规则引用，围栏代码块不扫描
// 位于链接内的引用带 url：来源变更由前缀确定，没有前缀时由指向 proposal.md 的链接地址确定
export function scanRefs(tree, md) {
  const out = [];
  let heading = '';
  const walk = (n, url) => {
    if (n.type === 'heading') heading = mdText(n).trim();
    if (n.type === 'text' || n.type === 'inlineCode') {
      for (const m of md.slice(start(n), end(n)).matchAll(REF)) {
        out.push({ at: start(n) + m.index, raw: m[0], prefix: m[1] ?? '', local: m[2], url, code: n.type === 'inlineCode', whole: n.type === 'inlineCode' && n.value === m[0], from: start(n), to: end(n), heading });
      }
      return;
    }
    for (const c of n.children ?? []) walk(c, n.type === 'link' ? n.url : url);
  };
  walk(tree, null);
  return out;
}

const changeOfUrl = (url, specPath) => {
  const file = decodeURI(url.split('#')[0]);
  return path.basename(file) === 'proposal.md' ? changeName(path.basename(path.dirname(path.resolve(path.dirname(specPath), file)))) : '';
};

// 核对 md 中全部规则引用并定位到来源 proposal.md
// specPath 是 md 所属规范文件的真实位置，用于找到资料根目录与本变更；label 用于错误位置的文档称呼
// refs 中解析成功的引用带 key（变更名:FEAT-x/BR-yy）、change、anchor、proposalFile；rules 是本次涉及的全部 proposal 的规则正文，键同 key
export function resolveRefs({ md, tree, specPath, label = 'spec.md' }) {
  const structRoot = workspaceRoot(specPath);
  const standalone = !structRoot && process.env.PMCODER_PROPOSAL;
  const root = structRoot ?? (!standalone ? envWorkspaceRoot() : null);
  const source = standalone && path.resolve(standalone);
  const own = source ? { name: path.basename(source, '.md').replace(/-proposal$/, ''), dir: path.dirname(source) } : ownChange(specPath);
  const errors = [];
  const proposals = new Map();
  if (source) proposals.set(own.dir, { file: source, ...proposalRules(readFileSync(source, 'utf8')) });
  const load = (dir) => proposals.get(dir) ?? proposals.set(dir, readProposal(dir) ?? false).get(dir);
  const refs = scanRefs(tree, md).map((r) => {
    const where = `${label}「${r.heading}」第 ${md.slice(0, r.at).split('\n').length} 行`;
    const fail = (code, message, fix) => (errors.push({ code, where, message, fix }), r);
    const change = r.prefix || (r.url ? changeOfUrl(r.url, specPath) : '');
    if (!change) return fail('REF_UNPREFIXED', `${r.raw} 没有写变更名前缀`, `写成「变更名:${r.local}」，变更名取 changes/ 下的目录名${own ? `；本变更的引用写成「${own.name}:${r.local}」` : ''}`);
    const dirs = root ? findChange(root, change) : source && change === own.name ? [own.dir] : [];
    if (dirs.length > 1) return fail('REF_AMBIGUOUS_CHANGE', `变更 ${change} 对应多个目录：${dirs.map((d) => path.relative(root, d)).join('、')}`, '同名变更只保留一个目录');
    if (!dirs.length) return fail('REF_UNKNOWN_CHANGE', `${r.raw} 的变更 ${change} 不在当前资料库的 changes/ 或 changes/archive/ 中`, '核对变更名拼写；归档后的变更名不带日期前缀');
    const proposal = load(dirs[0]);
    if (!proposal) return fail('REF_UNKNOWN_RULE', `变更 ${change} 没有 proposal.md`, `核对变更名，或在 ${path.relative(root, dirs[0])}/ 下补上 proposal.md`);
    const feat = r.local.match(/^FEAT-\d+/)?.[0];
    if (proposal.duplicates.includes(feat) || proposal.duplicates.includes(r.local)) return fail('REF_DUPLICATE', r.raw, '核对来源变更中重复的能力或规则编号');
    if (!feat) return fail('REF_UNKNOWN_RULE', `${r.raw} 缺少 FEAT 编号`, `写成「${change}:FEAT-x/${r.local}」`);
    if (!(r.local === feat ? proposal.anchors.has(feat) : proposal.rules.has(r.local))) return fail('REF_UNKNOWN_RULE', `引用的 ${r.raw} 不在 ${change} 的 proposal.md 中`, `核对 ${change} 的 proposal.md 第四章中的 FEAT-x/BR-xx 编号，或修正引用`);
    return { ...r, change, key: `${change}:${r.local}`, anchor: proposal.anchors.get(feat), proposalFile: proposal.file };
  });
  const ownProposal = own ? load(own.dir) : null;
  const rules = {};
  for (const [dir, p] of proposals) if (p) {
    const prefix = source ? own.name : changeName(path.basename(dir));
    for (const [k, html] of p.rules) rules[prefix + ':' + k] = html;
  }
  return { refs, errors, rules, own: own && { ...own, proposalFile: ownProposal ? ownProposal.file : '' } };
}

// 把还不是链接的规则引用改写成指向来源 proposal.md 的链接，链接文字保留完整引用，规则引用链接到所属 FEAT 章节
// 行内代码整体是一个引用时，整段行内代码作为链接文字；行内代码里夹着其他内容时不改写。链接路径相对 outFile 计算
export function linkRefs(md, refs, outFile) {
  const dir = path.dirname(path.resolve(outFile));
  const edits = refs
    .filter((r) => r.key && !r.url && (!r.code || r.whole))
    .map((r) => {
      const href = path.relative(dir, r.proposalFile).split(path.sep).join('/') + (r.anchor ? `#${r.anchor}` : '');
      const [at, to] = r.code ? [r.from, r.to] : [r.at, r.at + r.raw.length];
      return { at, to, text: `[${md.slice(at, to)}](${href})` };
    })
    .sort((x, y) => y.at - x.at);
  for (const e of edits) md = md.slice(0, e.at) + e.text + md.slice(e.to);
  return { md, linked: edits.length };
}
