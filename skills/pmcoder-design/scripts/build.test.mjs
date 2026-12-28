import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { compile } from 'tailwindcss';
import { chromium } from 'playwright-core';

const converter = fileURLToPath(new URL('./build.mjs', import.meta.url));
const token = (type, value) => ({ $type: type, $value: value });
const group = (type, values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, token(type, value)]));
// 给 semantic 的每个分组和 token 补上 $description（build.mjs 要求必填）
const describe = (node, trail = []) => {
  if (!node.$description) node.$description = `${trail.join('.') || 'semantic'} 的用途`;
  if (!('$value' in node)) for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) describe(v, [...trail, k]);
  return node;
};

// DESIGN.md 的两张清单表；英文名对应单元文件夹，框架表的「屏幕」列登记屏幕
const UNITS = { components: ['button'], frameworks: ['list-page'] };
const DESIGN = `# 转换验证（conversion-test）

## 设计原则

- 示例原则

## 五层规则

### 布局骨架

#### 框架清单

| 框架 | 英文名 | 屏幕 |
|---|---|---|
| 列表页 | \`list-page\` | \`order-list\` |

### 组件形态

#### 组件清单

| 分类 | 组件 | 英文名 |
|---|---|---|
| 表单与输入 | 按钮 | \`button\` |
`;

function fixture() {
  const input = {
    meta: { name: '转换验证', slug: 'conversion-test', modes: ['light', 'dark', 'sepia'], defaultMode: 'light', styleFreedom: 'high' },
    primitive: {
      color: {
        paper: token('color', { light: '#FFFFFF', dark: '#101820', sepia: '#EDE0C8' }),
        ink: token('color', '#182030'),
        accent: token('color', { light: '#1F5FD1', dark: '#7FA8F0', sepia: '#1F5FD1' }),
        unused: token('color', '#ABCDEF'),
      },
      font: group('fontFamily', { body: ['Noto Sans SC', 'sans-serif'] }),
      'font-size': group('dimension', { body: 14 }),
      'font-weight': group('fontWeight', { medium: 500 }),
      'line-height': group('number', { body: 1.5 }),
      radius: group('dimension', { md: 6 }),
      space: group('dimension', { compact: 7 }),
      size: group('dimension', { icon: 18 }),
      'border-width': group('dimension', { hairline: 1 }),
      shadow: group('shadow', { soft: 'none' }),
      motion: { duration: group('duration', { quick: 80 }), ease: group('cubicBezier', { smooth: [0.2, 0, 0, 1] }) },
      opacity: group('number', { muted: 0.6 }),
    },
    semantic: {
      color: {
        ...group('color', {
          bg: '{primitive.color.paper}', surface: '{semantic.color.bg}', 'surface-alt': '{semantic.color.bg}',
          text: '{primitive.color.ink}', 'text-muted': '{semantic.color.text}', 'text-on-accent': '#FFFFFF',
          border: '#667788', 'border-strong': '#445566', accent: '{primitive.color.accent}',
          'accent-hover': '{semantic.color.accent}', 'focus-ring': '{semantic.color.accent}',
          success: '#1E7F4F', warning: '#A15C00', danger: '#C0362C', info: '{semantic.color.accent}',
        }),
      },
      font: group('fontFamily', { heading: ['Noto Sans SC', 'sans-serif'], body: ['Noto Sans SC', 'sans-serif'], mono: ['Noto Sans SC', 'monospace'] }),
      'font-size': group('dimension', { xs: 11, sm: 12, md: { light: 14, dark: 16, sepia: 15 }, lg: 18, xl: 24, '2xl': 32 }),
      'font-weight': group('fontWeight', { regular: 400, medium: 500, bold: 700 }),
      'line-height': group('number', { tight: 1.2, body: 1.5 }),
      radius: group('dimension', { sm: 0, md: { light: 6, dark: 8, sepia: 6 }, lg: 12, panel: 28 }),
      space: group('dimension', { 1: 4, 2: 8, 3: { light: 13, dark: 15, sepia: 13 }, 4: 16, 6: 24, 8: 32, compact: 7 }),
      size: group('dimension', { sidebar: { light: 272, dark: 300, sepia: 272 }, control: 36 }),
      layout: group('dimension', { content: 960 }),
      'border-width': group('dimension', { thin: 1, thick: { light: 2, dark: 3, sepia: 2 } }),
      shadow: group('shadow', { sm: 'none', md: { light: { offsetX: 0, offsetY: 2, blur: 8, color: '#18203033' }, dark: { offsetX: 0, offsetY: 4, blur: 12, color: '#00000066' }, sepia: 'none' } }),
      motion: { duration: group('duration', { fast: { light: 120, dark: 180, sepia: 120 }, normal: 240 }), ease: group('cubicBezier', { standard: [0.2, 0, 0, 1] }) },
      opacity: group('number', { disabled: 0.45 }),
      component: { navigation: { gutter: token('dimension', 19) } },
    },
  };
  describe(input.semantic);
  return input;
}

