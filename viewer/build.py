"""Render imported conversations into static HTML pages.

UI goals (after 2026-06-12 feedback iteration):
  1. Group messages into Q+A turns; each turn is a collapsible card with TOC anchor
  2. Tool calls render as a compact strip of pills (default folded); click → right-side drawer
  3. Thinking blocks visually distinct from tools (italic, purple, separate fold style)
     Empty/redacted thinking still rendered as a placeholder for cross-source consistency
  4. Assistant text rendered as markdown client-side (marked.js, CDN with local fallback)
  5. Source summary (Claude web) shown as a callout at the top of conversation page

Output: data/viewer/index.html + data/viewer/conversations/<provider>/<surface>/<id>.html
Shared assets: data/viewer/assets/{viewer.css, viewer.js, marked.min.js}
"""

from __future__ import annotations

import argparse
import html
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

DEFAULT_SRC = Path("data/conversations")
DEFAULT_OUT = Path("data/viewer")
DEFAULT_SIGNALS = Path("data/signals/all.json")
DEFAULT_PROBES = Path("data/probes/knowledge")

KIND_LABEL = {
    "discovery": "发现",
    "mechanism": "机制",
    "tradeoff": "取舍",
    "misconception_corrected": "纠正",
    "open_question": "未解",
}

TOOL_ICONS = {
    "Bash": "🐚",
    "Read": "📖",
    "Edit": "✏️",
    "Write": "📝",
    "Grep": "🔍",
    "Glob": "🔎",
    "WebFetch": "🌐",
    "WebSearch": "🌐",
    "web_search": "🌐",
    "web_fetch": "🌐",
    "Agent": "🤖",
    "Task": "✅",
    "TodoWrite": "📋",
    "ToolSearch": "🔍",
    "Skill": "⚡",
    "artifacts": "📄",
    "ask_user_input_v0": "❓",
}


def esc(s: Any) -> str:
    if s is None:
        return ""
    return html.escape(str(s), quote=True)


def truncate_one_line(s: str, n: int = 80) -> str:
    s = (s or "").strip().split("\n", 1)[0]
    return s[:n] + ("…" if len(s) > n else "")


def tool_icon(name: str) -> str:
    return TOOL_ICONS.get(name, "🔧")


def result_to_text(result: Any) -> tuple[str, int]:
    if isinstance(result, list):
        parts = []
        for b in result:
            if isinstance(b, dict) and b.get("type") == "text":
                parts.append(b.get("text", ""))
            else:
                parts.append(json.dumps(b, ensure_ascii=False))
        body = "\n".join(parts)
    elif isinstance(result, str):
        body = result
    elif result is None:
        body = ""
    else:
        body = json.dumps(result, ensure_ascii=False, indent=2)
    return body, (body.count("\n") + 1 if body else 0)


# ---------- turn grouping ----------

def is_user_text_question(msg: dict) -> bool:
    """True if this user message is a real prompt (has text), not a tool_result return."""
    if msg.get("role") != "user":
        return False
    return any(b.get("type") == "text" and (b.get("text") or "").strip()
               for b in msg.get("content") or [])


def group_into_turns(messages: list[dict]) -> list[dict]:
    """Walk messages and group into turns. Each turn = one user question + all responses."""
    turns: list[dict] = []
    current: dict | None = None
    for msg in messages:
        if is_user_text_question(msg):
            if current is not None:
                turns.append(current)
            current = {"question": msg, "responses": []}
        else:
            if current is None:
                # Conversation that doesn't open with a user message (e.g. system bootstrap).
                current = {"question": None, "responses": []}
            current["responses"].append(msg)
    if current is not None:
        turns.append(current)
    return turns


def turn_question_text(turn: dict) -> str:
    q = turn.get("question")
    if not q:
        return "(no question)"
    for b in q.get("content") or []:
        if b.get("type") == "text" and (b.get("text") or "").strip():
            return b["text"].strip()
    return "(no question text)"


# ---------- block rendering ----------

def collect_tool_results(messages: list[dict]) -> dict[str, dict]:
    """Map tool_call_id → tool_result block across all messages of the conversation."""
    out: dict[str, dict] = {}
    for m in messages:
        for b in m.get("content") or []:
            if b.get("type") == "tool_result":
                tcid = b.get("tool_call_id", "")
                if tcid:
                    out[tcid] = b
    return out


