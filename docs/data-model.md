# notebook-anything · 数据模型（v20260810 · IA rev v20260825）

> 数据层架构。上下文：[`core-design.md`](./core-design.md) / [`memory-schema.md`](./memory-schema.md) / [`runner-contract.md`](./runner-contract.md) / [`conversation-schema.md`](./conversation-schema.md)。

---

## 1. 全局俯瞰

```
┌─────────────────────────────────────────────────────────────────┐
│  BLOG （人的沉淀）                    SKILL （agent 的沉淀）    │
│  data/works/blog/*.md                 data/memory/skills/*.md   │
│  人手写，用于分享 / 内化                agent 执行 trace 凝练      │
│                     ↑                            ↑              │
└─────────────────────┼────────────────────────────┼──────────────┘
                      │                            │
                      │ 用户在 narrative 上批注    │ 反复出现的做法
                      │ + 练习台 · 待复核确认      │ agent 主动提议
                      │                            │
┌─────────────────────┴──── AGENTS.md ────────────┴──────────────┐
│  RULE + open INTENT + reference SKILL 编译产物                  │
│  agent 载入使用；有版本；同问题再犯 → 提示 "规则不精确"          │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               │ 用户 review 4 选 1
                               │
┌──────────────────────────────┴──────────────────────────────────┐
│  NARRATIVE （主视图，非持久）                                    │
│  3 模板：时间窗 / 项目 / query                                   │
│  从下面的 fact/intent/insight 池按 scope-as-weight 挑选合成      │
└──────────────────────────────┬──────────────────────────────────┘
                               │
┌──────────────────────────────┴──────────────────────────────────┐
│  L1a MEMORY （agent 抽取的持久层）                              │
│  data/memory/                                                    │
│  ├ facts/     多源可验证断言（per conv 抽）                     │
│  ├ intents/   用户问题/目标，pending/resolved（per conv 识别）  │
│  ├ insights/  跨 fact 派生 / 统计（独立 pass）                   │
│  ├ rules/     人复核 promoted 的 fact/insight                    │
│  └ skills/    agent 执行 trace 凝练的做法                        │
│                                                                   │
│  associations 层：triggers / related / contradicts / supersedes │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                    抽取 / 关联发现
                               │
┌──────────────────────────────┴──────────────────────────────────┐
│  L0 RAW （原材料，只增不删）                                     │
│  data/conversations/   L0.conv：跨 provider 对话                │
│  data/library/         L0.lib：文件 / URL / web search（占位）   │
└──────────────────────────────────────────────────────────────────┘
```

---

## 2. 每一层的契约

### 2.1 L0 · 原材料（不变）

同 v0：忠实保留真源，只增不删；任何上层数据必须能锚回 L0 某 conv 的某 turn。

L0.conv schema 见 [`conversation-schema.md`](./conversation-schema.md)。

**目录**：

```
data/
├ conversations/anthropic/<surface>/<yyyy-mm>/<id>.json
├ library/
│   ├ files/<sha1>/<original-name>
│   ├ urls.jsonl
│   └ websearch/<query-slug>/<date>.json
└ raw/                # 原始 export 包（git ignored, 可重下）
```

### 2.2 L1a · Memory（重构）

**5 个子类型**：

| 子类型 | 谁产出 | 生产触发 | 用户可编辑吗 |
|---|---|---|---|
| **facts** | agent 抽取 | per-conv extract pass | agent 直接 write；用户对话纠错追加 write |
| **intents** | agent 识别 | per-conv extract pass | 同上；此外用户对话提出新问题也会产出 |
| **insights** | agent 派生 | **cross-fact 统计 pass**（定期） | agent 直接 write；用户复核触发调整 |
| **rules** | 用户 promote 而成 | 练习台 · 待复核（或问答卡"我说对了"） | agent 只能 propose；用户签字才落 |
| **skills** | agent 沉淀 | 执行 trace 分析（future） | agent write；用户审查后 promote 到 AGENTS.md |

**目录**：

```
data/memory/
├ facts/<id>.md
├ intents/<id>.md
├ insights/<id>.md
├ rules/<id>.md
├ skills/<id>.md
├ INDEX.md   ← build 时自动
└ LOG.md     ← 每次写入 append 一行
```

字段级 schema 见 [`memory-schema.md`](./memory-schema.md)。

**关联层（跨类型）**：

