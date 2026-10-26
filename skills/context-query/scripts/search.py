# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "httpx==0.28.1",
#   "jieba==0.42.1",
#   "markdown-it-py==4.2.0",
#   "mdit-py-plugins==0.6.1",
#   "pyyaml==6.0.3",
#   "sqlite-vec==0.1.9",
# ]
# ///

import argparse
import hashlib
import json
import logging
import shutil
import sqlite3
import subprocess
import sys
from pathlib import Path

import httpx
import jieba
import sqlite_vec
import yaml
from markdown_it import MarkdownIt
from mdit_py_plugins.front_matter import front_matter_plugin

jieba.setLogLevel(logging.WARNING)

SKILL_NAME = "context-query"
CONFIG_SCRIPT = Path(__file__).parent / "lib" / "skill-config.ts"
ALLOWED_KEYS = "version,directories,embedding.model,embedding.url,embedding.min_similarity"
SETUP_DOC = Path(__file__).parent.parent / "references" / "config" / "first-time-setup.md"
DEFAULT_EMBEDDING = {
    "model": "qllama/bge-m3:q4_k_m",
    "url": "http://127.0.0.1:11434",
    "min_similarity": 0.35,
}
CHUNK_CHARS = 1500
OVERLAP_CHARS = 200
EMBED_BATCH = 32
RRF_K = 60
CANDIDATES = 50


def fail(stage: str, error: str, completed: dict, hint: str):
    print(json.dumps({"ok": False, "stage": stage, "error": error, "completed": completed, "hint": hint},
                     ensure_ascii=False, indent=2))
    sys.exit(1)


def load_config(root: Path) -> dict:
    # 配置的查找与解析统一交给 skill-config.ts，退出码：0 成功 / 2 没有 EXTEND.md / 1 写法错误
    runtime = shutil.which("bun") or shutil.which("node")
    if runtime is None:
        fail("config", "找不到 bun 或 node，无法读取配置", {}, "运行 brew install bun 后重试")
    proc = subprocess.run(
        [runtime, str(CONFIG_SCRIPT), "--skill", SKILL_NAME, "--cwd", str(root), "--allowed", ALLOWED_KEYS, "--json"],
        capture_output=True, text=True)
    if proc.returncode not in (0, 1, 2):
        fail("config", f"skill-config.ts 异常退出: {proc.stderr.strip()}", {}, f"直接运行 {runtime} {CONFIG_SCRIPT} --skill {SKILL_NAME} 查看原因")
    report = json.loads(proc.stdout)
    if proc.returncode == 2:
        fail("config", "没有找到 EXTEND.md，检索目录尚未配置", {"candidates": report["candidates"]},
             f"按 {SETUP_DOC} 的流程 A 完成首次设置后重试")
    if proc.returncode == 1:
        fail("config", report["error"], {}, "按报错中的文件与行号修正 EXTEND.md，写法见 references/config/preferences-schema.md")

    user = report["config"]
    if not user.get("directories"):
        fail("config", f"{report['source']['path']} 中的 directories 为空", {},
             f"按 {SETUP_DOC} 的流程 B 只补问 directories")
    dirs = []
    for raw in user["directories"]:
        path = Path(raw).expanduser()
        path = (path if path.is_absolute() else root / path).resolve()
        if not path.is_dir():
            fail("config", f"检索目录不存在: {path}", {}, f"创建该目录，或在 {report['source']['path']} 的 directories 中移除它")
        dirs.append(path)
    project_entry = next(c for c in report["candidates"] if c.startswith("project: "))
    return {
        "directories": dirs,
        "embedding": {**DEFAULT_EMBEDDING, **(user.get("embedding") or {})},
        "source": report["source"],
        "warnings": report["warnings"],
        "state_dir": Path(project_entry.removeprefix("project: ")).parent,
    }


