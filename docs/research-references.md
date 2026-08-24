# notebook-anything · 调研索引与备选方案

> 技术调研归档 + 已经采纳但需要深化的方向。上下文：[`core-design.md`](./core-design.md)（含同类系统对比）。

每节结构：**问题 / 业界方案 / 我们当前的对应 / 实施成本**。

---

## 1. 关联层 · Knowledge Graph（v20260810 起 = 核心）

**问题**：narrative 的深度依赖 fact 之间的关联密度。纯 tag 检索找不到"这次沙箱失败和 3 个月前的权限边界那条 fact 有关"，narrative 就写不出"这次和之前的关联/演进/冲突"。

**v20260810 后的定位变化**：这一层从 "v2 未来备选" 升级为 **v1 一等公民**。原因见 [`data-model.md § 3`](./data-model.md) 关于"关联优先于窗口"的原则。

**当前实现（v1）**：schema 层 5 种 edge 类型 —— `triggers` / `triggered_by` / `related` / `contradicts` / `supersedes` / `superseded_by` / `derived_from` / `promoted_from`。见 [`memory-schema.md § 5`](./memory-schema.md) 关联字段矩阵。

**关联发现 pass（v1）**：

- **语义相似度层**：embedding cosine > 0.75 → 写 related edge
- **intent-fact triggers 层**：搜 fact 匹配 open intent，LLM judge 是否算"回答"
- **冲突检测层**：同 tag 的 active fact 对 LLM judge → contradicts/supersedes
- **insight derivation 层**：扫 fact 找统计模式（"5/7 出在权限"）→ 创建 insight

**业界参考（继续深化空间）**：

