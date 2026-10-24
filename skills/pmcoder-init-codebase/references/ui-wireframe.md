# {{module}} — 交互原型索引

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| {{date}} | [{{change-name}}]({{change-path}}) | {{本次整合的内容概要}} |

## 概述

<!-- 该模块的 UI 整体布局说明：页面间导航关系、全局布局约束 -->

{{ui-overview}}

> 原型为单文件 HTML，用浏览器直接打开。点击数字标注查看说明；「规范文档」标签页内含该单元 `spec.md` 全文。在链接后加 `#画面编号` 可以直接打开指定画面。

---

## {{unit-id-1}}

> 原型：[units/{{unit-id-1}}/{{unit-id-1}}.html](units/{{unit-id-1}}/{{unit-id-1}}.html) · 来源：`specs/{{unit-id-1}}/prototype.html`

<!-- 页面取自 spec.md §1 页面清单，状态画面取自 §3.3 -->

| 页面 | 状态画面 |
|------|----------|
| {{page-id}} {{page-name}} | [{{scene-name}}](units/{{unit-id-1}}/{{unit-id-1}}.html#{{scene-id}})、[{{scene-name}}](units/{{unit-id-1}}/{{unit-id-1}}.html#{{scene-id}}) |

---

## {{unit-id-2}}

> 原型缺失·来源：{{代码逆向推导 / 变更中未提供 prototype.html}}。用 `pmcoder-write-implspec` 为该单元生成 `spec.md` + `prototype.html` 后，由 sync 替换为上方的原型表格

<!-- 原型缺失时的临时内容：每个页面或状态一个 ASCII 草图，只表达主要区域的相对位置和嵌套关系 -->

### {{page-name}} · {{state-or-variant}}

```
{{ascii-wireframe}}
```

> {{布局说明：尺寸、间距、响应式断点等，无法推导时标注「待确认」}}

---

<!-- 每个 view 实现单元一个章节：有原型时用 {{unit-id-1}} 的写法，没有时用 {{unit-id-2}} 的写法 -->

{{...}}