// 在临时目录里搭一个风格目录：tokens.json + DESIGN.md + 单元 README，可选 web/ 与 pencil/
function convert(t, input, { design = DESIGN, units = UNITS, readme = null, web = false, pencil = false } = {}) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'design-style-build-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const dir = path.join(parent, input.meta.slug);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'tokens.json'), JSON.stringify(input));
  if (design !== null) fs.writeFileSync(path.join(dir, 'DESIGN.md'), design);
  for (const [kind, names] of Object.entries(units)) {
    for (const en of names) {
      fs.mkdirSync(path.join(dir, kind, en), { recursive: true });
      fs.writeFileSync(path.join(dir, kind, en, 'README.md'), readme ?? `# ${en}\n\n规则正文。\n`);
    }
  }
  if (web) {
    fs.mkdirSync(path.join(dir, 'web'));
    fs.writeFileSync(path.join(dir, 'components', 'button', 'preview.html'), '<!doctype html><button>按钮</button>');
    fs.mkdirSync(path.join(dir, 'frameworks', 'list-page', 'screens'));
    fs.writeFileSync(path.join(dir, 'frameworks', 'list-page', 'screens', 'order-list.html'), '<!doctype html><html><head><meta name="viewport" content="width=1728"></head><body><main>订单</main></body></html>');
  }
  if (pencil) fs.mkdirSync(path.join(dir, 'pencil'));
  const run = () => spawnSync(process.execPath, [converter, dir], { encoding: 'utf8' });
  const result = run();
  const read = (name) => fs.readFileSync(path.join(dir, 'build', name), 'utf8');
  return { ...result, dir, read, parent, run };
}

function declarations(css, selector) {
  const rules = [];
  postcss.parse(css).walkRules((rule) => { if (rule.selector === selector) rules.push(rule); });
  assert.equal(rules.length, 1, selector);
  const result = new Map();
  rules[0].walkDecls((decl) => {
    assert.equal(result.has(decl.prop), false, `重复声明 ${decl.prop}`);
    result.set(decl.prop, decl.value);
  });
  return result;
}

function variableNames(input) {
  const names = [];
  const walk = (node, trail) => {
    if ('$value' in node) names.push(`--ds-${trail.join('-')}`);
    else for (const [key, value] of Object.entries(node)) if (!key.startsWith('$')) walk(value, [...trail, key]);
  };
  walk(input.primitive, ['primitive']);
  walk(input.semantic, []);
  return names.sort();
}

async function compileTheme(css, candidates) {
  const tailwindPath = fileURLToPath(import.meta.resolve('tailwindcss/index.css'));
  const compiler = await compile(`@import "tailwindcss";\n${css}`, {
    loadStylesheet: async (id, base) => {
      const stylesheet = id === 'tailwindcss' ? tailwindPath : path.resolve(base, id);
      return { path: stylesheet, base: path.dirname(stylesheet), content: fs.readFileSync(stylesheet, 'utf8') };
    },
  });
  return compiler.build(candidates);
}

test('两份 CSS 在每种模式都完整导出基础值、语义值及额外组件值', (t) => {
  const input = fixture();
  const output = convert(t, input);
  assert.equal(output.status, 0, output.stdout + output.stderr);
  for (const file of ['tokens.css', 'tailwind-theme.css']) {
    const css = output.read(file);
    for (const mode of input.meta.modes) {
      const selector = mode === input.meta.defaultMode ? `:root, [data-theme="${mode}"]` : `[data-theme="${mode}"]`;
      const values = declarations(css, selector);
      assert.deepEqual([...values.keys()].filter((key) => key.startsWith('--ds-')).sort(), variableNames(input));
      assert.equal(values.get('--ds-primitive-color-unused'), '#ABCDEF');
      assert.equal(values.get('--ds-component-navigation-gutter'), '19px');
      assert.equal(values.get('--ds-opacity-disabled'), '0.45');
      assert.equal(values.get('--ds-color-surface'), values.get('--ds-primitive-color-paper'));
      assert.equal(values.has('--ds-meta-name'), false);
      assert.deepEqual([...values], [...declarations(output.read('tokens.css'), selector)]);
    }
  }
  const pencil = JSON.parse(output.read('pencil-variables.json'));
  assert.equal(Object.keys(pencil.variables).some((name) => name.startsWith('primitive-')), false);
  assert.match(output.read('report.md'), /primitive token 数/);
  assert.match(output.read('report.md'), /semantic.component.navigation.gutter/);
});

