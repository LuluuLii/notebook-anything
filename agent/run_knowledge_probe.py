"""Driver: load a conversation JSON, extract a tidy U/A turn dump, run knowledge_probe spec, write probe to disk.

Usage:
    python -m agent.run_knowledge_probe <conv_path> [<conv_path> ...]

Outputs to data/probes/knowledge/<conv_id>.json with telemetry.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from .orchestrator.default import dispatch
from .runner.base import Spec
from .runner.claude_code import ClaudeCodeRunner

ROOT = Path(__file__).resolve().parent.parent
SPEC_PATH = ROOT / "agent" / "specs" / "knowledge_probe.toml"
OUT_DIR = ROOT / "data" / "probes" / "knowledge"

# Per-text limits to keep prompts tractable.
MAX_ASST_CHARS_PER_BLOCK = 1800
MAX_USER_CHARS_PER_BLOCK = 1200
MAX_TOTAL_CHARS = 90_000  # ~22K tokens, fits Haiku context comfortably


def extract_text_blocks(content) -> list[str]:
    """Pull human-readable text from a content list. Skip thinking (analysis-layer rule),
    skip tool_use, skip tool_result, skip empty.
    """
    if isinstance(content, str):
        return [content.strip()] if content.strip() else []
    if not isinstance(content, list):
        return []
    out = []
    for blk in content:
        if not isinstance(blk, dict):
            continue
        t = blk.get("type")
        if t == "text":
            txt = (blk.get("text") or "").strip()
            if txt:
                out.append(txt)
        # thinking / tool_use / tool_result / image / file → skip
    return out


def build_turns(conv: dict) -> str:
    msgs = conv.get("messages") or []
    parts: list[str] = []
    turn_idx = 0
    total = 0
    for m in msgs:
        role = m.get("role")
        if role not in ("user", "assistant"):
            continue
        blocks = extract_text_blocks(m.get("content"))
        if not blocks:
            continue
        joined = "\n".join(blocks).strip()
        if not joined:
            continue
        # Skip system-injected boilerplate hints inside text (Claude Code sometimes wraps).
        if joined.startswith("<command-name>") or joined.startswith("<local-command-"):
            continue
        cap = MAX_USER_CHARS_PER_BLOCK if role == "user" else MAX_ASST_CHARS_PER_BLOCK
        if len(joined) > cap:
            joined = joined[:cap] + f" [...truncated at {cap}]"
        turn_idx += 1
        prefix = "U" if role == "user" else "A"
        ts = m.get("created_at", "")[:19]
        chunk = f"[T-{turn_idx} {prefix} {ts}]\n{joined}\n"
        if total + len(chunk) > MAX_TOTAL_CHARS:
            parts.append(f"[...{len(msgs) - msgs.index(m)} more turns truncated for length]")
            break
        parts.append(chunk)
        total += len(chunk)
    return "\n".join(parts)


def run_one(conv_path: Path, spec: Spec, runner) -> dict:
    conv = json.loads(conv_path.read_text())
    title = (conv.get("title") or "").strip() or "(untitled)"
    created_at = conv.get("created_at") or ""
    turns = build_turns(conv)
    context = {"title": title, "created_at": created_at, "turns": turns}

    print(f"\n=== probing {conv_path.name} ===")
    print(f"  title: {title[:80]}")
    print(f"  turns_chars: {len(turns)}")

    result = dispatch(spec, context, runner)

    probe = {
        "conv_id": conv["id"],
        "conv_path": str(conv_path.resolve().relative_to(ROOT)),
        "title": title,
        "spec": spec.name,
        "telemetry": {
            "model": "haiku",
            "cost_usd": result.cost_usd,
            "duration_s": round(result.duration_s, 2),
            "input_tokens": result.input_tokens,
            "output_tokens": result.output_tokens,
            "attempts": result.attempts,
            "error": result.error,
        },
        "raw_response_chars": len(result.raw),
        "output": result.output,
    }
    if result.output is None:
        probe["raw_response"] = result.raw[:5000]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"{conv['id']}.json"
    out_path.write_text(json.dumps(probe, ensure_ascii=False, indent=2))

    insights = (result.output or {}).get("insights") or []
    print(f"  cost: ${result.cost_usd:.4f}  duration: {result.duration_s:.1f}s  attempts: {result.attempts}")
    print(f"  tokens: {result.input_tokens} → {result.output_tokens}")
    if result.error:
        print(f"  ERROR: {result.error}")
    print(f"  insights extracted: {len(insights)}")
    for i, ins in enumerate(insights, 1):
        kind = ins.get("kind", "?")
        text = ins.get("insight", "")[:110]
        print(f"    {i}. [{kind}] {text}")
    print(f"  wrote: {out_path.resolve().relative_to(ROOT)}")
    return probe


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 1
    spec = Spec.load(SPEC_PATH)
    runner = ClaudeCodeRunner()
    totals = {"cost": 0.0, "duration": 0.0, "insights": 0, "errors": 0}
    for arg in argv:
        path = Path(arg)
        if not path.exists():
            print(f"missing: {arg}")
            continue
        probe = run_one(path, spec, runner)
        tel = probe["telemetry"]
        totals["cost"] += tel["cost_usd"]
        totals["duration"] += tel["duration_s"]
        totals["insights"] += len((probe["output"] or {}).get("insights") or [])
        if tel["error"]:
            totals["errors"] += 1
    print(f"\n=== batch totals ===")
    print(f"  cost: ${totals['cost']:.4f}")
    print(f"  duration: {totals['duration']:.1f}s")
    print(f"  insights: {totals['insights']}")
    print(f"  errors: {totals['errors']}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
