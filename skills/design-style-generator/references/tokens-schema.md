# tokens.json 结构

`tokens.json` 保存风格的全部具体数值，由 `scripts/tokens-convert.mjs` 读取并转换成 CSS 变量、Tailwind v4 主题和 pencil 变量。结构借用 W3C 设计 tokens 格式（DTCG）的写法（`$type` / `$value` / `{别名}`），但只依赖本文件的约定，不依赖任何工具链。

## 顶层结构

```json
{
  "meta": { "name": "风格名", "slug": "style-slug", "modes": ["light", "dark"], "defaultMode": "light", "styleFreedom": "low" },
  "primitive": { ... },
  "semantic": { ... }
}
```

- `meta.modes`：默认只有一种模式 `["light"]`（或 `["dark"]`）；用户要求深色模式时才写 `["light", "dark"]`。下文示例是要求了深色模式的情况。
- `meta.styleFreedom`：风格自由度，取值 `high` / `medium` / `low`。为 `low` 时，对比度不达标按错误处理。
- `meta.contrastPairs`（可选）：额外要检查对比度的颜色组合，见下文「对比度检查」。
- `primitive`：基础值（色板、原始数值），可以任意分组，全部导出为 `--ds-primitive-<路径>`，供语义 token 引用或直接使用。
- `semantic`：按用途命名的值，全部导出为 `--ds-<路径>`，页面开发优先使用。路径用 `-` 连接，如 `semantic.color.text-muted` → `--ds-color-text-muted`，`semantic.motion.duration.fast` → `--ds-motion-duration-fast`。
- 路径键使用字母、数字、下划线和连字符。展平后的 CSS 变量名与 Tailwind 映射名必须唯一，冲突时报错并列出涉及的 token。
- `meta` 用于生成控制和校验，字段本身不输出为 CSS 变量。

## 单个 token

```json
{ "$type": "color", "$value": "#1B2B4B" }
```

| `$type` | `$value` 写法 | 说明 |
|---|---|---|
| `color` | `"#RGB"` / `"#RRGGBB"` / `"#RRGGBBAA"` | 只用十六进制 |
| `dimension` | 数字（px） | 字号、圆角、间距、描边 |
| `fontFamily` | 字符串或字符串数组 | 数组按优先级排；中文界面必须包含一个中文字体 |
| `fontWeight` | 数字（100～900） | |
| `number` | 数字 | 无单位，如行高 1.5 |
| `duration` | 数字（ms） | |
| `cubicBezier` | `[x1, y1, x2, y2]` | |
| `shadow` | `"none"` 或 `{offsetX, offsetY, blur, spread, color}` 或它们组成的数组 | `color` 可以是别名；pencil 不支持 `spread`，会被忽略 |

**别名**：`"{primitive.color.ink.900}"`，写完整路径，可以引用 primitive 或其他 semantic token。

**按模式取值**：`$value` 写成以模式名为键的对象，键必须全部来自 `meta.modes`：

```json
{ "$type": "color", "$value": { "light": "{primitive.color.paper}", "dark": "{primitive.color.ink.900}" } }
```

没有按模式写的 token，所有模式取同一个值。

## 必须提供的 semantic token

缺任何一项，脚本报错。可以额外添加（如 `color-accent-soft`、`space-16`、`radius-xl`）。

| 分组 | 必需键 | `$type` |
|---|---|---|
| `color` | `bg` `surface` `surface-alt` `text` `text-muted` `text-on-accent` `border` `border-strong` `accent` `accent-hover` `focus-ring` `success` `warning` `danger` `info` | color |
| `font` | `heading` `body` `mono` | fontFamily |
| `font-size` | `xs` `sm` `md` `lg` `xl` `2xl` | dimension |
| `font-weight` | `regular` `medium` `bold` | fontWeight |
| `line-height` | `tight` `body` | number |
| `radius` | `sm` `md` `lg` | dimension（可以为 0） |
| `space` | `1` `2` `3` `4` `6` `8` | dimension |
| `border-width` | `thin` `thick` | dimension |
| `shadow` | `sm` `md` | shadow（可以为 `"none"`） |
| `motion` | `duration.fast` `duration.normal` `ease.standard` | duration / cubicBezier |

## 对比度检查

脚本在每种模式下检查以下组合（WCAG 对比度）：

| 前景 | 背景 | 最低要求 |
|---|---|---|
| `text` | `bg`、`surface`、`surface-alt` | 4.5 |
| `text-muted` | `bg`、`surface` | 4.5 |
| `text-on-accent` | `accent`、`accent-hover` | 4.5 |
| `accent` | `bg`、`surface` | 3（图形与控件） |
| `border-strong`、`focus-ring` | `bg` | 3 |
| `success` `warning` `danger` `info` | `surface` | 3 |

带透明度的颜色先叠加到对应背景上再计算。

**自定义组合**：规范里有上表以外的前景/背景搭配（账号色、便签色等不随主题变化的底色及其上的 `on-*` 颜色）时，写进 `meta.contrastPairs`，脚本会和上表一起检查：