def render_md_block(text: str) -> str:
    """Wrap text in a [data-md] container; marked.js parses textContent at page load."""
    return f'<div class="md" data-md>{esc(text)}</div>'


def render_tool_pill(tool_use: dict, tool_result: dict | None) -> str:
    name = tool_use.get("name", "tool")
    tcid = tool_use.get("tool_call_id", "")
    is_error = bool(tool_result and tool_result.get("is_error"))
    klass = "tool-pill errored" if is_error else "tool-pill"
    return (
        f'<button class="{klass}" type="button" '
        f'data-tool-id="{esc(tcid)}" data-name="{esc(name)}">'
        f'<span class="pill-icon">{tool_icon(name)}</span>'
        f'<span class="pill-name">{esc(name)}</span>'
        f'</button>'
    )


def render_thinking_pill(thinking_id: str, redacted: bool) -> str:
    klass = "tool-pill thinking-pill redacted" if redacted else "tool-pill thinking-pill"
    return (
        f'<button class="{klass}" type="button" '
        f'data-tool-id="{esc(thinking_id)}" data-name="thinking">'
        f'<span class="pill-icon">💭</span>'
        f'<span class="pill-name">thinking</span>'
        f'</button>'
    )


def render_tool_detail_template(tool_use: dict, tool_result: dict | None) -> str:
    name = tool_use.get("name", "tool")
    tcid = tool_use.get("tool_call_id", "")
    args = tool_use.get("arguments")
    args_str = json.dumps(args, ensure_ascii=False, indent=2) if args is not None else "(no arguments)"

    if tool_result is None:
        result_html = '<div class="drawer-section"><h4>Result</h4><pre>(no result captured)</pre></div>'
    else:
        body, lines = result_to_text(tool_result.get("result"))
        is_error = tool_result.get("is_error")
        status = "❌ error" if is_error else f"{lines} line{'s' if lines != 1 else ''}"
        result_html = (
            f'<div class="drawer-section">'
            f'<h4>Result <span style="text-transform:none;font-weight:normal;color:#666;">· {esc(status)}</span></h4>'
            f'<pre>{esc(body)}</pre>'
            f'</div>'
        )

    return (
        f'<template data-tool-id="{esc(tcid)}">'
        f'<div class="drawer-section"><h4>Tool</h4><pre>{esc(name)}</pre></div>'
        f'<div class="drawer-section"><h4>Arguments</h4><pre>{esc(args_str)}</pre></div>'
        f'{result_html}'
        f'</template>'
    )


def render_thinking_template(thinking_id: str, text: str, redacted: bool) -> str:
    if redacted:
        body = (
            '<div class="drawer-section">'
            '<h4>Thinking — redacted by source</h4>'
            '<pre>此处发生了一次推理，但源系统（如 Claude Code main session）只保留了加密签名，未保留思考文本。</pre>'
            '</div>'
        )
    else:
        body = (
            f'<div class="drawer-section"><h4>Thinking ({len(text)} chars)</h4>'
            f'<pre>{esc(text)}</pre></div>'
        )
    return f'<template data-tool-id="{esc(thinking_id)}">{body}</template>'


def iter_response_chunks(
    responses: list[dict],
) -> Iterator[tuple[str, Any]]:
    """Walk all content blocks across responses and yield grouped chunks.

    Yields ("pills", [(kind, block | text)]) | ("text", text_str) | ("placeholder", str).
    Tool_use AND thinking blocks both flow into the same "pills" strip in
    chronological order — text/image/unknown blocks flush the strip.
    """
    pending: list[tuple[str, Any]] = []

    def flush() -> Iterator[tuple[str, Any]]:
        nonlocal pending
        if pending:
            yield ("pills", pending)
            pending = []

    for msg in responses:
        for block in msg.get("content") or []:
            t = block.get("type")
            if t == "tool_use":
                pending.append(("tool", block))
                continue
            if t == "thinking":
                pending.append(("thinking", block.get("text") or ""))
                continue
            if t == "tool_result":
                continue  # paired with tool_use via tool_call_id
            # text / image / unknown → flush the strip
            yield from flush()
            if t == "text":
                text = block.get("text") or ""
                if text.strip():
                    yield ("text", text)
            elif t == "image":
                yield ("placeholder", "[image]")
            else:
                yield ("placeholder", f"[{t} block]")
    yield from flush()


