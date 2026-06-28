# notebook-anything · agent 工具表面

> 这是 notebook 暴露给底层 agent runner（v1: Claude Code）的工具清单。
> 借鉴 [OpenClaw memory-wiki 的 5 个 wiki 工具](https://docs.openclaw.ai/plugins/memory-wiki) 和 [Karpathy LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) 的 ingest/query/lint 三操作。
>
> 上下文：[`core-design.md`](./core-design.md) / [`data-model.md`](./data-model.md) / [`memory-schema.md`](./memory-schema.md) / [`runner-contract.md`](./runner-contract.md)

---

## 1. 设计原则

1. **memory 直接写 + 强制 audit**：agent 直接 write memory（创建 / 修改 / invalidate / archive），**无需任何前置审批**，但每次写入必须留 LOG.md。
   - 后台抽取、consolidation、用户对话纠错 —— 全部走同一个 write 路径，统一机制
   - 不设 propose / apply / undo 特殊路径。"撤回"通过追加一次对话让 agent 重新写实现 —— 哲学和机制统一：所有 memory 变更都是"agent 从对话识别不一致然后 write"
   - 兜底：用户可以直接 `vi data/memory/<type>/<id>.md`；LOG.md 永远可查
2. **L0 永远只读**：agent 不能改 conversations / library。
3. **L1b 不暴露写 API**：L1b 是合成产物，agent 只能 render 不能 edit。
4. **workbook 半写**：agent 可以 append（响应用户"帮我记一下"），但不能改/删用户已有内容。
5. **L2 完全只读给 agent**：agent 可以 read 引用，但不能写 L2 —— 那是用户主权区域。

---

## 2. 工具清单

### 2.1 memory 层

#### `notebook_memory_search`

按 tag / 语义 / 时间 / type 检索 active memory。

```yaml
input:
  query: string                # 自然语言或关键词
  filter:
    type: [semantic, gap]?     # 限制 type
    tags: ["openclaw memory"]? # tag 匹配（任一）
    status: active?            # 默认 active
    since: 2026-06-01?         # event_time 下限
  limit: 20                    # 默认 20
output:
  hits:
    - id: mem_sem_a1b2c3d4
      type: semantic
      title: "..."
      tags: [...]
      confidence: high
      snippet: "... body 前 200 字符 ..."
      score: 0.87
      evidence_count: 2
```

**何时调用**：L1b 合成第一步、用户对话回答时、纠错前找相关 memory。

---

#### `notebook_memory_get`

按 id 拿一条完整 markdown（frontmatter + body）。

```yaml
input:
  id: mem_sem_a1b2c3d4
output:
  frontmatter: {...}    # 完整 frontmatter
  body: "..."           # 完整 body
  evidence_expanded:    # 解引 evidence，把原文 conv 段落带回来
    - kind: conv_turn
      conv_id: ...
      turn: 23
      quote: "..."
      conv_url: file://.../conversations/.../<surface>/<conv_id>.html#turn-23
```

**何时调用**：search 之后要细看；要引用前确认全文。

---

#### `notebook_memory_write`

直接写 memory —— 唯一的写入路径。后台抽取、consolidation、用户对话纠错全部走这个，**无前置审批**。

```yaml
input:
  changes:                      # 可一次写多条（原子）
    - op: create                # create | update | invalidate | archive
      type: semantic            # create 时必填
      body: "..."
      frontmatter:              # 通用字段（见 memory-schema.md）
        tags: [...]
        evidence: [...]
        supersedes: [...]?
        contradicts: [...]?
        confidence: high?
    - op: invalidate
      id: mem_sem_a1b2c3d4
      superseded_by: <new_mem_id>?   # 同一次写入里 reference 上面 create 的
  source_signal: extracted | consolidation | user_correction
  rationale: "..."              # 写入原因，进 LOG.md
output:
  written:
    - mem_id: mem_sem_xxx
      op: create
    - mem_id: mem_sem_a1b2c3d4
      op: invalidate
  log_entries: [...]            # 已写入 LOG.md 的行
```

**约束**：

- 不需要任何前置审批 / 用户确认
- 写入立即落盘（markdown 文件 + frontmatter 更新）
- 每次写入自动追加 LOG.md（含 source_signal 区分来源）
- 同一调用里的多个 changes 原子提交（要么都成功，要么都不动）
- conflict（同一 id 被并发改）→ 后写者覆盖 + LOG 记 "overwrite from <prev_state>"，不抛错

**何时调用**：
- 后台从新 conv 抽取 → `source_signal=extracted`
- consolidation 合并 / 标矛盾 → `source_signal=consolidation`
- 用户对话纠错时 agent 主动 write → `source_signal=user_correction`，agent 在对话回复里报告改了啥

**"撤回"怎么做**：没有 undo API。如果用户对结果不满意，**再聊一次**让 agent 重新 write —— 这个机制和初次纠错完全一致，统一无歧义。兜底是用户直接 `vi data/memory/<type>/<id>.md`。

---

#### `notebook_memory_promote`

把 `data/cache/working/` 里的 candidate 提升为 active memory（借鉴 LLM Wiki v2 的 working → semantic 流程）。详见 [`data-model.md § 2.1.5`](./data-model.md)。

```yaml
input:
  scope:
    candidate_ids: [...]?      # 限定 id；省略则扫全部
    older_than: 48h?           # 只处理超期的
  policy:
    confidence_threshold: medium  # 低于此的不 promote
    dedupe: true                  # 合并近义 candidate
    contradict_check: true        # 检测和 active memory 矛盾
    dry_run: false
output:
  promoted: [<mem_id>, ...]
  discarded: [<candidate_id>, ...]
  conflicts:                   # 发现的冲突，等用户审核
    - candidate: ...
      conflicts_with: ...
      reason: "..."
  log_entries: [...]
```

**何时调用**：`on_schedule_daily` 自动；用户在 viewer 上"整理库"按钮；debug 用 `dry_run: true`。

---

#### `notebook_memory_lint`

跑健康检查，详见 [`memory-schema.md § 7`](./memory-schema.md)。

```yaml
input:
  scope: all | type:semantic | tag:"openclaw memory"
output:
  errors: [...]
  warnings: [...]
  info: [...]
  report_path: data/cache/lint/2026-06-30.md
```

**何时调用**：定时 03:00；viewer 上"健康检查"按钮；consolidation 之前。

---

### 2.2 L1b 视图层

#### `notebook_l1b_render`

按用户 query 动态生成 L1b HTML —— **agent 自主决定页面形态**（详见 [`data-model.md § 2.3`](./data-model.md)）。

```yaml
input:
  query: "OpenClaw gateway 是怎么设计的"
  scope:                        # 可选，限制材料范围
    tags: ["openclaw"]?
    since: 2026-04-01?
    mem_ids: [...]?
  cache_strategy: use_or_create | force_regenerate
output:
  page_path: data/cache/views/<cache_key>.html
  page_url: file://...
  metadata:
    cache_key: <hash>
    memory_index_version: 47
    mem_ids_used: [...]
    generated_at: ...
    cache_hit: false
```

**约束**（不定模板，但这 5 条强制）：

- 单页 self-contained HTML，CSS/JS 全 inline，无外部资源
- ≤2MB（远小于 Claude Code Artifacts 的 16MB 上限）
- 顶部 meta strip：query / generated_at / index_version / cache_key
- 每条 claim 可 hover 出 evidence quote + conv 跳链
- 底部免责 footer：合成视图未经用户确认，需摘取到 workbook 才保存

**不约束的**：

- 页面结构 / section 划分 / 视觉风格 —— agent 看 query 自决
- 不预设 page_kind 枚举
- 不强制 design tokens CSS

---

### 2.3 workbook 层

#### `notebook_workbook_create`

新建一个 workbook。

```yaml
input:
  slug: openclaw-gateway-review  # 文件夹名
  title: "OpenClaw gateway 设计复盘"
  seed_from_l1b: <cache_key>?    # 可选：从某个 L1b 页起步
output:
  workbook_path: data/workbooks/<slug>/
```

---

#### `notebook_workbook_append`

追加内容到 workbook 的特定文件。

```yaml
input:
  slug: openclaw-gateway-review
  target: notes.md | dialog.md | quotes/q-<n>.md
  content: "..."
  source_ref:                    # 这段内容从哪来
    kind: l1b_extract | dialog | user_typed
    mem_ids: [...]?
    conv_refs: [...]?
output:
  appended_to: data/workbooks/<slug>/notes.md
  bytes_added: 312
```

**约束**：

- 只 append，不 modify 已有内容
- 用户在 viewer 上"摘取" L1b 内容时，UI 调这个
- agent 在 dialog 里回答时，也通过这个写入 `dialog.md`

---

#### `notebook_workbook_list`

列出已有 workbook（用 trigger 首页提示"你最近在写什么"）。

```yaml
output:
  workbooks:
    - slug: openclaw-gateway-review
      title: ...
      created_at: ...
      updated_at: ...
      status: draft | graduated_to_L2
      notes_chars: 1248
      quote_count: 7
```

---

### 2.4 L0 / L2 只读

#### `notebook_conv_get`

按 conv_id + turn 范围拿原文。

```yaml
input:
  conv_id: anthropic:claude_web:0ecaea2b-...
  turn_range: [20, 30]?           # 可选，省略则全文
output:
  conv_meta: {title, created_at, surface, ...}
  turns: [{turn, role, text, ...}, ...]
```

**何时调用**：L1b render 需要展开 evidence 上下文；用户问"这条 fact 上下文是啥"。

---

#### `notebook_works_search`

按引用 / tag / kind 检索用户已有 L2 作品（不可写）。

```yaml
input:
  query: ?
  references: [<mem_id>]?        # "哪些作品引用了这条 memory"
  kind: blog | skill?
output:
  hits: [{slug, kind, title, updated_at, references[]}, ...]
```

**何时调用**：用户问"我以前关于 X 写过什么"；agent 提示"这条 mem 已经被你写进 blog X 了，可以直接引"。

---

## 3. 工具实现位置

```
agent/
└ tools/
    ├ memory.py         # search / get / write / promote / lint
    ├ l1b.py            # render
    ├ workbook.py       # create / append / list
    └ conv.py           # conv_get / works_search
```

每个工具是一个 Python 函数 + 一份 JSON schema 文档（便于 Claude Code 通过 MCP 或 `--agents` 配置发现）。

在 Claude Code 中暴露的实现路径有两种，**v1 走 a**：

- **(a) MCP server**：`agent/tools/server.py` 跑一个本地 MCP server，Claude Code 通过 `mcp.json` 配置发现，工具自动注入
- **(b) Skills**：每个工具一份 markdown skill，Claude Code 通过 `/skills` 发现 —— 适合简单工具，复杂的不推荐

---

## 4. 与其他系统的工具对比（参考）

| 项目 | 工具集 | 我们对应 |
|---|---|---|
| **OpenClaw memory-wiki** | `wiki_status` / `wiki_search` / `wiki_get` / `wiki_apply` / `wiki_lint` | search + get + write + lint |
| **Karpathy LLM Wiki** | `ingest` / `query` / `lint` | write（含 promote）+ L1b render + lint |
| **Claude Code Artifacts** | 内部生成 + `/share` | `l1b_render` 单页生成 |
| **Mem0** | `add` / `update` / `delete` / `search` | write 单一接口（不允许 delete，只 invalidate）+ search |

---

## 5. 不暴露的能力（明确划界）

- **不暴露 conv 写入**：导入器是离线工具，不通过工具暴露给 agent
- **不暴露 L2 写入**：避免 agent 替用户写作品
- **不暴露 raw memory delete**：永远只 invalidate / archive，保留可溯源
- **不暴露 cache 操作**：cache 是实现细节，agent 不该感知
- **不暴露 user identity / setting**：避免 agent 反向探测/篡改用户配置

---

## 6. 错误处理与可观测性

每个工具返回都带：

```yaml
error: null | {code, message, hint}
trace_id: <uuid>           # 便于追溯
duration_ms: 312
warnings: [...]            # 非阻塞警告
```

错误码约定（前缀按工具）：

- `mem_search_*`：`mem_search_no_hits` / `mem_search_invalid_filter`
- `mem_write_*`：`mem_write_invalid_change` / `mem_write_missing_evidence` / `mem_write_orphan_supersedes`
- `l1b_*`：`l1b_no_relevant_memory` / `l1b_render_too_large`

所有调用日志写 `data/cache/tool-log.jsonl`（git ignore），供 debug 和成本统计。
