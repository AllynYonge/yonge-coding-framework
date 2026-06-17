# Preview Section Template

Consolidated from analysis of 20+ real-world design system previews (Stripe, Claude, Figma, HashiCorp, Composio, Framer, Ferrari, Linear, Notion, Vercel, etc.).

This document defines the **required and optional sections** for generating default Tailwind previews (`preview-tailwind.html` and `preview-dark-tailwind.html`) and legacy non-Tailwind previews (`preview.html` and `preview-dark.html`). The goal is a self-contained, single-file visual catalog that serves as an implementation quality benchmark.

Use this template as the shared section contract for both preview modes:
- `--preview tailwind` / `html-tailwind` output may use the Tailwind CDN, utility classes, and generated `tailwind.css` tokens.
- `--preview html` output should use plain HTML/CSS with CSS custom properties and no Tailwind dependency.
- Both modes must keep the same sections, data mapping, quality bar, and dark-mode mirroring rules.

---

## File Requirements

- Self-contained single HTML file (Tailwind previews may use the Tailwind CDN; legacy previews should avoid external dependencies except Google Fonts CDN)
- Sticky navigation with anchor links to all sections
- Responsive (mobile-first, min breakpoint 375px)
- Respects `prefers-reduced-motion`
- Dark mode variant (`preview-dark-tailwind.html` or `preview-dark.html`) mirrors all sections with dark tokens

---

## Section Checklist

### REQUIRED (must appear in every preview file)

#### 00 · Navigation
- Sticky top bar
- Brand name / logo text on the left
- Anchor links to every section
- Optional: CTA button on the right (e.g. "Get Started", "Open App")

#### 01 · Hero
- Eyebrow label (e.g. "Design System · v1.0")
- H1 headline (project name + one-line value prop)
- Short description paragraph
- Two CTA buttons (primary + secondary)
- Optional: live preview card / mini dashboard / product screenshot mockup

#### 02 · Colors
Show **all** color tokens grouped by role. Each swatch must display:
- Color block (min 48×48px)
- Token name (e.g. `--color-primary`)
- Hex / RGBA value
- Role label (e.g. "Brand Anchor", "CTA Highlight", "Destructive")

Recommended groups:
- Primary & Brand
- Secondary & Accent
- Surface & Background (including glass/frosted variants if used)
- Neutrals & Text
- Semantic (Success, Warning, Error, Info)
- Border & Ring
- Dark-mode overrides (if significantly different)

#### 03 · Typography
Show **every** type style in the system. Each sample must display:
- Live text rendered at actual size
- Style name (e.g. "Display Hero")
- Metadata line: `{size}px / {weight} / lh {line-height} / ls {letter-spacing}`
- Font family name

Minimum required styles:
| Level | Example sizes |
|-------|--------------|
| Display Hero | 64–110px |
| Display Large | 48–86px |
| Section Heading | 36–52px |
| Sub-heading | 24–34px |
| Card Title | 18–26px |
| Body Large | 18–20px |
| Body Standard | 15–17px |
| Caption / Small | 12–14px |
| Label / Overline | 11–13px, often uppercase |
| Code Body | 14–16px monospace |
| Code Small | 12–14px monospace |

#### 04 · Buttons
Show all button variants as live rendered elements. Minimum:
- Primary (filled, brand color)
- Secondary (outlined or ghost)
- Tertiary / Ghost (transparent)
- Destructive (red/error)
- Disabled state (for primary)
- Loading state (spinner inside primary)

Optional extras (include if the design system uses them):
- Icon + label button
- Icon-only button
- Pill / rounded-full variant
- Badge / tag button
- Product-colored variants (e.g. multi-product SaaS)

#### 05 · Cards
Show 2–4 card variants as live rendered components:
- Standard card (border only, no shadow)
- Elevated card (shadow)
- Glass / frosted card (if applicable)
- Feature card with icon, title, description

Each card should contain realistic placeholder content (title, body text, optional badge/tag).

#### 06 · Forms
Show input states as live rendered elements:
- Default input (label + placeholder)
- Focus state (highlighted border/ring)
- Error state (red border + error message below)
- Disabled state (muted, not interactive)
- Textarea (multi-line, same states)
- Optional: Select dropdown, Checkbox, Radio button

#### 07 · Spacing
Visual ruler showing the spacing scale. Each row:
- Colored bar whose width equals the spacing value
- Value label (e.g. `8px — space-2`)

Minimum 8 values. Recommended scale: 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48px.

#### 08 · Border Radius
Visual blocks showing each radius value. Each item:
- Square/rectangle with that border-radius applied
- Value label (e.g. `8px — rounded-md`)
- Role label (e.g. "Cards", "Buttons", "Pill")

Minimum 4 values. Include `0px` (sharp) if the system uses it.

#### 09 · Elevation / Depth
Visual cards showing each shadow level. Each item:
- Card rendered with that shadow
- Level label (e.g. "Level 2 — Elevated")
- CSS value or description (e.g. `0 4px 24px rgba(0,0,0,0.08)`)

Minimum 4 levels: Flat → Contained → Elevated → Floating.

#### 10 · Footer
- Project name + "Design System"
- Generation date or version
- Optional: tech stack badges

---

### OPTIONAL (include when relevant to the product type)

#### 11 · Motion / Animation Tokens
For products with significant animation (Framer, motion-heavy apps):
- Duration scale (e.g. 100ms fast → 500ms slow)
- Easing curves (ease-in, ease-out, spring)
- Example: animated button press, fade-in card