- **Zep temporal KG** ([arxiv 2501.13956](https://arxiv.org/abs/2501.13956))：bitemporal + LLM 冲突检测 —— 我们的模式和它高度相似
- **Graphiti (Neo4j)**：增量 real-time KG 更新
- **agentmemory (v2)**：typed relationships 更丰富（`uses`/`depends_on`/`caused`/`fixed`）

**未来深化**：

- v1.5：给 fact 之间加 `uses` / `depends_on` 这种 typed relationship（补 5 种）
- v2：图数据库 backend（当前是 markdown frontmatter + 内存图）
- v2：可视化 UI（当前用户从 narrative 里看关联，不直接看 graph）

**当前决策**：**保持 markdown + frontmatter 存关联（不引入 DB）**，因为可读性和 portability 是 v1 最重要的约束。图的能力通过检索 + narrative 合成体现，不通过独立 graph UI。

---

## 2. Ebbinghaus 衰减 + 强化重置

**问题**：active memory 越积越多但有些已经过时；用户感觉首页 trigger 推的话题没新意，全是老话题。

**业界方案（LLM Wiki v2 / agentmemory）**：

- 每条 memory 有 `retention = exp(-t / τ)` 式衰减
- 每次被引用 / 强化 → `τ` 延长 + 重置时间
- 低 retention 自动归档
- "未被访问 N 个月"是关键信号

**典型参数（经验）**：

- 初始 τ = 30 天
- 每次引用 τ → min(τ × 1.5, 365)
- retention < 0.1 → archived 候选

**我们何时考虑**：

- v1 跑半年后 memory >5K，首页 trigger 信号源饱和
- 用户反馈"老看见同一批 topic"
- archived 数量需要主动管理时

**实施成本**：

- 加 `last_accessed_at` + `access_count` 字段：1 天
- 衰减计算 + 自动 archive：3 天
- archived 反向召回（"考古按钮"）：1 天

**我们当前替代方案**：用 `last_referenced_at` 简化判 "半年没被 L1b/workbook/L2 引用 → archive 候选"，不算衰减曲线。够 v1 用。

---

## 3. Hybrid Search（BM25 + Vector + Graph + RRF）

**问题**：纯 tag + frontmatter 检索 recall 不够；纯向量检索 precision 不够；用户问"我学过的关于 React 的东西"要既能匹配关键词又能语义召回。

**业界方案（LLM Wiki v2 / agentmemory / Zep）**：

- **BM25**：关键词匹配 + stemming + 同义词扩展
- **Vector**：embedding 语义相似度（SBERT / Qwen3-embedding-0.6B）
- **Graph traversal**：从命中实体出发遍历邻居
- **RRF（Reciprocal Rank Fusion，k=60）**：三路融合，每路补对方的盲点

**典型实现**：

- BM25：Whoosh / Tantivy / 自己 sqlite FTS5
- Vector：Chroma / LanceDB / sqlite-vec
- Graph：networkx 内存图
- RRF：`score = sum(1 / (k + rank_i))`，k=60 是经验值

**我们何时考虑**：

- memory 数量 >5K
- 用户多次"我学过什么关于 X" 召回不全
- 中文检索时纯 tag 匹配漏太多（中文同义现象重）

**实施成本**：

- 加 sqlite-vec 全文 + 向量索引：3 天
- 选 embedding 模型（推荐 `Qwen3-Embedding-0.6B`，中文好 + 本地跑）：1 天
- RRF 融合 + 调参：2 天
- 总 ~1 周

**我们当前替代方案**：内存 dict + tag 精确匹配 + 简单子串匹配。v1 600 items 完全够。

---

## 4. Quality Scoring（每条 memory 一个质量分）

**问题**：抽取的 memory 良莠不齐，没有自动信号告诉用户/系统"这条质量差"。

**业界方案（LLM Wiki v2）**：

- 每条 memory 一个 quality_score（0-1）
- 评估维度：是否良结构 / 是否有 evidence / 是否和 wiki 其余部分一致
- < threshold → flag for review or rewrite

**我们何时考虑**：

- v1 的 staging promote 流程已经在做基础质量门槛；如果想更精细的"每条都打分排序"再上
- 用户反馈 active memory 里太多噪声

**实施成本**：

- 静态规则版（evidence 数 / body 长度 / tag 完整度）：1 天
- LLM judge 版：每条 memory 跑一次 Haiku 评估 ≈ $0.005，全量 600 items = $3，每周跑：可承受
- 总 ~3 天

**我们当前替代方案**：staging tier promote 时做的"门槛过滤"。够用。

---

## 5. 4-Tier Consolidation 完整 pipeline

**问题**：raw → working → episodic → semantic → procedural 完整 4 阶段，我们 v1 只做了 working + semantic 两阶段。

**业界方案（LLM Wiki v2 / agentmemory）**：

```
working (raw observations, ephemeral)
   ↓ 单 session 内压缩
episodic (per-session 摘要)
   ↓ 跨 session 抽取共性
semantic (跨 session 事实)
   ↓ 反复出现的 pattern 沉淀
procedural (workflow / 决策模式)
```

每层"more compressed, more confident, longer-lived"。

**我们何时考虑**：

- procedural（skill）真正上线时，需要明确 episodic → semantic → procedural 的 promote 规则
- 用户跨多个 session 的同一话题的合并质量不够

**实施成本**：

- episodic 显式建模（区别 evidence anchor）：1 周（涉及 schema 演进）
- procedural 抽取 spec + promote rule：2 周

**我们当前替代方案**：现在 working → semantic 两步；episodic 作为 type 而非 stage；procedural 留 schema 槽位 v2 做。

---

## 6. CLAUDE.md / AGENTS.md as "Schema as Product"

**问题**：把 schema 用一份高密度 markdown 文档当成产品来维护，让 agent 始终遵守一致约定。

**业界共识（Karpathy / LLM Wiki v2 / OpenClaw / Claude Code）**：

- 一份顶层 markdown（CLAUDE.md / AGENTS.md / SKILL.md）描述：
  - 实体和关系类型
  - 抽取规则（什么时候新建 vs 更新）
  - 质量标准
  - 冲突处理
  - 整理调度
  - 私有 vs 共享边界

**我们的现状**：已经做了 —— `docs/` 下 5 份 markdown 加起来就是"schema as product"。把它放到 `data/CLAUDE.md` 或加 symlink 让 agent 自动发现。

**待考虑**：是否给 notebook-anything 项目根加一个 `AGENTS.md` 总纲索引这 5 份 docs，让任何 agent runner 进来直接知道怎么用。

**实施成本**：30 分钟。可以现在做。

---

## 7. 其它备选方案（按主题归类）

| 主题 | 业界方案 | 来源 |
|---|---|---|
| **Bitemporal 完整事件链** | event_time + ingestion_time + valid_from + valid_to | [Zep paper](https://arxiv.org/abs/2501.13956) |
| **LLM 自动矛盾检测** | LLM judge 对相邻 edge 跑矛盾检查，标 status=disputed | LLM Wiki v2 |
| **多用户 / mesh sync** | 加 user_id + 共享/私有 scope + git-based 同步 | LLM Wiki v2 collaboration 章节 |
| **MCP server 暴露 51 个工具** | agentmemory 的做法 | [agentmemory blog](https://alphasignalai.substack.com/p/how-agentmemory-works-and-how-to) |
| **Reflective consolidation**（dual-phase） | online soft update + offline reflective merge | MOOM / LightMem |
| **Honcho 主动推理 user model** | 持续 dialectic 思考用户，合成 representation | Honcho |

---

## 8. 调研 follow-up

未来需要再调研的方向（按优先级）：

1. **抽取 prompt 评估方法**：怎么客观评估"提取出来的 fact 质量"
   - 候选参考：arxiv 上 IE evaluation 相关、NL outlines for code 的 dev study 方法
2. **agent 对话纠错的 RLHF-like 信号**：用户的 "X 不对" 怎么扩散到相关 mem 而不过度修
3. **Claude Code MCP server 最佳实践**：tools 命名、错误格式、性能开销
4. **Obsidian / VS Code 插件 API**：v1.5 接 editor 时复习

---

## 引用与一手出处

| 来源 | 链接 |
|---|---|
| Andrej Karpathy LLM Wiki v1（原始 gist） | https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f |
| Rohit Ghumare LLM Wiki v2 | https://gist.github.com/rohitg00/2067ab416f7bbe447c1977edaaa681e2 |
| agentmemory（v2 engine） | https://alphasignalai.substack.com/p/how-agentmemory-works-and-how-to |
| Google Open Knowledge Format | https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing |
| OpenClaw memory-wiki | https://docs.openclaw.ai/plugins/memory-wiki |
| Claude Code Artifacts | https://code.claude.com/docs/en/artifacts |
| Zep temporal KG paper | https://arxiv.org/abs/2501.13956 |
| CoALA (Cognitive Architectures for Language Agents) | https://arxiv.org/abs/2309.02427 |
| LongMemEval benchmark | (待补) |
| AkitaOnRails 综合分析（LLM Wiki + agentmemory） | https://akitaonrails.com/en/2026/05/18/ai-agent-memory-karpathy-llm-wiki-agentmemory/ |
