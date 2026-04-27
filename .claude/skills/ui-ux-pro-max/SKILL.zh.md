---
name: ui-ux-pro-max-zh
description: "UI/UX 设计情报。50 种风格、21 种调色板、50 种字体搭配、20 种图表、9 种技术栈 (React, Next.js, Vue, Svelte, SwiftUI, React Native, Flutter, Tailwind, shadcn/ui)。操作：规划 (plan)、构建 (build)、创建 (create)、设计 (design)、实现 (implement)、评审 (review)、修复 (fix)、改进 (improve)、优化 (optimize)、增强 (enhance)、重构 (refactor)、检查 UI/UX 代码。项目：网站、落地页、仪表板、管理面板、电子商务、SaaS、作品集、博客、移动应用、.html、.tsx、.vue、.svelte。元素：按钮、模态框、导航栏、侧边栏、卡片、表格、表单、图表。风格：毛玻璃主义 (glassmorphism)、粘土主义 (claymorphism)、极简主义 (minimalism)、新野兽派 (brutalism)、新拟物主义 (neumorphism)、便当网格 (bento grid)、深色模式、响应式、拟物化 (skeuomorphism)、扁平化设计。主题：调色板、无障碍 (accessibility)、动画、布局、排版、字体搭配、间距、悬停、阴影、渐变。集成：用于组件搜索和示例的 shadcn/ui MCP。"
---

# UI/UX Pro Max - 设计情报 (Design Intelligence)

全面的 Web 和移动应用设计指南。包含 50+ 种风格、97 种调色板、57 种字体搭配、99 条 UX 准则以及涵盖 9 种技术栈的 25 种图表类型。支持基于优先级建议的可搜索数据库。

## 何时应用

在以下情况下参考这些准则：
- 设计新的 UI 组件或页面
- 选择调色板和排版
- 评审代码中的 UX 问题
- 构建落地页或仪表板
- 实现无障碍 (accessibility) 要求

## 按优先级划分的规则类别

| 优先级 | 类别 | 影响 | 领域 (Domain) |
|----------|----------|--------|--------|
| 1 | 无障碍 (Accessibility) | 关键 (CRITICAL) | `ux` |
| 2 | 触摸与交互 | 关键 (CRITICAL) | `ux` |
| 3 | 性能 | 高 (HIGH) | `ux` |
| 4 | 布局与响应式 | 高 (HIGH) | `ux` |
| 5 | 排版与颜色 | 中 (MEDIUM) | `typography`, `color` |
| 6 | 动画 | 中 (MEDIUM) | `ux` |
| 7 | 风格选择 | 中 (MEDIUM) | `style`, `product` |
| 8 | 图表与数据 | 低 (LOW) | `chart` |

## 快速参考

### 1. 无障碍 (Accessibility) (关键)

- `color-contrast` - 普通文本的对比度至少为 4.5:1
- `focus-states` - 交互元素上可见的焦点环
- `alt-text` - 为有意义的图像提供描述性的替代文本
- `aria-labels` - 为仅包含图标的按钮提供 `aria-label`
- `keyboard-nav` - Tab 键顺序与视觉顺序一致
- `form-labels` - 使用带有 `for` 属性的 `label`

### 2. 触摸与交互 (关键)

- `touch-target-size` - 触摸目标最小为 44x44px
- `hover-vs-tap` - 主要交互使用点击/轻触
- `loading-buttons` - 在异步操作期间禁用按钮
- `error-feedback` - 在问题附近提供清晰的错误消息
- `cursor-pointer` - 为可点击元素添加 `cursor-pointer`

### 3. 性能 (高)

- `image-optimization` - 使用 WebP、srcset、延迟加载
- `reduced-motion` - 检查 `prefers-reduced-motion`
- `content-jumping` - 为异步内容预留空间

### 4. 布局与响应式 (高)

- `viewport-meta` - `width=device-width initial-scale=1`
- `readable-font-size` - 移动端正文文本至少 16px
- `horizontal-scroll` - 确保内容符合视口宽度
- `z-index-management` - 定义 z-index 阶梯 (10, 20, 30, 50)

### 5. 排版与颜色 (中)

- `line-height` - 正文使用 1.5-1.75
- `line-length` - 每行限制在 65-75 个字符
- `font-pairing` - 匹配标题和正文字体的个性

### 6. 动画 (中)

