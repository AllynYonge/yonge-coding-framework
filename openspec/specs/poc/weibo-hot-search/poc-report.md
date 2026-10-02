# 每日定时获取微博热搜榜单内容 技术可行性报告

> **总结论：继续**
> 日期：2026-09-29　需求来源：用户口述（每日定时获取微博热搜榜单内容）

## 1. 验证范围

在每日定时执行的进程里，程序化取到微博热搜榜单的排名、标题、热度值三项字段，供后续分析使用。方案默认不使用微博开放平台账号。本次只验证「数据能否稳定取到」这一条技术前提，不包含定时触发机制、存储与下游消费。

## 2. 技术假设总表

| ID | 假设 | 维度 | 致命程度 | 已有证据 | 验证方式 | 判定 | 证据位置 |
|:---|:---|:---|:---:|:---:|:---|:---|:---|
| A-01 | 不使用开放平台账号时，微博热搜榜单的排名、标题、热度值可通过程序化请求稳定取到，单次运行内连续 20 次请求成功率不低于 95%，每次能取到过滤广告条后的榜单前 50 条 | 核心能力 + 第三方依赖 | 高 | 少 | 实验 | 有条件成立 | `poc/weibo-hot-search/A-01/` |

## 3. 逐条验证记录

### A-01 微博热搜榜单内容可以在无人值守下稳定取到

- **判定标准**：单次运行内连续 20 次请求成功率 ≥ 95%（失败不超过 1 次）；每次返回的榜单记录（过滤 `is_ad=1` 后）不少于 50 条，且每条能解析出非空的排名、标题、热度值；排名取 `realpos` 且覆盖 1 至 50 无重复无缺号；响应中不出现登录页或验证码页
- **结果**：20 次请求全部返回 200，成功率 100%；每次 `data.realtime` 为 51 或 52 条，广告条 1 至 2 条，过滤后恒为 50 条；20 份响应共 1000 条榜单记录中 `word`/`num`/`realpos` 违例为 0；每份 `realpos` 均为完整 1..50；无登录页或验证码页命中。耗时最小 167.2ms、P50 207.6ms、最大 1228.8ms
- **判定**：有条件成立。条件：运行环境能直连 weibo.com（无代理、无区域限制）；请求必须带 `Referer: https://weibo.com/` 与桌面版 Chrome 的 `User-Agent`；依赖 `data.realtime` 的字段结构未变
- **证据**：`poc/weibo-hot-search/A-01/round-01.md` 及其附件 `round-01.files/round-01-正式-01-全量测量/`（20 份原始响应体 `hotsearch-01.json` 至 `hotsearch-20.json`、`open-platform-probe.json`、`summary.json`、`round-01-正式-01-全量测量.log`）。运行环境 macOS-15.7.1-arm64，Python 3.13.2，commit b6e9ab7，无第三方依赖
- **实验轮次**：1 / 3
- **各轮判定**：第 1 轮 → 做法：网页端接口 `https://weibo.com/ajax/side/hotSearch` 带 `User-Agent` 与 `Referer` 连续请求 20 次，间隔 1 秒，按 `is_ad=1` 过滤 → 评审判定 `passed` → 无下一轮
- **正式开发参考**：`poc/weibo-hot-search/A-01/README.md`

**开放平台路径的实测结论**：`https://api.weibo.com/2/trends/hourly.json` 不带 access_token 返回 HTTP 400，响应体 `{"request":"\/2\/trends\/hourly.json","error_code":"10006","error":"source paramter(appkey) is missing"}`（证据：`poc/weibo-hot-search/A-01/round-01.files/round-01-正式-01-全量测量/open-platform-probe.json`）。未申请开放平台应用时该路径不可用，方案按无开放平台账号处理是正确的前提。

## 4. 替代做法与方案调整

无。核心假设成立，方案不需要调整。

## 5. 风险清单

| 风险 | 来源 | 建议处理环节 |
|:---|:---|:---|
| 目标运行环境（服务器或桌面进程）的出口 IP 与本地不同，可能触发不同的反爬策略 | 验证卡「环境差异」；第 1 轮未在该环境复跑 | pmcoder-writing-plans：在目标环境部署后以同一命令复跑一次核对 |
| 微博对 `weibo.com/ajax/*` 接口未作稳定性承诺，字段结构或接口地址随时可能变更，变更后解析会失败 | 网页端接口非公开 API | pmcoder-system-arch：把「解析失败即告警」作为显式设计；pmcoder-writing-plans：在任务中加入结构校验与告警 |
| 单次请求耗时存在秒级抖动（20 次中 1 次达 1.2 秒） | 第 1 轮实测 | pmcoder-writing-plans：超时按秒级设置，加入重试 |
| 每日定时触发的调度机制、长时间连续运行的稳定性、跨天的榜单变化未验证 | 本卡「约束」与「未验证的范围」 | pmcoder-project-arch / pmcoder-writing-plans：调度与长跑稳定性另行验证 |
| 微博热搜数据的抓取与使用受微博服务条款约束 | 本卡「约束」 | 由用户判断合规性；涉及法律判断时咨询专业人士 |

## 6. 移交清单

| 移交内容 | 接收技能 | 具体条目 |
|:---|:---|:---|
| 技术选型结论与证据 | pmcoder-project-arch / pmcoder-system-arch | 取数走网页端 `https://weibo.com/ajax/side/hotSearch`，不走开放平台（后者无 access_token 返回 400）；只用 Python 标准库即可，无第三方依赖；证据见 `poc/weibo-hot-search/A-01/round-01.md` |
| 能力受限、需要缩小的范围 | pmcoder-prd-design / pmcoder-grilling | 可用字段为排名（`realpos`）、标题（`word`）、热度值（`num`）；开放平台接口不含热度值与排名，无法作为替代数据源 |
| 有条件成立的条件 | pmcoder-writing-plans | 运行环境需直连 weibo.com；请求必须带 `Referer` 与桌面版 Chrome `User-Agent`；超时按秒级设置并允许重试 |
| 正式开发参考 | pmcoder-writing-plans | `poc/weibo-hot-search/A-01/README.md` 的「正式开发参考」一节（最小调用、关键配置、实验里走的捷径） |
| 踩坑记录与技巧 | knowledge-deposit | 缺 `Referer` 返回 403；广告条靠 `is_ad=1` 过滤且无 `realpos`；排名用 `realpos` 而非 `rank`；开放平台不带 token 返回 400 |
| 验证中提出的产品问题 | pmcoder-grilling / pmcoder-prd-design | 抓取与使用微博热搜数据的合规性判断 |

## 7. 复现方式

实验代码位于 `poc/weibo-hot-search/`，验证卡见 `poc/weibo-hot-search/cards.md`，各假设目录的 README.md 含复现命令，`round-NN.md` 含每轮的计划、运行记录与判定。浏览和手动运行：`uv run poc/runner.py serve`。所需环境变量：无。
