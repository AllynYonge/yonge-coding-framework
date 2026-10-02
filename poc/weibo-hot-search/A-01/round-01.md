---
card: A-01
round: 1
status: passed
opened_at: '2026-09-29T13:34:25'
plan:
  approach: 用网页端接口 https://weibo.com/ajax/side/hotSearch，带 User-Agent 与 Referer 请求头连续请求
    20 次，间隔 1 秒，按 is_ad=1 过滤推广条后统计排名、标题、热度值
  basis: 验证卡 A-01 的判定标准与补充信息：参考资料给出网页端候选接口与开放平台不带 access_token 返回 400 的结论，已知经验说明 word/num/realpos
    的字段含义与 is_ad 过滤规则；试跑 2 个样本已跑通调用链路
  expected: 20 次请求全部返回 200，成功率 100%；每次过滤广告条后恰为 50 条且三项字段齐全；realpos 覆盖 1 至 50，无重复无缺号；响应中不出现登录页或验证码页；单次耗时在
    100 至 300 毫秒区间
  method: 自动脚本。1 次开放平台探测请求 + 20 次网页端接口请求，每次原始响应体单独落盘，汇总成功率、榜单条数、字段完整率、realpos 覆盖情况、广告条数与位置、耗时分布
plan_sha256: cd736429cd5bd78e335c79735795f25b76cd4519ed744fedd5a7bb9eb4874878
---

# A-01 微博热搜榜单内容可以在无人值守下稳定取到 · 第 1 轮

## 运行记录

### round-01-正式-01-全量测量 · 正式运行 · 退出码 0

- 说明：按本轮计划做 20 次正式测量，参数取验证卡默认值，不做任何改动
- 开始：2026-09-29T13:34:30
- 命令：`uv run run.py`
- 参数：`{"samples": 20, "interval_seconds": 1, "top_n": 50, "probe_open_platform": true, "user_agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"}`
- 环境：macOS-15.7.1-arm64-arm-64bit-Mach-O · commit b6e9ab7（实验目录有未提交改动）
- 数据：无
- 结束：2026-09-29T13:34:55
- 附件：[round-01-正式-01-全量测量.log](<round-01.files/round-01-正式-01-全量测量.log>)、[round-01-正式-01-全量测量/hotsearch-01.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-01.json>)、[round-01-正式-01-全量测量/hotsearch-02.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-02.json>)、[round-01-正式-01-全量测量/hotsearch-03.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-03.json>)、[round-01-正式-01-全量测量/hotsearch-04.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-04.json>)、[round-01-正式-01-全量测量/hotsearch-05.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-05.json>)、[round-01-正式-01-全量测量/hotsearch-06.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-06.json>)、[round-01-正式-01-全量测量/hotsearch-07.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-07.json>)、[round-01-正式-01-全量测量/hotsearch-08.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-08.json>)、[round-01-正式-01-全量测量/hotsearch-09.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-09.json>)、[round-01-正式-01-全量测量/hotsearch-10.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-10.json>)、[round-01-正式-01-全量测量/hotsearch-11.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-11.json>)、[round-01-正式-01-全量测量/hotsearch-12.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-12.json>)、[round-01-正式-01-全量测量/hotsearch-13.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-13.json>)、[round-01-正式-01-全量测量/hotsearch-14.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-14.json>)、[round-01-正式-01-全量测量/hotsearch-15.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-15.json>)、[round-01-正式-01-全量测量/hotsearch-16.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-16.json>)、[round-01-正式-01-全量测量/hotsearch-17.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-17.json>)、[round-01-正式-01-全量测量/hotsearch-18.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-18.json>)、[round-01-正式-01-全量测量/hotsearch-19.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-19.json>)、[round-01-正式-01-全量测量/hotsearch-20.json](<round-01.files/round-01-正式-01-全量测量/hotsearch-20.json>)、[round-01-正式-01-全量测量/open-platform-probe.json](<round-01.files/round-01-正式-01-全量测量/open-platform-probe.json>)、[round-01-正式-01-全量测量/summary.json](<round-01.files/round-01-正式-01-全量测量/summary.json>)

代码：

本记录的第一次运行，完整代码如下：

新增 `run.py`

