"""Shared writer for the unified conversation schema (see docs/conversation-schema.md)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

NULL_PARENT_SENTINEL = "00000000-0000-4000-8000-000000000000"


def normalize_parent(p: str | None) -> str | None:
    if p is None or p == NULL_PARENT_SENTINEL:
        return None
    return p


def year_month(iso_ts: str) -> str:
    if iso_ts and len(iso_ts) >= 7:
        return iso_ts[:7]
    return "unknown-date"


def write_conversation(out_root: Path, surface: str, conv: dict[str, Any]) -> Path:
    provider = conv["provider_name"]
    ym = year_month(conv.get("created_at") or "")
    safe_id = conv["id"].replace(":", "_").replace("/", "_")
    target_dir = out_root / "conversations" / provider / surface / ym
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{safe_id}.json"
    target.write_text(json.dumps(conv, ensure_ascii=False, indent=2))
    return target