test('Tailwind 实际编译全部映射类别并保留非等差间距的准确值', async (t) => {
  const output = convert(t, fixture());
  assert.equal(output.status, 0, output.stdout);
  const candidates = ['bg-bg', 'text-text-muted', 'font-body', 'text-md', 'font-medium', 'leading-body', 'rounded-md', 'shadow-md', 'ease-standard', 'p-3', 'gap-compact', 'p-9', 'w-size-sidebar', 'h-size-control', 'border-thick', 'duration-fast', 'hover:border-thick', 'dark:duration-fast', 'bg-primitive-unused', 'font-primitive-body', 'text-primitive-body', 'font-primitive-medium', 'leading-primitive-body', 'rounded-primitive-md', 'shadow-primitive-soft', 'ease-primitive-smooth', 'p-primitive-compact', 'w-primitive-size-icon', 'border-primitive-hairline', 'duration-primitive-quick'];
  const css = await compileTheme(output.read('tailwind-theme.css'), candidates);
  const ast = postcss.parse(css);
  const classes = new Set();
  ast.walkRules((rule) => {
    selectorParser((selectors) => selectors.walkClasses((node) => classes.add(node.value))).processSync(rule.selector);
  });
  for (const candidate of candidates) assert.equal(classes.has(candidate), true, `未编译工具类 ${candidate}`);
  assert.equal(declarations(css, '.p-3').get('padding'), 'var(--ds-space-3)');
  assert.equal(declarations(css, '.w-size-sidebar').get('width'), 'var(--ds-size-sidebar)');
  assert.equal(declarations(css, '.border-thick').get('border-width'), 'var(--ds-border-width-thick)');
  assert.equal(declarations(css, '.duration-fast').get('transition-duration'), 'var(--ds-motion-duration-fast)');
  assert.equal(declarations(css, '.shadow-md').get('--tw-shadow'), 'var(--ds-shadow-md)');
  assert.match(css, /hover/);
  assert.match(css, /data-theme="dark"/);
});

test('浏览器验证两份 CSS 的主题切换、嵌套主题及工具类计算值', async (t) => {
  const output = convert(t, fixture());
  assert.equal(output.status, 0, output.stdout);
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const candidates = ['bg-bg', 'text-md', 'p-3', 'w-size-sidebar', 'h-size-control', 'rounded-md', 'shadow-md', 'border-thick', 'duration-fast'];
  const compiled = await compileTheme(output.read('tailwind-theme.css'), candidates);
  for (const css of [output.read('tokens.css') + '\n#probe { background-color: var(--ds-color-bg); font-size: var(--ds-font-size-md); padding: var(--ds-space-3); width: var(--ds-size-sidebar); height: var(--ds-size-control); border-radius: var(--ds-radius-md); box-shadow: var(--ds-shadow-md); border-width: var(--ds-border-width-thick); transition-duration: var(--ds-motion-duration-fast); }', compiled]) {
    await page.setContent(`<style>${css}\n#probe { border-style: solid; box-sizing: border-box; transition-property: none; }</style><div id="parent"><div id="probe" class="${candidates.join(' ')}"></div></div>`);
    const expected = {
      light: { backgroundColor: 'rgb(255, 255, 255)', fontSize: '14px', padding: '13px', width: '272px', height: '36px', borderRadius: '6px', borderTopWidth: '2px', transitionDuration: '0.12s' },
      dark: { backgroundColor: 'rgb(16, 24, 32)', fontSize: '16px', padding: '15px', width: '300px', height: '36px', borderRadius: '8px', borderTopWidth: '3px', transitionDuration: '0.18s' },
      sepia: { backgroundColor: 'rgb(237, 224, 200)', fontSize: '15px', padding: '13px', width: '272px', height: '36px', borderRadius: '6px', borderTopWidth: '2px', transitionDuration: '0.12s' },
    };
    for (const mode of ['dark', 'sepia', 'light']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, mode);
      const actual = await page.locator('#probe').evaluate((el, keys) => Object.fromEntries(keys.map((key) => [key, getComputedStyle(el)[key]])), Object.keys(expected[mode]));
      assert.deepEqual(actual, expected[mode]);
      const shadow = await page.locator('#probe').evaluate((el) => getComputedStyle(el).boxShadow);
      if (mode === 'sepia') assert.ok(shadow === 'none' || shadow.includes('0px 0px 0px 0px'), shadow);
      else assert.ok(shadow.includes(mode === 'dark' ? '4px 12px' : '2px 8px'), shadow);
    }
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
      document.querySelector('#parent').dataset.theme = 'light';
    });
    assert.equal(await page.locator('#probe').evaluate((el) => getComputedStyle(el).backgroundColor), expected.light.backgroundColor);
  }
});

for (const [label, mutate, message] of [
  ['扁平化路径冲突', (input) => { input.semantic['component-navigation-gutter'] = token('dimension', 23); }, /CSS 变量名称冲突/],
  ['基础值与语义值名称冲突', (input) => { input.semantic['primitive-color-paper'] = token('color', '#FFFFFF'); }, /CSS 变量名称冲突/],
  ['Tailwind 映射名称冲突', (input) => { input.semantic.space['size-sidebar'] = token('dimension', 20); }, /Tailwind 名称冲突/],
  ['未引用基础值的非法类型', (input) => { input.primitive.color.unused.$type = 'unsupported'; }, /未知或缺少 \$type/],
  ['基础值缺少主题', (input) => { delete input.primitive.color.paper.$value.sepia; }, /缺少模式「sepia」/],
  ['循环引用', (input) => { input.primitive.color.unused.$value = '{primitive.color.unused}'; }, /别名循环引用/],
  ['非法变量名称', (input) => { input.semantic['bad key'] = token('number', 1); }, /token 路径只能包含/],
  ['语义 token 缺少用途', (input) => { delete input.semantic.color.accent.$description; }, /semantic\.color\.accent：缺少 \$description/],
  ['语义分组缺少用途', (input) => { delete input.semantic.radius.$description; }, /semantic\.radius：分组缺少 \$description/],
]) {
  test(`${label}必须明确失败并指出原因`, (t) => {
    const input = fixture();
    mutate(input);
    const output = convert(t, input);
    assert.equal(output.status, 1, output.stdout);
    assert.match(output.stdout, message);
    assert.equal(fs.existsSync(path.join(output.dir, 'build', 'tokens.css')), false);
    assert.equal(fs.existsSync(path.join(output.dir, 'build', 'tailwind-theme.css')), false);
  });
}