- `triggers` / `triggered_by`（intent ↔ fact）—— fact 是否回答了 intent
- `related`（同主题弱关联）
- `contradicts`（并列冲突，都可能对）
- `supersedes` / `superseded_by`（前者替代后者）
- `derived_from`（insight ← fact[]）
- `promoted_from`（rule ← fact/insight）

**这个关联层是 v1 的一等公民**（v0 曾把 knowledge graph 归为"未来才做"，v20260810 修正 —— narrative 深度依赖关联密度）。

### 2.3 Narrative · 主视图（重构，替代旧 L1b）

**性质**：agent 合成的可读文章 / 非持久 / query 驱动重生成 / 有软模板

**3 类模板** —— 是**注意力引导**，不是硬规范：

#### 2.3.1 时间窗模板（近 7 日 / 近 30 日）· Reflection 风格

```
[hero]
  "Your reflection" tag
  一句话主题 <h1>
  2-3 句 prose 段
  MOST ACTIVE DAY / PEAK HOUR / TOTAL CONVERSATIONS 三栏 stats
  "WHAT YOU SPENT TIME ON" 分类 + 百分比条

[三段主体]
  一 · 这周的主线（已站住的 fact + 关键 insight）
  二 · 分叉与悬而未决（悬置 intent + 单源 fact + 冲突）
  三 · 如果只带走一件事（action-oriented 收尾）

[footer]
  action bar：去练习台处理 N 条 / 看 agent 的技能
  right-rail：常驻证据面板（v20260825 · 段落 hover / 点选驱动）
```

#### 2.3.2 项目模板

```
[hero]
  "项目复盘" tag + 项目名
  N 场会话 / M% 已确认 metadata
  项目内主线 <h1>
  14 日活动条形图
  未解意图 K · 已确认知识 P · 冲突 Q

[三段]
  一 · 这个项目上你学到了什么
  二 · 卡在哪
  三 · 该收口哪一处

[footer] 同上
```

#### 2.3.3 Query 模板

```
[hero]
  "关于「...」" tag
  检索 stats：F fact · I intent · N insight（跨 M 个月）
  把 query 重述成可回答的判断 <h1>
  时间线可视化（认知演进）

[三段]
  一 · 现在能确定的
  二 · 还没想清楚的
  三 · 下一步可以怎么验证

[footer] 同上
```

#### 2.3.4 共通约定（所有模板）

- 单页 self-contained HTML，inline 一切
- ≤ 2MB
- 顶部 meta：query / generated_at / index_version / cache_key
- 每条 claim 可 hover 出 evidence + conv 跳链
- 右栏 rail：点段落 → 展示 evidence（`fact/insight/intent` 分色 chip）+ 批注 textarea
- 底部免责 footer

#### 2.3.5 3-stage 生成 pipeline（agent 工作流）

```
[选材]  从候选池按信息密度 + 相互引用筛
[聚焦]  找主线；丢单次无后续的分支；标"未确认判断"降级为疑问句
[写作]  按模板 hero + 三段结构成文，嵌入 evidence 编号
```

viewer 上生成时可视化这 3 阶段进度（对齐 design/v20260825 · 叙事工具栏"重新生成"）。三模板在叙事视图顶部工具栏 seg control 内联切换（时间窗 / 按项目 / 按提问），不再是独立入口。

#### 2.3.6 缓存

```
data/cache/narratives/                # git ignored
├ <cache_key>.html
└ <cache_key>.meta.json               # query / template_kind / mem_ids_used / stages_log
```

`cache_key = sha1(query + template_kind + scope + memory_index_version)`

---

### 2.4 复核队列 · Review（v20260825 起位于练习台 · 待复核 tab）

Review queue 是 pending 状态的 fact / insight / candidate rule 的集散地。**v20260825 IA 起，它不再是独立视图，而是"练习台"三 tab 中的一个**（另两个是"问答卡"和"写作"，见 § 2.6）。

**每条 4 选 1**：

| 动作 | 落地 |
|---|---|
| **确认并写回** | 该条状态改 `confirmed`；若是 rule 候选则 promote 到 rules/ + 触发 AGENTS.md 重编译 |
| **我来改写** | 打开右栏改写 textarea；保存 = 新 fact/insight 建立，`promoted_from` 指向原条；原条标 `superseded_by` 新条 |
| **与已有合并** | 选择合并目标；两条合并成一条（evidence 累加、status 取较强者） |
| **丢弃** | 状态改 `discarded`；不删除文件，保留可考古 |

**Queue 数据源**：

