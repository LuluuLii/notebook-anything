# notebook-anything · 数据模型

> 这是数据层的架构文档。回答**有哪些数据层、各层职责、如何流转**。
> 产品形态与哲学见 [`core-design.md`](./core-design.md)；
> L1a memory 字段细节见 [`memory-schema.md`](./memory-schema.md)；
> conv 的统一 schema 见 [`conversation-schema.md`](./conversation-schema.md)。

---

## 1. 全局俯瞰

```
                      ┌─────────────────────────────────────────┐
                      │  L2  作品 （用户主导）                   │
   用户创作流  ◀────  │  data/works/{blog,skill}/<slug>.md       │
                      │  手写 / 重度改写 / 可分享                 │
                      └────────────────▲────────────────────────┘
                                       │ promote
                      ┌────────────────┴────────────────────────┐
       用户 workbook ─│ data/workbooks/<slug>/                  │
                      │   ├ notes.md   （轻笔记）                │
                      │   ├ quotes/   （摘取的 quote）           │
                      │   └ dialog.md （和 agent 的过程对话）     │
                      └────────────────▲────────────────────────┘
                                       │ "我要写点东西"
                      ┌────────────────┴────────────────────────┐
                      │  L1b  视图 （agent 合成、ephemeral）     │
   消费 / 探索  ◀────  │  query 触发，从 L1a 实时聚合              │
                      │  缓存可选，不存为最终产物                 │
                      └────────────────▲────────────────────────┘
                                       │ 查询 / 索引
                      ┌────────────────┴────────────────────────┐
                      │  L1a  记忆 （agent 抽取、持久）          │
                      │  data/memory/{semantic,episodic,        │
                      │               preference,gap,           │
                      │               procedural}/<id>.md       │
                      │  markdown + frontmatter, 对齐 CoALA      │
                      └────────────────▲────────────────────────┘
                                       │ 抽取
                      ┌────────────────┴────────────────────────┐
                      │  L0  原材料                              │
                      │  conv: data/conversations/<provider>/.../*.json│
                      │  lib:  data/library/{files,urls}/        │
                      └─────────────────────────────────────────┘
```

---

## 2. 每一层的契约

### 2.1 L0 · 原材料

**职责**：忠实保留**真源**，是所有上层信息的唯一原始证据。

**两个 sub-type**：

| Sub-type | 内容 | 形态 | 来源 |
|---|---|---|---|
| **L0.conv** | 跨 provider 的对话记录 | JSON（[conversation-schema.md](./conversation-schema.md)） | importer：Claude web export / Claude Code JSONL / 未来 ChatGPT |
| **L0.lib** | 扁平参考材料 | 原文件 / URL 字符串 | 用户手动放入 / agent 抓取 |

**约束**：

- 内容只增不删（即使 user delete，也是软删，移到 archive）
- 任何上层 fact 都必须能回锚到 L0 的某条 conv 的某轮 turn（或 lib 的某个文件 / URL）
- L0 不做去重、不做合并 —— 它就是 history of record

**目录布局**：

```
data/
├ conversations/anthropic/<surface>/<yyyy-mm>/<id>.json   # 跨 provider 统一 schema
├ library/
│   ├ files/<sha1>/<original-name>                        # 上传文件，sha1 路径
│   ├ urls.jsonl                                          # {url, added_at, note?} 行
│   └ websearch/<query-slug>/<date>.json                  # web search 结果归档
└ raw/                                                    # 原始 export 包（git ignore）
```

### 2.1.5 staging tier · agent 抽取的暂存层

**新增层级**，借鉴 LLM Wiki v2 的 "working memory" 概念：agent 抽取出来的候选记忆**不直接进 L1a**，先进 staging。

```
data/cache/working/<conv_id>/<candidate_id>.md     # git ignore
```

**为什么需要这一层**：

- **抽取和持久化解耦**：v1 我们直接落 `data/memory/`，错的也得 lint 才发现。staging 让 agent 先"提议"，consolidation 时统一 review 后 promote
- **置信度门槛分级**：working 层允许 `confidence: low`、缺 tag、缺完整 evidence；这些缺陷在 promote 时由后续 pass 弥补
- **审计干净**：用户能区分"agent 在尝试什么" vs "已经被我接受的 memory"
- **48 小时过期**：未 promote 的 candidate 自动清，避免 staging 膨胀

**Candidate 文件格式**：同 L1a memory，frontmatter 多一个 `stage: working` 字段，缺失字段允许：

