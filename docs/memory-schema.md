# notebook-anything · L1a 记忆 schema

> 这是 L1a memory 层的字段级 schema。**与抽取策略解耦** —— 不论 v1 用规则、v2 用 Haiku、v3 用 Sonnet，写出来的 markdown 都遵循本 schema。
>
> 上下文：[`core-design.md`](./core-design.md) / [`data-model.md`](./data-model.md)

---

## 1. 存储形态

每条 memory item = 一个 markdown 文件，path 决定 type：

```
data/memory/<type>/<id>.md
   ├ semantic/    # 抽象事实
   ├ episodic/    # 事件锚点
   ├ preference/  # 用户立场 / 偏好 / 认知漂移
   ├ gap/         # 未解之问
   └ procedural/  # 动作策略 (v2)
```

文件结构：

```markdown
---
<frontmatter, YAML>
---

<body, markdown>
```

**frontmatter 是 schema 真源**，索引、查询、状态变更都基于 frontmatter；**body 是给人和 agent 读的自然语言内容**。

---

## 2. ID 规则

```
mem_<type-prefix>_<8-hex>
```

- `mem_sem_a1b2c3d4`
- `mem_epi_...`
- `mem_pre_...`
- `mem_gap_...`
- `mem_pro_...`

`8-hex` = `sha1(canonical_content)[:8]`，其中 `canonical_content` = body 文本 normalize（去空白、小写、去标点）后的 sha1。

这意味着：**同样内容的两次抽取会产生同一 id** —— 天然去重 + idempotent。当 content 变（哪怕一字）就是新 id；老 id 进入 supersedes 链。

---

## 3. 通用 frontmatter（所有 type 共用）

```yaml
---
# === 身份 ===
id: mem_sem_a1b2c3d4
type: semantic          # semantic | episodic | preference | gap | procedural
status: active          # active | invalidated | archived

# === OKF v0.1 兼容字段（见 § 9）===
title: "OpenClaw 抽取依赖 compaction-driven flush"   # ≤80 字符摘要，可自动从 body 取
description: ""         # 可选，1-2 句概述（多用于 episodic/preference）
tags: ["openclaw memory", "compaction"]   # 2-5 词领域名数组；替代旧 domain_tag
timestamp: 2026-06-28T10:00:00Z           # 等同 updated_at，OKF reader 用

# === 时间（bitemporal）===
event_time: 2026-05-12T16:23:00Z   # 在 conv 里被讨论的时间（取首次出现）
ingestion_time: 2026-06-28T10:00:00Z  # 何时抽取/写入 memory
updated_at: 2026-06-28T10:00:00Z      # 任何字段最后一次变更（= timestamp）

# === 来源追溯 ===
evidence:                # 至少 1 条，回锚 L0
  - kind: conv_turn      # conv_turn | conv_quote | lib_file | lib_url | web_search
    conv_id: anthropic:claude_web:0ecaea2b-...
    turn: 23
    quote: "...verbatim, ≤200 chars..."
    confidence: high     # high | medium | low（这条 evidence 的可信度）
  - kind: lib_file
    lib_id: files/<sha1>
    anchor: "p. 14"
    confidence: medium
confidence: high          # 整条 memory 的可信度（OpenClaw memory-wiki 借鉴）
                          # = max(evidence.confidence) 默认；用户纠错时显式 high
source_signal: extracted  # extracted | user_correction | consolidation
extractor: claude_code/haiku@knowledge_probe_v2  # 哪个 runner / spec 产出

# === 演进链 ===
supersedes: []            # [<mem_id>, ...] 我替代了哪些旧的
superseded_by: null       # <mem_id>? 我被谁替代

# === 关联 ===
related: []               # [<mem_id>, ...] 同主题但非演进关系
contradicts: []           # [<mem_id>, ...] 与之冲突但都不错（不同立场/框架/时间错位）
                          # 区别 supersedes：A contradicts B = 并列对比；A supersedes B = A 替换 B
                          # 是 L1b contrast 视图的数据基础（借鉴 LLM Wiki v2）

# === 反向（build 时维护，手写时为空）===
references: []            # [<work_id>, ...] 哪些 L2 作品引用了我
last_referenced_at: null  # 最后一次被 L1b/workbook/L2 引用，用于 freshness 计算
---
```

**字段约束**：