- 新抽取的 fact / intent / insight（`status: pending`）
- consolidation 发现的冲突（status 保持 active 但打 `disputed` 标）
- 用户对话触发的纠错候选

Queue 的**排序权重**（默认）：

```
优先度 = 
   × 是否 rule 候选（1.5）
   × evidence 数（log 尺度）
   × 是否解决 open intent（1.3）
   × 时间新鲜度（近 7 日 1.2）
```

### 2.5 记忆包 · AGENTS.md（v20260825 起位于技能视图右栏 memory-pack 面板）

**性质**：agent-facing 编译产物 / markdown / 有版本 / project 根 / **UI 上收在技能视图右栏**（因为 agent 是它的消费者，跟 skill 同栏是自然的）

**位置**：`AGENTS.md`（项目根），或 `data/AGENTS.md`；agent 启动时读入。

**编译源**：

```
AGENTS.md ← compile from
  ├ data/memory/rules/*.md              → ## 工作约定
  ├ data/memory/intents/ where status=open  → ## 仍未收口
  └ data/memory/skills/ where reviewed=true → ## 已固化技能（可选引用）
```

**版本**：每次编译 = 一个版本；git commit 天然承载 diff。

**格式（对齐 design）**：

```markdown
## 工作约定

- 只读诊断类命令（日志、diff、状态查询）在宿主执行，凭据不进沙箱。
  ← 由你改写 · 08-05 · 3 处证据 · rule_id: r_xxx

- 结算网关的权限边界属于调用方之外；先确认边界再排查网络。
  ← 确认 · 08-04 · 2 处证据 · rule_id: r_yyy

## 仍未收口

- 本地嵌入是否足以替代远端召回（悬置 11 天）· intent_id: i_zzz
- 会话归档的触发时机（悬置 9 天）· intent_id: i_www

## 已固化技能（引用）

- skill://data/memory/skills/s_aaa · 排查沙箱内凭据失败 · 复用 4 次 · 精确度 100%
```

**复用回路**：agent 每次执行完记录"用到了哪些 rule / skill"和"是否解决问题"。同一 rule 在 3 次内被相同类型问题反复触发失败 → 标 `precision: needs_refinement`，narrative 会主动 surface："这条规则可能不精确"。

### 2.6 Blog · 人的沉淀（v20260825：练习台 · 写作 tab 的持久化目标）

**性质**：人手写 markdown / 有 frontmatter / 可分享

**目录**：`data/works/blog/<slug>.md`

**入口**（v20260825 增补）：

- **练习台 · 写作 tab · 选题**：由已确认的知识聚成候选选题（"素材已齐" / "缺一个反例" / "不建议现在写" 三种就绪度），点选后打开大纲脚手架 + 素材篮
- 用户在 narrative 上做的批注 → "新建 blog 从这里"（预填 narrative + 批注）
- Obsidian / VS Code 打开 `data/` 自由写

**约束**：

- agent **不能主动写** blog（这是人的空间）
- agent 可以 read 引用（响应"我以前写过什么关于 X"）
- blog 里引用 fact/rule 通过 `references: [<mem_id>]` frontmatter
- **默认不进 memory-pack**（blog 是给未来的自己看，不是给 agent 读；用户主动勾选"作为一层记忆被 agent 读到"才带上）

### 2.7 问答卡 · Active Recall（v20260825 新增）

**性质**：由 memory 派生 / 非持久 / spaced-repetition 循环

**卡片来源**（5 类，混排）：

| 来源类别 | 挑选逻辑 | 例 |
|---|---|---|
| 你问过但没答完 | intent 已 resolved 但对应 fact 只有单源 | "沙箱里读不到凭据时，正确的处置是？" |
| 尚未确认的模糊地带 | fact 冲突 / disputed | "图像服务超时是模型排队还是同步落盘？" |
| 新学到的东西 | 近 7 日新 confirmed 的 rule / fact，首次复习 | "为什么'同一个问题再犯'应归因于技能不准？" |
| agent 请你确认的假设 | 悬置 intent + 阻塞 agent 下一步 | "会话归档由空闲时长还是显式收尾触发？" |
| 你上次答错过的 | 上次判定 = `unsure`，间隔 7 天重来 | "排查这类失败第一个该验证的假设？" |

**流程（先答再翻）**：

```
[展示卡片 + 提问 + hint]
  → 用户在 textarea 写下当前理解（不看答案）
[点"我答完了，看对照"]
  → 展示 agent 当时的记录 + evidence
[3 选 1 判定]
  ├ 我说对了 → confirm 为知识（21 天后再问）
  ├ 我的说法更准 → rewrite（用你的版本替换 agent 记录，署名保留）
  └ 我也不确定 → 生成一条给 agent 的"下次先问"澄清 clarification
```

