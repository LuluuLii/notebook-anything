"""notebook-anything · viewer 后端 API + 静态托管

启动:
  python3 -m viewer.server [--port 8765] [--web-dev]

  默认: 从 viewer/web/dist/ 托管 SPA build；无 dist 时提示先跑 `npm run build`
  --web-dev: 不托管前端；假设你另开 `npm run dev`（Vite 会 proxy /api → 此后端）

API 端点（全部返回 JSON）:
  GET  /api/manifest           左栏计数 + 本周脉搏 + 记忆构成
  GET  /api/narrative          三模式 payload（time / project / query）
  GET  /api/narrative/evidence?key=p1   一条段落/意图的证据
  GET  /api/intents/open       开放意图列表
  GET  /api/practice/queue     待复核队列
  GET  /api/practice/cards     问答卡
  GET  /api/practice/topics    写作选题
  GET  /api/practice/basket    素材篮
  GET  /api/practice/published blog 已发布
  GET  /api/knowledge          知识库（可选 ?kind=insight）
  GET  /api/projects           项目列表 + 展开详情
  GET  /api/sessions           会话列表
  GET  /api/skills             技能清单 + 步骤 + 版本 + memory-pack

数据源顺序（每个 endpoint 内决定）:
  1) 优先: data/memory/ + data/conversations/（LLM 抽取管道产出）
  2) 兜底: viewer/fixtures/design_v20260825.json（seed 数据）

v0 阶段 (1) 未就绪时全走 (2)。真实抽取上线后逐个 endpoint 切过去。
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import re
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent.parent
FIXTURE_PATH = ROOT / "viewer" / "fixtures" / "design_v20260825.json"
WEB_DIST = ROOT / "viewer" / "web" / "dist"
DATA_CONV = ROOT / "data" / "conversations"


def load_fixture() -> dict:
    with FIXTURE_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def bars_from_seed(seed: int, length: int = 14) -> list[dict]:
    """Deterministic bar heights, mirrors design's mkBars() so charts look stable."""
    return [{"h": f"{18 + ((seed * 7 + i * 13) % 82)}%"} for i in range(length)]


def read_real_sessions() -> list[dict] | None:
    """Enumerate imported conversations. Returns None if none exist yet."""
    if not DATA_CONV.exists():
        return None
    rows: list[dict] = []
    for p in sorted(DATA_CONV.rglob("*.json"), reverse=True):
        try:
            with p.open("r", encoding="utf-8") as f:
                conv = json.load(f)
        except (OSError, json.JSONDecodeError):
            continue
        meta = conv.get("meta") if isinstance(conv, dict) else None
        title = ""
        turns = 0
        date = ""
        provider = ""
        if isinstance(meta, dict):
            title = meta.get("title") or ""
            date = (meta.get("started_at") or "")[:16].replace("T", " ")
            provider = meta.get("provider") or ""
        msgs = conv.get("messages") if isinstance(conv, dict) else None
        if isinstance(msgs, list):
            turns = sum(1 for m in msgs if isinstance(m, dict) and m.get("role") == "user")
        rows.append({
            "date": date or "—",
            "title": title or p.stem,
            "project": provider or "—",
            "turns": turns,
            "cited": "—",
        })
    return rows or None