```json
"contrastPairs": [
  { "fg": "on-account", "bg": ["account-1", "account-2", "account-3"], "min": 4.5 }
]
```

- 名称不带 `color-` 前缀；`bg` 可以是字符串或数组；`min` 可省略，默认 4.5（图形与控件写 3）。
- 引用不存在的颜色 token 时报错。结果和上表一样按风格自由度处理，报告里「来源」一列标为「自定义」。

## 输出映射

| 输出 | token → 变量 |
|---|---|
| `build/tokens.css` | 全部 primitive 与 semantic token → 完整的 `--ds-*` 变量。默认模式写在 `:root, [data-theme="<默认模式>"]`，其他模式写在 `[data-theme="<mode>"]`。每种模式均包含完整取值，支持切换和嵌套主题。 |
| `build/tailwind-theme.css` | 包含与 `tokens.css` 完全相同的 `--ds-*` 变量，另加下表的 Tailwind v4 主题映射和自定义工具类。独立引入即可使用；支持的所有模式由同一组变量控制，`dark` 变体跟随 `data-theme="dark"`。 |
| `build/pencil-variables.json` | `variables`：颜色 → color；尺寸、行高 → number；字重 → string；字体 → string（取数组第一个），另生成 `font-*-cjk`（数组中第一个中文字体）；多模式值 → 主题数组 `{value, theme: {mode}}`。`shadows`：每个阴影一组 pencil effect，颜色引用生成的 `shadow-*-color` 变量。动效不输出（pencil 不支持） |

## Tailwind 映射与完整性

以下表格中的名称省略 `semantic` 前缀，映射同时要求 token 类型匹配。所有主题变量通过 `@theme inline static` 引用对应的 `--ds-*` 变量，使工具类直接读取元素所在主题的取值，且编译后保留完整主题变量。

| token 路径 | 类型 | Tailwind 输出 | 使用示例 |
|---|---|---|---|
| `color.<名称>` | color | `--color-<名称>` | `bg-accent`、`text-text-muted` |
| `font.<名称>` | fontFamily | `--font-<名称>` | `font-body` |
| `font-size.<名称>` | dimension | `--text-<名称>` | `text-md` |
| `font-weight.<名称>` | fontWeight | `--font-weight-<名称>` | `font-medium` |
| `line-height.<名称>` | number | `--leading-<名称>` | `leading-body` |
| `radius.<名称>` | dimension | `--radius-<名称>` | `rounded-md` |
| `shadow.<名称>` | shadow | `--shadow-<名称>` | `shadow-md` |
| `motion.ease.<名称>` | cubicBezier | `--ease-<名称>` | `ease-standard` |
| `space.<名称>` | dimension | `--spacing-<名称>`；`space.1` 另提供基础步长 `--spacing` | `p-3`、`gap-compact` |
| `size.<名称>` | dimension | `--spacing-size-<名称>` | `w-size-sidebar`、`h-size-control` |
| `border-width.<名称>` | dimension | `@utility border-<名称>`，设置 `border-width` | `border-thin`、`hover:border-thick` |
| `motion.duration.<名称>` | duration | `@utility duration-<名称>`，设置 `transition-duration` | `duration-fast` |

- 基础 token 按相同的路径与类型规则映射，并在名称前加 `primitive-`，如 `primitive.color.ink.900` → `--color-primitive-ink-900` → `bg-primitive-ink-900`。
- 已定义的每个间距都按自身数值映射；数值可以不等差。未定义的数字间距由 `space.1` 作为步长计算。
- 额外分组只要使用受支持的 `$type`，都会导出完整 CSS 变量。例如 `semantic.component.navigation.gutter` → `--ds-component-navigation-gutter`，可用 `var()` 或 Tailwind 的自定义值语法引用。
- 每个基础 token 都接受与语义 token 相同的类型、别名和模式校验，包括未被引用的基础值。`build/report.md` 列出数量、每个 token 的来源、CSS 变量及 Tailwind 映射；存在冲突或无效值时生成失败。标准输出末尾提供 JSON 结果，包含 `step`、`outcome`、已生成文件、导出数量、错误与警告，供自动化调用方判断结果。
- 转换回归测试：在技能的 `scripts/` 目录运行 `npm ci`，再运行 `npm test`。测试使用 Tailwind v4 真实编译和本机 Chrome；可通过 `CHROME_PATH` 指定浏览器可执行文件。

## 完整示例