```py
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request

HOT_SEARCH_URL = "https://weibo.com/ajax/side/hotSearch"
OPEN_PLATFORM_URL = "https://api.weibo.com/2/trends/hourly.json"
MAX_BODY_BYTES = 64 * 1024
SIGNIN_MARKERS = ("passport.weibo.com", "登录", "验证码", "captcha", "unlogin")


def load_params():
    with open(os.environ["POC_PARAMS"], encoding="utf-8") as f:
        return json.load(f)


def fetch(url, user_agent, referer, timeout=15):
    headers = {"User-Agent": user_agent, "Accept": "application/json, text/plain, */*"}
    if referer:
        headers["Referer"] = referer
    request = urllib.request.Request(url, headers=headers)
    started = time.monotonic()
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read(MAX_BODY_BYTES)
            return {"ok": True, "status": response.status, "body": body,
                    "elapsed_ms": round((time.monotonic() - started) * 1000, 1)}
    except urllib.error.HTTPError as e:
        body = e.read(MAX_BODY_BYTES)
        return {"ok": False, "status": e.code, "body": body, "error": f"HTTPError {e.code}",
                "elapsed_ms": round((time.monotonic() - started) * 1000, 1)}
    except Exception as e:
        return {"ok": False, "status": None, "body": b"", "error": f"{type(e).__name__}: {e}",
                "elapsed_ms": round((time.monotonic() - started) * 1000, 1)}


def write_material(out_dir, name, body):
    # 原始响应体逐个样本落盘，文件名以样本序号开头
    path = os.path.join(out_dir, name)
    with open(path, "wb") as f:
        f.write(body)
    return os.path.basename(path)


def parse_payload(body):
    payload = json.loads(body.decode("utf-8"))
    data = payload.get("data") or {}
    items = data.get("realtime")
    if not isinstance(items, list):
        raise ValueError(f"响应中没有 data.realtime 列表，顶层字段：{sorted(payload)}")
    ads, entries = [], []
    for position, item in enumerate(items, 1):
        if item.get("is_ad") == 1:
            ads.append({"position": position, "word": item.get("word"), "adid": item.get("adid")})
            continue
        entries.append(item)
    return ads, entries


def check_entry(index, entry):
    problems = []
    word = entry.get("word")
    realpos = entry.get("realpos")
    num = entry.get("num")
    if not isinstance(word, str) or not word.strip():
        problems.append("word 为空")
    if not isinstance(realpos, int):
        problems.append(f"realpos 不是整数：{realpos!r}")
    if not isinstance(num, int) or num <= 0:
        problems.append(f"num 不是正数：{num!r}")
    return {"index": index, "word": word, "realpos": realpos, "num": num,
            "label_name": entry.get("label_name"), "problems": problems}


def signin_like(body):
    text = body.decode("utf-8", "replace")
    hits = [m for m in SIGNIN_MARKERS if m in text]
    return {"is_signin": bool(hits), "hits": hits}


def main():
    params = load_params()
    out_dir = os.environ["POC_OUTPUT_DIR"]
    samples = int(params["samples"])
    interval = float(params["interval_seconds"])
    top_n = int(params["top_n"])
    user_agent = params["user_agent"]
    print(f"参数：samples={samples} interval_seconds={interval} top_n={top_n} "
          f"probe_open_platform={params['probe_open_platform']} user_agent={user_agent}")

    if params["probe_open_platform"]:
        probe = fetch(OPEN_PLATFORM_URL, user_agent, referer=None)
        write_material(out_dir, "open-platform-probe.json", probe["body"])
        print(f"开放平台探测：status={probe['status']} elapsed_ms={probe['elapsed_ms']} "
              f"body={probe['body'][:200].decode('utf-8', 'replace')!r}")

    runs = []
    for i in range(1, samples + 1):
        result = fetch(HOT_SEARCH_URL, user_agent, referer="https://weibo.com/")
        body_name = write_material(out_dir, f"hotsearch-{i:02d}.json", result["body"])
        sha = hashlib.sha256(result["body"]).hexdigest()[:12]
        entry = {"sample": i, "status": result["status"], "ok": result["ok"],
                 "error": result.get("error"), "elapsed_ms": result["elapsed_ms"],
                 "body_sha256": sha, "material": body_name,
                 "total_items": None, "ad_count": None, "entry_count": None,
                 "field_complete": None, "realpos_range": None, "realpos_duplicates": [],
                 "realpos_missing": [], "realpos_coverage_ok": None, "signin": None,
                 "ad_positions": [], "entries": [], "passed": False, "failures": []}
        if not result["ok"]:
            entry["failures"].append(f"请求失败：{entry['error']}")
        else:
            signin = signin_like(result["body"])
            entry["signin"] = signin
            if signin["is_signin"]:
                entry["failures"].append(f"响应疑似登录页或验证码页：命中 {signin['hits']}")
            try:
                ads, items = parse_payload(result["body"])
                checked = [check_entry(n, it) for n, it in enumerate(items, 1)]
                realpos_list = [c["realpos"] for c in checked if isinstance(c["realpos"], int)]
                expected = list(range(1, top_n + 1))
                duplicates = sorted({p for p in realpos_list if realpos_list.count(p) > 1})
                missing = sorted(set(expected) - set(realpos_list))
                entry.update(total_items=len(ads) + len(items), ad_count=len(ads), entry_count=len(items),
                             field_complete=all(not c["problems"] for c in checked),
                             realpos_range=[min(realpos_list), max(realpos_list)] if realpos_list else None,
                             realpos_duplicates=duplicates, realpos_missing=missing,
                             realpos_coverage_ok=not duplicates and not missing,
                             ad_positions=[a["position"] for a in ads], entries=checked)
                if len(items) < top_n:
                    entry["failures"].append(f"过滤广告后榜单记录数 {len(items)} < {top_n}")
                if not entry["field_complete"]:
                    bad = [c for c in checked if c["problems"]]
                    entry["failures"].append(f"{len(bad)} 条记录字段缺失，示例：{bad[:3]}")
                if duplicates:
                    entry["failures"].append(f"realpos 重复：{duplicates}")
                if missing:
                    entry["failures"].append(f"realpos 缺号：{missing[:10]}")
            except Exception as e:
                entry["failures"].append(f"解析失败：{type(e).__name__}: {e}")
        entry["passed"] = not entry["failures"]
        runs.append(entry)
        print(f"样本 {i:02d}：status={entry['status']} 耗时={entry['elapsed_ms']}ms "
              f"总条数={entry['total_items']} 广告={entry['ad_count']} 榜单={entry['entry_count']} "
              f"字段完整={entry['field_complete']} realpos={entry['realpos_range']} "
              f"达标={entry['passed']} 问题={entry['failures']}")
        if i < samples:
            time.sleep(interval)

    ok_runs = [r for r in runs if r["ok"]]
    passed_runs = [r for r in runs if r["passed"]]
    success_rate = len(ok_runs) / len(runs)
    elapsed = sorted(r["elapsed_ms"] for r in runs)
    p50 = elapsed[len(elapsed) // 2]
    p95 = elapsed[min(len(elapsed) - 1, int(len(elapsed) * 0.95))]
    ad_total = sum(r["ad_count"] or 0 for r in ok_runs)
    summary = {
        "samples": len(runs), "http_ok": len(ok_runs), "success_rate": round(success_rate, 4),
        "passed_samples": len(passed_runs), "passed_rate": round(len(passed_runs) / len(runs), 4),
        "ad_total": ad_total, "ad_per_run": round(ad_total / len(ok_runs), 2) if ok_runs else None,
        "entry_count_values": sorted({r["entry_count"] for r in ok_runs}),
        "elapsed_ms": {"min": min(elapsed), "p50": p50, "p95": p95, "max": max(elapsed)},
        "failures": [{"sample": r["sample"], "failures": r["failures"]} for r in runs if r["failures"]],
    }
    with open(os.path.join(out_dir, "summary.json"), "w", encoding="utf-8") as f:
        json.dump({"params": params, "summary": summary, "samples": runs}, f, ensure_ascii=False, indent=2)

    print("=== 汇总 ===")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print(f"Python {sys.version.split()[0]}")
    sys.exit(0 if len(passed_runs) == len(runs) else 1)


if __name__ == "__main__":
    main()
```

