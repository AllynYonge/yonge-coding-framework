# 扩展注册表

本目录收录从 impeccable（技能版本 4.5.2，检测程序 0.1.14）迁移来的检查规则、调整手段和反模式检测。目录存在时，SKILL.md 末尾「Extensions」一节生效。

冲突时以本技能现有的规则为准：SKILL.md、design-principles.md、style-grammar.md、各个风格的 `style-spec.md` 优先于本目录。本目录不提供任何风格原型，不作为挑选做法的来源；做法只从 style-grammar.md 里选。

## 能力清单

| 文件 | 内容 | 用在哪里 |
|---|---|---|
| `references/craft.md` | 渲染结果检查、常见默认做法、符号、修复顺序 | 第 3 步第 3 条、第 6 步 |
| `references/typography.md` | 字体检查与调整 | 第 3 步第 3 条、第 6 步；按反馈调整 |
| `references/color.md` | 色彩检查与调整，色觉模拟 | 同上 |
| `references/layout.md` | 版式检查（含眯眼测试）与调整 | 同上 |
| `references/motion.md` | 动效检查与调整 | 同上 |
| `references/copy.md` | 文案检查与调整 | 同上 |
| `references/boundary.md` | 边界情况（补充 design-principles.md 第五节） | 第 3 步第 3 条、第 6 步 |
| `references/usability.md` | 认知负荷、人物测试、精简 | 第 3 步第 3 条、第 6 步；按反馈调整 |
| `references/intensity.md` | 整体强度：太平淡、太吵、太乱 | 第 3 步按反馈调整、derive.md 写改法选项 |
| `references/surfaces/operate.md` | 后台/工具 | 第 2 步写理解时、第 3 步、第 6 步 |
| `references/surfaces/persuade.md` | 落地页/营销、作品集/展示 | 同上 |
| `references/surfaces/read.md` | 文档与帮助中心 | 同上 |
| `references/surfaces/mobile.md` | 移动端（按三类分级） | 同上 |
| `scripts/style-detect.mjs` | 反模式检测、色觉模拟截图、眯眼测试截图 | 网页代表页和展示页的产物检查 |
| `vendor/impeccable/scripts/` | 检测程序（启动器 + darwin-arm64 程序） | 只被 style-detect.mjs 调用 |

幻灯片没有对应的界面类型文件。

## 检测程序

`vendor/impeccable/scripts/` 是从 `.agents/skills/impeccable/scripts/` 复制的启动器（`impeccable`、`impeccable.cmd`、`VERSION`），加上放在 `bin/darwin-arm64/` 下的 0.1.14 程序。启动器优先运行同目录 `bin/<系统>-<架构>/` 下的程序，所以不联网也能用；其他平台会按 `VERSION` 从 impeccable 的发布页下载到 `~/.impeccable/bin/<版本>/`。

- 版本固定，不跟随 impeccable 更新。要更新时，把上面三个文件和新版程序重新复制过来，再用一个故意写了反模式（如渐变文字）的页面跑一次 style-detect.mjs，确认能报出问题。
- `data/font-index.json` 只给 impeccable 的选字体功能使用，检测用不到，没有复制。
- style-detect.mjs 调用时带 `--no-config`，不读取项目根目录的 `DESIGN.md` 和 `.impeccable/` 配置。

## 对现有文件的修改

以下改动在现有文件里，删除本目录不会恢复它们。需要恢复时按原文手动改回。

| 文件 | 位置 | 原文 |
|---|---|---|
| `SKILL.md` | 硬性约束第 3 条 | `设计依据只来自用户描述、本技能的 [style-grammar.md](references/style-grammar.md)（有哪些做法可选）和 [design-principles.md](references/design-principles.md)（选得好不好）、以及用户点名时的联网参考。` |
| `SKILL.md` | 第 1 步风格自由度「低」 | `危险操作有二次确认；` |
| `references/adapters/web.md` | 第 3 节第 2 条 | ``并支持 `@media (prefers-reduced-motion: reduce)` 时关闭动效。`` |

`SKILL.md` 末尾的「Extensions」一节是追加的，删除本目录时一并删掉。
