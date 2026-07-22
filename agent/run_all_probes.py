"""Run knowledge_probe over the full corpus, in parallel, resumable.

Usage:
    python -m agent.run_all_probes [--workers N] [--force]

- Skips conversations already probed (file present in data/probes/knowledge/).
- Skips claude_code_subagent surface (per design — knowledge path only).
- Skips conversations with <2 substantive user messages (boilerplate caveat shells).
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from .orchestrator.default import dispatch
from .run_knowledge_probe import OUT_DIR, SPEC_PATH, run_one
from .runner.base import Spec
from .runner.claude_code import ClaudeCodeRunner

ROOT = Path(__file__).resolve().parent.parent

MIN_SUBSTANTIVE_USER = 2  # below this, conv is just a caveat shell
SUBSTANTIVE_MIN_CHARS = 30


def count_substantive_user(conv: dict) -> int:
    count = 0
    for m in conv.get("messages") or []:
        if m.get("role") != "user":
            continue
        for blk in m.get("content") or []:
            if isinstance(blk, dict) and blk.get("type") == "text":
                txt = (blk.get("text") or "").strip()
                if (
                    len(txt) >= SUBSTANTIVE_MIN_CHARS
                    and not txt.startswith("<command-name>")
                    and not txt.startswith("<local-command-")
                ):
                    count += 1
                    break
    return count


def find_eligible(force: bool) -> list[Path]:
    paths: list[Path] = []
    for surface in ("claude_code", "claude_web"):
        for p in sorted((ROOT / "data" / "conversations" / "anthropic" / surface).rglob("*.json")):
            try:
                conv = json.loads(p.read_text())
            except json.JSONDecodeError:
                continue
            sub = count_substantive_user(conv)
            if sub < MIN_SUBSTANTIVE_USER:
                continue
            out_file = OUT_DIR / f"{conv['id']}.json"
            if out_file.exists() and not force:
                continue
            paths.append(p)
    return paths


def worker(path: Path, spec: Spec) -> dict:
    runner = ClaudeCodeRunner()
    return run_one(path, spec, runner)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--force", action="store_true", help="Re-probe even if output exists")
    args = ap.parse_args(argv)

    spec = Spec.load(SPEC_PATH)
    paths = find_eligible(force=args.force)
    print(f"eligible: {len(paths)} conversations")
    print(f"workers: {args.workers}")
    print(f"out_dir: {OUT_DIR}")

    if not paths:
        print("nothing to do")
        return 0

    t0 = time.time()
    totals = {"cost": 0.0, "insights": 0, "errors": 0, "done": 0}

    def on_done(probe: dict):
        totals["done"] += 1
        tel = probe["telemetry"]
        totals["cost"] += tel["cost_usd"]
        totals["insights"] += len((probe["output"] or {}).get("insights") or [])
        if tel["error"]:
            totals["errors"] += 1
        elapsed = time.time() - t0
        rate = totals["done"] / max(elapsed, 1)
        eta = (len(paths) - totals["done"]) / max(rate, 0.001)
        status = f"  [{totals['done']:3d}/{len(paths)}] cost=${totals['cost']:.2f} ins={totals['insights']} err={totals['errors']} elapsed={elapsed:.0f}s eta={eta:.0f}s"
        print(status, flush=True)

    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futures = {ex.submit(worker, p, spec): p for p in paths}
        for fut in as_completed(futures):
            try:
                probe = fut.result()
            except Exception as e:
                print(f"  EXC {futures[fut].name}: {e}", flush=True)
                totals["errors"] += 1
                totals["done"] += 1
                continue
            on_done(probe)

    elapsed = time.time() - t0
    print(f"\n=== done ===")
    print(f"  total: {totals['done']} convs")
    print(f"  cost:  ${totals['cost']:.2f}")
    print(f"  insights: {totals['insights']}")
    print(f"  errors:   {totals['errors']}")
    print(f"  elapsed:  {elapsed/60:.1f} min")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