def open_db(state: Path) -> sqlite3.Connection:
    state.mkdir(parents=True, exist_ok=True)
    ignore = state / ".gitignore"
    if not ignore.exists():
        ignore.write_text("index.db\nindex.db-*\n", encoding="utf-8")
    db = sqlite3.connect(state / "index.db", timeout=30)
    db.enable_load_extension(True)
    sqlite_vec.load(db)
    db.enable_load_extension(False)
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript("""
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, hash TEXT, meta TEXT);
        CREATE TABLE IF NOT EXISTS chunks (
            id INTEGER PRIMARY KEY, path TEXT, heading_path TEXT,
            start_line INTEGER, end_line INTEGER, text TEXT, embedding BLOB);
        CREATE INDEX IF NOT EXISTS chunks_path ON chunks(path);
        CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(tokens);
    """)
    return db


def tokenize(text: str) -> list[str]:
    # jieba 预先切词，FTS5 只按空格识别词元
    return [t for t in jieba.cut_for_search(text.lower()) if any(c.isalnum() for c in t)]


def split_section(lines: list[str], start: int, end: int) -> list[tuple[int, int]]:
    # 超长章节按行切成不超过 CHUNK_CHARS 的片段，相邻片段重叠约 OVERLAP_CHARS
    pieces, i = [], start
    while i < end:
        j, size = i, 0
        while j < end and (j == i or size + len(lines[j]) <= CHUNK_CHARS):
            size += len(lines[j]) + 1
            j += 1
        pieces.append((i, j))
        if j >= end:
            break
        k, back = j, 0
        while k - 1 > i and back + len(lines[k - 1]) <= OVERLAP_CHARS:
            k -= 1
            back += len(lines[k]) + 1
        i = k
    return pieces


def chunk_markdown(text: str) -> tuple[dict, list[dict]]:
    lines = text.split("\n")
    tokens = MarkdownIt("commonmark").use(front_matter_plugin).parse(text)
    meta, body_start, heads = {}, 0, []
    for idx, tok in enumerate(tokens):
        if tok.type == "front_matter":
            meta = yaml.safe_load(tok.content) or {}
            body_start = tok.map[1]
        elif tok.type == "heading_open":
            heads.append((int(tok.tag[1]), tok.map[0], tokens[idx + 1].content.strip()))
    if not isinstance(meta, dict):
        raise ValueError("frontmatter 不是键值映射")

    sections = [(body_start, [])] if not heads or heads[0][1] > body_start else []
    stack: list[tuple[int, str]] = []
    for level, line, title in heads:
        stack = [s for s in stack if s[0] < level] + [(level, title)]
        sections.append((line, [s[1] for s in stack]))

    chunks = []
    for n, (start, path) in enumerate(sections):
        end = sections[n + 1][0] if n + 1 < len(sections) else len(lines)
        for a, b in split_section(lines, start, end):
            body = "\n".join(lines[a:b])
            if body.strip():
                chunks.append({"heading_path": path, "start_line": a + 1, "end_line": b, "text": body})
    return meta, chunks


def delete_file(db: sqlite3.Connection, path: str):
    ids = [r[0] for r in db.execute("SELECT id FROM chunks WHERE path = ?", (path,))]
    db.executemany("DELETE FROM chunks_fts WHERE rowid = ?", [(i,) for i in ids])
    db.execute("DELETE FROM chunks WHERE path = ?", (path,))
    db.execute("DELETE FROM files WHERE path = ?", (path,))


def sync_index(db: sqlite3.Connection, config: dict) -> dict:
    model = config["embedding"]["model"]
    if db.execute("SELECT value FROM settings WHERE key = 'model'").fetchone() != (model,):
        db.execute("UPDATE chunks SET embedding = NULL")
        db.execute("INSERT OR REPLACE INTO settings VALUES ('model', ?)", (model,))

    current = {}
    for d in config["directories"]:
        for f in d.rglob("*.md"):
            rel = f.relative_to(d).parts
            if f.is_file() and not any(p.startswith(".") for p in rel):
                current[str(f.resolve())] = f
    known = dict(db.execute("SELECT path, hash FROM files"))
    stats = {"files": len(current), "updated": 0, "removed": 0}

    for path in known.keys() - current.keys():
        delete_file(db, path)
        stats["removed"] += 1
    for path, f in current.items():
        text = f.read_text(encoding="utf-8")
        digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
        if known.get(path) == digest:
            continue
        delete_file(db, path)
        meta, chunks = chunk_markdown(text)
        db.execute("INSERT INTO files VALUES (?, ?, ?)", (path, digest, json.dumps(meta, ensure_ascii=False, default=str)))
        for c in chunks:
            cur = db.execute(
                "INSERT INTO chunks (path, heading_path, start_line, end_line, text) VALUES (?, ?, ?, ?, ?)",
                (path, json.dumps(c["heading_path"], ensure_ascii=False), c["start_line"], c["end_line"], c["text"]))
            searchable = " ".join(c["heading_path"]) + "\n" + c["text"]
            db.execute("INSERT INTO chunks_fts (rowid, tokens) VALUES (?, ?)", (cur.lastrowid, " ".join(tokenize(searchable))))
        stats["updated"] += 1
    db.commit()
    return stats