- `duration-timing` - 微交互使用 150-300ms
- `transform-performance` - 使用 `transform`/`opacity`，而不是 `width`/`height`
- `loading-states` - 骨架屏或加载指示器 (spinners)

### 7. 风格选择 (中)

- `style-match` - 风格与产品类型匹配
- `consistency` - 所有页面使用相同的风格
- `no-emoji-icons` - 使用 SVG 图标，而不是表情符号 (emojis)

### 8. 图表与数据 (低)

- `chart-type` - 图表类型与数据类型匹配
- `color-guidance` - 使用无障碍调色板
- `data-table` - 为无障碍提供表格替代方案

## 如何使用

使用下方的 CLI 工具搜索特定领域。

---

## 前提条件

检查是否安装了 Python：

```bash
python3 --version || python --version
```

如果未安装 Python，请根据用户的操作系统进行安装：

**macOS:**
```bash
brew install python3
```

**Ubuntu/Debian:**
```bash
sudo apt update && sudo apt install python3
```

**Windows:**
```powershell
winget install Python.Python.3.12
```

---

## 如何使用此技能

当用户请求 UI/UX 工作（设计、构建、创建、实现、评审、修复、改进）时，请遵循以下工作流：

### 步骤 1：分析用户需求

从用户请求中提取关键信息：
- **产品类型**：SaaS、电子商务、作品集、仪表板、落地页等。
- **风格关键词**：极简 (minimal)、俏皮 (playful)、专业 (professional)、优雅 (elegant)、深色模式等。
- **行业**：医疗保健、金融科技、游戏、教育等。
- **技术栈**：React, Vue, Next.js，或默认为 `html-tailwind`

### 步骤 2：生成设计系统 (必需)

**务必以 `--design-system` 开始**，以获取带有理由的全面建议：

```bash
python3 skills/ui-ux-pro-max/scripts/search.py "<产品类型> <行业> <关键词>" --design-system [-p "项目名称"]
```

此命令将：
1. 并行搜索 5 个领域（产品、风格、颜色、落地页、排版）
2. 应用 `ui-reasoning.csv` 中的推理规则来选择最佳匹配项
3. 返回完整的设计系统：模式、风格、颜色、排版、效果
4. 包含应避免的反模式 (anti-patterns)

**示例：**
```bash
python3 skills/ui-ux-pro-max/scripts/search.py "beauty spa wellness service" --design-system -p "Serenity Spa"
```

### 步骤 2b：持久化设计系统 (Master + Overrides 模式)

要保存设计系统以便**在跨会话中进行分层检索**，请添加 `--persist`：

```bash
python3 skills/ui-ux-pro-max/scripts/search.py "<查询内容>" --design-system --persist -p "项目名称"
```

这将创建：
- `openspec/specs/design-system/MASTER.md` — 包含所有设计规则的全局单一事实来源
- `openspec/specs/design-system/pages/` — 用于页面特定覆盖 (overrides) 的文件夹

**带页面特定覆盖：**
```bash
python3 skills/ui-ux-pro-max/scripts/search.py "<查询内容>" --design-system --persist -p "项目名称" --page "dashboard"
```

这还会创建：
- `openspec/specs/design-system/pages/dashboard.md` — 相对于 Master 的页面特定偏离规则

**分层检索的工作原理：**
1. 构建特定页面（例如 "Checkout"）时，首先检查 `openspec/specs/design-system/pages/checkout.md`
2. 如果该页面文件存在，其规则将**覆盖** Master 文件
3. 如果不存在，则仅使用 `openspec/specs/design-system/MASTER.md`

**上下文感知检索提示：**
```
我正在构建 [页面名称] 页面。请阅读 openspec/specs/design-system/MASTER.md。
同时检查 openspec/specs/design-system/pages/[page-name].md 是否存在。
如果页面文件存在，请优先考虑其规则。
如果不存在，请仅使用 Master 规则。
现在，生成代码...
```

### 步骤 3：补充详细搜索 (根据需要)

获取设计系统后，使用领域搜索获取更多细节：

```bash
python3 skills/ui-ux-pro-max/scripts/search.py "<关键词>" --domain <domain> [-n <max_results>]
```

**何时使用详细搜索：**

| 需求 | 领域 | 示例 |
|------|--------|---------|
| 更多风格选项 | `style` | `--domain style "glassmorphism dark"` |
| 图表建议 | `chart` | `--domain chart "real-time dashboard"` |
| UX 最佳实践 | `ux` | `--domain ux "animation accessibility"` |
| 替代字体 | `typography` | `--domain typography "elegant luxury"` |
| 落地页结构 | `landing` | `--domain landing "hero social-proof"` |