class Handler(BaseHTTPRequestHandler):
    server_version = "notebook-anything/0.1"

    def log_message(self, fmt: str, *args) -> None:  # quieter
        print(f"[server] {self.address_string()} - {fmt % args}")

    def do_GET(self) -> None:
        u = urlsplit(self.path)
        path = u.path
        qs = parse_qs(u.query)

        if path.startswith("/api/"):
            self._api(path, qs)
            return

        self._static(path)

    # ---- API ----------------------------------------------------------------

    def _api(self, path: str, qs: dict) -> None:
        try:
            fx = load_fixture()
        except FileNotFoundError:
            return self._json({"error": "fixture missing"}, HTTPStatus.INTERNAL_SERVER_ERROR)

        route = path.removeprefix("/api")

        if route == "/manifest":
            return self._json(fx["manifest"])

        if route == "/narrative":
            n = fx["narrative"]
            return self._json({
                "past_queries": n["past_queries"],
                "time_spend": n["time_spend"],
                "time_hero": n["time_hero"],
                "project_hero": n["project_hero"],
                "query_hero": n["query_hero"],
                "paragraphs": n["paragraphs"],
                "rail_titles": n["rail_titles"],
                "rail_subtitles": n["rail_subtitles"],
                "generation_stages": n["generation_stages"],
                "project_bars": {
                    name: bars_from_seed(len(name) + 3)
                    for name in n["project_hero"].keys()
                },
            })

        if route == "/narrative/evidence":
            key = (qs.get("key") or ["p1"])[0]
            return self._json({"key": key, "items": fx["evidence"].get(key, [])})

        if route == "/intents/open":
            return self._json({"items": fx["open_intents"]})

        if route == "/practice/queue":
            return self._json({"items": fx["practice_queue"]})

        if route == "/practice/cards":
            return self._json({"items": fx["practice_cards"], "stats": fx["practice_card_stats"]})

        if route == "/practice/topics":
            return self._json({"items": fx["practice_topics"]})

        if route == "/practice/basket":
            return self._json({"items": fx["practice_basket"], "published": fx["practice_published"]})

        if route == "/knowledge":
            kind = (qs.get("kind") or ["all"])[0]
            items = fx["knowledge"]
            if kind and kind != "all":
                items = [k for k in items if k.get("kind") == kind]
            return self._json({"items": items, "total": len(fx["knowledge"])})

        if route == "/projects":
            projects = [
                dict(p, bars=bars_from_seed(p["bars_seed"]))
                for p in fx["projects"]
            ]
            return self._json({"items": projects})

        if route == "/sessions":
            real = read_real_sessions()
            return self._json({
                "items": real if real else fx["sessions"],
                "source": "real" if real else "fixture",
            })

        if route == "/skills":
            return self._json({
                "items": fx["skills"],
                "versions": fx["skill_versions"],
                "memory_pack": fx["memory_pack_lines"],
            })

        return self._json({"error": f"unknown route {route}"}, HTTPStatus.NOT_FOUND)

    def _json(self, payload, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    # ---- static / SPA -------------------------------------------------------

    def _static(self, path: str) -> None:
        # Prevent path escape (only ASCII, no ..)
        if ".." in path or not re.match(r"^/[\w\-/.]*$", path or "/"):
            return self._not_found()

        if not WEB_DIST.exists():
            return self._plain(
                "SPA build not found at viewer/web/dist/.\n"
                "For dev:  cd viewer/web && npm install && npm run dev\n"
                "For prod: cd viewer/web && npm run build\n",
                HTTPStatus.SERVICE_UNAVAILABLE,
            )

        rel = path.lstrip("/") or "index.html"
        target = (WEB_DIST / rel).resolve()

        # confine to WEB_DIST
        try:
            target.relative_to(WEB_DIST.resolve())
        except ValueError:
            return self._not_found()

        if not target.is_file():
            # SPA fallback → serve index.html for client-side routing
            target = WEB_DIST / "index.html"
            if not target.is_file():
                return self._not_found()

        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _not_found(self) -> None:
        self._plain("not found", HTTPStatus.NOT_FOUND)

    def _plain(self, msg: str, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = msg.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else "viewer server")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--web-dev", action="store_true",
                    help="skip serving SPA; assume Vite dev server elsewhere")
    args = ap.parse_args()

    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    mode = "API only (Vite dev expected on another port)" if args.web_dev else \
           f"API + SPA from {WEB_DIST.relative_to(ROOT)}"
    print(f"[server] listening on http://{args.host}:{args.port}  ({mode})")
    print(f"[server] fixture: {FIXTURE_PATH.relative_to(ROOT)}")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n[server] bye")


if __name__ == "__main__":
    main()
