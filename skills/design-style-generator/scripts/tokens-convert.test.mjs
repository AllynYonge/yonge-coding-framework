import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { compile } from 'tailwindcss';
import { chromium } from 'playwright';

const converter = fileURLToPath(new URL('./tokens-convert.mjs', import.meta.url));
const token = (type, value) => ({ $type: type, $value: value });
const group = (type, values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, token(type, value)]));

function fixture() {
  return {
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
      radius: group('dimension', { sm: 0, md: { light: 6, dark: 8, sepia: 6 }, lg: 12 }),
      space: group('dimension', { 1: 4, 2: 8, 3: { light: 13, dark: 15, sepia: 13 }, 4: 16, 6: 24, 8: 32, compact: 7 }),
      size: group('dimension', { sidebar: { light: 272, dark: 300, sepia: 272 }, control: 36 }),
      'border-width': group('dimension', { thin: 1, thick: { light: 2, dark: 3, sepia: 2 } }),
      shadow: group('shadow', { sm: 'none', md: { light: { offsetX: 0, offsetY: 2, blur: 8, color: '#18203033' }, dark: { offsetX: 0, offsetY: 4, blur: 12, color: '#00000066' }, sepia: 'none' } }),
      motion: { duration: group('duration', { fast: { light: 120, dark: 180, sepia: 120 }, normal: 240 }), ease: group('cubicBezier', { standard: [0.2, 0, 0, 1] }) },
      opacity: group('number', { disabled: 0.45 }),
      component: { navigation: { gutter: token('dimension', 19) } },
    },
  };
}

function convert(t, input) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-convert-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const dir = path.join(parent, input.meta.slug);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'tokens.json'), JSON.stringify(input));
  const result = spawnSync(process.execPath, [converter, dir], { encoding: 'utf8' });
  const read = (name) => fs.readFileSync(path.join(dir, 'build', name), 'utf8');
  return { ...result, dir, read };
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
    else for (const [key, value] of Object.entries(node)) walk(value, [...trail, key]);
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
  const directOutput = convert(t, direct);
  assert.equal(directOutput.status, 0, directOutput.stdout);
  assert.equal([...declarations(directOutput.read('tokens.css'), ':root, [data-theme="light"]').keys()].some((name) => name.startsWith('--ds-primitive-')), false);
});