def render_response_chunks(
    responses: list[dict], tool_results_by_id: dict[str, dict], turn_idx: int
) -> tuple[str, list[str]]:
    """Render assistant chunks; also returns the list of detail template HTMLs."""
    parts: list[str] = []
    templates: list[str] = []
    thinking_counter = 0
    for kind, payload in iter_response_chunks(responses):
        if kind == "text":
            parts.append(render_md_block(payload))
        elif kind == "placeholder":
            parts.append(f'<div class="block-placeholder">{esc(payload)}</div>')
        elif kind == "pills":
            pills_html: list[str] = []
            for pkind, pdata in payload:
                if pkind == "tool":
                    tr = tool_results_by_id.get(pdata.get("tool_call_id", ""))
                    pills_html.append(render_tool_pill(pdata, tr))
                    templates.append(render_tool_detail_template(pdata, tr))
                elif pkind == "thinking":
                    thinking_counter += 1
                    thinking_id = f"think-t{turn_idx}-{thinking_counter}"
                    redacted = not (pdata or "").strip()
                    pills_html.append(render_thinking_pill(thinking_id, redacted))
                    templates.append(render_thinking_template(thinking_id, pdata, redacted))
            parts.append(
                f'<div class="strip-wrap">'
                f'<div class="tool-strip">{"".join(pills_html)}</div>'
                f'<button class="strip-toggle" type="button"></button>'
                f'</div>'
            )
    return "".join(parts), templates


def render_turn(turn: dict, idx: int, tool_results_by_id: dict[str, dict]) -> tuple[str, str, list[str]]:
    """Return (html, toc_text, templates)."""
    question = turn["question"]
    q_text = turn_question_text(turn)
    q_short = truncate_one_line(q_text, 80)
    anchor = f"turn-{idx}"
    q_ts = ""
    if question:
        q_ts = (question.get("created_at") or "")[:19].replace("T", " ")

    user_md = render_md_block(q_text) if question else ""
    responses_html, templates = render_response_chunks(turn["responses"], tool_results_by_id, idx)

    user_section = (
        f'<article class="message msg-user">'
        f'<div class="msg-role">user</div>{user_md}</article>'
        if question
        else ""
    )
    assistant_section = (
        f'<article class="message msg-assistant">'
        f'<div class="msg-role">assistant</div>{responses_html}</article>'
        if responses_html
        else ""
    )

    html_str = (
        f'<details class="turn" id="{anchor}" open>'
        f'<summary class="turn-summary">'
        f'<span class="turn-no">#{idx}</span>'
        f'<span class="turn-question">{esc(q_short)}</span>'
        f'<time>{esc(q_ts)}</time>'
        f'</summary>'
        f'<div class="turn-body">{user_section}{assistant_section}</div>'
        f'</details>'
    )
    return html_str, q_short, templates


def render_toc(turn_anchors: list[tuple[str, str]]) -> str:
    items = "\n".join(
        f'<li><a href="#{esc(anchor)}">{esc(text)}</a></li>'
        for anchor, text in turn_anchors
    )
    return (
        f'<aside class="toc"><div class="toc-sticky">'
        f'<h2>大纲（{len(turn_anchors)}）</h2>'
        f'<ol>{items}</ol>'
        f'<div class="toc-actions">'
        f'<button type="button" data-action="collapse-all">全部折叠</button>'
        f'<button type="button" data-action="expand-all">展开</button>'
        f'</div></div></aside>'
    )


def conv_filename(conv: dict) -> str:
    return conv["id"].replace(":", "_") + ".html"


def conv_href_from_index(conv: dict) -> str:
    surface = conv.get("metadata", {}).get("surface") or "unknown"
    return f"conversations/anthropic/{surface}/{conv_filename(conv)}"


