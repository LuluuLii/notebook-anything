# notebook-anything · Memory Schema（v20260810 · IA rev v20260825）

> 字段级 schema —— **与抽取策略解耦**。上下文：[`core-design.md`](./core-design.md) / [`data-model.md`](./data-model.md)。

---

## 1. 存储形态

每条 memory item = 一个 markdown 文件，path 决定 type：

```
data/memory/
├ facts/<id>.md      # 多源可验证断言（agent 从 conv 抽）
├ intents/<id>.md    # 用户问题/目标，带 pending/resolved 状态
├ insights/<id>.md   # 跨 fact 派生/统计（独立 pass）
├ rules/<id>.md      # 人复核 promoted 的 fact/insight → 写进 AGENTS.md
└ skills/<id>.md     # agent 执行 trace 凝练的做法
```

blog 单独：

```
data/works/blog/<slug>.md    # 人手写，不在 memory/
```

annotations 单独（batter 挂在 memory 上）：

```
data/annotations/<id>.md
```

**frontmatter 是真源**；body 是给人和 agent 读的自然语言。

---

## 2. ID 规则

```
mem_<type-prefix>_<8-hex>
```

- `mem_fact_a1b2c3d4`
- `mem_intent_...`
- `mem_insight_...`
- `mem_rule_...`
- `mem_skill_...`

`8-hex = sha1(canonical_content_normalized)[:8]`，同样内容重抽产生同 id → 天然幂等去重。

---

## 3. 通用 frontmatter（所有 memory 类型共用）

```yaml
---
# === 身份 ===
id: mem_fact_a1b2c3d4
type: fact                # fact | intent | insight | rule | skill
status: active            # active | pending | disputed | invalidated | archived | discarded

# === OKF v0.1 兼容 ===
title: "..."              # ≤80 字符摘要，可自动从 body 取
description: ""           # 可选一句话概述
tags: ["openclaw memory", "compaction"]
timestamp: 2026-08-24T10:00:00Z          # = updated_at

# === 时间（bitemporal）===
event_time: 2026-05-12T16:23:00Z         # 首次在 conv 里被讨论
ingestion_time: 2026-08-24T10:00:00Z     # 何时抽取/写入
updated_at: 2026-08-24T10:00:00Z

# === 证据链（至少 1 条）===
evidence:
  - kind: conv_turn      # conv_turn | conv_quote | lib_file | lib_url | web_search | execution_trace
    conv_id: anthropic:claude_web:0ec...
    turn: 23
    quote: "verbatim..."
    confidence: high     # high | medium | low
confidence: high         # 整条 memory 的可信度（默认 max(evidence.confidence)）
source_signal: extracted # extracted | user_correction | consolidation | user_promotion | agent_trace
extractor: claude_code/sonnet@fact_extract_v3

# === 关联层（v1 一等公民）===
triggers: []             # fact 触发/回答了哪些 intent（fact 才有）
triggered_by: []         # intent 被哪些 fact 部分回答（intent 才有）
related: []              # 弱主题关联
contradicts: []          # 并列冲突（都可能对）
supersedes: []           # 我替代了哪些旧的
superseded_by: null      # 我被谁替代
derived_from: []         # insight 从哪些 fact/intent 派生
promoted_from: null      # rule 从哪个 fact/insight 升级

# === 反向引用（build 时维护，手写为空）===
references: []           # 哪些 blog / narrative 引用了我
last_referenced_at: null # 最后一次被引用（freshness 用）

# === annotations ===
annotations: []          # 用户批注 id 列表（详见 § 6）
---

<body markdown>
```

**必填字段**：`id / type / status / title / tags / timestamp / event_time / ingestion_time / updated_at / evidence / confidence / source_signal / extractor`

---

## 4. 各类型的扩展字段与 body 约定

### 4.1 `fact` · 多源可验证断言

**扩展 frontmatter**：无（confidence 已通用）

**body 约定**：
- 完整陈述句，**≤120 字符**目标
- 不含装饰性连接词
- 不以"用户"、"我"开头（fact 是抽象后的客观陈述）

**例**：