| 字段 | 必填 | 备注 |
|---|---|---|
| `id` | ✓ | 不可修改 |
| `type` | ✓ | 不可修改（修正 type 要新建） |
| `status` | ✓ | 默认 `active` |
| `event_time` | ✓ | 抽取时取 evidence 里最早的 conv 的 turn 时间 |
| `ingestion_time` | ✓ | 抽取或写入时刻，不可改 |
| `updated_at` | ✓ | 任何字段变更时同步 |
| `evidence` | ✓ | 至少 1 条 |
| `confidence` | ✓ | high / medium / low（借鉴 OpenClaw memory-wiki） |
| `source_signal` | ✓ | 区分自动抽取 vs 用户纠错 vs consolidation |
| `extractor` | ✓ | 便于 debug 和回归测试不同 spec |
| `title` | ✓ | OKF v0.1 推荐字段，可从 body 自动生成 |
| `tags` | ✓ | 替代旧 `domain_tag`，array 形式对齐 OKF |
| `timestamp` | ✓ | OKF v0.1 推荐字段，等同 updated_at |
| `description` | 否 | OKF 可选；episodic/preference 多用 |
| `supersedes` / `superseded_by` | 否 | 演进链 |
| `related` | 否 | 主题相关但非演进 |
| `contradicts` | 否 | 并列冲突，区别于 supersedes（替换关系）；驱动 L1b contrast 视图 |
| `references` / `last_referenced_at` | 否 | build 时反向填，手写时为空 |

---

## 4. 各 type 的扩展字段与 body 约定

### 4.1 `semantic` · 抽象事实

**额外 frontmatter**：无（confidence 已通用化）

**body 约定**：

- 一段完整的陈述句，**≤120 字符**为目标长度
- 不含装饰性连接词、不含细节扩展（细节在 evidence.quote 里）
- 不以"用户"、"我"主语开头（fact 是抽象后的客观陈述）

**例**：

```markdown
---
id: mem_sem_a1b2c3d4
type: semantic
status: active
event_time: 2026-05-12T16:23:00Z
ingestion_time: 2026-06-28T10:00:00Z
updated_at: 2026-06-28T10:00:00Z
evidence:
  - kind: conv
    conv_id: anthropic:claude_web:0ecaea2b-...
    turn: 23
    quote: "OpenClaw 的抽取本质上是'在被遗忘之前最后一搏'..."
source_signal: extracted
extractor: claude_code/haiku@knowledge_probe_v2
tags: ["openclaw memory"]
---

OpenClaw 抽取靠 compaction-driven flush，短会话不触发，导致写入稀少。
```

### 4.2 `episodic` · 事件锚点

**额外 frontmatter**：

```yaml
event_kind: misconception_corrected   # 哪种"事件"
                                      # misconception_corrected | tradeoff_made
                                      # | decision_taken | breakthrough_moment
related_memories: []   # 这个事件涉及的其他 mem id（如 prior / posterior fact）
```

**body 约定**：

- 描述"在这条对话的这个时刻，发生了什么认知动作"
- 含 prior / posterior 对比时，明确写"之前以为 X，转为 Y"

**例**：

```markdown
---
id: mem_epi_d4e5f678
type: episodic
event_kind: misconception_corrected
event_time: 2026-05-17T16:01:00Z
evidence:
  - kind: conv
    conv_id: anthropic:claude_code:a8c56bd8-...
    turn: 23
    quote: "我们不是不要LLM生成的信息，只是不希望用户依赖"
related_memories: [mem_pre_xxxxxxxx]
tags: ["notebook philosophy"]
---

用户修正了"反 LLM 生成"的早期表述。之前的立场（"完全反 LLM 生成"）被替换为"反依赖、反替代"。
这次修正同时更新了 mem_pre_xxxxxxxx（用户偏好）。
```

### 4.3 `preference` · 用户立场 / 偏好

**额外 frontmatter**：

```yaml
stance_strength: strong   # strong | moderate | weak
scope: "数据存储格式"      # 立场适用的范围
```

**body 约定**：

- 用"用户认为 / 用户偏好 / 用户反对"开头
- 表达一个 stance，而非客观事实

**例**：

```markdown
---
id: mem_pre_xxxxxxxx
type: preference
stance_strength: strong
scope: "agent 输出形态"
event_time: 2026-05-17T16:01:00Z
evidence:
  - kind: conv
    conv_id: anthropic:claude_code:a8c56bd8-...
    turn: 23
    quote: "不希望用户依赖信息而不去自己做整理"
tags: ["notebook philosophy"]
---

用户偏好"反依赖、反替代"原则：agent 可以生成摘要/概览作参考，但不能让用户产生"看完即懂"的依赖错觉。
```

### 4.4 `gap` · 未解之问

**额外 frontmatter**：

```yaml
question_kind: open       # open（持续未解） | parked（暂搁置） | resolved（已解决，迁移到 semantic）
last_revisited: 2026-06-15T...  # 用户最近一次触碰这个 gap（trigger 用）
```

**body 约定**：

- 必须是问句（或带"待验证"的陈述）
- 一句话明确"我还不知道 / 我还没决定 / 我假设但没验证"什么

**例**：

