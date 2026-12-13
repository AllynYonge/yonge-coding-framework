# 网页自检报告：剪辑台

- 风格目录：`design-styles/edit-suite`
- 模式：dark
- 预览：27 个
- 结果：128 通过，0 不通过，0 警告

脚本做不到、仍需人工检查的：看 Screens 截图判断灰度区分度与深色模式可读性；弹窗的焦点移入、Esc 关闭与焦点返回（除非交互检查文件已覆盖）。

## 覆盖

- 通过　全部单元都有预览（27 个）

## 写死数值

- 通过　components/textarea/preview.html 的 <style>（0 处）
- 通过　components/input/preview.html 的 <style>（0 处）
- 通过　components/select/preview.html 的 <style>（0 处）
- 通过　components/button/preview.html 的 <style>（0 处）
- 通过　components/checkbox/preview.html 的 <style>（0 处）
- 通过　components/radio-group/preview.html 的 <style>（0 处）
- 通过　components/switch/preview.html 的 <style>（0 处）
- 通过　components/card/preview.html 的 <style>（0 处）
- 通过　components/table/preview.html 的 <style>（0 处）
- 通过　components/badge/preview.html 的 <style>（0 处）
- 通过　components/progress/preview.html 的 <style>（0 处）
- 通过　components/icon/preview.html 的 <style>（0 处）
- 通过　components/tabs/preview.html 的 <style>（0 处）
- 通过　components/sidebar/preview.html 的 <style>（0 处）
- 通过　components/breadcrumb/preview.html 的 <style>（0 处）
- 通过　components/pagination/preview.html 的 <style>（0 处）
- 通过　components/alert/preview.html 的 <style>（0 处）
- 通过　components/toast/preview.html 的 <style>（0 处）
- 通过　components/empty/preview.html 的 <style>（0 处）
- 通过　components/field/preview.html 的 <style>（0 处）
- 通过　components/dialog/preview.html 的 <style>（0 处）
- 通过　components/duration-ruler/preview.html 的 <style>（0 处）
- 通过　components/clip-bar/preview.html 的 <style>（0 处）
- 通过　frameworks/multi-pane-workbench/preview.html 的 <style>（0 处）
- 通过　frameworks/grid-shelf/preview.html 的 <style>（0 处）
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html 的 <style>（0 处）
- 通过　frameworks/grid-shelf/screens/project-list.html 的 <style>（0 处）
- 通过　web/shared.css（0 处）

## 交互

- 通过　新建工程：列表多一个工程
- 通过　新建工程：状态栏说明结果
- 通过　删除工程：弹出确认
- 通过　删除工程：确认后少一个工程
- 通过　添加卡槽：末尾多一个卡槽并被选中
- 通过　添加片段：状态栏说明结果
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
- 通过　空卡槽直接删除并提供撤销
- 通过　撤销后空卡槽恢复
- 通过　移除片段后表格少一行
- 通过　状态栏说明素材文件未改动并提供撤销
- 通过　撤销后片段恢复到原位置

## 交互状态

- 通过　components/select/preview.html select
- 通过　components/input/preview.html input[type=text]
- 通过　components/textarea/preview.html textarea
- 通过　components/select/preview.html select 禁用
- 通过　components/button/preview.html button.btn.btn-primary
- 通过　components/textarea/preview.html textarea 禁用
- 通过　components/input/preview.html input.name-input[type=text]
- 通过　components/input/preview.html input[type=text] 禁用
- 通过　components/input/preview.html input.name-input[type=text] 禁用
- 通过　components/button/preview.html button.btn.btn-secondary
- 通过　components/button/preview.html button.btn
- 通过　components/radio-group/preview.html button
- 通过　components/radio-group/preview.html button 禁用
- 通过　components/button/preview.html button.btn.btn-danger
- 通过　components/switch/preview.html button.switch
- 通过　components/button/preview.html button.icon-btn
- 通过　components/switch/preview.html button.switch 禁用
- 通过　components/card/preview.html button.card.w-full
- 通过　components/button/preview.html button.link
- 通过　components/table/preview.html button.icon-btn 禁用
- 通过　components/button/preview.html button.btn.btn-primary 禁用
- 通过　components/button/preview.html button.btn.btn-secondary 禁用
- 通过　components/button/preview.html button.btn 禁用
- 通过　components/table/preview.html button.icon-btn
- 通过　components/button/preview.html button.btn.btn-danger 禁用
- 通过　components/button/preview.html button.icon-btn 禁用
- 通过　components/button/preview.html button.link 禁用
- 通过　components/table/preview.html button.link
- 通过　components/tabs/preview.html button.tab
- 通过　components/tabs/preview.html button.tab 禁用
- 通过　components/sidebar/preview.html button.slot-row
- 通过　components/sidebar/preview.html button.slot-row 禁用
- 通过　components/breadcrumb/preview.html a
- 通过　components/sidebar/preview.html button.icon-btn 禁用
- 通过　components/pagination/preview.html button.icon-btn
- 通过　components/sidebar/preview.html button.icon-btn
- 通过　components/pagination/preview.html button.icon-btn 禁用
- 通过　components/sidebar/preview.html button.btn.btn-secondary.btn-block
- 通过　components/toast/preview.html button.link
- 通过　components/field/preview.html input[type=text]
- 通过　components/empty/preview.html button.btn.btn-secondary
- 通过　components/field/preview.html select
- 通过　components/dialog/preview.html button.btn.btn-secondary
- 通过　components/dialog/preview.html button.btn.btn-danger
- 通过　components/dialog/preview.html button.btn.btn-primary
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.btn
- 通过　frameworks/grid-shelf/screens/project-list.html button.btn.btn-primary
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.slot-row
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.icon-btn 禁用
- 通过　frameworks/grid-shelf/screens/project-list.html button.card
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.icon-btn
- 通过　frameworks/grid-shelf/screens/project-list.html button.icon-btn.del
- 通过　frameworks/grid-shelf/screens/project-list.html button.icon-btn.del 禁用
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.btn.btn-secondary.btn-block
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html input.name-input[type=text]
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.btn.btn-secondary
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.link
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html input[type=text]
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html select
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html button.btn.btn-primary.btn-block 禁用

## 查看页

- 通过　导航里的 41 个分区与单元

## 截图

- 通过　frameworks/multi-pane-workbench/screens/project-editor.html（dark）：build/qa/screens-project-editor-dark.png
- 通过　frameworks/multi-pane-workbench/screens/project-editor.html（灰度）：build/qa/screens-project-editor-gray.png
- 通过　frameworks/grid-shelf/screens/project-list.html（dark）：build/qa/screens-project-list-dark.png
- 通过　frameworks/grid-shelf/screens/project-list.html（灰度）：build/qa/screens-project-list-gray.png

## 字体

- 通过　IBM Plex Sans：已加载字重 400/500/600
- 通过　Noto Sans SC：已加载字重 400/500/600
- 通过　JetBrains Mono：已加载字重 400/600/500
- 通过　字体与样式表都从本地加载

## 控制台

- 通过　报错与页面异常