def render_conv_insights_panel(insights: list[dict]) -> str:
    """Compact panel shown at top of conv page listing this conv's extracted insights."""
    if not insights:
        return ""
    KIND_ORDER = {
        "misconception_corrected": 0,
        "mechanism": 1,
        "tradeoff": 2,
        "discovery": 3,
        "open_question": 4,
    }
    insights = sorted(insights, key=lambda i: (KIND_ORDER.get(i.get("kind"), 9), (i.get("evidence") or {}).get("turn") or 0))
    items = []
    for ins in insights:
        kind = ins.get("kind") or "discovery"
        label = KIND_LABEL.get(kind, kind)
        turn = (ins.get("evidence") or {}).get("turn")
        anchor = f"#turn-{turn}" if turn else ""
        items.append(
            f'<li class="kind-{esc(kind)}">'
            f'<span class="kind-badge kind-{esc(kind)}">{esc(label)}</span>'
            f'<a href="{esc(anchor)}" class="ins-jump">{esc(ins.get("insight") or "")}</a>'
            f'{"<span class=ins-turn>T-" + esc(turn) + "</span>" if turn else ""}'
            f'</li>'
        )
    return (
        '<section class="conv-insights">'
        '<h2>这次对话沉淀（KnowledgeInsight）</h2>'
        f'<ul class="conv-insight-list">{"".join(items)}</ul>'
        '</section>'
    )


def render_conversation(conv: dict, subagents_here: list[dict], parent_exists: bool, conv_insights: list[dict] | None = None) -> str:
    title = conv.get("title") or "(untitled)"
    surface = conv.get("metadata", {}).get("surface", "")
    created = (conv.get("created_at") or "")[:10]
    msgs = conv.get("messages") or []
    summary = conv.get("metadata", {}).get("source_summary")
    workspace = conv.get("workspace")
    usage = conv.get("usage")
    parent_id = conv.get("metadata", {}).get("parent_session_id")

    tool_results = collect_tool_results(msgs)
    turns = group_into_turns(msgs)

    turn_htmls: list[str] = []
    toc_anchors: list[tuple[str, str]] = []
    all_templates: list[str] = []
    for i, turn in enumerate(turns, 1):
        h, q_short, templates = render_turn(turn, i, tool_results)
        turn_htmls.append(h)
        toc_anchors.append((f"turn-{i}", q_short))
        all_templates.extend(templates)

    summary_html = ""
    if summary:
        summary_html = (
            f'<section class="summary-callout">'
            f'<h2>Source summary</h2><p>{esc(summary)}</p></section>'
        )

    insights_html = render_conv_insights_panel(conv_insights or [])

    meta_parts = [esc(surface), esc(created), f"{len(turns)} turns / {len(msgs)} msgs"]
    if workspace:
        meta_parts.append(f"cwd: <code>{esc(workspace)}</code>")
    if usage:
        meta_parts.append(
            f"tokens: {usage.get('input_tokens', 0):,} in / "
            f"{usage.get('output_tokens', 0):,} out"
        )

    parent_link = ""
    if parent_id:
        if parent_exists:
            href = f"../claude_code/anthropic_claude_code_{esc(parent_id)}.html"
            parent_link = f'<div class="parent-link">↪ subagent of <a href="{href}">parent session</a></div>'
        else:
            parent_link = (
                f'<div class="parent-link">↪ subagent of session '
                f'{esc(parent_id)} (parent not imported)</div>'
            )

    subagent_html = ""
    if subagents_here:
        items = []
        for sa in subagents_here[:50]:
            href = f"../claude_code_subagent/{conv_filename(sa)}"
            items.append(
                f'<li><a href="{href}">'
                f'{esc(truncate_one_line(sa.get("title") or "(untitled)", 110))}</a></li>'
            )
        more = (
            f'<li style="color:#888;">… {len(subagents_here) - 50} more</li>'
            if len(subagents_here) > 50
            else ""
        )
        subagent_html = (
            f'<section class="subagents"><div class="subagents-card">'
            f'<h2>↳ {len(subagents_here)} subagent sessions</h2>'
            f'<ul>{"".join(items)}{more}</ul></div></section>'
        )

    toc_html = render_toc(toc_anchors)
    drawer_html = (
        '<aside class="tool-drawer" id="tool-drawer" aria-hidden="true">'
        '<div class="drawer-header"><span>tool</span>'
        '<button type="button" class="drawer-close" aria-label="close">×</button>'
        '</div><div class="drawer-body"></div></aside>'
    )
    templates_html = '<div hidden id="tool-details">' + "".join(all_templates) + "</div>"

    return f"""<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} — notebook-anything</title>
<link rel="stylesheet" href="../../../assets/viewer.css">
</head>
<body>
<header class="page-header">
<nav><a href="../../../index.html">← all conversations</a></nav>
<h1>{esc(title)}</h1>
<div class="meta">{" · ".join(meta_parts)}</div>
</header>
{parent_link}
<div class="layout">
<main class="content">
{summary_html}
{insights_html}
{"".join(turn_htmls)}
</main>
{toc_html}
</div>
{subagent_html}
{drawer_html}
{templates_html}
<script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
<script>if(typeof marked==='undefined'){{document.write('<script src="../../../assets/marked.min.js"><\\/script>');}}</script>
<script src="../../../assets/viewer.js"></script>
</body>
</html>"""