```markdown
---
id: mem_gap_99aabbcc
type: gap
question_kind: open
event_time: 2026-06-14T07:48:00Z
last_revisited: 2026-06-14T07:48:00Z
evidence:
  - kind: conv
    conv_id: anthropic:claude_code:a8c56bd8-...
    turn: 14
    quote: "session 之间的记忆切换怎么测？"
tags: ["agent memory benchmark"]
---

agent 多 session 之间的记忆切换 / 一致性 / 漂移，目前还没找到合适的 benchmark 测法。
```

### 4.5 `procedural` · 动作策略（v2 才做）

留空 schema 位，**v1 不抽**。预留：

```yaml
trigger_pattern: "..."   # 什么场景下触发用这个 SOP
command_template: "..."  # 命令样板，参数用 <PLACEHOLDER>
verified_count: 0        # 用户复用过几次
```

---

## 5. 生命周期与更新

### 5.1 状态机

```
                  ┌──────────┐
   抽取 ─────────▶│  active  │
                  └────┬─────┘
                       │
                       ├── 用户对话纠错 → invalidated
                       ├── consolidation 检测矛盾 → invalidated（用户审核）
                       └── 长期未触碰 + 低 importance → archived（v2）

                  ┌──────────────┐
                  │ invalidated  │ ← 可回看，但默认不进 L1b 视图
                  └──────────────┘

                  ┌──────────┐
                  │ archived │ ← "考古按钮" 可捞回
                  └──────────┘
```

### 5.2 修正 / 演进的规范操作

**统一协议（所有写入路径共用）**：

```
1. agent 在某个对话场景识别"应该写 memory"：
     - 后台抽取：新 conv import 后
     - 后台 consolidation：定期 sweep 发现合并/矛盾
     - 用户对话纠错："其实 X 应该是 Y"
2. agent 检索相关 memory（tags + 语义检索）判断是 create / update / invalidate
3. agent 直接 write（无审批），自动追加 LOG.md
4. 如果是用户对话场景，agent 在回复里报告"已更新 mem_X / mem_Y / mem_Z"
```

**关键约束**：

- 旧 memory 文件**不删除**，只改 status（保留历史可追溯）
- 新 memory 文件单独建（不复用旧 id，即使内容相似 —— sha1 hash 自然区分）
- `event_time` 用新的对话时间，`ingestion_time` 用写入时间
- `source_signal` 字段区分写入触发源（`extracted` / `consolidation` / `user_correction`），便于事后审计
- **不区分"纠错路径" vs "抽取路径"**：哲学统一 = 所有 memory 变更都是 agent 从对话识别不一致然后 write
- "撤回"机制：没有 undo API。用户对结果不满意 → 再聊一次让 agent 重新 write。兜底是用户直接 `vi` 文件

### 5.3 consolidation 操作（offline）

后台扫整库，做四件事：

```
1. 找近义 active memory（共享 tag + 高相似度），合并：
     - 保留 evidence 最多 / event_time 最新的一条
     - 其他标 invalidated，superseded_by 指向保留的
2. 找矛盾（active 但相互冲突）：
     - 不自动判，列出来让用户审核
3. 修 references 反向链接（扫所有 data/works/ frontmatter.references）
4. 报告：今天新增 N、纠错 M、合并 P、待审矛盾 Q
```

触发条件（用户已确认）：a + b + c

- **(a) 定时**：每日 03:00 跑一次
- **(b) 阈值**：新 conv import 累计 ≥ 10 触发
- **(c) 手动**：viewer 上"整理库"按钮触发

---

## 6. 索引派生

启动时（或 watcher 触发）扫 `data/memory/**/*.md`，build 出：

```python
class MemoryIndex:
    by_id: dict[str, MemoryItem]
    by_type: dict[str, list[str]]            # type → [ids]
    by_tag: dict[str, list[str]]             # tag → [ids]
    by_status: dict[str, list[str]]
    by_conv: dict[str, list[str]]            # conv_id → [ids（evidence 引到该 conv 的）]
    supersedes_graph: dict[str, list[str]]   # id → [被它替代的 ids]
    work_refs: dict[str, list[str]]          # mem_id → [work_id]（反向）
```

L1b 视图合成的所有查询都走这个 index，**不直接读 md 文件**。md 是单一真源，index 是查询加速。

规模假设：v1 ~600 items × 平均 500 字符 ≈ 300KB，全量内存里跑完全没问题。

---

## 7. Lint —— 健康检查（Karpathy LLM Wiki 借鉴）

**Lint** 是 memory 层的一等公民操作，**对应"反依赖、反替代"的技术兜底**。命令：

```bash
python -m notebook.lint memory
```

检查项：