### 步骤 4：技术栈指南 (默认：html-tailwind)

获取特定于实现的最佳实践。如果用户未指定技术栈，则**默认为 `html-tailwind`**。

```bash
python3 skills/ui-ux-pro-max/scripts/search.py "<关键词>" --stack html-tailwind
```

可用技术栈：`html-tailwind`、`react`、`nextjs`、`vue`、`svelte`、`swiftui`、`react-native`、`flutter`、`shadcn`、`jetpack-compose`

---

## 搜索参考

### 可用领域 (Domains)

| 领域 | 用途 | 示例关键词 |
|--------|---------|------------------|
| `product` | 产品类型建议 | SaaS, e-commerce, portfolio, healthcare, beauty, service |
| `style` | UI 风格、颜色、效果 | glassmorphism, minimalism, dark mode, brutalism |
| `typography` | 字体搭配、Google Fonts | elegant, playful, professional, modern |
| `color` | 按产品类型划分的调色板 | saas, ecommerce, healthcare, beauty, fintech, service |
| `landing` | 页面结构、CTA 策略 | hero, hero-centric, testimonial, pricing, social-proof |
| `chart` | 图表类型、库建议 | trend, comparison, timeline, funnel, pie |
| `ux` | 最佳实践、反模式 | animation, accessibility, z-index, loading |
| `react` | React/Next.js 性能 | waterfall, bundle, suspense, memo, rerender, cache |
| `web` | Web 界面准则 | aria, focus, keyboard, semantic, virtualize |
| `prompt` | AI 提示词、CSS 关键词 | (风格名称) |

### 可用技术栈 (Stacks)

| 技术栈 | 关注点 |
|-------|-------|
| `html-tailwind` | Tailwind 工具类、响应式、a11y (默认) |
| `react` | 状态、hooks、性能、模式 |
| `nextjs` | SSR、路由、图像、API 路由 |
| `vue` | Composition API, Pinia, Vue Router |
| `svelte` | Runes, stores, SvelteKit |
| `swiftui` | Views, State, Navigation, Animation |
| `react-native` | 组件、导航、列表 |
| `flutter` | Widgets, State, Layout, 主题 |
| `shadcn` | shadcn/ui 组件、主题、表单、模式 |
| `jetpack-compose` | Composables, Modifiers, State Hoisting, Recomposition |

---

## 示例工作流

**用户请求：** "Làm landing page cho dịch vụ chăm sóc da chuyên nghiệp" (为专业护肤服务制作落地页)

### 步骤 1：分析需求
- 产品类型：美容/水疗服务 (Beauty/Spa service)
- 风格关键词：优雅 (elegant)、专业 (professional)、柔和 (soft)
- 行业：美容/健康 (Beauty/Wellness)
- 技术栈：html-tailwind (默认)

### 步骤 2：生成设计系统 (必需)

```bash
python3 skills/ui-ux-pro-max/scripts/search.py "beauty spa wellness service elegant" --design-system --persist -p "Serenity Spa"
```

**输出：** 包含模式、风格、颜色、排版、效果和反模式的完整设计系统。

### 步骤 3：补充详细搜索 (根据需要)

```bash
# 获取动画和无障碍方面的 UX 准则
python3 skills/ui-ux-pro-max/scripts/search.py "animation accessibility" --domain ux

# 如果需要，获取替代排版选项
python3 skills/ui-ux-pro-max/scripts/search.py "elegant luxury serif" --domain typography
```

### 步骤 4：技术栈指南

```bash
python3 skills/ui-ux-pro-max/scripts/search.py "layout responsive form" --stack html-tailwind
```

**然后：** 综合设计系统 + 详细搜索并实现设计。

---

## 输出格式

`--design-system` 标志支持两种输出格式：

```bash
# ASCII 框 (默认) - 最适合终端显示
python3 skills/ui-ux-pro-max/scripts/search.py "fintech crypto" --design-system

# Markdown - 最适合文档记录
python3 skills/ui-ux-pro-max/scripts/search.py "fintech crypto" --design-system -f markdown
```

---

## 获得更好结果的建议