test('重新生成遇到非法基础值时删除旧产物并返回可读取的失败结果', (t) => {
  const input = fixture();
  const output = convert(t, input);
  assert.equal(output.status, 0, output.stdout);
  input.primitive.color.unused.$value = 'invalid-color';
  fs.writeFileSync(path.join(output.dir, 'tokens.json'), JSON.stringify(input));
  const result = spawnSync(process.execPath, [converter, output.dir], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stdout);
  const summary = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(summary.outcome, 'failed');
  assert.deepEqual(summary.completed, ['build/report.md']);
  assert.equal(summary.counts.cssVariables, 0);
  assert.ok(summary.errors.some((message) => message.includes('primitive-color-unused')));
  for (const file of ['tokens.css', 'tailwind-theme.css', 'pencil-variables.json']) {
    assert.equal(fs.existsSync(path.join(output.dir, 'build', file)), false);
  }
});

test('默认深色模式仍提供 dark 变体且允许完全使用直接语义值', async (t) => {
  const input = fixture();
  input.meta.defaultMode = 'dark';
  const output = convert(t, input);
  assert.equal(output.status, 0, output.stdout);
  assert.match(output.read('tailwind-theme.css'), /@custom-variant dark/);
  assert.equal(declarations(output.read('tokens.css'), ':root, [data-theme="dark"]').get('--ds-color-bg'), '#101820');
  const css = await compileTheme(output.read('tailwind-theme.css'), ['dark:bg-accent']);
  assert.match(css, /dark\\:bg-accent/);
  const direct = fixture();
  for (const [name, value] of Object.entries(direct.semantic.color)) {
    if (typeof value.$value === 'string' && value.$value.startsWith('{')) direct.semantic.color[name] = token('color', '#182030');
  }
  delete direct.primitive;
  describe(direct.semantic);
  const directOutput = convert(t, direct);
  assert.equal(directOutput.status, 0, directOutput.stdout);
  assert.equal([...declarations(directOutput.read('tokens.css'), ':root, [data-theme="light"]').keys()].some((name) => name.startsWith('--ds-primitive-')), false);
});

