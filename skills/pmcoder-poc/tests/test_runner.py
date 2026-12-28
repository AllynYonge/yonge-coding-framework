import json
import os
import shutil
import signal
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import yaml

RUNNER_DIR = Path(__file__).resolve().parent.parent / "assets" / "poc-runner"
UV_CACHE_DIR = os.environ.get("UV_CACHE_DIR") or subprocess.check_output(["uv", "cache", "dir"], text=True).strip()

# 实验脚本：按参数决定行为，便于构造各种运行结果
EXPERIMENT = """
import json, os, sys, time
p = json.load(open(os.environ["POC_PARAMS"]))
out = os.environ["POC_OUTPUT_DIR"]
print("secret is", os.environ.get("API_KEY", ""))
time.sleep(p["sleep"])
open(os.path.join(out, "samples.jsonl"), "w").write(json.dumps({"key": os.environ.get("API_KEY", "")}) + "\\n")
print("accuracy", p["accuracy"])
if "metrics" in p:
    open(os.path.join(out, "metrics.json"), "w").write(p["metrics"])
sys.exit(p["exit"])
"""

PLAN = ["--approach", "直接调用接口", "--basis", "官方文档示例", "--expected", "准确率 ≥ 0.9", "--method", "30 条样本，脚本计算准确率"]


def card_config(**extra):
    cfg = {"max_rounds": 2, "env": ["API_KEY"], "command": ["python3", "exp.py"], "params": {"accuracy": 0.95, "sleep": 0, "exit": 0}}
    cfg.update(extra)
    return cfg


