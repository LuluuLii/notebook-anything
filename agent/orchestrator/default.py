"""Default orchestrator — maps spec_name → (runner, model, retries).

Decoupled from runner/spec so we can swap policy without touching prompts.
"""

from __future__ import annotations

from dataclasses import dataclass

from ..runner.base import RunResult, Spec


@dataclass
class Policy:
    model: str
    max_attempts: int = 1


DEFAULT_POLICIES: dict[str, Policy] = {
    "knowledge_probe": Policy(model="haiku", max_attempts=2),
    "knowledge_journey": Policy(model="sonnet", max_attempts=1),
    "skill_extract": Policy(model="haiku", max_attempts=2),
}


def dispatch(spec: Spec, context: dict, runner, policies: dict[str, Policy] | None = None) -> RunResult:
    policies = policies or DEFAULT_POLICIES
    pol = policies.get(spec.name) or Policy(model="haiku")
    last: RunResult | None = None
    for attempt in range(1, pol.max_attempts + 1):
        last = runner.run(spec, context, pol.model)
        last.attempts = attempt
        if last.output is not None:
            return last
    return last  # type: ignore[return-value]