```json
{
  "meta": { "name": "图纸控制台", "slug": "blueprint-console", "modes": ["light", "dark"], "defaultMode": "light", "styleFreedom": "low" },
  "primitive": {
    "color": {
      "paper": { "$type": "color", "$value": "#F4F6F8" },
      "white": { "$type": "color", "$value": "#FFFFFF" },
      "ink": {
        "900": { "$type": "color", "$value": "#0E1B2E" },
        "800": { "$type": "color", "$value": "#16263F" },
        "700": { "$type": "color", "$value": "#1F3352" },
        "500": { "$type": "color", "$value": "#4A5D78" },
        "300": { "$type": "color", "$value": "#9AABC2" },
        "100": { "$type": "color", "$value": "#D5DEE9" }
      },
      "blue": { "600": { "$type": "color", "$value": "#1F5FD1" }, "700": { "$type": "color", "$value": "#174BA8" }, "300": { "$type": "color", "$value": "#7FA8F0" }, "200": { "$type": "color", "$value": "#A9C4F5" } }
    }
  },
  "semantic": {
    "color": {
      "bg":             { "$type": "color", "$value": { "light": "{primitive.color.paper}", "dark": "{primitive.color.ink.900}" } },
      "surface":        { "$type": "color", "$value": { "light": "{primitive.color.white}", "dark": "{primitive.color.ink.800}" } },
      "surface-alt":    { "$type": "color", "$value": { "light": "#EAEEF3", "dark": "{primitive.color.ink.700}" } },
      "text":           { "$type": "color", "$value": { "light": "{primitive.color.ink.900}", "dark": "#EEF2F7" } },
      "text-muted":     { "$type": "color", "$value": { "light": "{primitive.color.ink.500}", "dark": "{primitive.color.ink.300}" } },
      "text-on-accent": { "$type": "color", "$value": { "light": "#FFFFFF", "dark": "{primitive.color.ink.900}" } },
      "border":         { "$type": "color", "$value": { "light": "{primitive.color.ink.100}", "dark": "#2A3F60" } },
      "border-strong":  { "$type": "color", "$value": { "light": "{primitive.color.ink.500}", "dark": "{primitive.color.ink.300}" } },
      "accent":         { "$type": "color", "$value": { "light": "{primitive.color.blue.600}", "dark": "{primitive.color.blue.300}" } },
      "accent-hover":   { "$type": "color", "$value": { "light": "{primitive.color.blue.700}", "dark": "{primitive.color.blue.200}" } },
      "focus-ring":     { "$type": "color", "$value": "{semantic.color.accent}" },
      "success":        { "$type": "color", "$value": { "light": "#1E7F4F", "dark": "#5CC98E" } },
      "warning":        { "$type": "color", "$value": { "light": "#A15C00", "dark": "#F0B45A" } },
      "danger":         { "$type": "color", "$value": { "light": "#C0362C", "dark": "#F07A70" } },
      "info":           { "$type": "color", "$value": "{semantic.color.accent}" }
    },
    "font": {
      "heading": { "$type": "fontFamily", "$value": ["IBM Plex Sans Condensed", "Noto Sans SC", "sans-serif"] },
      "body":    { "$type": "fontFamily", "$value": ["IBM Plex Sans", "Noto Sans SC", "sans-serif"] },
      "mono":    { "$type": "fontFamily", "$value": ["IBM Plex Mono", "Noto Sans SC", "monospace"] }
    },
    "font-size":   { "xs": { "$type": "dimension", "$value": 11 }, "sm": { "$type": "dimension", "$value": 12 }, "md": { "$type": "dimension", "$value": 14 }, "lg": { "$type": "dimension", "$value": 16 }, "xl": { "$type": "dimension", "$value": 20 }, "2xl": { "$type": "dimension", "$value": 28 } },
    "font-weight": { "regular": { "$type": "fontWeight", "$value": 400 }, "medium": { "$type": "fontWeight", "$value": 500 }, "bold": { "$type": "fontWeight", "$value": 600 } },
    "line-height": { "tight": { "$type": "number", "$value": 1.2 }, "body": { "$type": "number", "$value": 1.5 } },
    "radius":      { "sm": { "$type": "dimension", "$value": 0 }, "md": { "$type": "dimension", "$value": 2 }, "lg": { "$type": "dimension", "$value": 4 } },
    "space":       { "1": { "$type": "dimension", "$value": 4 }, "2": { "$type": "dimension", "$value": 8 }, "3": { "$type": "dimension", "$value": 12 }, "4": { "$type": "dimension", "$value": 16 }, "6": { "$type": "dimension", "$value": 24 }, "8": { "$type": "dimension", "$value": 32 } },
    "border-width": { "thin": { "$type": "dimension", "$value": 1 }, "thick": { "$type": "dimension", "$value": 2 } },
    "shadow": {
      "sm": { "$type": "shadow", "$value": "none" },
      "md": { "$type": "shadow", "$value": { "offsetX": 0, "offsetY": 2, "blur": 8, "spread": 0, "color": { "light": "#0E1B2E1F", "dark": "#00000066" } } }
    },
    "motion": {
      "duration": { "fast": { "$type": "duration", "$value": 90 }, "normal": { "$type": "duration", "$value": 140 } },
      "ease": { "standard": { "$type": "cubicBezier", "$value": [0.2, 0, 0, 1] } }
    }
  }
}
```

阴影的 `color` 也可以按模式取值（如上例）。