```markdown
---
id: mem_fact_a1b2c3d4
type: fact
status: active
title: "OpenClaw 抽取依赖 compaction-driven flush，短会话不触发"
tags: ["openclaw memory"]
event_time: 2026-05-12T16:23:00Z
evidence:
  - kind: conv_turn
    conv_id: anthropic:claude_web:0ec...
    turn: 23
    quote: "OpenClaw 的抽取本质上是'在被遗忘之前最后一搏'..."
    confidence: high
confidence: high
source_signal: extracted
triggers: [mem_intent_zzzzzzzz]     # 回答了这个 intent
---

OpenClaw 抽取靠 compaction-driven flush，短会话不触发，导致写入稀少。
```

### 4.2 `intent` · 用户问题 / 目标

**扩展 frontmatter**：

```yaml
question_kind: open           # open | parked | resolved
last_revisited: 2026-06-15T...  # 用户最近触碰这个 intent 的时间
resolution_summary: ""        # resolved 时填一句话总结（可选）
```

**body 约定**：
- 必须是问句 or "待验证 X"
- 一句话明确"我还不知道 / 我还没决定 / 我假设但没验证"什么

**例**：

```markdown
---
id: mem_intent_99aabbcc
type: intent
status: active
title: "agent 多 session 之间的记忆切换怎么测"
tags: ["agent memory benchmark"]
question_kind: open
event_time: 2026-06-14T07:48:00Z
last_revisited: 2026-06-14T07:48:00Z
evidence:
  - kind: conv_turn
    conv_id: anthropic:claude_code:a8c...
    turn: 14
    quote: "session 之间的记忆切换怎么测？"
    confidence: high
confidence: medium
source_signal: extracted
triggered_by: []              # 还没被回答
---

agent 多 session 之间的记忆切换 / 一致性 / 漂移，目前还没找到合适的 benchmark 测法。
```

### 4.3 `insight` · 跨 fact 派生 / 统计观察

**扩展 frontmatter**：

```yaml
derivation_kind: statistical  # statistical | pattern | correlation | anomaly
derivation_window: 30d        # 从多长时间窗口的 fact 派生
sample_size: 7                # 派生用了几条 fact
```

**body 约定**：
- 陈述"你 X 倾向于 Y，实际数据 Z"这种反直觉观察
- 或"N 次同类事件里 M 次表现出 X"
- 必须能追溯到 `derived_from` 列出的 facts

**例**：

```markdown
---
id: mem_insight_e5f6a1b2
type: insight
status: pending           # 待人复核
title: "你倾向先怀疑网络，实际 5/7 出在权限"
tags: ["debugging pattern"]
derivation_kind: statistical
derivation_window: 30d
sample_size: 7
event_time: 2026-08-06T00:00:00Z
evidence:
  - kind: execution_trace
    quote: "近 30 日同类问题 7 次，权限占 5"
    confidence: high
confidence: high
source_signal: consolidation
derived_from: [mem_fact_xx1, mem_fact_xx2, mem_fact_xx3, ...]
---

你倾向于先怀疑网络方向，但近一个月同类问题 7 次里有 5 次出在权限配置。
```

### 4.4 `rule` · 用户 promoted 的规则

**扩展 frontmatter**：

```yaml
promoted_by: user             # user | (future) agent-suggested
promoted_at: 2026-08-05T14:23:00Z
promoted_from: mem_insight_e5f6a1b2  # 从哪个 insight 或 fact 升级
edit_kind: confirmed          # confirmed | rewritten | merged
compiled_into_agents_md_version: 7   # 当前被哪个 AGENTS.md 版本收录
precision:
  applied_count: 0            # agent 复用了几次
  success_count: 0            # 其中成功的
  status: fresh               # fresh | verified | needs_refinement
```

**body 约定**：
- 祈使句或规则式陈述
- 语气比 fact 更"决策式"
- 目标是能被 agent 直接遵守

**例**：