def embed(texts: list[str], cfg: dict, completed: dict) -> list[list[float]]:
    try:
        resp = httpx.post(f"{cfg['url'].rstrip('/')}/api/embed", json={"model": cfg["model"], "input": texts}, timeout=120)
        resp.raise_for_status()
    except httpx.HTTPError as exc:
        detail = exc.response.text if isinstance(exc, httpx.HTTPStatusError) else str(exc)
        fail("embed", f"向量服务请求失败: {detail}", completed,
             f"确认 Ollama 已在 {cfg['url']} 运行，并已执行 ollama pull {cfg['model']}；也可改用 --mode keyword 只做关键词检索")
    return resp.json()["embeddings"]


def fill_embeddings(db: sqlite3.Connection, cfg: dict, stats: dict):
    pending = db.execute("SELECT id, heading_path, text FROM chunks WHERE embedding IS NULL").fetchall()
    stats["embedded"] = 0
    for i in range(0, len(pending), EMBED_BATCH):
        batch = pending[i:i + EMBED_BATCH]
        texts = [" > ".join(json.loads(h)) + "\n" + t for _, h, t in batch]
        vectors = embed(texts, cfg, {**stats, "pending": len(pending) - stats["embedded"]})
        db.executemany("UPDATE chunks SET embedding = ? WHERE id = ?",
                       [(sqlite_vec.serialize_float32(v), cid) for (cid, _, _), v in zip(batch, vectors)])
        db.commit()
        stats["embedded"] += len(batch)


def parse_filter(raw: str) -> tuple[str, str, str]:
    op = "~=" if "~=" in raw else "=" if "=" in raw else None
    if op is None:
        raise argparse.ArgumentTypeError(f"过滤表达式无效: {raw!r}，应为 key=value 或 key~=value")
    key, _, value = raw.partition(op)
    return key.strip(), op, value.strip().lower()


def match_filter(meta: dict, flt: tuple[str, str, str]) -> bool:
    key, op, value = flt
    field = meta.get(key)
    if field is None:
        return False
    if op == "=":
        return str(field).lower() == value
    if isinstance(field, list):
        return any(str(item).lower() == value for item in field)
    return value in str(field).lower()


def restrict(db: sqlite3.Connection, config: dict, root: Path, scope: str | None, filters: list) -> int:
    # 把 --path 与 --filter 的结果写入临时表 allowed，供两路检索共同限定范围
    dirs = config["directories"]
    if scope:
        target = Path(scope).expanduser()
        target = (target if target.is_absolute() else root / target).resolve()
        if not any(target.is_relative_to(d) or d.is_relative_to(target) for d in dirs):
            fail("scope", f"--path 不在已配置的检索目录内: {target}", {},
                 f"改用已配置目录或其子目录，或把该目录加入 {config['source']['path']} 的 directories")
        dirs = [target]
    db.execute("CREATE TEMP TABLE allowed (path TEXT PRIMARY KEY)")
    for path, meta in db.execute("SELECT path, meta FROM files").fetchall():
        p = Path(path)
        if any(p.is_relative_to(d) for d in dirs) and all(match_filter(json.loads(meta), f) for f in filters):
            db.execute("INSERT INTO allowed VALUES (?)", (path,))
    return db.execute("SELECT COUNT(*) FROM allowed").fetchone()[0]