test('用途写进 CSS 注释，下游读 CSS 就能知道变量用在哪里', (t) => {
  const input = fixture();
  input.semantic.color.accent.$description = '主操作底色';
  const output = convert(t, input);
  assert.equal(output.status, 0, output.stdout);
  for (const file of ['tokens.css', 'tailwind-theme.css']) assert.match(output.read(file), /--ds-color-accent: #1F5FD1; \/\* 主操作底色 \*\//);
  // 只在默认模式的块里写一次，其他模式不重复
  assert.equal(output.read('tokens.css').match(/主操作底色/g).length, 1);
});

test('layout 与 size 分开，各自映射成 Tailwind 尺寸类', async (t) => {
  const output = convert(t, fixture());
  assert.equal(output.status, 0, output.stdout);
  const css = await compileTheme(output.read('tailwind-theme.css'), ['max-w-layout-content', 'w-size-control']);
  assert.equal(declarations(css, '.max-w-layout-content').get('max-width'), 'var(--ds-layout-content)');
});

test('index.json 登记全部单元，下游按 version 与 hash 判断哪些需要同步', (t) => {
  const output = convert(t, fixture());
  assert.equal(output.status, 0, output.stdout);
  const index = JSON.parse(output.read('index.json'));
  assert.equal(index.entry, 'DESIGN.md');
  assert.deepEqual(index.units.components.map((u) => [u.en, u.name, u.category, u.readme]), [['button', '按钮', '表单与输入', 'components/button/README.md']]);
  assert.deepEqual(index.units.frameworks.map((u) => [u.en, u.name, u.summary]), [['list-page', '列表页', '规则正文。']]);
  assert.deepEqual(index.units.frameworks[0].screens.map((s) => s.en), ['order-list']);
  assert.ok(index.files.includes('DESIGN.md') && index.files.includes('build/index.json'));
  assert.equal(index.tokens.semantic.color.tokens.find((x) => x.name === 'color-accent').tailwind, '--color-accent');
  // 只改一个单元的 README：version 和这个单元的 hash 变，其他单元与 tokens 的 hash 不变
  fs.writeFileSync(path.join(output.dir, 'frameworks', 'list-page', 'README.md'), '# list-page\n\n改过的规则。\n');
  assert.equal(output.run().status, 0);
  const next = JSON.parse(output.read('index.json'));
  assert.notEqual(next.version, index.version);
  assert.notEqual(next.units.frameworks[0].hash, index.units.frameworks[0].hash);
  assert.equal(next.units.components[0].hash, index.units.components[0].hash);
  assert.equal(next.hashes.tokens, index.hashes.tokens);
  const manifest = JSON.parse(fs.readFileSync(path.join(output.parent, 'manifest.json'), 'utf8'));
  assert.equal(manifest.styles[0].usage, `${path.basename(output.parent)}/conversion-test/DESIGN.md`);
});

for (const [label, options, message] of [
  ['README 标题后没有说明句', { units: UNITS, readme: '# button\n\n## 规则\n' }, /第一段必须是说明/],
  ['清单里登记了但没有 README', { units: { ...UNITS, components: [] } }, /找不到 components\/button\/README\.md/],
  ['有文件夹但没有登记', { units: { ...UNITS, components: ['button', 'badge'] } }, /components\/badge\/ 没有登记/],
  ['框架没有屏幕', { design: DESIGN.replace('| `order-list` |', '|  |') }, /没有屏幕/],
  ['英文名重复', { design: DESIGN.replace('`order-list`', '`button`') }, /英文名「button」与 .* 重复/],
  ['缺少清单表', { design: DESIGN.replace(/#### 组件清单[\s\S]*$/, '') }, /缺少「组件清单」表/],
]) {
  test(`单元清单${label}时明确失败并指出要改哪里`, (t) => {
    const output = convert(t, fixture(), options);
    assert.equal(output.status, 1, output.stdout);
    assert.match(output.stdout, message);
    assert.equal(fs.existsSync(path.join(output.dir, 'build', 'index.json')), false);
  });
}

test('预览还留在 web/<类别>/ 旧位置时明确失败，并指出要移到哪里', (t) => {
  const output = convert(t, fixture(), { web: true });
  assert.equal(output.status, 0, output.stdout);
  fs.mkdirSync(path.join(output.dir, 'web', 'screens'));
  const result = output.run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /web\/screens\/ 是旧的预览位置.*frameworks\/<框架>\/screens\/<英文名>\.html/);
});

test('共用文件还叫 components.css 时明确失败，并指出新名字', (t) => {
  const output = convert(t, fixture(), { web: true });
  fs.writeFileSync(path.join(output.dir, 'web', 'components.css'), '');
  const result = output.run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /web\/components\.css 是旧文件名：改名为 web\/shared\.css/);
});

test('网页字体没生成、与 tokens 不一致或没下载完时警告，并指出怎么补全；字体分片不进文件清单', (t) => {
  const output = convert(t, fixture(), { web: true });
  assert.equal(output.status, 0, output.stdout);
  assert.match(output.stdout, /警告 assets\/fonts\/ 还没有生成.*serve\.mjs.*fonts\.mjs/);
  // fixture 的 semantic 字体族是 Noto Sans SC（通用字体名不算），字重 400/500/700
  const fontsDir = path.join(output.dir, 'assets', 'fonts');
  const writeIndex = (weights, complete) => fs.writeFileSync(path.join(fontsDir, 'fonts.json'), JSON.stringify({ requested: { families: ['Noto Sans SC'], weights }, complete }));
  fs.mkdirSync(path.join(fontsDir, 'noto-sans-sc'), { recursive: true });
  fs.writeFileSync(path.join(fontsDir, 'noto-sans-sc', 'noto-sans-sc-latin-400-normal.woff2'), '');
  writeIndex([400, 500], true);
  assert.match(output.run().stdout, /警告 assets\/fonts\/ 与 tokens 用到的字体族或字重不一致.*字重 400、500、700/);
  writeIndex([400, 500, 700], false);
  assert.match(output.run().stdout, /警告 assets\/fonts\/ 还没有全部下载/);
  writeIndex([400, 500, 700], true);
  assert.doesNotMatch(output.run().stdout, /fonts\.mjs/);
  const files = JSON.parse(output.read('index.json')).files;
  assert.ok(files.includes('assets/fonts/fonts.json'));
  assert.equal(files.some((f) => f.endsWith('.woff2')), false);
});

// 本地假 Fontsource：一款字体、两个字符分片，记录被请求的地址
async function fakeFontsource(t) {
  const requests = [];
  const ranges = { latin: 'U+0000-00FF', '[4]': 'U+4E00-4EFF' };
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    const base = `http://127.0.0.1:${server.address().port}`;
    if (req.url.startsWith('/api?family=')) return res.end(JSON.stringify(decodeURIComponent(req.url.split('=')[1]) === 'Noto Sans SC' ? [{ id: 'noto-sans-sc', family: 'Noto Sans SC' }] : []));
    if (req.url === '/api/noto-sans-sc') {
      const variants = Object.fromEntries([400, 500, 700].map((w) => [w, { normal: Object.fromEntries(['latin', '4'].map((s) => [s, { url: { woff2: `${base}/files/${s}-${w}.woff2` } }])) }]));
      return res.end(JSON.stringify({ id: 'noto-sans-sc', npmVersion: '9.9.9', license: 'OFL-1.1', variants, unicodeRange: ranges }));
    }
    if (req.url.startsWith('/files/') || req.url.endsWith('/LICENSE')) return res.end(`文件 ${req.url}`);
    res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  return { requests, api: `${base}/api`, cdn: `${base}/cdn` };
}

test('本地没有的字体分片由 serve.mjs 从在线取回并存到本地，同时在后台补全全部分片', async (t) => {
  const output = convert(t, fixture(), { web: true });
  assert.equal(output.status, 0, output.stdout);
  const fake = await fakeFontsource(t);
  // lib/fonts.mjs 在导入时读这两个变量，后台的 fonts.mjs 进程继承它们
  process.env.FONTSOURCE_API = fake.api;
  process.env.FONTSOURCE_CDN = fake.cdn;
  const { serve } = await import('./serve.mjs');
  const { server, url } = await serve(output.parent, 4840);
  t.after(() => server.close());
  const fontsUrl = `${url}${path.basename(output.dir)}/assets/fonts/`;
  const fontsDir = path.join(output.dir, 'assets', 'fonts');

  // fonts.css 按 tokens 生成：每个分片先用本地文件，再用在线地址
  const css = await (await fetch(`${fontsUrl}fonts.css`)).text();
  assert.match(css, /src: url\(\.\/noto-sans-sc\/noto-sans-sc-4-700-normal\.woff2\) format\('woff2'\), url\(http:\/\/127\.0\.0\.1:\d+\/files\/4-700\.woff2\) format\('woff2'\)/);
  assert.match(css, /unicode-range: U\+4E00-4EFF/);

  // 本地没有的分片：取回、存到本地、返回给浏览器
  const shard = await fetch(`${fontsUrl}noto-sans-sc/noto-sans-sc-latin-400-normal.woff2`);
  assert.equal(shard.status, 200);
  assert.equal(await shard.text(), '文件 /files/latin-400.woff2');
  assert.ok(fs.existsSync(path.join(fontsDir, 'noto-sans-sc', 'noto-sans-sc-latin-400-normal.woff2')));
  assert.equal((await fetch(`${fontsUrl}noto-sans-sc/不存在.woff2`)).status, 404);

  // 后台补全：fonts.json 变为 complete，全部分片与许可证都在本地
  const deadline = Date.now() + 15000;
  while (!JSON.parse(fs.readFileSync(path.join(fontsDir, 'fonts.json'), 'utf8')).complete) {
    assert.ok(Date.now() < deadline, '后台补全没有在 15 秒内完成');
    await new Promise((r) => setTimeout(r, 100));
  }
  const local = fs.readdirSync(path.join(fontsDir, 'noto-sans-sc')).sort();
  assert.deepEqual(local, ['LICENSE', ...['4', 'latin'].flatMap((s) => [400, 500, 700].map((w) => `noto-sans-sc-${s}-${w}-normal.woff2`))].sort());
  // 已在本地的分片不再访问在线地址
  const before = fake.requests.length;
  assert.equal((await fetch(`${fontsUrl}noto-sans-sc/noto-sans-sc-4-500-normal.woff2`)).status, 200);
  assert.equal(fake.requests.length, before);
  // 补全后 build.mjs 不再警告
  assert.doesNotMatch(output.run().stdout, /assets\/fonts\//);
});

test('查看页不访问外网：字体与样式都从 web/ 加载，Geist 字体加载成功', async (t) => {
  const output = convert(t, fixture(), { web: true });
  assert.equal(output.status, 0, output.stdout);
  const { serve } = await import('./serve.mjs');
  const { server, url } = await serve(output.parent, 4820);
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const external = [];
  const broken = [];
  page.on('request', (r) => { if (!r.url().startsWith(url)) external.push(r.url()); });
  page.on('response', (r) => { if (r.status() >= 400) broken.push(`${r.status()} ${r.url()}`); });
  await page.goto(`${url}${path.basename(output.dir)}/web/index.html`, { waitUntil: 'networkidle' });
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, ''));
  });
  assert.deepEqual(external, []);
  assert.deepEqual(broken, []);
  assert.ok(loaded.includes('Geist'), `已加载：${loaded.join('、')}`);
});