```markdown
---
id: mem_rule_r001
type: rule
status: active
title: "只读诊断类命令在宿主执行，凭据不进沙箱"
tags: ["sandbox", "credential"]
event_time: 2026-08-05T14:23:00Z
evidence:
  - kind: conv_turn
    conv_id: anthropic:claude_code:...
    turn: 7
    quote: "沙箱内 keyring 不可读..."
    confidence: high
confidence: high
source_signal: user_promotion
promoted_by: user
promoted_at: 2026-08-05T14:23:00Z
promoted_from: mem_insight_e5f6a1b2
edit_kind: rewritten
compiled_into_agents_md_version: 7
precision:
  applied_count: 4
  success_count: 4
  status: verified
---

只读诊断类命令（日志、diff、状态查询）一律在宿主执行；凭据永不进沙箱。
```

### 4.5 `skill` · agent 执行 trace 凝练

**扩展 frontmatter**：

```yaml
trigger_pattern: "遇到 sandboxed exec 失败且日志显示 keyring 拒绝"
signature: |                  # 步骤模板，参数用 <PLACEHOLDER>
  1. 检查 <cmd> 是否 read-only
  2. 若是：从宿主执行 <cmd> 而不是 sandbox
  3. 记录 <sandbox_id> 和 <error> 到 rule library
reuse:
  reviewed: false             # 人是否审过
  applied_count: 0
  success_count: 0
source_execution_traces:      # 从哪些 agent 执行归档来
  - trace_id: t_20260805_1423
    outcome: success
```

**body 约定**：
- 描述"何时用 / 怎么做 / 期望结果"
- 是可复用的执行模式，不是一次性 fact

**例**：

```markdown
---
id: mem_skill_s001
type: skill
status: pending
title: "排查沙箱内凭据失败的 SOP"
tags: ["sandbox", "sop"]
event_time: 2026-08-05T00:00:00Z
evidence:
  - kind: execution_trace
    quote: "3 次沙箱失败均在切到宿主执行后解决"
    confidence: high
confidence: high
source_signal: agent_trace
trigger_pattern: "sandboxed exec 失败且日志显示 keyring 拒绝"
reuse:
  reviewed: false
  applied_count: 3
  success_count: 3
---

## When to use
sandboxed exec 失败且日志显示 keyring 或 credential 拒绝。

## Steps
1. 确认 `<cmd>` 是否为 read-only（日志 / diff / status 类）。
2. 若是：改从宿主执行 `<cmd>`；不重试 sandbox 版本。
3. 记录 `<sandbox_id>` 和 `<error>` 到 rule library（供后续 fact 抽取）。

## Expected outcome
100% 成功率（3/3 已复用）。
```

---

## 5. 关联层字段矩阵

不同 type 支持不同的关联字段（避免语义混乱）：

| 关联 | fact | intent | insight | rule | skill |
|---|---|---|---|---|---|
| `triggers` | ✓ (答问) | – | – | – | – |
| `triggered_by` | – | ✓ (被答) | – | – | – |
| `related` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `contradicts` | ✓ | – | ✓ | ✓ | – |
| `supersedes` / `superseded_by` | ✓ | – | ✓ | ✓ | ✓ |
| `derived_from` | – | – | ✓ | – | – |
| `promoted_from` | – | – | – | ✓ | – |

---

## 6. Annotations · 用户在 narrative 上写的批注

annotation 是独立文件，通过 `annotates` 字段挂在 memory 上（一条 memory 可有多个批注）。

**目录**：`data/annotations/<id>.md`

**frontmatter**：

```yaml
---
id: ann_2026080514_a1b2
annotates: mem_insight_e5f6a1b2   # 挂在这条 memory 上
narrative_context: "近 7 日 narrative 的第 2 段"
created_at: 2026-08-05T14:23:00Z
author: user
kind: comment                     # comment | correction | rewrite_proposal
---

别写成"沙箱问题"。真正的规则是：只读诊断类命令一律在宿主执行，凭据永不进沙箱。这条要进 memory。
```

**触发效果**：批注保存后会自动**提升 review queue 权重**（被批注 = 有信号该被认真看）。

---

## 7. 生命周期与 promotion 状态机

