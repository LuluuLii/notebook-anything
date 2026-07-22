"""Import Claude web export (`conversations.json` inside the export zip) into the unified schema."""

from __future__ import annotations

import argparse
import json
import sys
import zipfile
from pathlib import Path
from typing import Any

from .schema import normalize_parent, write_conversation

PROVIDER = "anthropic"
SURFACE = "claude_web"


def map_content_block(block: dict[str, Any]) -> dict[str, Any]:
    t = block.get("type")
    if t == "text":
        return {"type": "text", "text": block.get("text", "")}
    if t == "thinking":
        return {"type": "thinking", "text": block.get("thinking", "") or block.get("text", "")}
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
    # token_budget / image / file / unknown — pass through, viewer can decide
    passthrough = {k: v for k, v in block.items() if k != "type"}
    return {"type": t or "unknown", **passthrough}


def map_message(msg: dict[str, Any]) -> dict[str, Any]:
    role = "user" if msg.get("sender") == "human" else "assistant"
    blocks = msg.get("content") or []
    if not blocks and msg.get("text"):
        blocks = [{"type": "text", "text": msg["text"]}]
    return {
        "id": msg["uuid"],
        "parent_id": normalize_parent(msg.get("parent_message_uuid")),
        "role": role,
        "created_at": msg.get("created_at", ""),
        "content": [map_content_block(b) for b in blocks],
        "metadata": {
            "claude_web_attachments": msg.get("attachments") or [],
            "claude_web_files": msg.get("files") or [],
        },
        "raw": msg,
    }


def map_conversation(conv: dict[str, Any]) -> dict[str, Any] | None:
    msgs = conv.get("chat_messages") or []
    if not msgs:
        return None
    return {
        "id": f"{PROVIDER}:{SURFACE}:{conv['uuid']}",
        "provider_name": PROVIDER,
        "source_id": conv["uuid"],
        "title": conv.get("name") or "",
        "created_at": conv.get("created_at", ""),
        "updated_at": conv.get("updated_at", ""),
        "messages": [map_message(m) for m in msgs],
        "metadata": {
            "surface": SURFACE,
            "source_summary": conv.get("summary"),
            "account_uuid": (conv.get("account") or {}).get("uuid"),
        },
    }


def load_conversations(input_path: Path) -> list[dict[str, Any]]:
    if input_path.suffix == ".zip":
        with zipfile.ZipFile(input_path) as zf:
            with zf.open("conversations.json") as f:
                return json.load(f)
    if input_path.is_dir():
        with (input_path / "conversations.json").open() as f:
            return json.load(f)
    with input_path.open() as f:
        return json.load(f)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import Claude web export.")
    parser.add_argument("input", type=Path, help="Path to export zip, extracted dir, or conversations.json")
    parser.add_argument("--out", type=Path, default=Path("data"), help="Output root (default: data)")
    args = parser.parse_args(argv)

    raw_convs = load_conversations(args.input)
    imported = skipped = total_msgs = 0
    for raw in raw_convs:
        conv = map_conversation(raw)
        if conv is None:
            skipped += 1
            continue
        write_conversation(args.out, SURFACE, conv)
        imported += 1
        total_msgs += len(conv["messages"])

    print(f"[claude_web] imported {imported} conversations, skipped {skipped} empty, {total_msgs} messages total")
    return 0


if __name__ == "__main__":
    sys.exit(main())