def load_signals(path: Path) -> list[dict]:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text())
    except Exception:
        return []


def load_probes(path: Path) -> list[dict]:
    """Load all knowledge probes. Returns list of {conv_id, conv_title, conv_path,
    insights[], created_at?}."""
    if not path.exists():
        return []
    out = []
    for f in sorted(path.glob("*.json")):
        try:
            p = json.loads(f.read_text())
        except Exception:
            continue
        insights = (p.get("output") or {}).get("insights") or []
        if not insights:
            continue
        out.append(
            {
                "conv_id": p.get("conv_id"),
                "conv_title": p.get("title"),
                "insights": insights,
            }
        )
    return out


def normalize_domain_tag(tag: str) -> str:
    """Lowercase + collapse whitespace to make grouping more forgiving."""
    return " ".join((tag or "").lower().split())


def relative_time(ts: str, now: datetime) -> str:
    if not ts:
        return ""
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except Exception:
        return ts[:10]
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    delta = now - dt
    days = delta.days
    if days < 0:
        return ts[:10]
    if days < 1:
        h = delta.seconds // 3600
        return f"{h} 小时前" if h else "刚刚"
    if days < 7:
        return f"{days} 天前"
    if days < 30:
        return f"{days // 7} 周前"
    if days < 365:
        return f"{days // 30} 个月前"
    return f"{days // 365} 年前"


