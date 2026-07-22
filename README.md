# notebook-anything

> 个人 AI 对话历史聚合系统 · NotebookLM 风格 · 跨 agent · markdown-native memory
>
> **The problem**: 我们在 Claude Code / Claude web / ChatGPT / OpenClaw 等等 agent 上聊得越多，历史就越散。碎片、跑题、跨家不互通、复盘时找不到重点。这些对话里其实沉着大量的个人认知、决策依据、学过的东西 —— 但没有形态成为可回看、可分享、可演进的"知识资产"。
>
> **The approach**: 把跨 agent 的对话记录当成一等公民数据资产。用 trigger 驱动按需合成视图（不是持久 wiki），配合 workbook 作为草稿桥梁，最终由用户主导产出 blog / skill 等作品。

**⚠️ 状态**：Design + experiments 阶段。文档完整；核心代码骨架跑通；抽取策略调优中。

---

## 为什么不用现成的方案

| 系统 | 解决的问题 | 我们的差异 |
|---|---|---|
| [NotebookLM](https://notebooklm.google.com/) | 单一 source RAG + 总结 | 跨 agent 历史聚合，不依赖单一厂商 |
| [Mem0](https://mem0.ai/) / [Letta](https://www.letta.com/) / [Zep](https://www.getzep.com/) | agent 端 long-term memory 服务 | 用户端的**沉淀与创作**工具，memory 是底层不是产品 |
| [Karpathy LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) | LLM 自维护本地 markdown wiki | Raw 是**对话流**（噪声、立场漂移）而非 curated documents |
| [Google OKF](https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing) | 跨厂商 markdown 知识互操作标准 | 我们主动对齐 OKF v0.1，字段是 OKF 超集 |
| [Obsidian](https://obsidian.md/) / [Logseq](https://logseq.com/) | 手写 markdown 笔记 | **自动抽取**用户已有对话，给手写笔记加素材源 |

**唯一差异化的点**：把"用户和 agent 对话产生的内容"当第一公民资产，用 **「钩子 → 动态视图 → 摘取 → 创作」** 完整 funnel 引导用户主动整理。上游素材源只管收，markdown 知识库固化但不挑逗，笔记工具等用户手动写；我们在中间那一段 —— trigger 到 workbook 的过渡 —— 提供密度最高的工程支撑。

---

## 系统抽象

**数据层 · 4 层 + 横切**：

```
L2  「作品」    ← 用户主导：blog / skill。可分享
                                        ↑
L1b 「视图」    ← agent 合成：query 触发、临时生成、不持久化
                                        ↑
L1a 「记忆」    ← agent 抽取：facts / episodic / preference / gap
                markdown + frontmatter 存，对齐 CoALA + OKF
                                        ↑
L0  「原材料」  ← conv (对话) + lib (文件 / URL / web search)

横切 workbook   ← 用户草稿区，L1b 和 L2 之间的过渡
```

**执行层**：一个 notebook agent（前台响应 query、组装 L1b；后台抽取 L1a、consolidation、纠错传播），底层执行器目前用 Claude Code，通过 [runner 契约](./docs/runner-contract.md) 可切换。

详细见 [`docs/`](./docs)。

---

## 核心哲学（不可逾越的红线）

1. **「反依赖、反替代」，不反 LLM 生成**  
   LLM 生成的内容可以用，只要不让用户产生"看完就以为自己懂了"的依赖错觉。任何 agent 合成必须显式标来源+引原文 quote；不默认进入用户"作品"。

2. **「挑逗、不交付」**  
   系统不替用户写作品、不替用户得结论。提供 trigger、素材组织、对话陪伴 —— 结论永远留给用户自己得。

3. **「引擎可换、数据 portable」**  
   所有持久化数据是 plain text + markdown，git / Obsidian / vi 都能读；agent 通过 runner 接口对接，换引擎只换 runner。

---

## 状态一览

| 模块 | 状态 | 位置 |
|---|---|---|
| **设计文档** | ✅ 完整（8 份，~2200 行） | `docs/` |
| **L0.conv importer**（Claude web export / Claude Code JSONL） | ✅ 跑通 | `importers/` |
| **agent runner + orchestrator + specs 骨架** | ✅ 跑通（Claude Code runner v1） | `agent/` |
| **L1a 抽取策略** | 🔬 调优中（v1 spike 已 archive；v2 策略讨论中） | `agent/specs/`, `docs/memory-schema.md` |
| **L1b 视图** | 📐 设计完成，待实现 | `docs/data-model.md § 2.3` |
| **viewer** | ⚠️ v0 存在但需重构为运行时渲染 | `viewer/` |
| **对比实验**（vs Karpathy v1 + agentmemory v2） | ✅ 可复现 | `experiment/` |

---

## 快速试试

```bash
git clone https://github.com/LuluuLii/notebook-anything.git
cd notebook-anything

# 已有 Claude web / Claude Code 对话历史？导入试试
# Claude web export（先在 https://claude.ai/settings 下载 zip 到 data/raw/）
python3 -m importers.claude_web data/raw/<your-export.zip>

# Claude Code 本地 session（默认扫 ~/.claude/projects）
python3 -m importers.claude_code

# 结果在 data/conversations/anthropic/<surface>/<yyyy-mm>/<id>.json
```

**跑 LLM Wiki 对比实验**（可选，不依赖 notebook-anything 本体）：

```bash
export NOTEBOOK_SOURCE_VAULT=~/path/to/your/markdown/vault
bash experiment/setup.sh
# 按 experiment/RUNBOOK.md 分别跑 v1 (Karpathy skill) 和 v2 (agentmemory)
```

---

## 文档

**设计文档**（`docs/`）：

- [`core-design.md`](./docs/core-design.md) —— 产品最高层：为什么做、给谁用、什么形态
- [`data-model.md`](./docs/data-model.md) —— 数据层架构：L0/L1a/L1b/L2/workbook 各层契约
- [`memory-schema.md`](./docs/memory-schema.md) —— L1a 字段级 schema（含 OKF 兼容 + lint + 生命周期）
- [`agent-tools.md`](./docs/agent-tools.md) —— agent 暴露给 runner 的工具表面
- [`runner-contract.md`](./docs/runner-contract.md) —— agent 执行三层契约（Runner / Orchestrator / Spec）
- [`conversation-schema.md`](./docs/conversation-schema.md) —— L0.conv 的跨 provider 统一 schema
- [`deployment.md`](./docs/deployment.md) —— code 走 git / data 走 iCloud 的双仓策略
- [`research-references.md`](./docs/research-references.md) —— 未来瓶颈备选方案（Knowledge Graph、Ebbinghaus 衰减、hybrid search 等）

**实验文档**：

- [`experiment/README.md`](./experiment/README.md) + [`experiment/RUNBOOK.md`](./experiment/RUNBOOK.md) —— LLM Wiki v1/v2 对比复现

---

## 目录结构

```
notebook-anything/
├ docs/                   ← 8 份设计文档（在 git）
├ agent/                  ← notebook agent 代码（runner / orchestrator / specs）
├ importers/              ← L0.conv importer（Claude web / Claude Code）
├ viewer/                 ← viewer build.py + assets（v0，需重构）
├ experiment/             ← LLM Wiki v1 / v2 对比实验
├ .claude/                ← Claude Code project 配置（gitignore）
├ data/                   ← 用户数据（gitignore，用 iCloud 同步）
└ README.md
```

---

## 贡献 / 讨论

这是个人项目，欢迎 issue / discussion。特别欢迎：

- 你在其他 agent（OpenClaw / Hermes / ...）上跑 notebook-anything 的经验
- 你自己的 L1a 抽取策略 / prompt 优化
- 对 [research-references.md](./docs/research-references.md) 里那些"未来备选方案"的实证反馈

---

## 依赖

- **Python** 3.11+（用 stdlib `tomllib`，无外部 py 依赖）
- **Claude Code** 已登录（[claude.com/product/claude-code](https://claude.com/product/claude-code)）
- **Node 18+**（experiment 部分要跑 agentmemory）

---

## License

MIT · 见 [LICENSE](./LICENSE)