```yaml
---
id: cand_<8-hex>
stage: working
type: semantic
status: candidate           # candidate | promoted | discarded | expired
extractor: claude_code/haiku@knowledge_probe_v2
source_conv: anthropic:claude_web:...
extracted_at: 2026-06-28T10:00:00Z
confidence: medium          # working 层默认 medium，promote 时可能升 high
evidence: [...]
proposed_tags: [...]        # promote 时可能精修
---

候选 fact body
```

**Promote 流程**（offline consolidation 一并做）：

```
1. 扫 data/cache/working/，按 type + tag 分组
2. 对每组：
   - 是否已有近义 active memory？→ 跳过（discarded）
   - 是否多个 candidate 描述同一事？→ 合并最强证据
   - confidence 是否够？evidence 是否完整？→ 不够则降级 candidate 或丢弃
3. 通过门槛的：promote → 写入 data/memory/，candidate 文件标 promoted（保留 7 天供 debug）
4. 没通过且超 48 小时：标 expired
5. 写入 LOG.md
```

**v1 实施提示**：v1 可以先实现 `data/cache/working/` 目录 + 一个 `promote_candidates.py` 脚本，先全 promote（不做质量过滤），让链路跑通；v2 再加智能门槛。但**文档化的两阶段流程不变**。

### 2.2 L1a · 记忆

**职责**：从 L0 抽取**结构化、可查询、可演进**的"知识/事件/立场/未解"片段，作为 agent memory。

**对齐 CoALA**（业界共识标准），分 5 个子类型：

| Sub-type | 含义 | 例 |
|---|---|---|
| **semantic** | 抽象后的事实 / 概念 / 规则 | "PID 1 不转发 SIGTERM 给子进程" |
| **episodic** | 具体事件锚点（哪条 conv 哪个 turn 讨论了什么） | 一条 conv 里"被纠正"的瞬间 |
| **preference** | 用户立场 / 偏好 / 认知漂移 | "用户反对在 v1 阶段做完整自动化" |
| **gap** | 未解之问 | "session 间记忆切换怎么测？" |
| **procedural** | 可复用的动作策略（v2 才做） | 命令样板 / SOP / 工作流 |

**存储**：每条 memory item = 一个 markdown 文件，**frontmatter 是 schema**，**body 是内容**。详见 [`memory-schema.md`](./memory-schema.md)。

**生命周期**：

```
   抽取        ┌───────────┐
─────────────▶│  active   │
              └─────┬─────┘
                    │ 用户对话纠错 / consolidation 检测矛盾
                    ▼
              ┌───────────┐
              │invalidated│ ← supersedes 链可回溯
              └─────┬─────┘
                    │ 超过时长 / importance 低
                    ▼  （v2 才做衰减）
              ┌───────────┐
              │ archived  │ ← 可"考古按钮"捞回
              └───────────┘
```

**目录布局**：

```
data/memory/
├ semantic/<id>.md
├ episodic/<id>.md
├ preference/<id>.md
├ gap/<id>.md
└ procedural/<id>.md  (v2 才有内容)
```

### 2.3 L1b · 视图

**职责**：根据用户的 query 或 trigger，从 L1a + L0 **临时合成**一个相对完整的"picture"，帮助用户回看 / 探索 / 理解。

**关键性质**：

- **query 驱动**：每次查询触发一次合成，**不预先固化**（区别于 Karpathy LLM Wiki 持久写入 `wiki/`）
- **ephemeral by default**：合成结果不进 `data/memory/`，只进 `data/cache/views/`
- **缓存策略**：cache key = `sha1(query + page_kind + L1a_index_version)`；任意 active memory 增删改 → 全部 cache 失效（regenerate on next query）
- **不可编辑**：用户在 L1b 上不能改 —— 想动手就去 workbook 或 L2

#### 2.3.1 产物形态：单页 HTML artifact