def render_index_insights(convs: list[dict], probes: list[dict]) -> str:
    """Primary index — Tier 1 view as 具体认知断言 (KnowledgeInsight).

    Insights are grouped by normalized domain_tag; within each group, sorted by
    kind priority (misconception_corrected first), then by conv created_at desc.
    """
    conv_by_id = {c["id"]: c for c in convs}

    KIND_ORDER = {
        "misconception_corrected": 0,
        "mechanism": 1,
        "tradeoff": 2,
        "discovery": 3,
        "open_question": 4,
    }

    # Flatten and join with conv metadata.
    rows = []
    for p in probes:
        conv = conv_by_id.get(p["conv_id"])
        if conv is None:
            continue
        surface = conv.get("metadata", {}).get("surface", "unknown")
        href_base = f"conversations/anthropic/{surface}/{conv['id'].replace(':', '_')}.html"
        created = (conv.get("created_at") or "")[:10]
        for ins in p["insights"]:
            tag_raw = ins.get("domain_tag") or "(no tag)"
            tag = normalize_domain_tag(tag_raw)
            rows.append({
                "tag_raw": tag_raw,
                "tag_norm": tag,
                "insight": ins.get("insight") or "",
                "kind": ins.get("kind") or "discovery",
                "prior_belief": ins.get("prior_belief"),
                "evidence_turn": (ins.get("evidence") or {}).get("turn"),
                "evidence_quote": (ins.get("evidence") or {}).get("quote") or "",
                "conv_id": conv["id"],
                "conv_title": conv.get("title") or "(untitled)",
                "conv_surface": surface,
                "conv_created": created,
                "conv_href": href_base,
            })

    # Group by normalized tag.
    by_tag: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        by_tag[r["tag_norm"]].append(r)

    # Sort tags: by total insights desc, then by alpha.
    sorted_tags = sorted(by_tag.items(), key=lambda kv: (-len(kv[1]), kv[0]))

    def render_insight_card(r: dict) -> str:
        kind = r["kind"]
        label = KIND_LABEL.get(kind, kind)
        turn = r["evidence_turn"]
        anchor = f"#turn-{turn}" if turn else ""
        evidence_html = ""
        if r["evidence_quote"]:
            evidence_html = (
                f'<blockquote class="evidence">{esc(r["evidence_quote"])}</blockquote>'
            )
        prior_html = ""
        if r["prior_belief"]:
            prior_html = (
                f'<div class="prior-belief"><span class="pb-label">之前以为：</span>'
                f'{esc(r["prior_belief"])}</div>'
            )
        meta_html = (
            f'<div class="ins-meta">'
            f'<span class="src-conv"><a href="{r["conv_href"]}{anchor}">'
            f'{esc(truncate_one_line(r["conv_title"], 60))}</a></span>'
            f'<span class="src-date">{esc(r["conv_created"])}</span>'
            f'<span class="tag tag-{esc(r["conv_surface"])}">{esc(r["conv_surface"])}</span>'
            f'{"<span class=src-turn>T-" + esc(turn) + "</span>" if turn else ""}'
            f'</div>'
        )
        return (
            f'<article class="insight-card kind-{esc(kind)}">'
            f'<div class="ins-head">'
            f'<span class="kind-badge kind-{esc(kind)}">{esc(label)}</span>'
            f'<p class="ins-text">{esc(r["insight"])}</p>'
            f'</div>'
            f'{prior_html}'
            f'{evidence_html}'
            f'{meta_html}'
            f'</article>'
        )

    sections = []
    for tag_norm, items in sorted_tags:
        items.sort(key=lambda r: (KIND_ORDER.get(r["kind"], 9), r["conv_created"]), reverse=False)
        # Use most-common raw casing for display.
        raw_counts: dict[str, int] = defaultdict(int)
        for it in items:
            raw_counts[it["tag_raw"]] += 1
        display_tag = max(raw_counts.items(), key=lambda kv: kv[1])[0]
        kind_counts: dict[str, int] = defaultdict(int)
        for it in items:
            kind_counts[it["kind"]] += 1
        counts_html = " · ".join(
            f'<span class="kc kc-{k}">{KIND_LABEL.get(k,k)} {v}</span>'
            for k in ("misconception_corrected", "mechanism", "tradeoff", "discovery", "open_question")
            if (v := kind_counts.get(k))
        )
        cards = "".join(render_insight_card(r) for r in items)
        sections.append(
            f'<section class="domain-section" data-tag="{esc(tag_norm)}">'
            f'<header class="domain-head"><h2>{esc(display_tag)}</h2>'
            f'<span class="domain-meta">{len(items)} insights · {counts_html}</span>'
            f'</header>'
            f'<div class="insight-grid">{cards}</div>'
            f'</section>'
        )

    user_authored = sum(
        1 for c in convs
        if c.get("metadata", {}).get("surface") in ("claude_web", "claude_code")
    )
    total_insights = len(rows)
    total_corrections = sum(1 for r in rows if r["kind"] == "misconception_corrected")
    total_open = sum(1 for r in rows if r["kind"] == "open_question")

    summary_strip = (
        f'<div class="summary-strip">'
        f'<span><strong>{total_insights}</strong> 条认知断言</span>'
        f'<span><strong>{len(by_tag)}</strong> 个领域</span>'
        f'<span><strong>{total_corrections}</strong> 个被纠正的认知</span>'
        f'<span><strong>{total_open}</strong> 个未解之问</span>'
        f'<span class="src-stat">来源 <strong>{len(probes)}</strong>/{user_authored} 个会话</span>'
        f'</div>'
    )

    return f"""<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>notebook-anything · 认知断言</title>
<link rel="stylesheet" href="assets/viewer.css">
</head>
<body class="index-insights-page">
<header class="index-head">
<h1>认知断言（Tier 1）</h1>
<p class="index-sub">按领域聚合 · <a href="clusters.html">naive 主题视图 →</a> · <a href="archive.html">按时间查看（考古）→</a></p>
{summary_strip}
</header>
<main class="domain-list">
{"".join(sections) if sections else "<p>暂无 insight（先跑 <code>python -m agent.run_all_probes</code>）</p>"}
</main>
</body>
</html>"""


