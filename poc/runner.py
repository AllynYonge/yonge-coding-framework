# /// script
# requires-python = ">=3.10"
# dependencies = ["python-dotenv==1.2.3", "python-frontmatter==1.3.0", "pyyaml==6.0.3", "markdown-it-py==4.2.0"]
# ///
import argparse
import difflib
import hashlib
import json
import math
import mimetypes
import os
import platform
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

import frontmatter
import yaml
from dotenv import dotenv_values
from markdown_it import MarkdownIt

POC_ROOT = Path(__file__).resolve().parent
CARDS = "cards.md"
# 实验代码哈希与快照时跳过的依赖目录
SKIP_DIRS = {"node_modules", "__pycache__", ".venv", "venv"}
MAX_TEXT_BYTES = 512 * 1024
TAIL_LINES = 20
ID_RE = re.compile(r"^A-\d{2,}$")
NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
ROUND_RE = re.compile(r"^round-(\d{2,})\.md$")
# 记录文件和附件目录：不算实验代码
RECORD_RE = re.compile(r"^(round-\d{2,}\.(md|files)|trial\.files)$")
CARD_KEYS = {"max_rounds", "depends_on", "env", "command", "params"}
PLAN_KEYS = ("approach", "basis", "expected", "method")
ROUND_STATUS = {"open": "进行中", "passed": "达标", "failed": "未达标", "insufficient": "证据不足"}
KIND_LABELS = {"round": "正式运行", "trial": "试跑（不作为判定依据）", "manual": "人工证据"}
RUN_LOG = "运行记录"
VERDICT = "判定"
LOCK = ".running.json"
# 运行编号即文件名：round-01-正式-02-修复解析
KIND_NAMES = {"round": "正式", "trial": "试跑", "manual": "人工"}
PURPOSE_RE = re.compile(r"^[\w-]{1,20}$")
MIN_SECRET_LEN = 6
START_LOCK = threading.Lock()
MD = MarkdownIt("commonmark").enable("table")


