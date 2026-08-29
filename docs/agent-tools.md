# notebook-anything · Agent 工具表面（v20260810 · IA rev v20260825）

> notebook 暴露给底层 agent runner（v1: Claude Code）的工具清单。
> 上下文：[`core-design.md`](./core-design.md) / [`data-model.md`](./data-model.md) / [`memory-schema.md`](./memory-schema.md) / [`runner-contract.md`](./runner-contract.md)

---

## 1. 设计原则

1. **agent 直接写 memory + 强制 audit + 无 undo API**：agent 直接 write facts/intents/insights/skills，每次写入必须 LOG.md 留痕。"撤回"通过追加对话让 agent 重新 write 实现。哲学统一：所有 memory 变更走同一路径。
2. **rules 只能人 promote**：agent **不能直接写 rules/**，只能在复核队列里 propose；用户在练习台 · 待复核 tab 里 4 选 1 触发 promote。
3. **blog 只能人写**：agent read-only；不能 write `data/works/blog/`。
4. **L0 只读**：agent 不能改 conversations / library / raw。
5. **narrative 不暴露写 API**：ephemeral，只能 generate；用户想保留就摘取进 blog。
6. **annotation 是用户写的**：agent 可以 read 用户的 annotation（作为 review queue 权重信号），但不能代写。

---

## 2. 工具清单

### 2.1 Memory 层

#### `notebook_memory_search`

按 kind / tag / 语义 / 关联检索 memory。

```yaml
input:
  query: string?                # 自然语言或关键词
  filter:
    kind: [fact, intent]?       # 限 type
    tags: ["openclaw"]?         # tag 任一匹配
    status: [active, pending]?  # 默认 [active]
    since: 2026-06-01?
    associated_with: <mem_id>?  # 只找和这条关联的
    open_intents_only: bool?    # 只找 status=open 的 intent
  limit: 20
output:
  hits:
    - id: mem_fact_a1b2c3d4
      kind: fact
      title: "..."
      tags: [...]
      confidence: high
      snippet: "..."
      score: 0.87
      evidence_count: 2
      association_hint: "triggered_by mem_intent_xxx"?
```

---

#### `notebook_memory_get`

按 id 拿完整 markdown（frontmatter + body） + 解引 evidence。

```yaml
input:
  id: mem_fact_a1b2c3d4
  expand_evidence: bool         # 是否把 evidence.conv_id 展开成原文段落
output:
  frontmatter: {...}
  body: "..."
  evidence_expanded:
    - kind: conv_turn
      conv_id: ...
      turn: 23
      quote: "..."
      conv_url: "file:///.../conv.html#turn-23"
  associations:                 # 关联层的 memory 简要摘要
    triggers: [{id, title}, ...]
    related: [...]
    contradicts: [...]
```

---

#### `notebook_memory_write`

直接写 memory。**唯一写入路径**（除 rules —— 见 `notebook_promote_to_rule`）。

```yaml
input:
  changes:                      # 一次可写多条（原子）
    - op: create                # create | update | invalidate | archive | discard
      kind: fact                # fact | intent | insight | skill（不能是 rule）
      body: "..."
      frontmatter:
        tags: [...]
        evidence: [...]
        triggers: [...]?        # fact 才有意义
        contradicts: [...]?
        ...
    - op: update
      id: mem_fact_a1b2c3d4
      patch:
        status: invalidated
        superseded_by: <new_id>
  source_signal: extracted | user_correction | consolidation | agent_trace
  rationale: "..."              # 写入原因，进 LOG.md
output:
  written:
    - mem_id: mem_fact_xxx
      op: create
  log_entries: [...]
```

**约束**：
- **不能 create/update kind=rule**（会 error `mem_write_rule_forbidden`）；rules 走 promote
- 每次写入自动追加 `data/memory/LOG.md`
- 同调用里的多条 changes 原子提交
- 冲突（同 id 并发改）→ 后写覆盖 + LOG 记 "overwrite from <prev_state>"

---

#### `notebook_promote_to_rule`

把 pending fact / insight 升级成 rule 并触发 AGENTS.md 重编译。**仅在练习台 · 待复核 tab 的"确认"或"改写"动作后调用**（问答卡 tab 的"我说对了—确认为知识"也走这条路径）。

```yaml
input:
  source_id: mem_insight_e5f6a1b2      # 从谁升级
  edit_kind: confirmed | rewritten | merged
  body_override: "..."?                # rewritten 时给新的 body
  merge_with_rule_id: mem_rule_...?    # merged 时的目标
  promoted_by: user                    # v1 只允许 user
output:
  rule_id: mem_rule_r001
  agents_md_new_version: 8
  log_entry: "..."
```

**副作用**：
1. 写 `data/memory/rules/mem_rule_r001.md`
2. 源 memory 打 `promoted_to_rule: mem_rule_r001`
3. 自动调 `notebook_compile_agents_md`

---

#### `notebook_memory_lint`

健康检查，详见 [`memory-schema.md § 8`](./memory-schema.md)。

```yaml
input:
  scope: all | kind:fact | tag:"openclaw"?
output:
  errors: [...]
  warnings: [...]
  info: [...]
  report_path: data/cache/lint/2026-08-24.md
```

---

### 2.2 Narrative 层

#### `notebook_narrative_generate`

按 template + query 动态生成 narrative HTML。**生成过程有 3 阶段可视化**（对齐 design/v20260825 · 叙事视图工具栏"重新生成"按钮）。

```yaml
input:
  template_kind: time_window | project | query   # 3 模板任一
  query: string?                                   # query 模板必填
  scope:
    time_range: [start, end]?                      # time_window 模板
    project: <project_slug>?                       # project 模板
    tags: [...]?
    mem_ids: [...]?
  cache_strategy: use_or_create | force_regenerate
  stream: bool                                     # true = SSE 流式回传 3 阶段进度
output:
  page_path: data/cache/narratives/<cache_key>.html
  page_url: file://...
  metadata:
    cache_key: <hash>
    template_kind: time_window
    memory_index_version: 47
    mem_ids_used: [...]                            # 该 narrative 引用的所有 mem
    stages_log:                                    # 3 阶段执行痕迹
      - {stage: 选材, at: T0, picked_count: 10, total: 42}
      - {stage: 聚焦, at: T1, kept: 6, dropped: 4}
      - {stage: 写作, at: T2, sections: 3, evidences: 12}
    generated_at: ...
    cache_hit: false
```

**强制约定**（不定模板，但 5 条硬约束）：

- 单页 self-contained HTML；CSS/JS 全 inline；无外部资源
- ≤2MB
- 顶部 meta strip
- 每条 claim 可 hover 出 evidence + conv 跳链，evidence 按 `fact / insight / intent` 分色 chip
- 底部免责 footer + action bar（去练习台处理 N 条 / 看 agent 的技能）
- **右栏常驻证据面板**（v20260825 新增）：段落点选后右栏出对应 evidence 卡；不点也常驻显示当前段落来源

**候选池选材原则**（scope-as-weight，详见 [`data-model.md § 3`](./data-model.md)）：

```
候选池加权：
  scope 内 memory       × 1.5
  scope 外语义相似的    × 0.6  (embedding cosine > 0.75)
  open intents         × 1.3  (永远有资格)
  disputed 状态        × 1.4  (值得被 surface)
  base by kind：fact=1.0, intent=1.5, insight=1.2
```

---

### 2.3 复核 · Review 层（练习台 · 待复核 tab 的后端）

#### `notebook_review_queue`

拉 pending 待复核队列。

```yaml
input:
  filter:
    kind: [fact, insight]?
    since: 2026-08-01?
    min_priority: 0.5?
  order_by: priority | date_desc
  limit: 20
output:
  queue:
    - id: mem_insight_e5f6a1b2
      kind: insight
      title: "..."
      snippet: "..."
      priority: 0.87
      priority_reasons:                # 为什么排这么前
        - "rule candidate (×1.5)"
        - "answers open intent (×1.3)"
        - "3 evidences"
      evidence_count: 3
      annotation_count: 1              # 用户批注过
  total_pending: 42
  progress: {done: 8, total: 50, pct: 0.16}
```

---

#### `notebook_review_act`

执行 4 选 1 复核动作。

```yaml
input:
  memory_id: mem_insight_e5f6a1b2
  action: confirm | rewrite | merge | drop
  rewrite_body: "..."?              # rewrite 时必填
  merge_target: <mem_id>?           # merge 时必填
  create_rule: bool?                # confirm/rewrite 时如果打勾 → 触发 promote_to_rule
output:
  applied: {memory_id, action, new_state}
  rule_created: <mem_rule_...>?     # 若触发 promote
  agents_md_new_version: 8?         # 若触发 recompile
  log_entry: "..."
```

**约束**：
- `confirm` → 状态改 active；若 `create_rule=true` 且是 fact/insight → 触发 promote_to_rule
- `rewrite` → 新建 memory + 原 memory `superseded_by` 新 id + `promoted_from` 反指
- `merge` → 两条合并（evidence 累加、confidence 取 max、tags 并集）
- `drop` → status=discarded（**不删文件**）

---

### 2.4 记忆包 · AGENTS.md 层（技能视图右栏 memory-pack 面板的后端）

#### `notebook_compile_agents_md`

从 `data/memory/rules/` + 未解 intents + 已审 skills 编译成 `AGENTS.md`。

```yaml
input:
  dry_run: bool                        # true = 只返回 diff 不写盘
  include_skills: bool                 # 是否引用 skills（v1.5 才有 skill）
output:
  path: AGENTS.md
  new_version: 8
  diff_summary:
    - "+ 1 rule (mem_rule_r002)"
    - "- 1 open intent resolved (mem_intent_zzz)"
  content_preview: "..."               # 前 500 字符
```

**约束**：
- 编译幂等：同一 memory 状态多次编译产物一致
- **每次编译 = 一个版本**（AGENTS.md 首行注释里带 `<!-- v8 · 2026-08-24 -->`）
- git commit 天然承载 diff 历史

---

### 2.5 Annotation 层

#### `notebook_annotation_write`

用户在 narrative 上做的批注。

```yaml
input:
  annotates: mem_insight_e5f6a1b2      # 挂在哪条 memory 上
  narrative_context: "近 7 日 narrative 的第 2 段"
  body: "..."
  kind: comment | correction | rewrite_proposal
  author: user
output:
  annotation_id: ann_...
  memory_priority_updated: 0.87 → 0.92  # 被批注的 memory 权重提升
```

**触发效果**：
- 存到 `data/annotations/<id>.md`
- 目标 memory 的 `annotations: [...]` 数组追加
- Review queue 权重重新计算

---

### 2.6 L0 / Blog 只读

#### `notebook_conv_get`

按 conv_id + turn 范围拿原文。

```yaml
input:
  conv_id: anthropic:claude_web:0ec...
  turn_range: [20, 30]?
output:
  conv_meta: {title, created_at, surface, ...}
  turns: [{turn, role, text, ...}, ...]
```

---

#### `notebook_blog_search`

按 references / tag 检索 blog（read-only）。

```yaml
input:
  query: string?
  references: [<mem_id>]?
output:
  hits: [{slug, title, updated_at, references[]}, ...]
```

**agent 不能 write blog**（error `blog_write_forbidden`）。

---

## 3. 工具实现位置

```
agent/
└ tools/
    ├ memory.py         # search / get / write / lint
    ├ rule.py           # promote_to_rule
    ├ narrative.py      # generate (含 3 stage pipeline)
    ├ review.py         # queue / act
    ├ agents_md.py      # compile_agents_md
    ├ annotation.py     # annotation_write
    └ conv_blog.py      # conv_get / blog_search (read-only)
```

在 Claude Code 中通过 MCP server 暴露，v1 走 project-local `.claude/settings.local.json`。

---

## 4. 与其他系统的工具对比

| 系统 | 工具集 | 我们对应 |
|---|---|---|
| **OpenClaw memory-wiki** | wiki_status / wiki_search / wiki_get / wiki_apply / wiki_lint | search + get + write + lint |
| **agentmemory (v2)** | 53 MCP tools（observe/remember/consolidate/...） | write（合并 observe/remember）+ review 层显式化 |
| **Karpathy LLM Wiki** | ingest / query / lint | write（含 promote_to_rule）+ narrative_generate + lint |
| **Claude Code Artifacts** | 内部生成 + /share | narrative_generate（3 stage pipeline） |
| **Claude Reflection** | 内部生成（月报） | narrative_generate(time_window) 复用样式 |

**独有工具**：
- `notebook_review_act` — 显式的 4 选 1 复核动作（Karpathy / agentmemory 都没有 review queue 这一层）
- `notebook_promote_to_rule` — 显式的"人签字"动作
- `notebook_compile_agents_md` — rule + intent 编译成 agent-facing 契约文档

---

## 5. 不暴露的能力

- **conv write** — importer 是离线工具
- **blog write** — 人手写
- **rule 直接 create/update**（走 promote_to_rule）
- **narrative persistent write**（narrative 是 ephemeral）
- **cache 操作**（实现细节）
- **user identity / settings**（避免 agent 反向探测）
- **memory hard delete**（永远只 invalidate/archive/discard，不 rm）
- **AGENTS.md 手动编辑**（走 compile_agents_md，避免和 rule 源脱节；如果用户想手动改就直接改 `data/memory/rules/*.md` 然后重编译）

---

## 6. 错误处理

每个工具返回带：

```yaml
error: null | {code, message, hint}
trace_id: <uuid>
duration_ms: 312
warnings: [...]
```

错误码前缀：

- `mem_search_*` / `mem_write_*` / `mem_lint_*`
- `rule_*`：`rule_promote_source_invalid` / `rule_promote_not_pending`
- `narrative_*`：`narrative_no_relevant_memory` / `narrative_render_too_large` / `narrative_unknown_template`
- `review_*`：`review_act_invalid_action` / `review_merge_target_missing`
- `annotation_*`：`annotation_target_not_found`

工具调用日志写 `data/cache/tool-log.jsonl`（git ignored）。