| 检查 | 严重度 | 修复动作 |
|---|---|---|
| `evidence` 为空 | error | 强制建议 archive（无来源的 fact 不可信） |
| `evidence.conv_id` 指向不存在的 conv | error | 提示用户：原 conv 可能被删；archive 或重抽 |
| `supersedes` 指向不存在的 mem_id | error | 修复或解除关联 |
| `superseded_by` 指向不存在的 mem_id | error | 同上 |
| `tags` 为空 | warn | 建议补 tag（影响 L1b 聚合质量） |
| `confidence: low` 持续 30 天没被 L1b/workbook/L2 引用 | warn | 建议归档 |
| `status: active` 但 `last_referenced_at` 半年以上 | info | 候选 archive |
| `references` 反向链断裂（L2 已删但 mem 仍指） | warn | 重 build 反向链 |
| 孤儿（无 evidence、无 references、无 related、无 tags） | warn | 候选 archive |

**触发时机**：

- 每天定时 03:00 lint 一次，结果写 `data/cache/lint/<date>.md`
- viewer 上"健康检查"按钮可手动跑
- consolidation 之前必跑

## 8. 不在 schema 里的东西（明确划界）

下面这些**不要**塞进 frontmatter，避免膨胀：

- 用户阅读历史 / 点击行为 → 单独的 telemetry 层（v2 再说）
- 全文 embedding → 派生索引，build 时另算
- 用户笔记 → 那是 workbook，不是 memory
- agent 合成的 L1b 视图 → 不持久化，更不属于 memory
- 抽取过程中间产物 → runner 自己处理，不上数据层

---

## 9. OKF 兼容性 —— 主动对齐 Google Open Knowledge Format v0.1

**目标**：我们的 `data/memory/` 是 OKF-超集 —— 任何遵循 OKF v0.1 的工具（含 Google 提供的参考 visualizer）可以**直接 ingest 我们的 memory**而不报错，反向我们 ingest 别人的 OKF bundle 时也能落进 `data/library/`。

### OKF v0.1 → 我们 schema 的字段映射

| OKF 字段 | 必填？ | 我们的实现 |
|---|---|---|
| `type` | ✓ | 直接对应 `type: semantic\|episodic\|...` |
| `title` | 推荐 | 我们必填，自动从 body 第一句生成 |
| `description` | 可选 | 我们可选 |
| `resource` | 可选 | 我们用 `evidence[]`（更丰富）；可视为 evidence.sourceId 的别名 |
| `tags` | 可选 | 我们必填，替代旧 `domain_tag` |
| `timestamp` | 可选 | 我们必填，等同 `updated_at` |

**我们多出来的字段**（OKF reader 应忽略）：

- 身份：`id`、`status`
- 演进：`supersedes`、`superseded_by`
- 时间精度：`event_time`、`ingestion_time`
- 可信度：`confidence`、`evidence[*].confidence`
- 工程元数据：`source_signal`、`extractor`、`related`、`references`、`last_referenced_at`

### 兼容性边界

- **可被 OKF 工具直接消费**：必填字段（`type`、`title`、`tags`、`timestamp`）都满足
- **不可逆兼容**：我们的 evidence 结构比 OKF 的 `resource` 更深，导出为 OKF bundle 时会丢失细节；这个**不导出**，分享 L2 作品时才单独输出 OKF bundle
- **OKF spec 演进**：当 OKF 引入新必填字段时，我们 lint 报警并补；我们的额外字段永远保留

### 实操约定

- 用户从外部下载的 OKF bundle 放 `data/library/okf/<bundle-name>/` 当作 L0.lib 原材料
- 我们 L2 作品在 `shareable: true` 时，build 步会同时输出一个 `data/works/<kind>/<slug>.okf/` 目录（合规的 OKF bundle）供分享
- 这一切发生在**导入导出层**，`data/memory/` 内部不动 OKF 兼容包

## 10. 例子：一条 fact 的完整生命

```
T0 (2026-05-12): 用户在 conv anthropic:claude_web:0ec... T-23 说
                 "OpenClaw 的抽取本质上是在被遗忘之前最后一搏"
   → 抽取产生 mem_sem_a1b2c3d4，status=active

T1 (2026-06-15): 用户在新 conv 里说"其实那个抽取还会被插件强行 turn-level 触发"
   → agent 检索到 mem_sem_a1b2c3d4，提议：
       - 旧 mem 改 invalidated
       - 新建 mem_sem_e5f6 描述更完整机制
   → 用户确认，落盘

T2 (2026-06-20): 用户在 obsidian 写 blog 时引用了 mem_sem_e5f6
   → data/works/blog/openclaw-memory-deep-dive.md 的 frontmatter
     references: [mem_sem_e5f6, ...]
   → build 时反向写入 mem_sem_e5f6 的 references 字段

T3 (2026-09-01): consolidation 后台扫，发现 mem_sem_e5f6 半年没新动作
   → （v2 才会）打 importance=low；继续没动作 30 天后 archive
```

每一步都在 `data/memory/semantic/` 留下 markdown 文件 + git 一笔 diff，**可回放可审计**。