```
                          ┌─ status ─┐
                          │          │
      抽取 ─────────────▶ │ pending  │
                          │          │
                          └────┬─────┘
                               │
     ┌──────────┬──────────────┼──────────────┐
     │          │              │              │
   confirm   rewrite         merge          drop
     │          │              │              │
     ▼          ▼              ▼              ▼
┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────┐
│  active  │ │ active   │ │ active   │ │ discarded │
│  (rule?  │ │ (new id, │ │ (merged  │ │ (保留可考古)│
│  promote)│ │ old→sup) │ │ into...) │ └───────────┘
└─────┬────┘ └────┬─────┘ └────┬─────┘
      │           │            │
      └───────────┴────────────┘
                  │
                  │  被冲突/被 supersedes
                  ▼
          ┌──────────────┐
          │ disputed /   │  ← narrative 会 surface
          │ invalidated  │
          └──────┬───────┘
                 │
                 │  超期 + 无引用（v2 才做衰减）
                 ▼
             archived
```

**promotion to rule** 是显式动作（练习台 · 待复核 tab "确认并写回"；或问答卡 tab "我说对了"），会：

1. 创建 `data/memory/rules/mem_rule_...md`，`promoted_from` 指向源
2. 源 fact/insight 打 `promoted_to_rule: <rule_id>` 字段
3. 触发 `notebook_compile_agents_md`，AGENTS.md 版本 +1

---

## 8. Lint（继承 v0）

`notebook_memory_lint` 检查：

| 检查 | 严重度 |
|---|---|
| `evidence` 为空 | error |
| `evidence.conv_id` 指向不存在的 conv | error |
| 关联字段（triggers/related/contradicts/supersedes/derived_from/promoted_from）指向不存在的 mem_id | error |
| `tags` 为空 | warn |
| `intent` 悬置 > 90 天 | info（建议归档 or 转 fact） |
| `rule.precision.status == needs_refinement` | warn（narrative 会 surface） |
| `derived_from` 里的 fact 状态变了（invalidated / disputed）但 insight 没跟随更新 | error（insight 应重新派生） |

lint 报告写 `data/cache/lint/<date>.md`。

---

## 9. OKF 兼容性（继承 v0）

`data/memory/**/*.md` 是 OKF v0.1 超集：

- 必填 OKF 字段（`type` / `title` / `tags` / `timestamp`）都有
- 我们的额外字段（evidence / triggers / promoted_from / precision 等）OKF reader 忽略即可
- L2 blog 用 `shareable: true` 时可导出 OKF bundle

详见 [`research-references.md`](./research-references.md) 关于 OKF 的部分。

---

## 10. 例子：一条 fact 从抽取到 rule 的完整生命

```
T0 (2026-05-12): conv 里第一次提到 "沙箱内 keyring 不可读"
  → 抽取产生 mem_fact_a1b2, status=pending

T1 (2026-05-13): 第二个 conv 里再次遇到，evidence 加 1
  → mem_fact_a1b2 status 保持 pending，evidence 数 = 2

T2 (2026-08-06): consolidation pass 发现 3 场会话都得到同一结论
  → 派生 mem_insight_e5f6，derived_from = [mem_fact_a1b2, ...]
  → mem_insight_e5f6 status = pending

T3 (2026-08-06): 用户看 narrative，第 2 段是这条 insight
  → 用户点击，右栏出证据，用户批注"应该写成规则"
  → 存 ann_..., annotates = mem_insight_e5f6
  → review queue 权重提升

T4 (2026-08-06 练习台 · 待复核): 用户选"我来改写"
  → 改写成规则语气："只读诊断类命令在宿主执行，凭据不进沙箱"
  → 创建 mem_rule_r001, promoted_from = mem_insight_e5f6, edit_kind = rewritten
  → mem_insight_e5f6 status = active（不是 discarded，保留）
  → 触发 compile_agents_md → AGENTS.md 版本 v7

T5 (2026-08-10): agent 遇到新的沙箱失败，用 rule r001 解决
  → rule.precision.applied_count = 1, success_count = 1

T6 (2026-08-15): 相似问题再犯，agent 用 r001 但没成功
  → rule.precision.status = needs_refinement
  → 下次 narrative 会 surface："这条规则不够精确"
  → 用户回到 rule.md 手动 refine → 版本 v8
```

每一步在 `data/memory/*/` 留 markdown + git diff，`data/memory/LOG.md` 有 append-only 记录，**可回放可审计**。
