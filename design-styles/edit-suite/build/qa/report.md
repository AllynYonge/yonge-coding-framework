# 网页自检报告：剪辑台

- 页面：`../../../design-styles/edit-suite/web/ui-guidelines.html`
- 模式：dark
- 结果：58 通过，0 不通过，1 警告

脚本做不到、仍需人工检查的：看截图判断灰度区分度与深色模式可读性；弹窗的焦点移入、Esc 关闭与焦点返回（除非流程文件已覆盖）。

## 截图

- 通过　dark 全页：build/qa/dark-full.png
- 通过　灰度全页（?gray）：build/qa/gray-full.png

## 字体

- 通过　IBM Plex Sans：已加载字重 400/500/600
- 通过　Noto Sans SC：已加载字重 400/500/600
- 通过　JetBrains Mono：已加载字重 400/500

## 交互状态

- 通过　a
- 通过　button.chip-btn
- 通过　button.btn.btn-primary
- 通过　button.btn.btn-primary 禁用
- 通过　button.btn.btn-secondary
- 通过　button.btn.btn-secondary 禁用
- 通过　button.btn
- 通过　button.btn.btn-danger
- 通过　button.icon-btn
- 通过　button.icon-btn 禁用
- 通过　button.link
- 通过　input[type=text]
- 通过　input[type=text] 禁用
- 通过　input.name-input[type=text]
- 通过　textarea
- 通过　textarea 禁用
- 通过　select
- 通过　select 禁用
- 通过　button
- 通过　button 禁用
- 通过　button.switch
- 通过　button.switch 禁用
- 通过　button.card
- 通过　button.slot-row
- 通过　button.slot-row 禁用
- 通过　button.tab
- 通过　button.tab 禁用
- 通过　button.btn.btn-primary.btn-block 禁用
- 通过　button.btn.btn-secondary.btn-block
- 警告　button.icon-btn.del：无法操作：locator.hover: Timeout 30000ms exceeded.
- 通过　button.icon-btn.del 禁用

## 写死数值

- 通过　<style> 中的写死值（0 处）

## 布局

- 通过　带 hidden 属性但仍可见的元素
- 通过　网格列只写 1fr（应写 minmax(0,1fr)）
- 通过　横向溢出（dark）

## 流程

- 通过　导出前检查：有问题时导出按钮不可用
- 通过　导出前检查：说明还剩几个问题
- 通过　重新定位后状态栏给出结果
- 通过　空卡槽直接删除，不弹确认
- 通过　问题处理完后导出按钮可用
- 通过　渲染中显示进度并锁定编辑
- 通过　导出完成后工程状态为已导出
- 通过　渲染失败时说明原因
- 通过　渲染失败后失效片段重新标出，导出被拦截
- 通过　修复后可以重新导出
- 通过　Alt+↑ 把卡槽上移一位
- 通过　移动后焦点仍在该卡槽
- 通过　删除含片段的卡槽弹出确认
- 通过　确认弹窗打开后焦点移入
- 通过　Esc 关闭确认弹窗
- 通过　关闭后焦点回到删除按钮
- 通过　取消后卡槽仍在
- 通过　确认后卡槽被删除

## 控制台

- 通过　报错与页面异常