日志末尾 20 行：

```text
{
  "samples": 20,
  "http_ok": 20,
  "success_rate": 1.0,
  "passed_samples": 20,
  "passed_rate": 1.0,
  "ad_total": 30,
  "ad_per_run": 1.5,
  "entry_count_values": [
    50
  ],
  "elapsed_ms": {
    "min": 167.2,
    "p50": 207.6,
    "p95": 1228.8,
    "max": 1228.8
  },
  "failures": []
}
Python 3.13.2
```

## 判定

### 判定结论

passed。单次运行内 20 次网页端请求全部成功（20/20），每次过滤 `is_ad=1` 后恰为 50 条，`realpos`/`word`/`num` 三项字段齐全，`realpos` 覆盖 1 至 50 且无重复无缺号，未出现登录页或验证码页。结论的适用条件：目标运行环境能直连 weibo.com（无代理、无区域限制）；验证卡「环境差异」写明目标环境是每日定时执行的服务器或桌面进程，其出口 IP 与本地不同，本轮未覆盖该差异。

### 逐条对照判定标准

- 单次运行内连续 20 次请求成功率 ≥ 95%：实测 20/20，成功率 1.0（`round-01.files/round-01-正式-01-全量测量/summary.json` 的 `summary.http_ok=20`、`summary.success_rate=1.0`；逐行 status=200 见 `round-01.files/round-01-正式-01-全量测量.log`）。达标
- 每次返回的榜单记录（过滤 `is_ad=1` 后）不少于 50 条：从 20 份原始响应体逐份重算，`len(data.realtime)` 为 51 或 52，广告条 1 或 2 条，过滤后 20 份全部为 50 条（如 `round-01.files/round-01-正式-01-全量测量/hotsearch-01.json` 52 条含 2 条广告、`.../hotsearch-02.json` 51 条含 1 条广告）。达标
- 50 条里每一条都能解析出非空的排名、标题、热度值：20 份响应共 1000 条榜单记录中，`word` 非空字符串、`num` 为正整数、`realpos` 为整数的违例均为 0（`.../hotsearch-01.json` 至 `.../hotsearch-20.json`）。达标
- 排名取 `realpos`，覆盖 1 至 50 且无重复无缺号：20 份响应各自的 `realpos` 集合去重排序后均为完整 1..50（同上 20 份附件；`.../summary.json` 的 `realpos_duplicates`/`realpos_missing` 全为空）。达标
- 记录中不出现登录跳转页面或验证码页面：20 份响应体均为 JSON（顶层 `ok=1`、`data.realtime` 为数组），在 20 份附件中检索 `passport.weibo.com`/`验证码`/`captcha`/`unlogin` 无命中，`.../summary.json` 的 `samples[].signin.is_signin` 全为 false。达标
- 开放平台探测：`round-01.files/round-01-正式-01-全量测量/open-platform-probe.json` 为真实响应体 `{"request":"\/2\/trends\/hourly.json","error_code":"10006","error":"source paramter(appkey) is missing"}`，与卡片补充信息「未申请开放平台应用时不带 access_token 调用返回 400」一致，开放平台路径不成立

