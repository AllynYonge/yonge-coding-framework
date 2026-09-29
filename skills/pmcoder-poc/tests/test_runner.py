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
import urllib.request
from pathlib import Path

import yaml

RUNNER_DIR = Path(__file__).resolve().parent.parent / "assets" / "poc-runner"

# 实验脚本：按参数决定行为，便于构造各种运行结果
EXPERIMENT = """
import json, os, sys, time
p = json.load(open(os.environ["POC_PARAMS"]))
out = os.environ["POC_OUTPUT_DIR"]
print("secret is", os.environ.get("API_KEY", ""))
time.sleep(p["sleep"])
open(os.path.join(out, os.environ["POC_RUN_ID"] + "-samples.jsonl"), "w").write(json.dumps({"key": os.environ.get("API_KEY", "")}) + "\\n")
print("accuracy", p["accuracy"])
sys.exit(p["exit"])
"""

PLAN = ["--approach", "直接调用接口", "--basis", "官方文档示例", "--expected", "准确率 ≥ 0.9", "--method", "30 条样本，脚本计算准确率"]


def card_config(**extra):
    cfg = {"max_rounds": 2, "env": ["API_KEY"], "command": ["python3", "exp.py"], "params": {"accuracy": 0.95, "sleep": 0, "exit": 0}}
    cfg.update(extra)
    return cfg


class RunnerTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp()) / "poc"
        self.root.mkdir()
        for name in ("runner.py", "index.html"):
            shutil.copy(RUNNER_DIR / name, self.root / name)
        self.make_topic("demo", {"A-01": card_config()})
        (self.root / "demo" / ".env").write_text("API_KEY=super-secret-value\n")

    def tearDown(self):
        if getattr(self, "server", None):
            self.server.terminate()
            self.server.wait()
        shutil.rmtree(self.root.parent)

    def make_topic(self, topic, cards, body=None):
        d = self.root / topic
        for cid in cards:
            (d / cid).mkdir(parents=True, exist_ok=True)
            (d / cid / "exp.py").write_text(EXPERIMENT)
        head = yaml.safe_dump({"title": topic, "cards": cards}, allow_unicode=True, sort_keys=False)
        text = body if body is not None else "".join(f"\n## {cid} 假设{cid}\n\n- 判定标准：准确率 ≥ 0.9\n" for cid in cards)
        (d / "cards.md").write_text(f"---\n{head}---\n\n# {topic} 验证卡\n{text}")

    def cli(self, *args):
        p = subprocess.run(["uv", "run", "--quiet", "runner.py", *args], cwd=self.root, capture_output=True, text=True)
        out = json.loads(p.stdout) if p.stdout.strip() else None
        err = json.loads(p.stderr.strip().splitlines()[-1]) if p.returncode == 2 else None
        return p.returncode, out, err

    def begin(self, cid="A-01"):
        return self.cli("begin", "demo", cid, *PLAN)

    def run_card(self, *params, cid="A-01", trial=False, note="n"):
        args = ["run", "demo", cid, "-n", note]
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

    # ---- 轮次由登记决定：没有登记计划就不能正式运行，试跑不受限制也不计入轮次
    def test_run_requires_open_round_but_trial_does_not(self):
        code, _, err = self.run_card()
        self.assertEqual((code, err["code"]), (2, "no_open_round"))
        code, out, _ = self.run_card(trial=True)
        self.assertEqual((code, out["kind"]), (0, "trial"))
        self.assertIn("试跑（不计入轮次）", self.record("trial.md"))
        _, status, _ = self.cli("status", "demo", "A-01")
        self.assertEqual((status["cards"][0]["rounds_used"], status["cards"][0]["latest_round"]), (0, None))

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
        # 轮次关闭后，正式运行被拒绝，试跑仍可用
        self.assertEqual(self.run_card()[2]["code"], "no_open_round")
        self.assertEqual(self.run_card(trial=True)[0], 0)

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
        self.assertIn("-samples.jsonl", rec)
        exp = self.root / "demo" / "A-01" / "exp.py"
        exp.write_text(EXPERIMENT.replace("time.sleep(p[\"sleep\"])", "time.sleep(p[\"sleep\"] * 2)"))
        (self.root / "demo" / "A-01" / "README.md").write_text("# 正式开发参考\n")
        self.run_card("accuracy=0.5")
        rec = self.record()
        self.assertIn('+time.sleep(p["sleep"] * 2)', rec)
        self.assertNotIn("README.md", rec)
        self.run_card("accuracy=0.5")
        self.assertIn("与本记录上一次运行相同", self.record())
        # 不同记录的代码对比互相独立：试跑记录的第一次运行同样写完整代码
        self.run_card(trial=True)
        self.assertIn("完整代码如下", self.record("trial.md"))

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
        self.assertIn("评审", out["next_step"])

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
        code, _, err = self.cli("record", "demo", "A-01", str(src), "-n", "用户评分")
        self.assertEqual((code, err["code"]), (2, "no_open_round"))
        self.begin()
        code, out, _ = self.cli("record", "demo", "A-01", str(src), "-n", "用户对 10 条样本打分")
        self.assertEqual(code, 0)
        self.assertTrue(Path(out["attachments"][0]).is_file())
        self.assertIn("人工证据", self.record())
        self.assertIn("用户对 10 条样本打分", self.record())

    # ---- 执行器中途退出：下次读取时补写“已中断”并释放
    def test_stale_lock_becomes_interrupted_entry(self):
        self.begin()
        p = subprocess.Popen(["uv", "run", "--quiet", "runner.py", "run", "demo", "A-01", "-p", "sleep=30"], cwd=self.root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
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

    # ---- HTTP：试跑、互斥、终止、附件、安全边界、坏主题隔离
    def start_server(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.server = subprocess.Popen(["uv", "run", "--quiet", "runner.py", "serve", "--port", str(self.port)], cwd=self.root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=json.dumps(body).encode() if body is not None else None, headers=h)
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
        code, err = self.request("/api/run", {"topic": "demo", "id": "A-01"})
        self.assertEqual((code, err["code"]), (409, "no_open_round"))
        code, first = self.request("/api/run", {"topic": "demo", "id": "A-01", "params": {"sleep": 30}, "trial": True})
        self.assertEqual((code, first["kind"]), (200, "trial"))
        code, second = self.request("/api/run", {"topic": "demo", "id": "A-01", "trial": True})
        self.assertEqual((code, second["code"]), (409, "busy"))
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
        self.assertIn("trial.md", card["records"])
        self.assertIn("已终止", self.record("trial.md"))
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
        name = Path(out["attachments"][0]).name
        code, _, headers = self.raw(f"/files/demo/A-01/round-01.files/{name}")
        self.assertEqual((code, headers["Content-Security-Policy"]), (200, "sandbox"))

    def test_http_security(self):
        self.start_server()
        self.assertEqual(self.get("/api/topics", {"Host": "evil.com"})[0], 403)
        self.assertEqual(self.request("/api/run", {"topic": "demo", "id": "A-01", "trial": True}, {"X-POC-Runner": "0"})[0], 403)
        for rel in ("../.env", "exp.py", "round-01.files/../../.env", "round-01.files/.hidden"):
            self.assertEqual(self.raw(f"/files/demo/A-01/{rel}")[0], 400, rel)
        self.assertEqual(self.get("/api/record?topic=demo&id=A-01&name=exp.py")[0], 400)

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