**回流**：`unsure` 的卡片 → 生成 clarification intent 进待复核 queue。这是"问答卡不清楚 → 回到复核"的闭环，让 active recall 和 review 天然连起来。

**存储**：卡片是派生视图，不持久化卡本身；持久化的是"判定结果"，写在源 memory 的 frontmatter：`recall_history: [{date, judgment}]`。

---

## 3. 关联优先于窗口 · Scope as Weight

**核心原则**：`scope` 是**权重加成**不是**硬过滤**。narrative 生成时永远有资格看到全库，只是按 scope 加权后按 token 预算裁剪。

### 3.1 加权检索公式（v1）

```
candidate pool for narrative(scope):
  
  for each memory in all_memories:
    weight = base_weight[memory.kind]           # fact=1, intent=1.5, insight=1.2
    if in_scope(memory, scope):
      weight *= 1.5
    if associated_to_any_in_scope(memory):
      weight *= 1.2   # scope 外但和 scope 内高关联
    if memory.status == 'open_intent':
      weight *= 1.3   # 未解 intent 永远有资格
    if memory.status == 'disputed':
      weight *= 1.4   # 冲突值得被 narrative 提及
  
  select top-K by weight until token budget filled
```

### 3.2 关联发现 pass

独立于抽取 pass 跑，定期执行：

```
[语义相似度层]
  compute embedding for each fact/intent
  for each pair with cosine > 0.75:
    write related edge

[intent-fact triggers 层]
  for each pending intent:
    search facts by intent's semantic + tags
    if match: propose triggers edge (需用户确认)

[冲突检测层]
  for each pair of active facts about same tag:
    LLM judge: contradicts? supersedes? unrelated?
    if contradicts: mark both status=disputed
    if supersedes: mark old as invalidated, chain updated

[insight derivation 层]
  scan facts for statistical patterns
  (e.g., "5/7 same-tag problems attributed to X")
  create insight with derived_from links
```

关联的**产出是 memory item 之间的 edge**（在 frontmatter 的 `triggers`/`related`/`contradicts` 等字段），不是新的 memory。

### 3.3 检索时的降级策略

Token 预算不够时按下面顺序裁：

1. 保留 scope 内所有 memory
2. 保留 open intents（全部）
3. 保留 scope 外的**已确认关联**（triggers / contradicts）
4. 保留 scope 外的语义相似（related）top-N
5. 丢弃低权重 fact

---

## 4. 索引与派生

**内存索引**（build 时派生，git 不进）：

```
class MemoryIndex:
    by_id: dict[str, MemoryItem]
    by_kind: dict[str, list[str]]          # facts/intents/insights/rules/skills
    by_tag: dict[str, list[str]]
    by_status: dict[str, list[str]]
    by_conv: dict[str, list[str]]          # conv_id → memory ids anchored here
    edges: dict[str, dict[str, list[str]]]  # kind → src → [dst]（triggers/related/contradicts/...）
    memory_index_version: int              # +1 on any write，narrative cache 失效用
```

**持久索引文件**（人可读，agent 可 grep）：

- `data/memory/INDEX.md` —— 目录索引（按 kind + tag 分组）
- `data/memory/LOG.md` —— append-only 变更日志

---

## 5. Event Hooks（v20260810 · IA rev v20260825）

```
on_new_conv         → extract_facts_and_intents 写 memory
on_new_lib_item     → 同上（走 lib 抽取 spec，v1.5）
on_user_correction  → 直接 memory_write + 报告 diff（不走 propose/apply）
on_review_action    → 4 选 1 落地：confirm/rewrite/merge/drop
                       confirm → 若 rule 候选则 promote + 触发 AGENTS.md 重编译
on_recall_judgment  → 问答卡 3 选 1（v20260825）
                       right → mark confirmed + 排下次 21 天
                       mine  → rewrite（同 review_act.rewrite 路径）
                       unsure → 生成 clarification intent 进待复核 queue
on_narrative_query  → narrative_generate + cache
on_annotate         → 附加 annotation 到 memory；触发 review queue 权重更新
on_promote_to_rule  → 写 rules/<id>.md + 触发 AGENTS.md 重编译
on_rule_precision_fail  → 同 tag 问题再犯，标 rule.precision=needs_refinement
on_agent_execution  → （future）trace 归档，候选 skill 抽取
on_schedule_daily   → memory_lint + insight derivation pass + association pass
                       + 生成"今日复核建议"trigger 到首页
                       + 挑今日问答卡候选（recall_history 到期 / 新 confirmed 首次复习）
```

