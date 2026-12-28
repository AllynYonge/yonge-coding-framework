# A-01 微博热搜榜单内容可以在无人值守下稳定取到

## 复现方式

无前置步骤，不需要密钥。需要能直接访问微博域名。

在项目根目录运行 `uv run .pmcoder/poc/runner.py run weibo-hot-search A-01 --purpose 全量测量`，或在 `uv run .pmcoder/poc/runner.py serve` 打开的实验台中运行。每轮记录在 `round-NN.md`，附件在 `round-NN.files/`。

## 踩过的坑

- 缺少 `Referer` 请求头时网页端接口返回 403 `{"error":"Forbidden"}` → 微博对 `weibo.com/ajax/*` 接口校验来源页 → 请求时固定带上 `Referer: https://weibo.com/`（第 1 轮）
- 延迟偶发抖动到 1.2 秒（20 次中 1 次，其余 19 次在 167 至 256ms）→ 微博服务端响应时间不稳定，不是本地网络或代码问题 → 正式开发里单次请求的超时不要按 300ms 量级设置，按秒级设置并允许重试（第 1 轮）

## 正式开发参考

- **实现位置**：`run.py`。`fetch` 负责发起请求并返回状态码、原始响应体与耗时；`parse_payload` 负责从 `data.realtime` 中按 `is_ad` 拆出广告条与榜单条；`check_entry` 逐条校验 `word`/`num`/`realpos`；`main` 负责循环取样、落盘与汇总。跑通的是第 1 轮 `round-01-正式-01-全量测量`
- **跑通的最小调用**：

  ```python
  request = urllib.request.Request(
      "https://weibo.com/ajax/side/hotSearch",
      headers={
          "User-Agent": "Mozilla/5.0 ... Chrome/131.0.0.0 Safari/537.36",
          "Referer": "https://weibo.com/",
          "Accept": "application/json, text/plain, */*",
      },
  )
  with urllib.request.urlopen(request, timeout=15) as response:
      payload = json.loads(response.read())
  items = [x for x in payload["data"]["realtime"] if x.get("is_ad") != 1]
  rows = [(x["realpos"], x["word"], x["num"]) for x in items]
  ```

- **关键配置**：
  - `Referer: https://weibo.com/` 必须带，否则 403；`User-Agent` 用桌面版 Chrome 的完整字符串
  - 榜单条数按 `is_ad=1` 过滤后计算，`len(data.realtime)` 会是 51 或 52
  - 排名取 `realpos`，不要取 `rank`（`rank` 从 0 开始，与页面展示的排名不一致）
  - 单次请求超时按秒级设置；第 1 轮实测 20 次中 1 次耗时 1.2 秒
- **需要固定的版本**：无第三方依赖，只用 Python 标准库 `urllib.request` 与 `json`。实测环境 Python 3.13.2
- **实验里走的捷径**：请求间隔按参数固定 1 秒，没有做退避重试；没有处理 403 或 400 后的降级；没有做 Cookie 维持。正式开发需要补上重试与失败告警

## 结论的适用条件

- **成立的前提**：运行环境能直连 weibo.com，无代理、无区域限制；请求带 `Referer: https://weibo.com/` 与桌面版 Chrome 的 `User-Agent`；`data.realtime` 的字段结构（`word`/`num`/`realpos`/`is_ad`）未变。微博未对外承诺该接口的稳定性，字段结构变更会使本结论失效
- **未验证的范围**：目标运行环境（每日定时执行的服务器或桌面进程）的出口 IP 与本地不同，第 1 轮未在该环境复跑；长时间连续运行的稳定性、跨天的榜单变化、每日定时触发的调度机制、微博服务条款下的使用合规性均未覆盖