def render_index_clusters(convs: list[dict], signals: list[dict]) -> str:
    """Primary index — Tier 1 view: topic cards aggregating conversations by signal.

    Sources are scoped to the corpus we actually have; signals whose every source
    has gone missing are dropped silently.
    """
    conv_by_id = {c["id"]: c for c in convs}
    now = datetime.now(timezone.utc)

    pending = [s for s in signals if s.get("status", "pending") == "pending"]
    pending.sort(key=lambda s: -s.get("count", 0))

    user_authored = sum(
        1 for c in convs
        if c.get("metadata", {}).get("surface") in ("claude_web", "claude_code")
    )

    cards: list[str] = []
    for sig in pending:
        topic = sig.get("topic", "")
        sources = [s for s in sig.get("sources", []) if s["conversation_id"] in conv_by_id]
        if not sources:
            continue
        last_seen_rel = relative_time(sig.get("last_seen", ""), now)
        items: list[str] = []
        preview_limit = 4
        for s in sources[:preview_limit]:
            c = conv_by_id[s["conversation_id"]]
            surface = c.get("metadata", {}).get("surface", "unknown")
            href = f"conversations/anthropic/{surface}/{c['id'].replace(':', '_')}.html"
            title = c.get("title") or "(untitled)"
            ts = (c.get("created_at") or "")[:10]
            items.append(
                f'<li><a href="{href}">{esc(truncate_one_line(title, 80))}</a>'
                f'<span class="src-meta">{esc(ts)} · <span class="tag tag-{esc(surface)}">{esc(surface)}</span></span></li>'
            )
        rest_items: list[str] = []
        for s in sources[preview_limit:]:
            c = conv_by_id[s["conversation_id"]]
            surface = c.get("metadata", {}).get("surface", "unknown")
            href = f"conversations/anthropic/{surface}/{c['id'].replace(':', '_')}.html"
            title = c.get("title") or "(untitled)"
            ts = (c.get("created_at") or "")[:10]
            rest_items.append(
                f'<li><a href="{href}">{esc(truncate_one_line(title, 80))}</a>'
                f'<span class="src-meta">{esc(ts)} · <span class="tag tag-{esc(surface)}">{esc(surface)}</span></span></li>'
            )
        rest_html = ""
        if rest_items:
            rest_html = (
                f'<details class="topic-more"><summary>+ {len(rest_items)} more</summary>'
                f'<ul>{"".join(rest_items)}</ul></details>'
            )
        cards.append(
            f'<article class="topic-card" data-signal-id="{esc(sig.get("id", ""))}">'
            f'<header class="topic-card-head">'
            f'<h3 class="topic-name">{esc(topic)}</h3>'
            f'<span class="topic-count">{len(sources)} 次</span>'
            f'<span class="topic-last">{esc(last_seen_rel)}</span>'
            f'</header>'
            f'<ul class="topic-sources">{"".join(items)}</ul>'
            f'{rest_html}'
            f'</article>'
        )

    return f"""<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>notebook-anything</title>
<link rel="stylesheet" href="assets/viewer.css">
</head>
<body class="index-clusters-page">
<header class="index-head">
<h1>notebook-anything</h1>
<p class="index-sub">{len(cards)} topics · {user_authored} conversations · <a href="archive.html">按时间查看（考古）→</a></p>
<p class="naive-note">v0 naive review（CJK n-gram + 英文词频，过滤起手语）；后续会换成 Claude Code 上跑 LLM 实体抽取。</p>
</header>
<main class="topic-grid">
{"".join(cards)}
</main>
</body>
</html>"""