// 网页内编辑：serve.mjs 的 __edit 接口只替换被编辑的那一段，随后重跑 build.mjs；校验不通过时恢复原文
test('__edit 保存只替换被编辑的段落并刷新 version；校验失败恢复原文；拒绝跨源、越权路径和对不上的原文', async (t) => {
  const output = convert(t, fixture(), { web: true });
  assert.equal(output.status, 0, output.stdout);
  const { serve } = await import('./serve.mjs');
  const { server, url } = await serve(output.parent, 4830);
  t.after(() => server.close());
  const edit = `${url}${path.basename(output.dir)}/__edit`;
  const post = (body, origin = url.slice(0, -1)) => fetch(edit, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) });
  const designPath = path.join(output.dir, 'DESIGN.md');
  const version = () => JSON.parse(output.read('index.json')).version;

  assert.equal((await fetch(edit)).status, 200);

  const v0 = version();
  const original = fs.readFileSync(designPath, 'utf8');
  const saved = await post({ path: 'DESIGN.md', old: '- 示例原则', text: '- 改过的原则' });
  assert.equal(saved.status, 200);
  assert.equal(fs.readFileSync(designPath, 'utf8'), original.replace('- 示例原则', '- 改过的原则'));
  assert.notEqual(version(), v0);

  const readme = path.join(output.dir, 'components', 'button', 'README.md');
  assert.equal((await post({ path: 'components/button/README.md', old: '规则正文。', text: '新的正文。' })).status, 200);
  assert.match(fs.readFileSync(readme, 'utf8'), /新的正文。/);

  // 英文名改成大写：build.mjs 报错，DESIGN.md 与 build/ 回到编辑前
  const before = fs.readFileSync(designPath, 'utf8');
  const vBefore = version();
  const bad = await post({ path: 'DESIGN.md', old: '| 列表页 | `list-page` |', text: '| 列表页 | `List_Page` |' });
  assert.equal(bad.status, 422);
  assert.match((await bad.json()).error, /英文名「List_Page」/);
  assert.equal(fs.readFileSync(designPath, 'utf8'), before);
  assert.equal(version(), vBefore);

  assert.equal((await post({ path: 'DESIGN.md', old: '这段文字不存在', text: 'x' })).status, 409);
  assert.equal((await post({ path: 'tokens.json', old: '{', text: '[' })).status, 400);
  assert.equal((await post({ path: '../outside.md', old: 'a', text: 'b' })).status, 400);
  assert.equal((await post({ path: 'DESIGN.md', old: '- 改过的原则', text: 'x' }, 'http://evil.example')).status, 403);
  assert.equal(fs.readFileSync(designPath, 'utf8'), before);
});

