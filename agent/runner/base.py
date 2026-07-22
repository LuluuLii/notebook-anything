"""Runner interface — see docs/runner-contract.md."""

from __future__ import annotations

import json
import re
import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol


@dataclass
class Spec:
    name: str
    description: str
    inputs: dict[str, Any]
    outputs: dict[str, Any]
    system_prompt: str
    user_prompt_template: str
    required_capabilities: list[str]

    @classmethod
    def load(cls, path: str | Path) -> "Spec":
        with open(path, "rb") as f:
            raw = tomllib.load(f)
        return cls(
            name=raw["name"],
            description=raw.get("description", ""),
            inputs=raw.get("inputs", {}),
            outputs=raw.get("outputs", {}),
            system_prompt=raw["system_prompt"],
            user_prompt_template=raw["user_prompt_template"],
            required_capabilities=raw.get("required_capabilities", []),
        )


@dataclass
class RunResult:
    output: dict | None
    raw: str
    cost_usd: float
    duration_s: float
    input_tokens: int
    output_tokens: int
    error: str | None = None
    attempts: int = 1


class Runner(Protocol):
    name: str

    def run(self, spec: Spec, context: dict, model: str) -> RunResult: ...


_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.MULTILINE)


def parse_json_payload(raw: str) -> dict | None:
    """Strip code fences / trailing prose and parse JSON.

    Haiku tends to wrap output in ```json ... ```; some models leak prose
    before/after. We try strict parse, then de-fence, then locate the largest
    {...} block.
    """
    raw = raw.strip()
    if not raw:
        return None
    # Strict first.
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass
    # De-fence.
    cleaned = _FENCE_RE.sub("", raw).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass
    # Last resort: find largest top-level {...}.
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        try:
            return json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError:
            return None
    return None
