# 检测报告

- 屏幕：`project-editor`、`project-list`
- 结果：0 条未声明，2 条已声明（规则名出现在 DESIGN.md「已知取舍」里的记为已声明）

未声明的问题按「有意的设计取舍」处理：修改设计，或确认是有意为之后写进「已知取舍」，并带上规则名。检测干净不代表设计质量合格，仍要按 extensions/references/ 人工检查。

## 未声明

无

## 已声明

- `edge-flush-cards`（Cards flush against the scroller edge，project-editor，渲染扫描）：1 card flush against the left edge of div.frame-scroll at rest (0px gap, e.g. nav.pane)　位置：`div.frame-scroll`
- `cramped-padding`（Cramped padding，project-list，静态扫描）：<div> "shelf-info": children flush against bg on top/bottom (no inset)

## 截图（需要人工查看）

- project-editor 红色盲：`build/qa/project-editor-vision-protanopia.png`
- project-editor 绿色盲：`build/qa/project-editor-vision-deuteranopia.png`
- project-editor 蓝色盲：`build/qa/project-editor-vision-tritanopia.png`
- project-editor 全色盲：`build/qa/project-editor-vision-achromatopsia.png`
- project-editor 眯眼测试（模糊）：`build/qa/project-editor-squint.png`
- project-list 红色盲：`build/qa/project-list-vision-protanopia.png`
- project-list 绿色盲：`build/qa/project-list-vision-deuteranopia.png`
- project-list 蓝色盲：`build/qa/project-list-vision-tritanopia.png`
- project-list 全色盲：`build/qa/project-list-vision-achromatopsia.png`
- project-list 眯眼测试（模糊）：`build/qa/project-list-squint.png`

色觉模拟图：靠颜色区分的信息（状态、图表分类、选中）在每一张里都还能分出来。眯眼测试图：仍能按先后认出主要元素、次要元素和主要分组。
