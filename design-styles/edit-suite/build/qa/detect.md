# 检测报告

- 页面：`../../../design-styles/edit-suite/web/ui-guidelines.html`
- 结果：0 条未声明，10 条已声明（规则名出现在 style-spec.md「已知取舍」里的记为已声明）

未声明的问题按「有意的设计取舍」处理：修改设计，或确认是有意为之后写进「已知取舍」，并带上规则名。检测干净不代表设计质量合格，仍要按 extensions/references/ 人工检查。

## 未声明

无

## 已声明

- `low-contrast`（Low contrast text，渲染扫描）：3.7:1 (need 4.5:1) — text #6e757f on #1a1c20　位置：`div.state:nth-of-type(4) > label.check`
- `flat-type-hierarchy`（Flat type hierarchy，渲染扫描）：Role sizes: body 12px, h4 13px, h3 15px, h1 17px, h2 20px (largest adjacent step 1.18:1; target 1.25:1; weight separates headings from body text)　位置：`body`
- `nested-cards`（Nested cards，渲染扫描）：Card inside card　位置：`div.swatch:nth-of-type(2)`
- `nested-cards`（Nested cards，渲染扫描）：Card inside card　位置：`div.swatch:nth-of-type(10)`
- `nested-cards`（Nested cards，渲染扫描）：Card inside card　位置：`div.spec:nth-of-type(1) > div.empty-state`
- `nested-cards`（Nested cards，渲染扫描）：Card inside card　位置：`div.confirm`
- `nested-cards`（Nested cards，渲染扫描）：Card inside card　位置：`div.board-body > div.empty-state`
- `cramped-padding`（Cramped padding，静态扫描）：<div> "seg-ctl": children flush against bg on top/bottom (no inset)
- `cramped-padding`（Cramped padding，静态扫描）：<div> "panes-demo": children flush against bg on all sides (no inset)
- `cramped-padding`（Cramped padding，静态扫描）：<div> "shelf-info": children flush against bg on top/bottom (no inset)

## 截图（需要人工查看）

- 红色盲：`build/qa/vision-protanopia.png`
- 绿色盲：`build/qa/vision-deuteranopia.png`
- 蓝色盲：`build/qa/vision-tritanopia.png`
- 全色盲：`build/qa/vision-achromatopsia.png`
- 眯眼测试（模糊）：`build/qa/squint.png`

色觉模拟图：靠颜色区分的信息（状态、图表分类、选中）在每一张里都还能分出来。眯眼测试图：仍能按先后认出主要元素、次要元素和主要分组。