借鉴 [Claude Code Artifacts](https://code.claude.com/docs/en/artifacts) 的设计：每个 L1b 视图是**一个 self-contained HTML 页面**（inline CSS + inline data + 无外部依赖），可独立打开、可截图、可摘取。

**关键性质：完全 free-form**，**没有 page type 枚举，没有预设模板，没有设计 token 文件**。每次都是 agent 看 query + 相关 memory 自主决定该长什么样 —— 就像 Claude Code Artifacts 不预设"dashboard / diff / form" 模板那样。

#### 2.3.2 不预设的理由（设计原则）

| 不做 | 为什么 |
|---|---|
| 不定 page_kind 枚举（topic_map / contrast / ...） | 用户原话："不希望是固定页面结构的卡片视图，而是动态生成的 wiki page"。固定 type 会反过来约束 agent 的表达 |
| 不定 design tokens CSS | 每次让 agent 看任务自己决定 visual。这恰好是 Claude Code Artifacts "built-in design skill" 的做法 —— 给宽口令，不给死模板 |
| 不预设 section 顺序 | 复盘和对比的最佳结构本来就不同，agent 决定比我们硬规定好 |

**与 LLM Wiki 的对照**：Karpathy v1 提到 "entity / concept / source summary / contradictions / synthesis" 是**词汇表**，不是 enum。LLM 自己决定每个 source 要不要写、写哪种。我们对齐这个做法。

#### 2.3.3 强制约定（不强制模板，但强制这些）

虽然结构自由，但有 5 条**必须满足**的约定 —— 任何 L1b 页面都要遵守，这是"反依赖"的技术兜底：

| 约定 | 说明 |
|---|---|
| **单页 self-contained** | 多 section 用页内锚点；CSS/JS 全 inline；no 外部资源 |
| **大小 ≤ 2MB** | 远小于 Artifacts 的 16MB；超出说明视图想塞太多东西，agent 应该回去裁 |
| **顶部 meta strip** | query / generated_at / L1a_index_version / cache_key —— 让用户知道这是什么时候、根据什么生成的 |
| **每条 claim 引 evidence** | hover/click 展开原文 quote + conv 跳转链接；evidence 必须能锚回 L0 |
| **底部 footer 免责** | "这是 agent 合成的视图，未经你确认；要保留请摘取到 workbook" —— 哲学边界提醒 |

#### 2.3.4 生成 pipeline（agent 工作流）

```
[1] 用户 query 或点击 trigger
       ↓
[2] notebook_memory_search 拉相关 active memory（按 tag / 语义 / 演进链 / evidence conv）
       ↓
[3] notebook_conv_get 拉相关原文 quote（已在 memory.evidence 锚定）
       ↓
[4] agent 看 query + 材料，自主决定 HTML 结构：
        - 该用什么 section
        - 该不该有时间线
        - 该不该并排对比
        - 该用什么色块、字体、留白
      但必须满足 § 2.3.3 的 5 条约定
       ↓
[5] 写到 data/cache/views/<cache_key>.html + .meta.json
       ↓
[6] viewer 打开页面（iframe 或新 tab），sidebar workbook 同时初始化
```

#### 2.3.5 缓存目录

```
data/cache/views/             # git ignore（实际上 data/ 全 git ignore）
├ <cache_key>.html
└ <cache_key>.meta.json       # {query, generated_at, mem_ids_used, ...}
```

`cache_key = sha1(normalized_query + memory_index_version)`，前 12 hex。**没有 page_kind 维度**，因为没有 page_kind 这件事了。

### 2.4 workbook · 用户草稿空间（横切层）

**职责**：用户从 L1b 视图"摘取"素材的过渡区域。不是 L1，也还不是 L2。

**形态**：每个 workbook 是一个文件夹（用户随时新建）：

```
data/workbooks/<slug>/
├ notes.md       # 用户自己写的笔记、大纲、想法
├ quotes/
│   ├ q-001.md   # 摘取的某条 quote，带 conv_id + turn 回链
│   └ q-002.md
├ dialog.md      # 用户和 agent 在 workbook 上下文里的对话记录
└ meta.toml      # title / created_at / status: draft|graduated_to_L2
```

**关键性质**：

- **强用户主权**：用户随便改、agent 不主动写 workbook 内容（除非用户在 dialog 里要 agent 改）
- **graduated → L2**：用户认为成熟时，手动 promote（具体动作 = 把 notes.md 拷到 `data/works/<kind>/<slug>.md`，并改写到能分享的程度）
- workbook 保留下来不删 —— 它本身就是用户"创作演进"的资产

### 2.5 L2 · 作品

**职责**：用户**最终产出**、**有人格归属**、**可分享**的内容。

**两类**（v1 只支持这两类）：

| Kind | 用途 | 目录 |
|---|---|---|
| **blog** | 长文章 / 复盘 / 经验分享 | `data/works/blog/<slug>.md` |
| **skill** | 可复用的方法 / SOP / 工作流 | `data/works/skill/<slug>.md` |

**Frontmatter 约定**（必须）：

```yaml
---
title: ...
created_at: ...
updated_at: ...
kind: blog | skill
source_workbook: <workbook-slug>?      # 来自哪个 workbook（可选，但鼓励填）
references: [<memory_id>, ...]         # 引用的 L1a memory（双向可追溯）
shareable: true | false                # 用户是否同意分享
---
```

**约束**：

- 内容是 markdown，用户自己写 / 改 —— **agent 不主动写 L2**
- references 字段建立 L2 → L1a 的反向链接，L1a 端的索引能查"哪些作品引用了我"
- shareable=true 的作品在 viewer 上可一键复制纯文本 / export，方便发出去

---

## 3. 跨层关系

```
                 references (forward)
        ┌──────────────────────────────────┐
        │                                  ▼
       L2 ─────► workbook ─────► L1b ─────► L1a ─────► L0
        │                                  │           │
        │           authored_by            │           │
        └──────────── user ────────────────┘           │
                                                       │
                              evidence (back-link to L0)
                                                       │
                                                       ▼
```

**核心约束**：

1. **L1a 的每条 memory 必须 evidence 回锚到 L0**（conv_id + turn 或 lib_id + 锚点）—— 这是"反依赖、反替代"的技术实现
2. **L2 引用 L1a memory 通过 `references: []` 字段**，构成双向链接图
3. **L1b 不持久化**，但它产生的 query/合成结果被引到 workbook 后，**就变成 workbook 的内容（含引用）**
4. **跨层**：L0 → L1a → workbook → L2 是数据流；L2 → L1a → L0 是溯源链

---

## 4. 索引层（派生，可重建）

源数据全是 markdown / JSON，**索引是 build-time 派生**，不进 git，丢了 1 分钟重建：

| Index | 用途 | 形态 |
|---|---|---|
| **frontmatter dict** | L1a item 按 id / type / tag / status 快查 | 内存 dict（启动时 glob 重建） |
| **conv → memories** | 某条 conv 出过哪些 memory（反查锚点） | 内存 dict |
| **memory → works** | 某条 memory 被哪些 L2 引用 | 内存 dict |
| **supersedes graph** | memory 的演进链（可视化 / 时间线用） | 邻接表 |
| **memory_index_version** | 任一 active memory 增删改时 +1（L1b cache 失效用） | 单整数 |
| **vector index**（v2） | 语义检索 L1a body 文本 | LanceDB / Chroma |

**规模假设**：v1 ~600 items，每条 ~500 字符 → 全量进内存约 300KB，**根本不需要 DB**。到 10K+ 再考虑 SQLite / vector store。

---

## 5. 索引文件（持久的入口，借鉴 LLM Wiki）

除了内存派生索引，还有两个**持久 markdown 文件**作为 memory 库的入口，对 agent 和用户都可读：

| 文件 | 角色 | 写入者 |
|---|---|---|
| `data/memory/INDEX.md` | 所有 active memory 的目录索引（按 type 和 tag 分组） | build 时自动生成 |
| `data/memory/LOG.md` | append-only 变更日志（who/when/what/why） | 每次 agent 改 memory 时追加一行 |

**INDEX.md 的样子**：

```markdown
# Memory Index

## semantic / openclaw memory
- [mem_sem_a1b2c3d4](semantic/mem_sem_a1b2c3d4.md) — OpenClaw 抽取靠 compaction-driven flush...
- ...

## gap / agent memory benchmark
- [mem_gap_99aabbcc](gap/mem_gap_99aabbcc.md) — agent 多 session 之间的记忆切换怎么测？
```

**LOG.md 的样子**：

```markdown
# Memory Log

- 2026-06-28T10:00Z extracted mem_sem_a1b2c3d4 from conv anthropic:claude_web:0ec... by claude_code/haiku@knowledge_probe_v2
- 2026-06-30T14:23Z user_correction: mem_sem_a1b2c3d4 → invalidated, mem_sem_e5f67890 created (supersedes a1b2c3d4)
- 2026-07-01T03:00Z consolidation: merged mem_sem_xx into mem_sem_yy (近义)
```

这两份文件 **agent 通过 `notebook_memory_search` 工具读不到时可以直接 grep**，用户也可以直接 `cat` 看。**这是 Karpathy LLM Wiki 三件套（CLAUDE.md + index.md + log.md）的简化版**。

---

## 6. agent 工具表面（cross-ref）

memory / L1b / workbook 都通过一组 agent 工具暴露给底层 runner，详见 [`agent-tools.md`](./agent-tools.md)。简表：

| 工具 | 操作 | 何时调用 |
|---|---|---|
| `notebook_memory_search` | 按 tag / 语义 / 时间检索 active memory | L1b 合成、用户问答时 |
| `notebook_memory_get` | 拿一条完整 markdown | 引用前确认 |
| `notebook_memory_write` | 直接写 memory（create / update / invalidate / archive）+ auto LOG | 后台抽取 / consolidation / 用户对话纠错 |
| `notebook_memory_promote` | 把 working candidate 升为 active | consolidation 周期 / 用户手动 |
| `notebook_memory_lint` | 跑健康检查 | 定时 / consolidation 前 |
| `notebook_l1b_render` | 按 query 动态生成 L1b HTML | 用户 query / 点 trigger |
| `notebook_workbook_append` | 追加内容到 workbook | 用户"摘取"动作 |

## 7. v1 与未来的边界

| 模块 | v1 | v1.5 | v2+ |
|---|---|---|---|
| L0.conv importer | ✓ Claude web/code | 增量 watcher | ChatGPT importer |
| L0.lib | 占位目录 | files + URL string | URL 快照、watcher |
| L1a 抽取 | semantic + gap + preference（简化策略） | episodic 显式建模 | procedural / decay |
| L1a 纠错 | agent direct write + LOG audit | consolidation 自动 sweep | importance scoring |
| L1b 视图 | topic map + 未解清单 | 复盘 picture + 对比 | 用户自定义 view spec |
| workbook | sidebar 内最小可用 | Obsidian 插件接入 | VS Code 插件 |
| L2 | 目录约定 + 手动 promote | export 工具 | 一键发布到 blog 平台 |
| 索引 | 内存 dict | + vector | + 图数据库 |

---

## 8. Event hooks · 系统行为触发点（借鉴 LLM Wiki v2）

把以前散落在各处的"什么时候自动跑什么"统一列在这里。每个 hook 是一个具名触发点 + 默认行为，**便于将来扩展不乱**。

| Hook | 触发条件 | 默认行为 | v1 启用？ |
|---|---|---|---|
| **on_new_conv** | importer 新写入一份 conv（手动 / watcher） | 调 `extract_l1a_candidates` 写 staging；更新 INDEX 待办 | ✅ |
| **on_new_lib_item** | 用户放入新文件 / URL 到 `data/library/` | 同上（lib 抽取走专门 spec） | ⏳ v1.5 |
| **on_user_correction** | 用户在对话里说 "X 不对应该是 Y" | `memory_write` 直接写（含 supersedes 链更新）；agent 在对话回复里报告"已更新 mem_X / Y / Z" | ✅ |
| **on_query** | 用户在 viewer 发 query 或点 trigger | 调 `l1b_render` → 缓存 → 渲染 | ✅ |
| **on_workbook_extract** | 用户从 L1b 摘取片段到 workbook | `workbook_append` 写入对应 workbook 文件 | ✅ |
| **on_workbook_graduate** | 用户标记 workbook 为成熟 | 把内容拷到 `data/works/<kind>/<slug>.md`，meta.toml `status: graduated_to_L2`；更新 references 反向链 | ✅ |
| **on_schedule_daily** | 每日 03:00 | `memory_lint` → `consolidation`（含 promote staging）→ 报告写 `data/cache/lint/<date>.md` | ✅ |
| **on_schedule_weekly** | 每周日 03:00 | 生成"本周复盘" L1b 推送到首页 trigger 区；archive 候选检查 | ⏳ v1.5 |
| **on_memory_write** | 任何 active memory 增/改/失效 | `memory_index_version += 1`；L1b cache 全失效；更新 INDEX.md + LOG.md | ✅ |
| **on_low_confidence_threshold** | candidate confidence < threshold 持续 N 次 | 通知用户 + 标 `discarded` | ⏳ v1.5 |

**约定**：

- Hook 实现位置：`agent/hooks/<hook_name>.py`
- 每个 hook 可被 disable（`data/config/hooks.toml` 配置）
- 多个 hook 同时触发时按上表顺序执行；同 hook 内部按注册顺序
- Hook 调用 [`agent-tools.md`](./agent-tools.md) 暴露的工具，不直接操作文件

## 9. 不会变的承诺

无论后面怎么演进，下面这些是**永远不可破坏**的：

1. **L0 不丢**：所有上层数据都能回锚到 L0 的具体片段
2. **markdown 优先**：所有 L1a / workbook / L2 都是 markdown（frontmatter 可选）；任何编辑器可读
3. **git diff 可读**：任何修改 commit 后能在 git 里清晰看到变了啥
4. **agent 可换**：换底层引擎只换 runner 实现，数据不动
5. **shareable 边界明确**：默认所有数据 private，用户主动 mark 才进入 share 通道
