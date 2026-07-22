"""Import Claude Code local sessions (~/.claude/projects/*/*.jsonl) into the unified schema."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from .schema import write_conversation

PROVIDER = "anthropic"
SURFACE_MAIN = "claude_code"
SURFACE_SUBAGENT = "claude_code_subagent"
DEFAULT_PROJECTS_DIR = Path.home() / ".claude" / "projects"

CONVERSATIONAL_TYPES = {"user", "assistant", "system"}


def map_content_block(block: dict[str, Any]) -> dict[str, Any]:
    t = block.get("type")
    if t == "text":
        return {"type": "text", "text": block.get("text", "")}
    if t == "thinking":
        out: dict[str, Any] = {"type": "thinking", "text": block.get("thinking", "") or ""}
        if block.get("signature"):
            out["signature"] = block["signature"]
        return out
    if t == "tool_use":
        return {
            "type": "tool_use",
            "tool_call_id": block.get("id", ""),
            "name": block.get("name", ""),
            "arguments": block.get("input"),
        }
    if t == "tool_result":
        return {
            "type": "tool_result",
            "tool_call_id": block.get("tool_use_id", ""),
            "result": block.get("content"),
            "is_error": bool(block.get("is_error", False)),
        }
    passthrough = {k: v for k, v in block.items() if k != "type"}
    return {"type": t or "unknown", **passthrough}


def map_event_to_message(event: dict[str, Any]) -> dict[str, Any] | None:
    t = event.get("type")
    if t not in CONVERSATIONAL_TYPES:
        return None
    msg = event.get("message") or {}
    role = msg.get("role") or t
    content = msg.get("content")
    if isinstance(content, str):
        blocks = [{"type": "text", "text": content}]
    elif isinstance(content, list):
        blocks = [map_content_block(b) for b in content]
    else:
        blocks = []

    out: dict[str, Any] = {
        "id": event.get("uuid") or "",
        "parent_id": event.get("parentUuid"),
        "role": role,
        "created_at": event.get("timestamp", ""),
        "content": blocks,
        "metadata": {
            "cwd": event.get("cwd"),
            "git_branch": event.get("gitBranch"),
            "version": event.get("version"),
            "entrypoint": event.get("entrypoint"),
            "is_sidechain": event.get("isSidechain"),
            "prompt_id": event.get("promptId"),
            "user_type": event.get("userType"),
        },
        "raw": event,
    }
    if msg.get("model"):
        out["response_model"] = msg["model"]
    if msg.get("stop_reason"):
        out["finish_reasons"] = [msg["stop_reason"]]
    if isinstance(msg.get("usage"), dict):
        u = msg["usage"]
        usage = {
            k: v
            for k, v in {
                "input_tokens": u.get("input_tokens"),
                "output_tokens": u.get("output_tokens"),
                "cache_creation_input_tokens": u.get("cache_creation_input_tokens"),
                "cache_read_input_tokens": u.get("cache_read_input_tokens"),
            }.items()
            if v is not None
        }
        if usage:
            out["usage"] = usage
    return out


def classify_session(session_file: Path, projects_dir: Path) -> tuple[str, str | None, str | None]:
    """Return (surface, parent_session_id, project_dir_name) for a session file.

    Layouts seen in the wild:
      <project>/<session>.jsonl                       — main session
      <project>/<session>/subagents/agent-<id>.jsonl  — subagent of that session
    """
    rel_parts = session_file.relative_to(projects_dir).parts
    project_dir_name = rel_parts[0] if rel_parts else None
    if len(rel_parts) == 2:
        return SURFACE_MAIN, None, project_dir_name
    if len(rel_parts) >= 4 and rel_parts[-2] == "subagents":
        return SURFACE_SUBAGENT, rel_parts[1], project_dir_name
    return SURFACE_MAIN, None, project_dir_name  # unknown layout — best effort


def import_session(
    session_file: Path,
    surface: str,
    parent_session_id: str | None,
    project_dir_name: str | None,
) -> dict[str, Any] | None:
    events: list[dict[str, Any]] = []
    with session_file.open() as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                events.append(json.loads(line))
            except json.JSONDecodeError:
                continue

    messages = [m for e in events if (m := map_event_to_message(e)) is not None]
    if not messages:
        return None

    title_events = [e for e in events if e.get("type") == "ai-title"]
    if title_events:
        last = title_events[-1]
        title = last.get("aiTitle") or last.get("title") or ""
    else:
        title = ""
        for m in messages:
            if m["role"] != "user":
                continue
            for b in m["content"]:
                if b.get("type") == "text" and b.get("text"):
                    title = b["text"][:60]
                    break
            if title:
                break

    cwd = next((m["metadata"].get("cwd") for m in messages if m["metadata"].get("cwd")), None)

    agg = {"input_tokens": 0, "output_tokens": 0, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}
    for m in messages:
        u = m.get("usage") or {}
        for k in agg:
            agg[k] += int(u.get(k) or 0)
    agg = {k: v for k, v in agg.items() if v > 0}

    session_id = session_file.stem
    first_ts = messages[0]["created_at"] or ""
    last_ts = messages[-1]["created_at"] or first_ts

    conv: dict[str, Any] = {
        "id": f"{PROVIDER}:{surface}:{session_id}",
        "provider_name": PROVIDER,
        "source_id": session_id,
        "title": title,
        "created_at": first_ts,
        "updated_at": last_ts,
        "workspace": cwd,
        "messages": messages,
        "metadata": {
            "surface": surface,
            "raw_session_path": str(session_file),
            "session_event_types": sorted({e.get("type") for e in events if e.get("type")}),
            "project_dir_name": project_dir_name,
            "parent_session_id": parent_session_id,
        },
    }
    if agg:
        conv["usage"] = agg
    return conv


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import Claude Code local sessions.")
    parser.add_argument("--projects-dir", type=Path, default=DEFAULT_PROJECTS_DIR)
    parser.add_argument("--out", type=Path, default=Path("data"))
    args = parser.parse_args(argv)

    session_files = sorted(args.projects_dir.rglob("*.jsonl"))
    counts = {SURFACE_MAIN: 0, SURFACE_SUBAGENT: 0}
    skipped = errored = total_msgs = 0
    for sf in session_files:
        surface, parent_id, proj = classify_session(sf, args.projects_dir)
        try:
            conv = import_session(sf, surface, parent_id, proj)
        except Exception as e:
            print(f"[claude_code] error on {sf}: {e}", file=sys.stderr)
            errored += 1
            continue
        if conv is None:
            skipped += 1
            continue
        write_conversation(args.out, surface, conv)
        counts[surface] += 1
        total_msgs += len(conv["messages"])

    print(
        f"[claude_code] imported {counts[SURFACE_MAIN]} main sessions + "
        f"{counts[SURFACE_SUBAGENT]} subagent sessions, skipped {skipped} empty, "
        f"{errored} errored, {total_msgs} messages total"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