def keyword_search(db: sqlite3.Connection, query: str) -> list[int]:
    terms = tokenize(query)
    if not terms:
        return []
    expr = " OR ".join('"' + t.replace('"', '""') + '"' for t in dict.fromkeys(terms))
    rows = db.execute("""
        SELECT c.id FROM chunks_fts JOIN chunks c ON c.id = chunks_fts.rowid
        WHERE chunks_fts MATCH ? AND c.path IN (SELECT path FROM allowed)
        ORDER BY bm25(chunks_fts) LIMIT ?""", (expr, CANDIDATES))
    return [r[0] for r in rows]


def dense_search(db: sqlite3.Connection, query: str, cfg: dict, stats: dict) -> dict[int, float]:
    vector = sqlite_vec.serialize_float32(embed([query], cfg, stats)[0])
    rows = db.execute("""
        SELECT id, 1 - vec_distance_cosine(embedding, ?) AS sim FROM chunks
        WHERE embedding IS NOT NULL AND path IN (SELECT path FROM allowed)
        ORDER BY sim DESC LIMIT ?""", (vector, CANDIDATES))
    return {cid: sim for cid, sim in rows if sim >= cfg["min_similarity"]}


def fuse(db: sqlite3.Connection, root: Path, keyword: list[int], dense: dict[int, float], limit: int) -> list[dict]:
    scores: dict[int, float] = {}
    for rank, cid in enumerate(keyword):
        scores[cid] = scores.get(cid, 0) + 1 / (RRF_K + rank + 1)
    for rank, cid in enumerate(dense):
        scores[cid] = scores.get(cid, 0) + 1 / (RRF_K + rank + 1)
    kw = set(keyword)
    results = []
    for cid in sorted(scores, key=scores.get, reverse=True)[:limit]:
        path, heading, start, end, text, meta = db.execute("""
            SELECT c.path, c.heading_path, c.start_line, c.end_line, c.text, f.meta
            FROM chunks c JOIN files f ON f.path = c.path WHERE c.id = ?""", (cid,)).fetchone()
        p = Path(path)
        results.append({
            "path": str(p.relative_to(root)) if p.is_relative_to(root) else path,
            "heading_path": json.loads(heading),
            "start_line": start,
            "end_line": end,
            "matched_by": "both" if cid in kw and cid in dense else "keyword" if cid in kw else "dense",
            "similarity": round(dense[cid], 4) if cid in dense else None,
            "score": round(scores[cid], 6),
            "meta": json.loads(meta),
            "snippet": text,
        })
    return results


def main():
    parser = argparse.ArgumentParser(description="在已配置目录的 Markdown 文档中做关键词与向量混合检索，输出 JSON。")
    parser.add_argument("query", help="自然语言问题或关键词")
    parser.add_argument("--root", default=".", help="项目根目录：从这里查找项目级配置、解析相对路径、存放索引，默认当前目录")
    parser.add_argument("--path", help="限定检索范围：已配置目录或其子目录")
    parser.add_argument("--filter", "-f", dest="filters", type=parse_filter, action="append", default=[],
                        help="frontmatter 过滤，可重复，AND 逻辑。key=value 精确匹配；key~=value 子串或列表元素匹配")
    parser.add_argument("--mode", choices=("hybrid", "keyword"), default="hybrid",
                        help="hybrid 同时走关键词与向量；keyword 不调用向量服务")
    parser.add_argument("--max-results", type=int, default=10)
    args = parser.parse_args()

    root = Path(args.root).resolve()
    config = load_config(root)
    db = open_db(config["state_dir"])
    stats = sync_index(db, config)
    if args.mode == "hybrid":
        fill_embeddings(db, config["embedding"], stats)
    stats["in_scope_files"] = restrict(db, config, root, args.path, args.filters)

    keyword = keyword_search(db, args.query)
    dense = dense_search(db, args.query, config["embedding"], stats) if args.mode == "hybrid" else {}
    print(json.dumps({
        "ok": True,
        "query": args.query,
        "mode": args.mode,
        "config": {
            "source": config["source"],
            "directories": [str(d) for d in config["directories"]],
            "embedding": config["embedding"],
            "warnings": config["warnings"],
        },
        "index": stats,
        "results": fuse(db, root, keyword, dense, args.max_results),
    }, ensure_ascii=False, indent=2, default=str))


if __name__ == "__main__":
    main()