class Refused(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def now():
    return datetime.now().isoformat(timespec="seconds")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def sha_text(text):
    return sha(text.encode("utf-8"))


def write_json(path, data):
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def fail(where, message):
    raise ValueError(f"{where}: {message}")


def kind_of(v):
    if isinstance(v, bool):
        return "boolean"
    if isinstance(v, (int, float)):
        return "number" if math.isfinite(v) else None
    if isinstance(v, str):
        return "string"
    return None


def is_utf8(data):
    try:
        data.decode("utf-8")
    except UnicodeDecodeError:
        return False
    return True


def load_markdown(path):
    try:
        return frontmatter.loads(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as e:
        fail(path, f"开头的 YAML 格式错误：{e}")


def headings(text, level):
    # 按指定级别的标题切分 Markdown，返回 [(标题, 该节正文)]；代码块里的 # 不会被当作标题
    lines = text.splitlines()
    tokens = MD.parse(text)
    found = [(tokens[i + 1].content.strip(), t.map[0]) for i, t in enumerate(tokens) if t.type == "heading_open" and t.tag == f"h{level}"]
    out = []
    for j, (title, start) in enumerate(found):
        end = found[j + 1][1] if j + 1 < len(found) else len(lines)
        out.append((title, "\n".join(lines[start + 1 : end]).strip()))
    return out


def render(text):
    return MD.render(text)


def load_topic(topic):
    topic_dir = POC_ROOT / topic
    path = topic_dir / CARDS
    if topic_dir.parent != POC_ROOT or not path.is_file():
        raise ValueError(f"主题不存在：{topic}（需要 {path}）")
    post = load_markdown(path)
    meta = post.metadata
    if not isinstance(meta.get("title"), str):
        fail(path, "开头的 YAML 缺少 title，或 title 不是字符串")
    cards = meta.get("cards")
    if not isinstance(cards, dict) or not cards:
        fail(path, "开头的 YAML 缺少 cards，或 cards 为空")
    sections = {}
    for title, body in headings(post.content, 2):
        cid = title.split(maxsplit=1)[0]
        if not ID_RE.match(cid):
            continue
        if cid in sections:
            fail(path, f"正文中验证卡 {cid} 的标题重复")
        sections[cid] = {"name": title[len(cid) :].strip(), "text": f"## {title}\n\n{body}"}
    for cid, cfg in cards.items():
        w = f"cards.{cid}"
        if not isinstance(cid, str) or not ID_RE.match(cid):
            fail(path, f"{w}：编号必须形如 A-01")
        if not isinstance(cfg, dict):
            fail(path, f"{w} 必须是对象")
        unknown = set(cfg) - CARD_KEYS
        if unknown:
            fail(path, f"{w} 有未知字段 {sorted(unknown)}，可用字段 {sorted(CARD_KEYS)}")
        rounds = cfg.get("max_rounds")
        if not isinstance(rounds, int) or isinstance(rounds, bool) or rounds < 1:
            fail(path, f"{w}.max_rounds 必须是 ≥ 1 的整数")
        command = cfg.get("command")
        if not isinstance(command, list) or not command or not all(isinstance(x, str) for x in command):
            fail(path, f"{w}.command 必须是非空字符串数组")
        deps = cfg.setdefault("depends_on", [])
        if not isinstance(deps, list) or not all(isinstance(d, str) and d in cards and d != cid for d in deps):
            fail(path, f"{w}.depends_on 必须是其他验证卡编号的数组")
        names = cfg.setdefault("env", [])
        if not isinstance(names, list) or not all(isinstance(n, str) and NAME_RE.match(n) for n in names):
            fail(path, f"{w}.env 必须是环境变量名数组")
        params = cfg.setdefault("params", {})
        if not isinstance(params, dict):
            fail(path, f"{w}.params 必须是「参数名: 默认值」的对象")
        for name, value in params.items():
            if not isinstance(name, str) or not NAME_RE.match(name):
                fail(path, f"{w}.params 参数名不合法：{name}")
            if kind_of(value) is None:
                fail(path, f"{w}.params.{name} 的默认值只能是字符串、有限数字或布尔值")
        if cid not in sections:
            fail(path, f"{w} 在正文中没有对应的「## {cid} 名称」小节")
        if not (topic_dir / cid).is_dir():
            fail(path, f"{w} 对应目录不存在：{topic_dir / cid}")
    extra = set(sections) - set(cards)
    if extra:
        fail(path, f"正文中的验证卡 {sorted(extra)} 在开头 YAML 的 cards 中没有配置")
    result = {}
    for cid, cfg in cards.items():
        card = {**cfg, "id": cid, **sections[cid]}
        # 配置与正文共同决定一张卡；任一处改动都会在下一次运行时提示
        card["sha256"] = sha_text(json.dumps(cfg, sort_keys=True, ensure_ascii=False) + sections[cid]["text"])
        result[cid] = card
    return {"topic": topic, "dir": topic_dir, "title": meta["title"], "cards": result}


def get_card(t, cid):
    if cid not in t["cards"]:
        raise ValueError(f"{t['topic']} 中没有验证卡 {cid}，可用：{sorted(t['cards'])}")
    return t["cards"][cid]


def plan_hash(plan):
    return sha_text(json.dumps(plan, sort_keys=True, ensure_ascii=False))


def load_round(path):
    post = load_markdown(path)
    meta = post.metadata
    if meta.get("status") not in ROUND_STATUS:
        fail(path, f"status 只能是 {sorted(ROUND_STATUS)}")
    if not isinstance(meta.get("plan"), dict):
        fail(path, "开头的 YAML 缺少 plan")
    verdict = dict(headings(post.content, 2)).get(VERDICT, "")
    return {"status": meta["status"], "plan": meta["plan"], "plan_sha256": meta.get("plan_sha256"), "verdict": verdict, "content": post.content}


def rounds_of(card_dir):
    found = sorted((int(m.group(1)), p) for p in card_dir.iterdir() if (m := ROUND_RE.match(p.name)))
    return [{"round": n, "path": p, **load_round(p)} for n, p in found]


def prune_states(card_dir, rounds):
    # 已关闭轮次的代码快照不会再被读取：代码和退出码都已写进记录
    for r in rounds:
        if r["status"] != "open":
            state_path(card_dir, r["path"].stem).unlink(missing_ok=True)


def open_round(card_dir):
    rounds = rounds_of(card_dir)
    return rounds[-1] if rounds and rounds[-1]["status"] == "open" else None


def begin_round(topic, cid, plan):
    t = load_topic(topic)
    card = get_card(t, cid)
    missing = [k for k in PLAN_KEYS if not plan.get(k, "").strip()]
    if missing:
        raise ValueError(f"计划缺少 {missing}：本轮做法、依据、预期结果、测量方式都要写")
    card_dir = t["dir"] / cid
    rounds = rounds_of(card_dir)
    prune_states(card_dir, rounds)
    closed = "/".join(s for s in ROUND_STATUS if s != "open")
    if rounds:
        last = rounds[-1]
        if last["status"] == "open":
            raise Refused("round_open", f"第 {last['round']} 轮还没有判定：评审在 {last['path'].name} 开头把 status 改为 {closed}，并在末尾写「## {VERDICT}」后才能开新一轮")
        if not last["verdict"]:
            raise Refused("verdict_missing", f"{last['path'].name} 的 status 已改为 {last['status']}，但缺少「## {VERDICT}」内容")
    if len(rounds) >= card["max_rounds"]:
        raise Refused("rounds_exhausted", f"{cid} 已用完 {card['max_rounds']} 轮。按技能规则判定为“不成立（未能证实）”，或请用户在 cards.md 中调高 max_rounds")
    for dep in card["depends_on"]:
        dep_rounds = rounds_of(t["dir"] / dep)
        if not dep_rounds or dep_rounds[-1]["status"] != "passed":
            raise Refused("depends_not_passed", f"前置卡 {dep} 还没有判定为达标。前置卡不成立时，{cid} 判定为“不再适用”，不开轮")
    n = rounds[-1]["round"] + 1 if rounds else 1
    path = card_dir / f"round-{n:02d}.md"
    meta = {"card": cid, "round": n, "status": "open", "opened_at": now(), "plan": {k: plan[k].strip() for k in PLAN_KEYS}}
    meta["plan_sha256"] = plan_hash(meta["plan"])
    body = f"# {cid} {card['name']} · 第 {n} 轮\n\n## {RUN_LOG}\n"
    path.write_text(frontmatter.dumps(frontmatter.Post(body, **meta), sort_keys=False) + "\n", encoding="utf-8")
    return {"event": "round_opened", "topic": topic, "id": cid, "round": n, "record": str(path), "rounds_used": n, "max_rounds": card["max_rounds"]}


def coerce_params(card, raw, from_cli):
    defaults = card["params"]
    unknown = set(raw) - set(defaults)
    if unknown:
        raise ValueError(f"未声明的参数：{sorted(unknown)}，可用参数：{sorted(defaults)}")
    params = dict(defaults)
    for name, value in raw.items():
        kind = kind_of(defaults[name])
        if from_cli and kind == "number":
            try:
                value = float(value) if re.search(r"[.eE]", value) else int(value)
            except ValueError as e:
                raise ValueError(f"参数 {name} 必须是数字，实际为 {value!r}") from e
        if from_cli and kind == "boolean":
            if str(value).lower() not in ("true", "false"):
                raise ValueError(f"参数 {name} 只能是 true 或 false")
            value = str(value).lower() == "true"
        if kind_of(value) != kind:
            raise ValueError(f"参数 {name} 必须是 {kind} 类型，实际为 {value!r}")
        params[name] = value
    return params


def env_and_secrets(t, card):
    env = dict(os.environ)
    file_values = {}
    env_file = t["dir"] / ".env"
    if env_file.is_file():
        file_values = {k: v for k, v in dotenv_values(env_file).items() if v is not None}
        env.update(file_values)
    # 需要脱敏的值：.env 中的全部值 + 验证卡声明的环境变量
    values = set(file_values.values()) | {env[n] for n in card["env"] if env.get(n)}
    return env, sorted((v for v in values if len(v) >= MIN_SECRET_LEN), key=len, reverse=True)


def redact_text(text, secret_values):
    for s in secret_values:
        text = text.replace(s, "***")
    return text


def redact(paths, secret_values):
    for path in paths:
        data = path.read_bytes()
        if not is_utf8(data):
            continue
        text = data.decode("utf-8")
        new = redact_text(text, secret_values)
        if new != text:
            path.write_text(new, encoding="utf-8")


def code_files(card_dir):
    files = []
    for p in sorted(card_dir.rglob("*")):
        rel = p.relative_to(card_dir)
        if any(part.startswith(".") or part in SKIP_DIRS for part in rel.parts) or RECORD_RE.match(rel.parts[0]) or rel.as_posix() == "README.md":
            continue
        if p.is_file():
            files.append(rel.as_posix())
    return files


def snapshot(card_dir):
    snap = {}
    for rel in code_files(card_dir):
        data = (card_dir / rel).read_bytes()
        text = data.decode("utf-8") if len(data) <= MAX_TEXT_BYTES and is_utf8(data) else None
        snap[rel] = {"sha256": sha(data), "text": text}
    return snap


def fence(text, lang=""):
    longest = max((len(m) for m in re.findall(r"`{3,}", text)), default=0)
    mark = "`" * max(3, longest + 1)
    return f"{mark}{lang}\n{text.rstrip(chr(10))}\n{mark}"


def code_changes(old, new):
    # 每份记录的第一次运行写完整代码，之后只写相对本记录上一次运行的 diff，依次叠加即可还原任意一次运行的代码
    first = old is None
    old = old or {}
    parts = [f"删除 `{rel}`" for rel in sorted(set(old) - set(new))]
    for rel in sorted(new):
        cur, prev = new[rel], old.get(rel)
        if prev and prev["sha256"] == cur["sha256"]:
            continue
        label = "新增" if prev is None else "修改"
        if cur["text"] is None:
            parts.append(f"{label} `{rel}`（非文本或超过 512KB，sha256 {cur['sha256'][:12]}）")
        elif prev is None or prev["text"] is None:
            parts.append(f"{label} `{rel}`\n\n{fence(cur['text'], Path(rel).suffix.lstrip('.'))}")
        else:
            diff = "\n".join(difflib.unified_diff(prev["text"].splitlines(), cur["text"].splitlines(), f"a/{rel}", f"b/{rel}", lineterm=""))
            parts.append(f"修改 `{rel}`\n\n{fence(diff, 'diff')}")
    if not parts:
        return "与本记录上一次运行相同"
    return ("本记录的第一次运行，完整代码如下：" if first else "相对本记录上一次运行：") + "\n\n" + "\n\n".join(parts)


def env_info():
    info = platform.platform()
    if not shutil.which("git"):
        return f"{info} · 未安装 git"
    p = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=POC_ROOT, capture_output=True, text=True)
    if p.returncode != 0:
        return f"{info} · 不在 git 仓库中"
    dirty = subprocess.run(["git", "status", "--porcelain", "--", "."], cwd=POC_ROOT, capture_output=True, text=True).stdout.strip()
    return f"{info} · commit {p.stdout.strip()}{'（实验目录有未提交改动）' if dirty else ''}"


def data_hashes(topic_dir):
    data_dir = topic_dir / "data"
    files = [p for p in sorted(data_dir.rglob("*")) if p.is_file() and not any(x.startswith(".") for x in p.relative_to(data_dir).parts)] if data_dir.is_dir() else []
    if not files:
        return "无"
    return "；".join(f"`data/{p.relative_to(data_dir).as_posix()}` {sha(p.read_bytes())[:12]}" for p in files)


def pid_alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def state_path(card_dir, stem):
    return card_dir / f".{stem}.state.json"


def load_state(card_dir, stem):
    path = state_path(card_dir, stem)
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {"code": None, "card_sha256": None, "runs": []}


def consecutive_errors(state):
    count = 0
    for r in reversed(state["runs"]):
        if r["exit_code"] == 0:
            break
        count += 1
    return count


def read_lock(t, card):
    card_dir = t["dir"] / card["id"]
    path = card_dir / LOCK
    if not path.is_file():
        return None
    lock = json.loads(path.read_text(encoding="utf-8"))
    if pid_alive(lock["runner_pid"]):
        return lock
    # 执行器进程已退出但锁还在：运行被中断，补写记录后释放
    finish_run(t, card, lock, "已中断：执行器在实验结束前退出", None, env_and_secrets(t, card)[1])
    return None


def entry_md(title, fields, blocks):
    lines = [f"### {title}", ""] + [f"- {k}：{v}" for k, v in fields]
    for label, block in blocks:
        lines += ["", f"{label}：", "", block]
    return "\n".join(lines) + "\n"


def link(files_dir, name):
    return f"[{name}](<{files_dir}/{name}>)"


def check_purpose(purpose):
    if not isinstance(purpose, str) or not PURPOSE_RE.match(purpose):
        raise ValueError(f"目的写成 1 至 20 个字的短语，只用文字、数字、下划线和连字符，如 冒烟、修复解析：{purpose!r}")


def run_name(files_dir, round_no, kind, purpose):
    # 同一附件目录内按轮次与类型顺序编号
    prefix = f"round-{round_no:02d}-{KIND_NAMES[kind]}-"
    pattern = re.compile(re.escape(prefix) + r"(\d+)-")
    used = [int(m.group(1)) for p in files_dir.iterdir() if (m := pattern.match(p.name))] if files_dir.is_dir() else []
    return f"{prefix}{max(used, default=0) + 1:02d}-{purpose}"


def start_run(topic, cid, raw_params, note, purpose, trial, from_cli):
    t = load_topic(topic)
    card = get_card(t, cid)
    card_dir = t["dir"] / cid
    params = coerce_params(card, raw_params, from_cli)
    if not isinstance(note, str):
        raise ValueError("note 必须是字符串")
    check_purpose(purpose)
    env, secret_values = env_and_secrets(t, card)
    missing = [n for n in card["env"] if not env.get(n)]
    if missing:
        raise Refused("missing_env", f"缺少环境变量 {missing}，写入 {t['dir'] / '.env'} 或在当前环境中设置")
    with START_LOCK:
        running = read_lock(t, card)
        if running:
            raise Refused("busy", f"{cid} 已有运行中的实验 {running['run_id']}，等它结束或终止后再运行")
        notes = []
        # 试跑与正式运行都记在进行中轮次的记录里，共用一份代码快照；试跑附件单独放在不提交的 trial.files/
        rnd = open_round(card_dir)
        if rnd is None:
            raise Refused("no_open_round", f"{cid} 没有进行中的轮次：先用 begin 开新一轮，试跑也在轮内进行")
        kind = "trial" if trial else "round"
        stem, record, round_no = rnd["path"].stem, rnd["path"], rnd["round"]
        if rnd["plan_sha256"] != plan_hash(rnd["plan"]):
            notes.append("本轮计划在开轮后被修改过")
        state = load_state(card_dir, stem)
        if state["card_sha256"] and state["card_sha256"] != card["sha256"]:
            notes.append("验证卡在本记录上一次运行后修改过")
        snap = snapshot(card_dir)
        files_dir = card_dir / ("trial.files" if trial else f"{stem}.files")
        run_id = run_name(files_dir, round_no, kind, purpose)
        # 日志写在 {run_id}.log，实验产出放在同名目录；没有产出时结束后删除该目录
        run_dir = files_dir / run_id
        run_dir.mkdir(parents=True)
        files_rel = files_dir.relative_to(card_dir).as_posix()
        # 参数全文写进记录；参数文件只供本次运行读取，放在临时目录，结束后删除
        fd, name = tempfile.mkstemp(prefix=f"poc-{run_id}-", suffix=".params.json")
        os.close(fd)
        params_file = Path(name)
        write_json(params_file, params)
        fields = [("说明", note.strip() or "（未填写）"), ("开始", now()), ("命令", f"`{' '.join(card['command'])}`"),
                  ("参数", f"`{json.dumps(params, ensure_ascii=False)}`"), ("环境", env_info()), ("数据", data_hashes(t["dir"]))]
        fields += [("提示", n) for n in notes]
        lock = {"run_id": run_id, "kind": kind, "record": record.name, "files_dir": files_rel, "log": f"{files_rel}/{run_id}.log", "stem": stem, "started_at": now(),
                "params_file": str(params_file), "fields": fields, "blocks": [["代码", code_changes(state["code"], snap)]], "runner_pid": os.getpid()}
        state.update(code=snap, card_sha256=card["sha256"])
        write_json(state_path(card_dir, stem), state)
        write_json(card_dir / LOCK, lock)
    env.update(POC_PARAMS=str(params_file), POC_OUTPUT_DIR=str(run_dir), POC_RUN_ID=run_id, PYTHONUNBUFFERED="1")
    with open(card_dir / lock["log"], "wb") as log:
        try:
            proc = subprocess.Popen(card["command"], cwd=card_dir, env=env, stdout=log, stderr=subprocess.STDOUT)
        except OSError as e:
            finish_run(t, card, lock, f"无法启动：{e}", None, secret_values)
            raise ValueError(f"无法启动入口命令 {card['command']}：{e}") from e
    lock["pid"] = proc.pid
    write_json(card_dir / LOCK, lock)
    return t, card, lock, proc, secret_values


def result_text(code):
    return f"已终止（信号 {-code}）" if code < 0 else f"退出码 {code}"


def finish_run(t, card, lock, result, exit_code, secret_values):
    card_dir = t["dir"] / card["id"]
    files_dir = card_dir / lock["files_dir"]
    log = card_dir / lock["log"]
    out_dir = files_dir / lock["run_id"]
    Path(lock["params_file"]).unlink(missing_ok=True)
    produced = sorted(p.relative_to(files_dir).as_posix() for p in out_dir.rglob("*") if p.is_file()) if out_dir.is_dir() else []
    if out_dir.is_dir() and not produced:
        shutil.rmtree(out_dir)
    redact([p for p in [log, *(files_dir / n for n in produced)] if p.is_file()], secret_values)
    tail = "\n".join(log.read_text(encoding="utf-8", errors="replace").splitlines()[-TAIL_LINES:]) if log.is_file() else ""
    attachments = [n for n in [log.name, *produced] if (files_dir / n).is_file()]
    links = "、".join(link(lock["files_dir"], n) for n in attachments) or "无"
    if lock["kind"] == "trial":
        links += "（试跑附件不提交，只在本机可以打开）"
    fields = lock["fields"] + [("结束", now()), ("附件", links)]
    blocks = lock["blocks"] + [[f"日志末尾 {TAIL_LINES} 行", fence(tail or "（无输出）", "text")]]
    entry = entry_md(f"{lock['run_id']} · {KIND_LABELS[lock['kind']]} · {result}", fields, blocks)
    with open(card_dir / lock["record"], "a", encoding="utf-8") as f:
        f.write("\n" + redact_text(entry, secret_values))
    state = load_state(card_dir, lock["stem"])
    state["runs"].append({"run_id": lock["run_id"], "exit_code": exit_code})
    write_json(state_path(card_dir, lock["stem"]), state)
    (card_dir / LOCK).unlink()
    return {"run_id": lock["run_id"], "kind": lock["kind"], "record": str(card_dir / lock["record"]), "result": result, "exit_code": exit_code,
            "attachments": [str(files_dir / n) for n in attachments], "consecutive_errors": consecutive_errors(state)}


def next_step(summary):
    if summary["kind"] == "trial":
        return "试跑不作为判定依据。调用链路跑通后，去掉 --trial 做正式测量"
    if summary["exit_code"] == 0:
        return f"实验正常结束。本轮测量完成后交给评审子代理判定：在 {summary['record']} 开头把 status 改为 passed/failed/insufficient，并在末尾写「## {VERDICT}」"
    if summary["consecutive_errors"] >= 3:
        return f"本轮已连续 {summary['consecutive_errors']} 次运行出错。停止修改，查知识库、官方文档和 issue，仍无法解决的向用户说明阻塞原因"
    return "运行出错。查看日志附件定位原因，修复后重跑"


def record_evidence(topic, cid, paths, note, purpose):
    t = load_topic(topic)
    card = get_card(t, cid)
    card_dir = t["dir"] / cid
    if not note.strip():
        raise ValueError("说明不能为空：写明这份证据是什么、怎么得到的")
    check_purpose(purpose)
    rnd = open_round(card_dir)
    if rnd is None:
        raise Refused("no_open_round", f"{cid} 没有进行中的轮次，人工证据只能登记到进行中的轮次")
    sources = [Path(p).resolve() for p in paths]
    for src in sources:
        if not src.is_file():
            raise ValueError(f"文件不存在：{src}")
    names = [src.name for src in sources]
    if len(set(names)) != len(names):
        raise ValueError(f"文件名重复：{names}，同一次登记的证据文件名不能相同")
    run_id = run_name(card_dir / f"{rnd['path'].stem}.files", rnd["round"], "manual", purpose)
    files_dir_name = f"{rnd['path'].stem}.files/{run_id}"
    files_dir = card_dir / files_dir_name
    files_dir.mkdir(parents=True)
    for src, name in zip(sources, names):
        shutil.copy2(src, files_dir / name)
    secret_values = env_and_secrets(t, card)[1]
    redact([files_dir / n for n in names], secret_values)
    fields = [("说明", note.strip()), ("时间", now()), ("环境", env_info()), ("附件", "、".join(link(files_dir_name, n) for n in names))]
    entry = entry_md(f"{run_id} · {KIND_LABELS['manual']}", fields, [])
    with open(rnd["path"], "a", encoding="utf-8") as f:
        f.write("\n" + redact_text(entry, secret_values))
    return {"event": "evidence_recorded", "topic": topic, "id": cid, "run_id": run_id, "record": str(rnd["path"]), "attachments": [str(files_dir / n) for n in names]}


def card_status(t, cid):
    card = t["cards"][cid]
    card_dir = t["dir"] / cid
    lock = read_lock(t, card)
    rounds = rounds_of(card_dir)
    prune_states(card_dir, rounds)
    cur = rounds[-1] if rounds else None
    latest = None
    if cur:
        latest = {"round": cur["round"], "status": cur["status"], "plan": cur["plan"], "record": cur["path"].name, "has_verdict": bool(cur["verdict"]),
                  "consecutive_errors": consecutive_errors(load_state(card_dir, cur["path"].stem))}
    return {"id": cid, "name": card["name"], "max_rounds": card["max_rounds"], "rounds_used": len(rounds), "depends_on": card["depends_on"],
            "latest_round": latest, "running": lock and {k: lock[k] for k in ("run_id", "kind", "record", "files_dir", "log", "started_at")}}


def topic_dirs():
    return sorted(p.parent for p in POC_ROOT.glob(f"*/{CARDS}"))


def attachment(card_dir, rel):
    base = card_dir.resolve()
    path = (card_dir / rel).resolve()
    parts = path.relative_to(base).parts if path.is_relative_to(base) else ()
    # 只开放记录附件目录中的非隐藏文件
    if len(parts) < 2 or not RECORD_RE.match(parts[0]) or not parts[0].endswith(".files") or any(p.startswith(".") for p in parts) or not path.is_file():
        raise ValueError(f"附件不存在：{rel}")
    return path


def utf8_safe(data):
    # 截掉末尾不完整的 UTF-8 字符，下次从这个字节继续读
    end = len(data)
    for back in range(1, min(4, end) + 1):
        b = data[end - back]
        if b & 0xC0 == 0x80:
            continue
        size = 1 if b < 0x80 else 2 if b >> 5 == 0b110 else 3 if b >> 4 == 0b1110 else 4
        return data if back >= size else data[: end - back]
    return data


def wait_and_finish(t, card, lock, proc, secret_values):
    code = proc.wait()
    finish_run(t, card, lock, result_text(code), code, secret_values)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def send_body(self, code, body, content_type, extra=None):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, code, data):
        self.send_body(code, json.dumps(data, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def host_ok(self):
        # 拒绝 Host 不是本机地址的请求，防止 DNS 重绑定攻击
        port = self.server.server_address[1]
        if self.headers.get("Host") in {f"127.0.0.1:{port}", f"localhost:{port}"}:
            return True
        self.send_json(403, {"error": "只接受本机访问"})
        return False

    def do_GET(self):
        if not self.host_ok():
            return
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path == "/":
                self.send_body(200, (POC_ROOT / "index.html").read_bytes(), "text/html; charset=utf-8")
            elif url.path.startswith("/files/"):
                self.send_file(url.path)
            elif url.path == "/api/topics":
                self.send_json(200, {"topics": [self.topic_view(d) for d in topic_dirs()], "round_status": ROUND_STATUS})
            elif url.path == "/api/card":
                t = load_topic(q["topic"])
                card = get_card(t, q["id"])
                records = [p.name for p in sorted((t["dir"] / card["id"]).glob("round-*.md")) if ROUND_RE.match(p.name)]
                self.send_json(200, {**card_status(t, card["id"]), "html": render(card["text"]), "params": card["params"], "command": card["command"], "records": records})
            elif url.path == "/api/record":
                t = load_topic(q["topic"])
                card = get_card(t, q["id"])
                name = q["name"]
                path = t["dir"] / card["id"] / name
                if not ROUND_RE.match(name) or not path.is_file():
                    raise ValueError(f"记录不存在：{name}")
                self.send_json(200, {"name": name, "html": render(load_round(path)["content"])})
            elif url.path == "/api/log":
                t = load_topic(q["topic"])
                log = attachment(t["dir"] / get_card(t, q["id"])["id"], q["file"])
                offset = int(q.get("offset", "0"))
                size = log.stat().st_size
                # offset 为负数时读取末尾若干字节，用于长日志只显示结尾
                start = max(0, size + offset) if offset < 0 else offset
                with open(log, "rb") as f:
                    f.seek(start)
                    data = utf8_safe(f.read())
                self.send_json(200, {"text": data.decode("utf-8", "replace"), "offset": start + len(data), "truncated": start > 0 and offset < 0})
            else:
                self.send_json(404, {"error": f"未知路径：{url.path}"})
        except (ValueError, KeyError) as e:
            self.send_json(400, {"error": str(e)})

    def send_file(self, raw_path):
        parts = unquote(raw_path).split("/", 4)
        if len(parts) < 5:
            raise ValueError("附件路径应为 /files/{主题}/{编号}/{附件}")
        t = load_topic(parts[2])
        path = attachment(t["dir"] / get_card(t, parts[3])["id"], parts[4])
        kind = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        # 实验产出的网页按纯文本显示；sandbox 禁止附件中的脚本以实验台身份运行
        if kind.startswith("text/") or path.suffix in (".log", ".jsonl"):
            kind = "text/plain; charset=utf-8"
        self.send_body(200, path.read_bytes(), kind, {"Content-Security-Policy": "sandbox"})

    def topic_view(self, topic_dir):
        try:
            t = load_topic(topic_dir.name)
            return {"topic": t["topic"], "title": t["title"], "cards": [card_status(t, cid) for cid in t["cards"]]}
        except ValueError as e:
            return {"topic": topic_dir.name, "error": str(e)}

    def do_POST(self):
        if not self.host_ok():
            return
        path = urlparse(self.path).path
        # 自定义请求头会触发浏览器跨域预检，其他网站无法借用户浏览器发起请求
        if self.headers.get("X-POC-Runner") != "1" or path not in ("/api/run", "/api/cancel"):
            self.send_json(403, {"error": "拒绝请求"})
            return
        try:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError("请求体必须是对象")
            if path == "/api/run":
                t, card, lock, proc, secret_values = start_run(body["topic"], body["id"], body.get("params", {}), body.get("note", ""), body.get("purpose", ""), bool(body.get("trial")), from_cli=False)
                threading.Thread(target=wait_and_finish, args=(t, card, lock, proc, secret_values), daemon=True).start()
                self.send_json(200, {"run_id": lock["run_id"], "kind": lock["kind"], "record": lock["record"], "log": lock["log"]})
            else:
                t = load_topic(body["topic"])
                lock = read_lock(t, get_card(t, body["id"]))
                if lock is None or "pid" not in lock:
                    raise Refused("not_running", f"{body['id']} 没有运行中的实验")
                os.kill(lock["pid"], signal.SIGTERM)
                self.send_json(200, {"run_id": lock["run_id"], "cancelled": True})
        except Refused as e:
            self.send_json(409, {"error": str(e), "code": e.code})
        except (ValueError, KeyError) as e:
            self.send_json(400, {"error": str(e)})


def emit(data):
    print(json.dumps(data, ensure_ascii=False), flush=True)


def cmd_serve(args):
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    emit({"event": "serving", "url": f"http://127.0.0.1:{server.server_address[1]}/", "poc_root": str(POC_ROOT)})
    server.serve_forever()


def cmd_begin(args):
    emit(begin_round(args.topic, args.id, {"approach": args.approach, "basis": args.basis, "expected": args.expected, "method": args.method}))


def cmd_run(args):
    raw = {}
    for item in args.param:
        if "=" not in item:
            raise ValueError(f"参数格式应为 名称=值：{item}")
        k, v = item.split("=", 1)
        raw[k] = v
    t, card, lock, proc, secret_values = start_run(args.topic, args.id, raw, args.note, args.purpose, args.trial, from_cli=True)
    log_path = t["dir"] / card["id"] / lock["log"]
    # 实时把实验日志转到 stderr，stdout 只输出最终结果 JSON
    with open(log_path, "rb") as log:
        try:
            while proc.poll() is None:
                sys.stderr.buffer.write(log.read())
                sys.stderr.flush()
                time.sleep(0.2)
        except KeyboardInterrupt:
            proc.terminate()
            proc.wait()
        sys.stderr.buffer.write(log.read())
        sys.stderr.flush()
    summary = finish_run(t, card, lock, result_text(proc.returncode), proc.returncode, secret_values)
    emit({"event": "run_finished", "topic": args.topic, "id": args.id, **summary, "next_step": next_step(summary)})
    sys.exit(0 if summary["exit_code"] == 0 else 5)


def cmd_record(args):
    emit(record_evidence(args.topic, args.id, args.files, args.note, args.purpose))


def cmd_status(args):
    t = load_topic(args.topic)
    ids = [get_card(t, args.id)["id"]] if args.id else list(t["cards"])
    emit({"topic": t["topic"], "title": t["title"], "cards": [card_status(t, cid) for cid in ids]})


def main():
    parser = argparse.ArgumentParser(description="POC 实验执行器")
    sub = parser.add_subparsers(dest="cmd", required=True)
    serve = sub.add_parser("serve", help="启动实验台页面")
    serve.add_argument("--port", type=int, default=0, help="端口，默认自动选择空闲端口")
    begin = sub.add_parser("begin", help="登记计划，开新一轮")
    begin.add_argument("topic")
    begin.add_argument("id")
    begin.add_argument("--approach", required=True, help="本轮做法：一句话说清改了什么")
    begin.add_argument("--basis", required=True, help="依据：上一轮判定的哪条结论，或哪条补充信息")
    begin.add_argument("--expected", required=True, help="预期结果：运行前写下，判定时对照")
    begin.add_argument("--method", required=True, help="测量方式与样本")
    run = sub.add_parser("run", help="运行一次实验")
    run.add_argument("topic")
    run.add_argument("id")
    run.add_argument("-p", "--param", action="append", default=[], help="覆盖参数，格式 名称=值，可重复")
    run.add_argument("-n", "--note", default="", help="本次运行说明：改了什么、为什么")
    run.add_argument("--purpose", required=True, help="本次运行的目的，写进文件名，如 冒烟、全量测量、修复解析")
    run.add_argument("--trial", action="store_true", help="试跑：记入进行中轮次的记录并标为试跑，附件放在不提交的 trial.files/，不作为判定依据")
    record = sub.add_parser("record", help="把人工证据（评分表、截图等）登记到本轮")
    record.add_argument("topic")
    record.add_argument("id")
    record.add_argument("files", nargs="+")
    record.add_argument("-n", "--note", required=True, help="这份证据是什么、怎么得到的")
    record.add_argument("--purpose", required=True, help="这份证据的用途，写进目录名，如 用户评分、授权截图")
    status = sub.add_parser("status", help="输出各验证卡的轮次与运行状态")
    status.add_argument("topic")
    status.add_argument("id", nargs="?")
    args = parser.parse_args()
    handlers = {"serve": cmd_serve, "begin": cmd_begin, "run": cmd_run, "record": cmd_record, "status": cmd_status}
    try:
        handlers[args.cmd](args)
    except Refused as e:
        print(json.dumps({"event": "refused", "stage": args.cmd, "code": e.code, "error": str(e)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(2)
    except ValueError as e:
        print(json.dumps({"event": "error", "stage": args.cmd, "code": "invalid_input", "error": str(e)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
