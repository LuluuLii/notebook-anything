"""ClaudeCodeRunner — invokes `claude -p` to call a model and return structured JSON."""

from __future__ import annotations

import json
import subprocess
import time

from .base import RunResult, Spec, parse_json_payload


class ClaudeCodeRunner:
    name = "claude_code"

    def __init__(self, claude_bin: str = "claude", extra_args: list[str] | None = None):
        self.claude_bin = claude_bin
        self.extra_args = extra_args or []

    def run(self, spec: Spec, context: dict, model: str) -> RunResult:
        user_prompt = spec.user_prompt_template.format(**context)
        cmd = [
            self.claude_bin,
            "-p",
            "--no-session-persistence",
            "--output-format=json",
            "--model",
            model,
            "--system-prompt",
            spec.system_prompt,
            *self.extra_args,
            user_prompt,
        ]
        t0 = time.time()
        try:
            proc = subprocess.run(
                cmd, capture_output=True, text=True, timeout=300
            )
        except subprocess.TimeoutExpired:
            return RunResult(
                output=None, raw="", cost_usd=0, duration_s=time.time() - t0,
                input_tokens=0, output_tokens=0, error="timeout",
            )
        duration = time.time() - t0
        if proc.returncode != 0:
            return RunResult(
                output=None, raw=proc.stderr, cost_usd=0, duration_s=duration,
                input_tokens=0, output_tokens=0,
                error=f"exit {proc.returncode}: {proc.stderr[:300]}",
            )
        try:
            envelope = json.loads(proc.stdout)
        except json.JSONDecodeError as e:
            return RunResult(
                output=None, raw=proc.stdout, cost_usd=0, duration_s=duration,
                input_tokens=0, output_tokens=0,
                error=f"envelope not JSON: {e}",
            )
        result_text = envelope.get("result", "") or ""
        usage = envelope.get("usage", {}) or {}
        parsed = parse_json_payload(result_text)
        return RunResult(
            output=parsed,
            raw=result_text,
            cost_usd=float(envelope.get("total_cost_usd") or 0),
            duration_s=duration,
            input_tokens=int(usage.get("input_tokens") or 0),
            output_tokens=int(usage.get("output_tokens") or 0),
            error=None if parsed is not None else "result not parseable as JSON",
        )