### 六项检查

已核对：真实依赖（`run.py` 只有 `urllib.request` 对 `https://weibo.com/ajax/side/hotSearch` 和 `https://api.weibo.com/2/trends/hourly.json` 的实际请求，无 mock、无假数据、无硬编码结果；记录中贴出的代码与磁盘 `run.py`、`.round-01.state.json` 代码快照三处一致，sha256 `f0eae9e9b07893badb77bdc64abaf14a735f9973b7064b4e6f8ec557482335c2`）；汇总数字可复算（20 份响应体的 sha256 与 `summary.json` 的 `body_sha256` 逐条吻合，条数、广告数、耗时、`realpos` 覆盖逐份重算与汇总一致）；做法与 plan.approach 一致（本轮只有 `round-01-正式-01-全量测量` 这一次正式运行，网页端接口 + User-Agent/Referer + 20 次 × 1 秒间隔 + `is_ad=1` 过滤，参数取验证卡默认值，无中途改做法，无需拆轮）；运行环境与验证卡「环境差异」一致（macOS-15.7.1-arm64-arm-64bit-Mach-O、commit b6e9ab7、直连微博返回 200）；trial.md 未作为证据（试跑 2 份响应体与本轮 20 份的 sha256 无一重合，本轮数字全部另算）

展开项：

- 提示：记录中没有「提示」字段，说明本轮计划与验证卡在运行前定稿、运行后未被改动——`round-01.md` 头部 plan 重算的 `plan_sha256=cd736429cd5bd78e335c79735795f25b76cd4519ed744fedd5a7bb9eb4874878` 与记录中一致，验证卡哈希 `acbb52d5ab961ffe003c6d31d8198c74f00272dbdac6b17375ff9487bea704f8` 与运行后写入的 `.round-01.state.json` 一致，因此本轮结论未受计划或验证卡改动影响。存疑点：`cards.md` 补充信息里标注「第 1 轮实测」的两处数字无法从本轮附件复现——广告条总数卡片写 27 条，本轮附件实为 30 条；卡片写延迟 P50 81ms、最大 191ms，本轮为 P50 207.6ms、最大 1228.8ms。卡片定稿时间早于本轮开轮时间，卡片未被改动，该出入不影响本轮达标结论，但这两处卡片数字在当前附件中不可复现。

### 与 plan.expected 的差异

- 计划预期「单次耗时在 100 至 300 毫秒区间」，实测样本 15 为 1228.8ms，超出该区间（`round-01.files/round-01-正式-01-全量测量/summary.json` 的 `samples[14].elapsed_ms`、`round-01-正式-01-全量测量.log` 样本 15 行）；其余 19 次落在 167.2 至 255.8ms。耗时不在验证卡判定标准内，不改变达标结论。
- `summary.elapsed_ms.p95` 等于最大值，因为脚本取 `int(len*0.95)` 作为下标，20 个样本时落在最后一个元素，该值不是独立的分位统计。
- 计划预期的其余各项（20 次全部 200、每次过滤后恰为 50 条、三项字段齐全、`realpos` 覆盖 1 至 50、无登录页或验证码页）与实测一致。

### 未达标原因

不适用，本轮达标。

### 下一轮建议

本轮已达标，无需为同一假设再开一轮。若要把验证卡「环境差异」写明的条件补齐，可在目标定时运行环境（服务器或桌面进程的出口 IP）以同一命令复跑，核对成功率与榜单条数是否一致；同时修正 `cards.md` 补充信息中与本轮附件不符的广告条总数与延迟数字。
