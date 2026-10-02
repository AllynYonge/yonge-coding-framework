# A-01 微博热搜榜单内容可以在无人值守下稳定取到 · 试跑记录

试跑不计入任何一轮，也不作为判定依据。

### round-01-试跑-01-冒烟 · 试跑（不计入轮次） · 退出码 0

- 说明：用 2 个样本跑通调用链路，确认密钥、网络与代码缺陷
- 开始：2026-09-29T13:34:17
- 命令：`uv run run.py`
- 参数：`{"samples": 2, "interval_seconds": 1, "top_n": 50, "probe_open_platform": true, "user_agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"}`
- 环境：macOS-15.7.1-arm64-arm-64bit-Mach-O · commit b6e9ab7（实验目录有未提交改动）
- 数据：无
- 结束：2026-09-29T13:34:19
- 附件：[round-01-试跑-01-冒烟.log](<trial.files/round-01-试跑-01-冒烟.log>)、[round-01-试跑-01-冒烟/hotsearch-01.json](<trial.files/round-01-试跑-01-冒烟/hotsearch-01.json>)、[round-01-试跑-01-冒烟/hotsearch-02.json](<trial.files/round-01-试跑-01-冒烟/hotsearch-02.json>)、[round-01-试跑-01-冒烟/open-platform-probe.json](<trial.files/round-01-试跑-01-冒烟/open-platform-probe.json>)、[round-01-试跑-01-冒烟/summary.json](<trial.files/round-01-试跑-01-冒烟/summary.json>)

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
  "samples": 2,
  "http_ok": 2,
  "success_rate": 1.0,
  "passed_samples": 2,
  "passed_rate": 1.0,
  "ad_total": 3,
  "ad_per_run": 1.5,
  "entry_count_values": [
    50
  ],
  "elapsed_ms": {
    "min": 188.4,
    "p50": 218.3,
    "p95": 218.3,
    "max": 218.3
  },
  "failures": []
}
Python 3.13.2
```