---

## 6. Agent 工具表面

Memory / narrative / review / AGENTS.md 都通过一组 agent 工具暴露，详见 [`agent-tools.md`](./agent-tools.md)。简表：

| 工具 | 用途 |
|---|---|
| `notebook_memory_search` | 检索 memory（按 kind / tag / 语义 / 关联） |
| `notebook_memory_get` | 拿一条完整 markdown |
| `notebook_memory_write` | 直接写（agent 抽取 / 用户对话纠错 / consolidation） |
| `notebook_memory_lint` | 健康检查 |
| `notebook_narrative_generate` | 按 template + query 生成 narrative HTML |
| `notebook_review_queue` | 拉待复核队列（练习台 · 待复核 tab） |
| `notebook_review_act` | 执行 4 选 1 动作 |
| `notebook_recall_pick` | 挑今日问答卡候选（练习台 · 问答卡 tab） |
| `notebook_recall_judge` | 3 选 1 判定（right/mine/unsure） |
| `notebook_compile_agents_md` | 重编译 AGENTS.md（技能视图右栏 memory-pack 面板） |
| `notebook_conv_get` | 拿原文 conv（read-only） |
| `notebook_annotation_write` | 用户在 narrative 上批注 |

---

## 7. 目录布局总览

```
notebook-anything/
├ AGENTS.md                    ← 记忆包编译产物（agent 载入）
├ data/                        ← gitignored，走 iCloud
│   ├ conversations/           ← L0.conv
│   ├ library/                 ← L0.lib
│   ├ raw/                     ← 原始 export
│   ├ memory/                  ← L1a
│   │   ├ facts/  intents/  insights/  rules/  skills/
│   │   ├ INDEX.md  LOG.md
│   ├ cache/                   ← 派生
│   │   ├ narratives/          ← narrative 缓存
│   │   ├ lint/                ← 健康检查报告
│   │   └ tool-log.jsonl
│   ├ works/
│   │   └ blog/                ← 人手写
│   └ annotations/             ← 用户在 narrative 上的批注
```

---

## 8. v1 与未来的边界

| 模块 | v1 | v1.5 | v2+ |
|---|---|---|---|
| L0.conv importer | ✓ Claude web/code | 增量 watcher | ChatGPT importer |
| L0.lib | 占位 | files + URL | URL 快照 |
| **facts / intents 抽取** | ✓ Sonnet single-conv pass | prompt 优化 + few-shot | 多语言、跨 modal |
| **insights 派生 pass** | 规则 + LLM judge | embedding 聚类 | 时序建模 |
| **关联层** | triggers + related + contradicts | knowledge graph 可视化 | 图数据库 |
| **narrative 3 模板** | 7d / project / query | 自定义模板 | 用户可 fork 模板 |
| **练习台 · 待复核** | 4 选 1 + 队列排序 | 批量操作 | 智能排序 |
| **练习台 · 问答卡** | active recall 5 类混排 · 3 选 1 判定 | spaced repetition 曲线 | 自适应难度 |
| **练习台 · 写作** | 选题 + 大纲脚手架 + 素材篮 | Obsidian 插件深链 | VS Code 插件 |
| **技能 · memory-pack 面板** | rules + open intents 编译 | + skills 引用 | + 复用回路精确度反馈 |
| **skill 抽取** | ❌（v1 不抽） | 从执行 trace 凝练 | 主动提议 |
| **blog** | 目录 + frontmatter | Obsidian 插件 | VS Code 插件 + 一键发布 |
| **viewer** | 6 视图 · 三分栏 SPA（对齐 design/v20260825）| polish | 主题化 |

---

## 9. 不会变的承诺

无论后续怎么演进：

1. **L0 不丢**：所有上层能锚回 L0 具体片段
2. **markdown 优先**：facts/intents/insights/rules/skills/blog/AGENTS.md 都是 markdown
3. **git diff 可读**：任何修改 commit 后 diff 清晰
4. **agent 可换**：换 runner 数据不动
5. **blog 是人的**：agent 永远不主动写 blog
6. **rule 是签字过的**：agent 永远不能未经用户 review 就 promote 到 rules/
7. **skill 是可审的**：不是黑箱，是 markdown 可 diff