def render_archive(convs: list[dict], hide_subagents: bool) -> str:
    """Chronological archive — the previous-style index, now demoted to /archive.html."""
    visible = [
        c for c in convs
        if not (hide_subagents and c.get("metadata", {}).get("surface") == "claude_code_subagent")
    ]
    by_ym: dict[str, list[dict]] = defaultdict(list)
    for c in visible:
        ym = (c.get("created_at") or "unknown")[:7]
        by_ym[ym].append(c)

    sections = []
    for ym in sorted(by_ym.keys(), reverse=True):
        entries = sorted(by_ym[ym], key=lambda x: x.get("created_at") or "", reverse=True)
        items = []
        for c in entries:
            surface = c.get("metadata", {}).get("surface") or ""
            title = c.get("title") or "(untitled)"
            ts = (c.get("created_at") or "")[:10]
            href = conv_href_from_index(c)
            summary = c.get("metadata", {}).get("source_summary") or ""
            preview = truncate_one_line(summary, 240) if summary else ""
            msg_count = len(c.get("messages") or [])
            preview_html = f'<div class="preview">{esc(preview)}</div>' if preview else ""
            items.append(
                f'<div class="index-entry">'
                f'<a href="{href}">{esc(title)}</a>'
                f'<span class="tag tag-{esc(surface)}">{esc(surface)}</span>'
                f'<span style="color:#888;font-size:0.85em;"> · {esc(ts)} · {msg_count} msgs</span>'
                f'{preview_html}</div>'
            )
        sections.append(
            f'<section class="index-section"><h2>{esc(ym)}</h2>{"".join(items)}</section>'
        )

    hidden_note = ""
    if hide_subagents:
        n = sum(
            1 for c in convs
            if c.get("metadata", {}).get("surface") == "claude_code_subagent"
        )
        if n:
            hidden_note = (
                f'<div class="meta">{n} subagent sessions hidden — '
                f'rerun with <code>--include-subagents</code> to show.</div>'
            )

    return f"""<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>archive — notebook-anything</title>
<link rel="stylesheet" href="assets/viewer.css">
</head>
<body class="index-page">
<nav><a href="index.html">← 主题视图</a></nav>
<h1>按时间查看（考古）</h1>
<div class="meta">{len(visible)} conversations</div>
{hidden_note}
{"".join(sections)}
</body>
</html>"""


def load_all_conversations(root: Path) -> list[dict]:
    convs = []
    for jf in root.rglob("*.json"):
        try:
            with jf.open() as f:
                convs.append(json.load(f))
        except Exception as e:
            print(f"skip {jf}: {e}")
    return convs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", type=Path, default=DEFAULT_SRC)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--signals", type=Path, default=DEFAULT_SIGNALS)
    parser.add_argument("--probes", type=Path, default=DEFAULT_PROBES)
    parser.add_argument(
        "--include-subagents",
        action="store_true",
        help="include subagent sessions in the archive (default: hidden)",
    )
    args = parser.parse_args(argv)

    print(f"loading conversations from {args.src} ...")
    convs = load_all_conversations(args.src)
    signals = load_signals(args.signals)
    probes = load_probes(args.probes)
    print(f"loaded {len(convs)} conversations, {len(signals)} signals, {len(probes)} probes")

    probes_by_conv = {p["conv_id"]: p["insights"] for p in probes}

    subagents_by_parent: dict[str, list[dict]] = defaultdict(list)
    main_session_ids: set[str] = set()
    for c in convs:
        surface = c.get("metadata", {}).get("surface")
        if surface == "claude_code_subagent":
            pid = c.get("metadata", {}).get("parent_session_id")
            if pid:
                subagents_by_parent[pid].append(c)
        elif surface == "claude_code":
            main_session_ids.add(c.get("source_id", ""))

    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "assets").mkdir(exist_ok=True)

    rendered = 0
    for c in convs:
        surface = c.get("metadata", {}).get("surface") or "unknown"
        target_dir = args.out / "conversations" / "anthropic" / surface
        target_dir.mkdir(parents=True, exist_ok=True)
        subagents_here = subagents_by_parent.get(c.get("source_id"), [])
        parent_id = c.get("metadata", {}).get("parent_session_id")
        parent_exists = bool(parent_id and parent_id in main_session_ids)
        target = target_dir / conv_filename(c)
        conv_insights = probes_by_conv.get(c.get("id"), [])
        target.write_text(render_conversation(c, subagents_here, parent_exists, conv_insights))
        rendered += 1

    (args.out / "index.html").write_text(render_index_insights(convs, probes))
    (args.out / "clusters.html").write_text(render_index_clusters(convs, signals))
    (args.out / "archive.html").write_text(
        render_archive(convs, hide_subagents=not args.include_subagents)
    )

    print(f"rendered {rendered} conversation pages + index (Tier 1 insights) + clusters + archive")
    print(f"open: file://{(args.out / 'index.html').resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