1. **具体化关键词** - "healthcare SaaS dashboard" > "app"
2. **多次搜索** - 不同的关键词会揭示不同的见解
3. **结合领域** - 风格 + 排版 + 颜色 = 完整的设计系统
4. **务必检查 UX** - 搜索 "animation"、"z-index"、"accessibility" 以了解常见问题
5. **使用技术栈标志** - 获取特定于实现的最佳实践
6. **迭代** - 如果第一次搜索不匹配，尝试不同的关键词

---

## 专业 UI 的常用规则

以下是常被忽视但会让 UI 显得不专业的问题：

### 图标与视觉元素

| 规则 | 建议做 (Do) | 不建议做 (Don't) |
|------|----|----- |
| **禁止使用表情符号作为图标** | 使用 SVG 图标 (Heroicons, Lucide, Simple Icons) | 使用 🎨 🚀 ⚙️ 等表情符号作为 UI 图标 |
| **稳定的悬停状态** | 悬停时使用颜色/不透明度过渡 | 使用会导致布局偏移的缩放变换 (scale transforms) |
| **正确的品牌标志** | 从 Simple Icons 研究官方 SVG | 猜测或使用错误的标志路径 |
| **统一的图标尺寸** | 使用固定的 viewBox (24x24) 并配合 `w-6 h-6` | 随机混合不同的图标尺寸 |

### 交互与光标

| 规则 | 建议做 (Do) | 不建议做 (Don't) |
|------|----|----- |
| **光标指针 (Cursor pointer)** | 为所有可点击/可悬停的卡片添加 `cursor-pointer` | 在交互元素上保留默认光标 |
| **悬停反馈** | 提供视觉反馈（颜色、阴影、边框） | 没有指示元素是可交互的 |
| **平滑过渡** | 使用 `transition-colors duration-200` | 瞬间状态变化或过慢 (>500ms) |

### 浅色/深色模式对比度

| 规则 | 建议做 (Do) | 不建议做 (Don't) |
|------|----|----- |
| **浅色模式下的毛玻璃卡片** | 使用 `bg-white/80` 或更高的不透明度 | 使用 `bg-white/10` (太透明) |
| **浅色模式文本对比度** | 文本使用 `#0F172A` (slate-900) | 正文文本使用 `#94A3B8` (slate-400) |
| **浅色模式辅助文本** | 最小使用 `#475569` (slate-600) | 使用 gray-400 或更浅的颜色 |
| **边框可见性** | 浅色模式下使用 `border-gray-200` | 使用 `border-white/10` (不可见) |

### 布局与间距

| 规则 | 建议做 (Do) | 不建议做 (Don't) |
|------|----|----- |
| **悬浮导航栏** | 添加 `top-4 left-4 right-4` 间距 | 将导航栏固定在 `top-0 left-0 right-0` |
| **内容内边距 (Padding)** | 考虑固定导航栏的高度 | 让内容隐藏在固定元素后面 |
| **一致的最大宽度** | 使用相同的 `max-w-6xl` 或 `max-w-7xl` | 混合使用不同的容器宽度 |

---

## 交付前检查清单

在交付 UI 代码之前，请验证以下各项：

### 视觉质量
- [ ] 未将表情符号用作图标（改用 SVG）
- [ ] 所有图标来自一致的图标集 (Heroicons/Lucide)
- [ ] 品牌标志正确（经 Simple Icons 验证）
- [ ] 悬停状态不会引起布局偏移
- [ ] 直接使用主题颜色 (`bg-primary`)，而不是 `var()` 包装器

### 交互
- [ ] 所有可点击元素都有 `cursor-pointer`
- [ ] 悬停状态提供清晰的视觉反馈
- [ ] 过渡平滑 (150-300ms)
- [ ] 键盘导航的焦点状态可见

### 浅色/深色模式
- [ ] 浅色模式文本具有足够的对比度（最小 4.5:1）
- [ ] 毛玻璃/透明元素在浅色模式下可见
- [ ] 边框在两种模式下均可见
- [ ] 交付前测试两种模式

### 布局
- [ ] 悬浮元素与边缘有适当的间距
- [ ] 没有内容隐藏在固定导航栏后面
- [ ] 在 375px, 768px, 1024px, 1440px 下响应正常
- [ ] 移动端没有水平滚动

### 无障碍 (Accessibility)
- [ ] 所有图像都有替代文本 (alt text)
- [ ] 表单输入有标签 (labels)
- [ ] 颜色不是唯一的指示方式
- [ ] 尊重 `prefers-reduced-motion` 设置