class RunnerTest(unittest.TestCase):
    def setUp(self):
        self.project = Path(tempfile.mkdtemp())
        self.root = self.project / ".pmcoder" / "poc"
        self.root.mkdir(parents=True)
        self.runner = str(RUNNER_DIR / "runner.py")
        self.make_topic("demo", {"A-01": card_config()})
        (self.root / "demo" / ".env").write_text("API_KEY=super-secret-value\n")

    def tearDown(self):
        if getattr(self, "server", None):
            self.server.terminate()
            self.server.wait()
        shutil.rmtree(self.project)

    def test_installed_runner_keeps_project_records_in_explicit_root(self):
        runner = RUNNER_DIR / "runner.py"
        result = subprocess.run(
            ["uv", "run", "--quiet", str(runner), "--root", str(self.root), "begin", "demo", "A-01", *PLAN],
            cwd=self.root.parent, capture_output=True, text=True, check=True,
        )
        self.assertTrue((self.root / "demo/A-01/round-01.md").is_file())
        self.assertIn("round-01.md", result.stdout)

    def make_topic(self, topic, cards, body=None):
        d = self.root / topic
        for cid in cards:
            (d / cid).mkdir(parents=True, exist_ok=True)
            (d / cid / "exp.py").write_text(EXPERIMENT)
        head = yaml.safe_dump({"title": topic, "cards": cards}, allow_unicode=True, sort_keys=False)
        text = body if body is not None else "".join(f"\n## {cid} 假设{cid}\n\n- 判定标准：准确率 ≥ 0.9\n" for cid in cards)
        (d / "cards.md").write_text(f"---\n{head}---\n\n# {topic} 验证卡\n{text}")

    def cli(self, *args, env=None):
        # HOME 指向临时目录，验证库与偏好配置不读写真实用户目录
        home = self.root.parent / "home"
        home.mkdir(exist_ok=True)
        base = {k: v for k, v in os.environ.items() if k != "PMCODER_POC_LIBRARY_DIR"}
        p = subprocess.run(["uv", "run", "--quiet", self.runner, *args], cwd=self.project, capture_output=True, text=True, env={**base, "HOME": str(home), "UV_CACHE_DIR": UV_CACHE_DIR, **(env or {})})
        out = json.loads(p.stdout) if p.stdout.strip() else None
        err = json.loads(p.stderr.strip().splitlines()[-1]) if p.returncode == 2 else None
        return p.returncode, out, err

    def begin(self, cid="A-01"):
        return self.cli("begin", "demo", cid, *PLAN)

    def run_card(self, *params, cid="A-01", trial=False, note="n", purpose="测量"):
        args = ["run", "demo", cid, "-n", note, "--purpose", purpose]
        for item in params:
            args += ["-p", item]
        if trial:
            args.append("--trial")
        return self.cli(*args)

    def record(self, name="round-01.md", cid="A-01"):
        return (self.root / "demo" / cid / name).read_text()

    def close_round(self, status, name="round-01.md", cid="A-01", verdict="达到通过标准，证据见附件。"):
        # 模拟评审：改 status 并写判定
        path = self.root / "demo" / cid / name
        text = path.read_text().replace("status: open", f"status: {status}", 1)
        path.write_text(text + (f"\n## 判定\n\n{verdict}\n" if verdict else ""))

    # ---- 轮次由登记决定：没有登记计划就不能运行，试跑同样在轮内进行，写进本轮记录并标为试跑
    def test_run_and_trial_require_open_round(self):
        for trial in (False, True):
            code, _, err = self.run_card(trial=trial)
            self.assertEqual((code, err["code"]), (2, "no_open_round"), trial)
        self.assertFalse((self.root / "demo" / "A-01" / "trial.files").exists())
        self.begin()
        code, out, _ = self.run_card(trial=True)
        self.assertEqual((code, out["kind"], Path(out["record"]).name), (0, "trial", "round-01.md"))
        self.assertIn("试跑（不作为判定依据）", self.record())
        self.assertIn("试跑附件不提交", self.record())
        self.assertFalse((self.root / "demo" / "A-01" / "trial.md").exists())
        _, status, _ = self.cli("status", "demo", "A-01")
        self.assertEqual((status["cards"][0]["rounds_used"], status["cards"][0]["latest_round"]["status"]), (1, "open"))

    def test_thresholds_only_use_successful_formal_run(self):
        params = {**card_config()["params"], "metrics": '{"accuracy":0.9}'}
        self.make_topic("demo", {"A-01": card_config(params=params)})
        self.begin()
        limits = [{"metric": "accuracy", "op": ">=", "limit": 0.9}, {"metric": "accuracy", "op": "<", "limit": 1}]
        args = ["run", "demo", "A-01", "--purpose", "测量", "--thresholds", json.dumps(limits)]
        self.assertEqual(self.cli(*args, "--trial")[0], 2)
        code, result, _ = self.cli(*args)
        self.assertEqual((code, result["met"], result["requiresReview"]), (0, True, True))
        self.assertEqual(len(result["checks"]), 2)
        self.assertIn("status: open", self.record())
        code, result, _ = self.cli(*args, "-p", 'metrics={"accuracy":0.7}')
        self.assertEqual((code, result["met"]), (0, False))
        code, failed, _ = self.cli(*args, "-p", "exit=1")
        self.assertEqual(code, 5)
        self.assertNotIn("met", failed)
        for value in ['"0.9"', 'true', 'null', '1e999']:
            self.assertEqual(self.cli(*args, "-p", 'metrics={"accuracy":' + value + '}')[0], 2)

    def test_thresholds_require_valid_rules_and_current_attachment(self):
        self.begin()
        args = ["run", "demo", "A-01", "--purpose", "测量", "--thresholds"]
        for limits in ["[]", '[{"metric":"accuracy","op":"!=","limit":1}]', '[{"metric":"accuracy","op":">","limit":true}]']:
            self.assertEqual(self.cli(*args, limits)[0], 2)
        code, _, err = self.cli(*args, '[{"metric":"accuracy","op":"=","limit":1}]')
        self.assertEqual(code, 2)
        self.assertIn("metrics.json", err["error"])
        self.assertEqual(self.run_card()[0], 0)

    def test_begin_requires_complete_plan(self):
        code, _, err = self.cli("begin", "demo", "A-01", "--approach", "x", "--basis", " ", "--expected", "y", "--method", "z")
        self.assertEqual(code, 2)
        self.assertIn("basis", err["error"])

    # ---- 一轮内可以多次运行；预算按轮计算，判定前不能开下一轮
    def test_rounds_budget_and_verdict_gate(self):
        code, opened, _ = self.begin()
        self.assertEqual((code, opened["round"]), (0, 1))
        for _ in range(3):
            self.assertEqual(self.run_card()[0], 0)
        _, status, _ = self.cli("status", "demo")
        self.assertEqual(status["cards"][0]["rounds_used"], 1)
        code, _, err = self.begin()
        self.assertEqual((code, err["code"]), (2, "round_open"))
        # 改了 status 却没写判定，不算关闭
        self.close_round("failed", verdict=None)
        code, _, err = self.begin()
        self.assertEqual((code, err["code"]), (2, "verdict_missing"))
        path = self.root / "demo" / "A-01" / "round-01.md"
        path.write_text(path.read_text() + "\n## 判定\n\n用法错误，见日志。\n")
        self.assertEqual(self.begin()[1]["round"], 2)
        self.close_round("failed", name="round-02.md")
        code, _, err = self.begin()
        self.assertEqual((code, err["code"]), (2, "rounds_exhausted"))
        # 轮次用完后，正式运行和试跑都被拒绝，不会出现无处可记的运行
        self.assertEqual(self.run_card()[2]["code"], "no_open_round")
        self.assertEqual(self.run_card(trial=True)[2]["code"], "no_open_round")

    def test_depends_on_must_pass_first(self):
        self.make_topic("demo", {"A-01": card_config(), "A-02": card_config(depends_on=["A-01"])})
        code, _, err = self.begin("A-02")
        self.assertEqual((code, err["code"]), (2, "depends_not_passed"))
        self.begin("A-01")
        self.close_round("failed")
        self.assertEqual(self.begin("A-02")[2]["code"], "depends_not_passed")
        (self.root / "demo" / "A-01" / "round-02.md").write_text((self.root / "demo" / "A-01" / "round-01.md").read_text().replace("status: failed", "status: passed"))
        self.assertEqual(self.begin("A-02")[0], 0)

    # ---- 每轮一份记录：第一次写完整代码，之后只写 diff，能还原任意一次运行的代码
    def test_record_keeps_code_params_env_and_diff(self):
        self.begin()
        self.run_card(note="冒烟运行")
        rec = self.record()
        self.assertIn("完整代码如下", rec)
        self.assertIn('json.load(open(os.environ["POC_PARAMS"]))', rec)
        self.assertIn("冒烟运行", rec)
        self.assertIn('"accuracy": 0.95', rec)
        self.assertIn("accuracy 0.95", rec)
        self.assertIn("/samples.jsonl", rec)
        exp = self.root / "demo" / "A-01" / "exp.py"
        exp.write_text(EXPERIMENT.replace("time.sleep(p[\"sleep\"])", "time.sleep(p[\"sleep\"] * 2)"))
        (self.root / "demo" / "A-01" / "README.md").write_text("# 正式开发参考\n")
        self.run_card("accuracy=0.5")
        rec = self.record()
        self.assertIn('+time.sleep(p["sleep"] * 2)', rec)
        self.assertNotIn("README.md", rec)
        self.run_card("accuracy=0.5")
        self.assertIn("与本记录上一次运行相同", self.record())
        # 试跑与正式运行共用本轮的代码快照：代码没变就不再重复写
        self.run_card(trial=True)
        rec = self.record()
        self.assertEqual(rec.count("完整代码如下"), 1)
        self.assertEqual(rec.count("与本记录上一次运行相同"), 2)

    # ---- 每次运行一份日志，文件名写明轮次、类型、序号和目的；实验产出放同名目录，没有产出就不留目录
    def test_run_files_named_by_round_kind_and_purpose(self):
        self.begin()
        _, smoke, _ = self.run_card(trial=True, purpose="冒烟")
        self.assertEqual(smoke["run_id"], "round-01-试跑-01-冒烟")
        # 试跑附件放在不提交的 trial.files/，记录里的链接指向那里
        trial_files = self.root / "demo" / "A-01" / "trial.files"
        self.assertEqual([Path(a).relative_to(trial_files.resolve()).as_posix() for a in smoke["attachments"]],
                         [f"{smoke['run_id']}.log", f"{smoke['run_id']}/samples.jsonl"])
        self.assertIn(f"trial.files/{smoke['run_id']}.log", self.record())
        _, first, _ = self.run_card("accuracy=0.1", purpose="全量测量")
        _, second, _ = self.run_card("accuracy=0.2", purpose="修复解析")
        self.assertEqual((first["run_id"], second["run_id"]), ("round-01-正式-01-全量测量", "round-01-正式-02-修复解析"))
        files = self.root / "demo" / "A-01" / "round-01.files"
        for out in (first, second):
            self.assertEqual([Path(a).relative_to(files.resolve()).as_posix() for a in out["attachments"]],
                             [f"{out['run_id']}.log", f"{out['run_id']}/samples.jsonl"])
        self.assertIn("accuracy 0.1", (files / f"{first['run_id']}.log").read_text())
        self.assertIn(f"round-01.files/{second['run_id']}.log", self.record())
        # 下一轮的试跑写进下一轮的记录，序号重新从 01 开始
        self.close_round("failed")
        self.begin()
        _, smoke2, _ = self.run_card(trial=True, purpose="冒烟")
        self.assertEqual((smoke2["run_id"], Path(smoke2["record"]).name), ("round-02-试跑-01-冒烟", "round-02.md"))
        # 实验没有产出文件时只留日志
        (self.root / "demo" / "A-01" / "exp.py").write_text("print('only log')\n")
        _, out, _ = self.run_card(trial=True, purpose="只有日志")
        self.assertEqual([Path(a).name for a in out["attachments"]], [f"{out['run_id']}.log"])
        self.assertFalse((trial_files / out["run_id"]).exists())

    def test_purpose_required_and_checked(self):
        p = subprocess.run(["uv", "run", "--quiet", self.runner, "run", "demo", "A-01", "--trial"], cwd=self.project, capture_output=True, text=True)
        self.assertEqual(p.returncode, 2)
        self.assertIn("--purpose", p.stderr)
        self.begin()
        for bad in ("", "有 空格", "a/b", "长" * 21):
            code, _, err = self.run_card(trial=True, purpose=bad)
            self.assertEqual((code, err["code"]), (2, "invalid_input"), bad)
        self.assertFalse((self.root / "demo" / "A-01" / "trial.files").exists())
        self.assertNotIn("###", self.record())

    # ---- 参数全文已在记录中，参数文件不留在附件目录
    def test_params_file_not_left_in_attachments(self):
        self.begin()
        _, out, _ = self.run_card("accuracy=0.5")
        files = self.root / "demo" / "A-01" / "round-01.files"
        self.assertEqual(list(files.rglob("*.params.json")), [])
        self.assertIn('"accuracy": 0.5', self.record())
        self.assertIn("accuracy 0.5", self.record())
        self.assertFalse(any("params.json" in f for f in out["attachments"]))

    # ---- 轮次关闭后，它的代码快照不再需要，开下一轮或查询状态时删除
    def test_closed_round_state_removed(self):
        self.begin()
        self.run_card()
        state = self.root / "demo" / "A-01" / ".round-01.state.json"
        self.assertTrue(state.is_file())
        self.close_round("failed")
        self.cli("status", "demo", "A-01")
        self.assertFalse(state.exists())
        self.begin()
        self.run_card()
        # 新一轮仍从完整代码开始，下一次运行写 diff
        self.assertIn("完整代码如下", self.record("round-02.md"))
        self.run_card()
        self.assertIn("与本记录上一次运行相同", self.record("round-02.md"))
        self.assertTrue((self.root / "demo" / "A-01" / ".round-02.state.json").is_file())

    def test_plan_and_card_edits_flagged(self):
        self.begin()
        self.run_card()
        path = self.root / "demo" / "A-01" / "round-01.md"
        path.write_text(path.read_text().replace("准确率 ≥ 0.9", "准确率 ≥ 0.5", 1))
        cards = self.root / "demo" / "cards.md"
        cards.write_text(cards.read_text() + "\n### 补充信息\n- [参考资料] 新文档\n")
        self.run_card()
        rec = self.record()
        self.assertIn("本轮计划在开轮后被修改过", rec)
        self.assertIn("验证卡在本记录上一次运行后修改过", rec)

    # ---- 调用方只看 JSON 就能决定下一步：连续出错 3 次提示停下
    def test_errors_and_next_step(self):
        self.begin()
        for i in range(1, 4):
            code, out, _ = self.run_card("exit=1")
            self.assertEqual((code, out["consecutive_errors"]), (5, i))
        self.assertIn("停止修改", out["next_step"])
        code, out, _ = self.run_card()
        self.assertEqual((code, out["consecutive_errors"]), (0, 0))
        self.assertIn(out["record"], out["next_step"])
        self.assertIn("passed/failed/insufficient", out["next_step"])
        self.assertIn("## 判定", out["next_step"])

    def test_missing_command_is_invalid_input_with_entry(self):
        self.make_topic("demo", {"A-01": card_config(command=["no-such-binary-xyz"])})
        self.begin()
        code, _, err = self.run_card()
        self.assertEqual((code, err["code"]), (2, "invalid_input"))
        self.assertIn("无法启动", self.record())
        self.assertFalse((self.root / "demo" / "A-01" / ".running.json").exists())

    # ---- 缺少密钥时不启动、不写记录
    def test_missing_env_refused_without_record(self):
        (self.root / "demo" / ".env").unlink()
        env_backup = os.environ.pop("API_KEY", None)
        self.begin()
        code, _, err = self.run_card()
        if env_backup is not None:
            os.environ["API_KEY"] = env_backup
        self.assertEqual((code, err["code"]), (2, "missing_env"))
        self.assertNotIn("###", self.record())

    # ---- 记录和附件会提交到 git，密钥必须脱敏
    def test_secrets_redacted_everywhere(self):
        self.begin()
        _, out, _ = self.run_card()
        self.assertNotIn("super-secret-value", self.record())
        for f in out["attachments"]:
            self.assertNotIn("super-secret-value", Path(f).read_text(), f)

    def test_record_manual_evidence(self):
        src = self.root.parent / "ratings.csv"
        src.write_text("sample,score\n1,4\n")
        code, _, err = self.cli("record", "demo", "A-01", str(src), "-n", "用户评分", "--purpose", "用户评分")
        self.assertEqual((code, err["code"]), (2, "no_open_round"))
        self.begin()
        code, out, _ = self.cli("record", "demo", "A-01", str(src), "-n", "用户对 10 条样本打分", "--purpose", "用户评分")
        self.assertEqual(code, 0)
        saved = Path(out["attachments"][0])
        self.assertTrue(saved.is_file())
        self.assertEqual((saved.name, saved.parent.name), ("ratings.csv", "round-01-人工-01-用户评分"))
        self.assertIn("人工证据", self.record())
        self.assertIn("用户对 10 条样本打分", self.record())

    # ---- 执行器中途退出：下次读取时补写“已中断”并释放
    def test_stale_lock_becomes_interrupted_entry(self):
        self.begin()
        p = subprocess.Popen(["uv", "run", "--quiet", self.runner, "run", "demo", "A-01", "--purpose", "中断", "-p", "sleep=30"], cwd=self.project, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        lock = self.root / "demo" / "A-01" / ".running.json"
        for _ in range(100):
            if lock.is_file() and "pid" in json.loads(lock.read_text()):
                break
            time.sleep(0.1)
        os.killpg(p.pid, signal.SIGKILL)
        p.wait()
        _, status, _ = self.cli("status", "demo", "A-01")
        self.assertIsNone(status["cards"][0]["running"])
        self.assertIn("已中断", self.record())
        self.assertEqual(status["cards"][0]["latest_round"]["consecutive_errors"], 1)

    # ---- 验证卡格式错误时给出具体字段
    def test_card_validation(self):
        self.make_topic("demo", {"A-01": card_config(max_rounds=0)})
        self.assertIn("max_rounds", self.begin()[2]["error"])
        self.make_topic("demo", {"A-01": card_config(bogus=1)})
        self.assertIn("未知字段", self.begin()[2]["error"])
        self.make_topic("demo", {"A-01": card_config()}, body="\n## A-09 多出来的卡\n")
        self.assertIn("A-01", self.begin()[2]["error"])
        self.make_topic("demo", {"A-01": card_config(params={"n": [1]})})
        self.assertIn("params.n", self.begin()[2]["error"])

    def test_param_types(self):
        self.begin()
        self.assertEqual(self.run_card("accuracy=abc")[0], 2)
        self.assertEqual(self.run_card("unknown=1")[0], 2)
        # 命令行上常见的 True/FALSE 写法按布尔值接受，其他写法拒绝
        self.make_topic("demo", {"A-01": card_config(params={"accuracy": 0.95, "sleep": 0, "exit": 0, "flag": False})})
        self.assertEqual(self.run_card("flag=True")[0], 0)
        self.assertIn('"flag": true', self.record())
        self.assertEqual(self.run_card("flag=yes")[0], 2)

    # ---- HTTP：试跑、互斥、终止、附件、安全边界、坏主题隔离
    def start_server(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.server = subprocess.Popen(["uv", "run", "--quiet", self.runner, "serve", "--port", str(self.port)], cwd=self.project, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                self.get("/api/topics")
                return
            except (urllib.error.URLError, ConnectionError):
                time.sleep(0.1)
        raise RuntimeError("serve 未启动")

    def raw(self, path, body=None, headers=None):
        h = {"X-POC-Runner": "1", "Content-Type": "application/json"} if body is not None else {}
        h.update(headers or {})
        # 文件名含中文，按浏览器的做法百分号编码
        url = f"http://127.0.0.1:{self.port}{urllib.parse.quote(path, safe='/?=&')}"
        req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, headers=h)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read(), dict(e.headers)

    def request(self, path, body=None, headers=None):
        code, data, _ = self.raw(path, body, headers)
        return code, json.loads(data)

    def get(self, path, headers=None):
        return self.request(path, headers=headers)

    def wait_idle(self):
        for _ in range(100):
            _, card = self.get("/api/card?topic=demo&id=A-01")
            if not card["running"]:
                return card
            time.sleep(0.1)
        raise AssertionError("运行没有结束")

    def test_http_trial_busy_cancel(self):
        self.start_server()
        for trial in (False, True):
            code, err = self.request("/api/run", {"topic": "demo", "id": "A-01", "purpose": "冒烟", "trial": trial})
            self.assertEqual((code, err["code"]), (409, "no_open_round"), trial)
        self.begin()
        code, err = self.request("/api/run", {"topic": "demo", "id": "A-01", "trial": True})
        self.assertEqual(code, 400)
        code, first = self.request("/api/run", {"topic": "demo", "id": "A-01", "params": {"sleep": 30}, "purpose": "冒烟", "trial": True})
        self.assertEqual((code, first["kind"], first["log"], first["record"]), (200, "trial", "trial.files/round-01-试跑-01-冒烟.log", "round-01.md"))
        code, second = self.request("/api/run", {"topic": "demo", "id": "A-01", "purpose": "冒烟", "trial": True})
        self.assertEqual((code, second["code"]), (409, "busy"))
        # 实验台刷新页面后靠 running.log 找到正在写的日志
        self.assertEqual(self.get("/api/card?topic=demo&id=A-01")[1]["running"]["log"], first["log"])
        # 等实验输出日志后再终止，才能检查实时日志
        for _ in range(100):
            code, log = self.get(f"/api/log?topic=demo&id=A-01&file={first['log']}")
            if log["text"]:
                break
            time.sleep(0.1)
        self.assertEqual(code, 200)
        self.assertIn("secret is", log["text"])
        self.assertEqual(self.request("/api/cancel", {"topic": "demo", "id": "A-01"})[0], 200)
        card = self.wait_idle()
        self.assertEqual(card["records"], ["round-01.md"])
        self.assertIn("已终止", self.record())
        # 试跑附件同样可以经实验台打开
        self.assertEqual(self.raw(f"/files/demo/A-01/{first['log']}")[0], 200)
        # 运行结束后日志文件已脱敏
        _, log = self.get(f"/api/log?topic=demo&id=A-01&file={first['log']}")
        self.assertNotIn("super-secret-value", log["text"])
        self.assertIn("***", log["text"])

    def test_http_record_and_files(self):
        self.begin()
        _, out, _ = self.run_card()
        self.start_server()
        code, card = self.get("/api/card?topic=demo&id=A-01")
        self.assertEqual((code, card["records"], card["latest_round"]["status"]), (200, ["round-01.md"], "open"))
        self.assertIn("<h2", card["html"])
        _, rec = self.get("/api/record?topic=demo&id=A-01&name=round-01.md")
        self.assertIn("运行记录", rec["html"])
        self.assertNotIn("plan_sha256", rec["html"])
        rel = Path(out["attachments"][0]).relative_to((self.root / "demo" / "A-01").resolve()).as_posix()
        code, _, headers = self.raw(f"/files/demo/A-01/{rel}")
        self.assertEqual((code, headers["Content-Security-Policy"]), (200, "sandbox"))

    def test_http_security(self):
        self.start_server()
        self.assertEqual(self.get("/api/topics", {"Host": "evil.com"})[0], 403)
        self.assertEqual(self.request("/api/run", {"topic": "demo", "id": "A-01", "purpose": "冒烟", "trial": True}, {"X-POC-Runner": "0"})[0], 403)
        for rel in ("../.env", "exp.py", "round-01.files/../../.env", "round-01.files/.hidden"):
            self.assertEqual(self.raw(f"/files/demo/A-01/{rel}")[0], 400, rel)
        self.assertEqual(self.get("/api/record?topic=demo&id=A-01&name=exp.py")[0], 400)

    # ---- 验证库：保存已判定的卡，跨项目搜索与迁移
    def finish_card(self, status="passed", readme=True):
        self.begin()
        self.run_card()
        self.close_round(status)
        if readme:
            (self.root / "demo" / "A-01" / "README.md").write_text(
                "# A-01\n\n## 正式开发参考\n\n- **跑通的最小调用**：client.call(x)\n- **需要固定的版本**：sdk==1.2.3\n\n## 结论的适用条件\n\n- **成立的前提**：macOS 14，免费账号\n")

    def save(self, *extra, verdict="成立"):
        return self.cli("save", "demo", "A-01", "--verdict", verdict, "--summary", "准确率 0.95", "--tags", "asr,whisper", *extra)

    def test_save_requires_closed_round_and_readme(self):
        code, _, err = self.save()
        self.assertEqual((code, err["code"]), (2, "no_closed_round"))
        self.begin()
        self.run_card()
        self.assertEqual(self.save()[2]["code"], "no_closed_round")
        self.close_round("passed")
        self.assertEqual(self.save()[2]["code"], "readme_incomplete")
        # 模板原样未填写也算缺失
        (self.root / "demo" / "A-01" / "README.md").write_text("## 正式开发参考\n\n- **实现位置**：<入口>\n\n## 结论的适用条件\n\n- **成立的前提**：<版本>\n")
        self.assertEqual(self.save()[2]["code"], "readme_incomplete")
        (self.root / "demo" / "A-01" / "README.md").write_text("## 正式开发参考\n\n- **实现位置**：exp.py\n\n## 结论的适用条件\n\n- **成立的前提**：sdk 1.2\n")
        self.assertEqual(self.save()[0], 0)

    def test_save_accepts_prose_but_rejects_template_instructions(self):
        self.finish_card(readme=False)
        readme = self.root / "demo" / "A-01" / "README.md"
        readme.write_text("## 正式开发参考\n\n假设判定后填写，只写实测跑通的内容。\n\n- **实现位置**：<入口>\n\n## 结论的适用条件\n\nsdk 1.2\n")
        self.assertEqual(self.save()[2]["code"], "readme_incomplete")
        readme.write_text("## 正式开发参考\n\n运行 exp.py。\n\n## 结论的适用条件\n\nsdk 1.2\n")
        self.assertEqual(self.save()[0], 0)

    def test_save_verdict_must_match_round(self):
        self.finish_card(status="failed")
        self.assertEqual(self.save()[2]["code"], "verdict_mismatch")
        code, _, err = self.cli("save", "demo", "A-01", "--verdict", "未能证实", "--summary", "x")
        self.assertEqual(code, 2)
        code, _, err = self.save(verdict="有条件成立")
        self.assertIn("--conditions", err["error"])
        # 已证伪只要求写明适用条件
        (self.root / "demo" / "A-01" / "README.md").write_text("## 结论的适用条件\n\n- **成立的前提**：sdk 1.2\n")
        code, out, _ = self.save(verdict="已证伪")
        self.assertEqual((code, out["verdict"]), (0, "不成立（已证伪）"))

    def test_save_archive_contents_and_redaction(self):
        self.finish_card()
        code, out, _ = self.save()
        self.assertEqual(code, 0)
        lib = self.root.parent / "home" / ".yonge" / ".yonge-skills" / "pmcoder-poc" / "library"
        dest = lib / "demo-a-01"
        self.assertEqual((Path(out["archive"]), out["library_source"]), (dest, "内置默认值"))
        for rel in ("archive.md", "README.md", "round-01.md", "code/exp.py"):
            self.assertTrue((dest / rel).is_file(), rel)
        self.assertFalse((dest / "round-01.files").exists())
        archive = (dest / "archive.md").read_text()
        self.assertIn(f"project_path: {self.project.resolve()}", archive)
        self.assertIn("verdict: 成立", archive)
        self.assertIn("versions: sdk==1.2.3", archive)
        self.assertIn("## 验证卡", archive)
        self.assertIn("达到通过标准", archive)
        for p in dest.rglob("*"):
            if p.is_file():
                self.assertNotIn("super-secret-value", p.read_text(errors="ignore"), p)
        # 再次保存需要 --replace；带附件时复制依据轮次的附件目录
        self.assertEqual(self.save()[2]["code"], "archive_exists")
        code, out, _ = self.save("--replace", "--with-files")
        self.assertEqual(code, 0)
        self.assertTrue((dest / "round-01.files").is_dir())
        self.assertNotIn("super-secret-value", "".join(p.read_text(errors="ignore") for p in (dest / "round-01.files").rglob("*") if p.is_file()))

    def test_library_search_and_config_priority(self):
        self.finish_card()
        custom = self.root.parent / "custom-lib"
        ext = self.project / ".yonge" / ".yonge-skills" / "pmcoder-poc"
        ext.mkdir(parents=True)
        (ext / "EXTEND.md").write_text(f"---\nversion: 1\nlibrary_dir: {custom}\nfoo: 1\n---\n")
        code, out, _ = self.save()
        self.assertEqual((code, Path(out["archive"]).parent), (0, custom))
        self.assertTrue(any("foo" in w for w in out["warnings"]))
        # EXTEND.md 覆盖环境变量；CLI 参数覆盖 EXTEND.md
        _, info, _ = self.cli("library", "info", env={"PMCODER_POC_LIBRARY_DIR": "/tmp/other"})
        self.assertEqual((info["library"], info["archives"]), (str(custom), 1))
        _, info, _ = self.cli("library", "info", "--library", "/tmp/cli-lib")
        self.assertEqual(info["library_source"], "命令行参数 --library")
        _, found, _ = self.cli("library", "search", "Whisper", "nothing")
        self.assertEqual(([r["id"] for r in found["results"]], found["results"][0]["matched"]), (["demo-a-01"], ["whisper"]))
        _, found, _ = self.cli("library", "search", "nothing")
        self.assertEqual(found["results"], [])
        # 密钥字段写进 EXTEND.md 直接报错
        (ext / "EXTEND.md").write_text("---\nversion: 1\nopenai_api_key: x\n---\n")
        code, _, err = self.cli("library", "info")
        self.assertEqual(code, 2)
        self.assertIn("密钥", err["error"])

    def test_library_migrate(self):
        self.finish_card()
        self.save()
        old = self.root.parent / "home" / ".yonge" / ".yonge-skills" / "pmcoder-poc" / "library"
        new = self.root.parent / "moved"
        code, _, err = self.cli("library", "migrate", "--to", str(old / "sub"))
        self.assertEqual(code, 2)
        code, out, _ = self.cli("library", "migrate", "--to", str(new))
        self.assertEqual((code, out["moved"], out["left_in_old"]), (0, ["demo-a-01"], []))
        self.assertTrue((new / "demo-a-01" / "archive.md").is_file())
        self.assertFalse(old.exists())
        _, found, _ = self.cli("library", "search", "--library", str(new))
        self.assertEqual(len(found["results"]), 1)

    def test_http_bad_topic_isolated(self):
        self.make_topic("bad", {"A-01": card_config(max_rounds=0)})
        self.start_server()
        code, data = self.get("/api/topics")
        by_topic = {t["topic"]: t for t in data["topics"]}
        self.assertEqual(code, 200)
        self.assertIn("max_rounds", by_topic["bad"]["error"])
        self.assertEqual(by_topic["demo"]["cards"][0]["rounds_used"], 0)


if __name__ == "__main__":
    unittest.main()
