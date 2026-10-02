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
- `primitive`：基础值（色板、原始数值），可以任意分组，只被 `semantic` 引用，不直接输出。
- `semantic`：按用途命名的值，全部输出。token 名 = 去掉 `semantic` 后的路径用 `-` 连接，如 `semantic.color.text-muted` → `color-text-muted`，`semantic.motion.duration.fast` → `motion-duration-fast`。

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
| `build/tokens.css` | 全部 semantic token → `--ds-<name>`；默认模式写在 `:root`，其他模式只写有变化的值，放在 `[data-theme="<mode>"]` |
| `build/tailwind-theme.css` | `color-*` → `--color-*`；`font-*`（字体）→ `--font-*`；`font-size-*` → `--text-*`；`font-weight-*` → `--font-weight-*`；`line-height-*` → `--leading-*`；`radius-*` → `--radius-*`；`shadow-*` → `--shadow-*`（值为 `var(--ds-shadow-*)`，因为 Tailwind 会把阴影值直接展开进类名，不间接引用则深色模式覆盖无效）；`motion-ease-*` → `--ease-*`；`space-1` → `--spacing`（Tailwind 按倍数计算，其他间距值需为它的整数倍，否则报告警告）；其余写进普通 `:root`；另附 `dark` 变体跟随 `data-theme` |
| `build/pencil-variables.json` | `variables`：颜色 → color；尺寸、行高 → number；字重 → string；字体 → string（取数组第一个），另生成 `font-*-cjk`（数组中第一个中文字体）；多模式值 → 主题数组 `{value, theme: {mode}}`。`shadows`：每个阴影一组 pencil effect，颜色引用生成的 `shadow-*-color` 变量。动效不输出（pencil 不支持） |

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