test('查看页编辑：改动自动保存并回到文件；只改一处时其余行逐字节不变；校验失败时显示错误', async (t) => {
  const output = convert(t, fixture(), { web: true });
  assert.equal(output.status, 0, output.stdout);
  const { serve } = await import('./serve.mjs');
  const { server, url } = await serve(output.parent, 4831);
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const designPath = path.join(output.dir, 'DESIGN.md');
  const synced = () => page.waitForFunction(() => document.querySelector('#v-sync')?.dataset.state === 'synced');
  await page.goto(`${url}${path.basename(output.dir)}/web/index.html#/overview`);
  await page.waitForSelector('.v-md[contenteditable]');

  const original = fs.readFileSync(designPath, 'utf8');
  await page.locator('.v-md li', { hasText: '示例原则' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type('追加');
  await page.locator('h1').first().click();
  await synced();
  assert.equal(fs.readFileSync(designPath, 'utf8'), original.replace('- 示例原则', '- 示例原则追加'));

  // 表格单元格：被改的表格整体重新排版（分隔行写法变化），表格以外的行不变
  const afterText = fs.readFileSync(designPath, 'utf8');
  await page.locator('td', { hasText: '列表页' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type('X');
  await page.locator('h1').first().click();
  await synced();
  const norm = (s) => s.replaceAll('|---|---|---|', '| --- | --- | --- |');
  assert.equal(norm(fs.readFileSync(designPath, 'utf8').replace('列表页X', '列表页')), norm(afterText));

  // 校验失败：错误显示在右上角，文件保持编辑前的内容
  const good = fs.readFileSync(designPath, 'utf8');
  await page.locator('td code', { hasText: 'list-page' }).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('List_Page');
  await page.locator('h1').first().click();
  await page.waitForFunction(() => document.querySelector('#v-sync')?.dataset.state === 'error');
  assert.equal(await page.locator('#v-sync').innerText(), '保存失败，点击重试');
  assert.equal(fs.readFileSync(designPath, 'utf8'), good);
});

test('file:// 双击打开查看页：数据取自 offline-data.js，预览内嵌且带样式与图标，页面只读且没有报错', async (t) => {
  const output = convert(t, fixture(), { web: true });
  assert.equal(output.status, 0, output.stdout);
  // 预览用模块脚本读 window.__DS_ICONS__，和真实风格的 shared.js 一样（file:// 下它不能 fetch 图标）
  fs.writeFileSync(path.join(output.dir, 'web', 'shared.js'), "export const marker = 'ok';\nconst icons = window.__DS_ICONS__;\ndocument.body.dataset.icons = Object.keys(icons).join(',');\ndocument.body.dataset.moduleUrl = import.meta.url;\n");
  fs.mkdirSync(path.join(output.dir, 'assets', 'icons'), { recursive: true });
  fs.writeFileSync(path.join(output.dir, 'assets', 'icons', 'dot.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>');
  fs.writeFileSync(path.join(output.dir, 'components', 'button', 'preview.html'), '<!doctype html><html><head><link rel="stylesheet" href="../../build/tokens.css"><style>body{background:var(--ds-color-bg)}</style></head><body><button>按钮</button><script type="module" src="../../web/shared.js"></script><script type="module">import { marker } from \'../../web/shared.js\'; document.body.dataset.marker = marker;</script></body></html>');
  assert.equal(output.run().status, 0);
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const open = async (hash) => {
    await page.goto(`file://${path.join(output.dir, 'web', 'index.html')}#/${hash}`);
    await page.waitForFunction(() => document.body.dataset.route && document.body.dataset.route !== 'loading');
  };
  await open('overview');
  assert.ok(await page.locator('.v-sheet').count() > 0);
  assert.equal(await page.locator('.v-md[contenteditable]').count(), 0);
  assert.equal(await page.locator('#v-sync').isHidden(), true);
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.v-search .v-ic')).getPropertyValue('--ic')), /^url\("data:image\/svg\+xml,/);

  await open('components/button');
  await page.waitForFunction(() => document.querySelector('iframe.v-frame')?.parentElement.classList.contains('is-ready'));
  const preview = page.frames().find((f) => f !== page.mainFrame());
  assert.equal(await preview.evaluate(() => document.body.dataset.icons), 'dot');
  // 预览里的 import 在 file:// 下由快照里的打包版本提供，import.meta.url 仍指向真实的 shared.js
  assert.equal(await preview.evaluate(() => document.body.dataset.marker), 'ok');
  assert.equal(await preview.evaluate(() => document.body.dataset.moduleUrl), `file://${path.join(output.dir, 'web', 'shared.js')}`);
  assert.equal(await preview.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
  assert.notEqual(await page.evaluate(() => document.querySelector('iframe.v-frame').style.height), '');

  await page.setViewportSize({ width: 2200, height: 1200 });
  await open('screens/order-list');
  await page.waitForFunction(() => document.querySelector('.v-stage.is-scaled.is-ready'));
  const screenFrame = await page.evaluate(() => {
    const stage = document.querySelector('.v-stage.is-scaled');
    const iframe = stage.querySelector('iframe');
    return {
      available: stage.clientWidth,
      displayed: iframe.getBoundingClientRect().width,
      scale: iframe.getBoundingClientRect().width / iframe.offsetWidth,
      radius: getComputedStyle(stage.parentElement).borderTopLeftRadius,
    };
  });
  assert.ok(screenFrame.scale > 1, 'Screens should scale up to fill a wider preview container');
  assert.ok(Math.abs(screenFrame.available - screenFrame.displayed) < 1, 'Screens should match the preview container width');
  assert.equal(screenFrame.radius, '28px', 'Screens should use the radius-panel design token');

  await open('files/DESIGN.md');
  assert.ok(await page.locator('.v-sheet').count() > 0);
  assert.deepEqual(errors, []);

  // 没有 offline-data.js（比如还没跑 build.mjs）时明确报错，告诉用户怎么办
  fs.rmSync(path.join(output.dir, 'web', '_viewer', 'offline-data.js'));
  await page.goto(`file://${path.join(output.dir, 'web', 'index.html')}`);
  await page.waitForSelector('.v-error');
  assert.match(await page.locator('.v-error').innerText(), /offline-data\.js.*重跑 build\.mjs/);
});

test('没有 DESIGN.md 的目录（旧结构风格）直接退出，不改动任何已有产物', (t) => {
  const output = convert(t, fixture(), { design: null });
  assert.equal(output.status, 2);
  assert.match(output.stderr, /找不到 .*DESIGN\.md/);
  assert.equal(fs.existsSync(path.join(output.dir, 'build')), false);
});

test('只有选了网页才复制查看页，只有选了 pencil 才生成 Overview 绘制脚本', (t) => {
  const none = convert(t, fixture());
  assert.equal(none.status, 0, none.stdout);
  assert.equal(fs.existsSync(path.join(none.dir, 'web')), false);
  assert.equal(fs.existsSync(path.join(none.dir, 'build', 'pencil-overview.js')), false);
  const both = convert(t, fixture(), { web: true, pencil: true });
  assert.equal(both.status, 0, both.stdout + both.stderr);
  for (const f of ['web/index.html', 'web/_viewer/viewer.bundle.js', 'web/_viewer/offline-data.js', 'web/_viewer/viewer.css']) assert.ok(fs.existsSync(path.join(both.dir, f)), f);
  const index = JSON.parse(both.read('index.json'));
  // 预览和单元 README 放在一起，屏幕放在所属框架的文件夹里
  assert.equal(index.units.components[0].preview, 'components/button/preview.html');
  assert.deepEqual(index.units.frameworks[0].screens, [{ en: 'order-list', preview: 'frameworks/list-page/screens/order-list.html' }]);
  assert.equal(index.units.frameworks[0].preview, null);
  assert.equal(index.files.some((f) => f.startsWith('web/_viewer')), false);
  const script = both.read('pencil-overview.js');
  // 脚本是 pencil execute 的输入：语法必须合法，并引用 pencil 变量而不是写死颜色
  assert.doesNotThrow(() => new Function('Get', 'Insert', 'Replace', 'Update', 'FindEmptySpace', 'TakeScreenshot', 'document', script));
  assert.match(script, /"n":"color-accent"/);
  assert.match(script, /"pv":true/);
});