#### 12 · Icons
For products with a custom icon set:
- Grid of 12–24 icons at 24px
- Icon name below each
- Stroke weight / style note

#### 13 · Data Visualization / Charts
For dashboards and analytics products:
- Color palette for charts (sequential, diverging, categorical)
- Mini chart examples: line, bar, donut
- Accessibility note (no color-only encoding)

#### 14 · Navigation Patterns
For complex apps with sidebar/topbar/tabs:
- Sidebar example (active + hover states)
- Tab bar example
- Breadcrumb example

#### 15 · Badges & Tags
For products with status indicators:
- Status badges (Success, Warning, Error, Info, Neutral)
- Category tags
- Count badges / notification dots

#### 16 · Tables
For data-heavy products:
- Table header row
- 3–4 data rows (alternating background optional)
- Sortable column indicator
- Row hover state

#### 17 · Code Blocks
For developer tools and API products:
- Inline code style
- Multi-line code block with syntax highlight colors
- Copy button

#### 18 · Modals / Overlays
For products with heavy modal usage:
- Modal container (title, body, footer with actions)
- Backdrop/scrim color
- Close button placement

---

## HTML Structure Template

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{Project} Design System</title>
  <!-- Google Fonts CDN only -->
  <style>
    /* CSS custom properties for all design tokens */
    :root { ... }
    /* Section layout: max-width 1200px, centered, padding 80px 24px */
    /* Alternating section backgrounds for visual separation */
  </style>
</head>
<body>
  <nav>...</nav>                    <!-- 00 Navigation -->
  <section id="hero">...</section>  <!-- 01 Hero -->
  <section id="colors">...</section><!-- 02 Colors -->
  <section id="typography">...</section> <!-- 03 Typography -->
  <section id="buttons">...</section>    <!-- 04 Buttons -->
  <section id="cards">...</section>      <!-- 05 Cards -->
  <section id="forms">...</section>      <!-- 06 Forms -->
  <section id="spacing">...</section>    <!-- 07 Spacing -->
  <section id="radius">...</section>     <!-- 08 Border Radius -->
  <section id="elevation">...</section>  <!-- 09 Elevation -->
  <!-- optional sections 11–18 as needed -->
  <footer>...</footer>                   <!-- 10 Footer -->
</body>
</html>
```

---

## Quality Bar

A preview file is considered **complete** when:

- [ ] All 10 required sections present
- [ ] Color section shows every token (not just primary/accent)
- [ ] Typography section has ≥ 8 distinct type styles with metadata
- [ ] Buttons section shows ≥ 4 variants including disabled
- [ ] Forms section shows ≥ 3 states (default, focus, error)
- [ ] Spacing section has ≥ 8 values
- [ ] Border radius section has ≥ 4 values
- [ ] Elevation section has ≥ 4 levels
- [ ] File is self-contained (no broken external links)
- [ ] Renders correctly at 375px width
- [ ] Dark preview mirrors all sections with dark-mode tokens

Typical line count for a complete preview: **400–900 lines**.  
Files under 250 lines are almost certainly missing sections.

---

## MASTER.md → Preview Section 映射

生成预览文件时，从 MASTER.md 的对应章节提取数据：

| Preview Section | MASTER.md 数据来源 | 数据充分度 |
|---|---|---|
| 00 · Navigation | 项目名 + section 列表 | 充分 |
| 01 · Hero | Project name, Category, Style name, best_for | 充分 |
| 02 · Colors | §2 Color Palette & Roles（完整表格 + CSS vars） | 充分 |
| 03 · Typography | §3 Typography Rules → Hierarchy 表格（8 行，含 size/weight/lh/ls） | 充分 |
| 04 · Buttons | §4 Component Stylings → Buttons（Primary/Secondary/Hover/Focus） | 充分 |
| 05 · Cards | §4 → Cards & Containers（surface/radius/shadow/border） | 充分 |
| 06 · Forms | §4 → Inputs & Forms（default/focus/error 规则） | 充分 |
| 07 · Spacing | §5 Layout Principles → Spacing System（7 个 token 表格） | 充分 |
| 08 · Border Radius | §5 → Border Radius Scale（5 个值） | 充分 |
| 09 · Elevation | §6 Depth & Elevation（5 层表格） | 充分 |
| 10 · Footer | Project name + Generated date | 充分 |
| 11 · Motion (optional) | §7 Interaction & Motion（duration/easing） | 充分 |
| 13 · Charts (optional) | 无直接数据，LLM 根据 category + color tokens 推导 | 需推导 |
| 14 · Navigation (optional) | §4 → Navigation（原则描述） | 部分 |
| 15 · Badges (optional) | 无直接数据，LLM 根据 semantic colors 推导 | 需推导 |
| 16 · Tables (optional) | 无直接数据，LLM 根据 spacing + border + color 推导 | 需推导 |
| 17 · Code Blocks (optional) | 无直接数据，LLM 根据 typography monospace 推导 | 需推导 |
| 18 · Modals (optional) | §4 → Modals & Overlays（radius/max-width/backdrop） | 充分 |

**"需推导" 的 section：** LLM 应根据 MASTER.md 中已有的 color tokens、spacing、typography 规则，结合产品 category 合理推导出具体样式，而非凭空编造不相关的值。
