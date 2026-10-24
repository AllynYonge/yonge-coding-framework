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

<!-- 页面取自 units/{unit-id}/spec.md「阅读指引」章的页面清单，状态画面取自「状态画面」节 -->

| 页面 | 状态画面 |
|------|----------|
| {{page-id}} {{page-name}} | [{{scene-name}}](units/{{unit-id-1}}/{{unit-id-1}}.html#{{scene-id}})、[{{scene-name}}](units/{{unit-id-1}}/{{unit-id-1}}.html#{{scene-id}}) |

---

## {{unit-id-2}}

> 原型缺失·来源：{{代码逆向推导 / 变更中未提供 prototype.html}}。用 `pmcoder-write-implspec` 为该单元生成 `spec.md` + `prototype.html` 后，由 `openspec-archive-change` 替换为上方的原型表格

<!-- 原型缺失时的临时内容：每个页面或状态一个 ASCII 草图，只表达主要区域的相对位置和嵌套关系 -->

### {{page-name}} · {{state-or-variant}}

```
{{ascii-wireframe}}
```

> {{布局说明：尺寸、间距、响应式断点等，无法推导时标注「待确认」}}

---

## {{unit-id-3}}

> 原型：[units/{{unit-id-3}}/{{unit-id-3}}.html](units/{{unit-id-3}}/{{unit-id-3}}.html) · 原型待更新：{{变更名}} 未提供符合统一结构的原型，以下画面与主规范不一致。用 `pmcoder-write-implspec` 补画后重新归档同步

<!-- 原型待更新：主规范原型保留上一版画面；页面与状态画面表照 {{unit-id-1}} 的写法列出，其后逐项列出 archive-view-unit.mjs --spec-only 输出的 requiredScenes -->

| 页面 | 状态画面 |
|------|----------|
| {{page-id}} {{page-name}} | [{{scene-name}}](units/{{unit-id-3}}/{{unit-id-3}}.html#{{scene-id}}) |

**待更新画面**：

| 画面 | 原因 |
|------|------|
| {{scene-id}} | {{requiredScenes 中的原因，如「状态画面」表中新增了该画面}} |

---

<!-- 每个 view 实现单元一个章节：有原型时用 {{unit-id-1}} 的写法；主规范有原型但本次未更新时用 {{unit-id-3}} 的写法；没有原型时用 {{unit-id-2}} 的写法 -->

{{...}}
