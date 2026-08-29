# notebook-anything · 人机共学工作台

> 把 AI 对话历史沉淀为**双向共学材料**的工作台。
>
> - **agent** 把执行经验和推理结果沉淀成可查记忆
> - **人** 从叙事视角看清自己的注意力和认知漂移，然后回头改写/确认那些结论
> - 确认过的规则再回喂给 agent → 形成"人机对齐的复用回路"

**⚠️ 状态**：设计定型（v20260825，IA 三分栏重构），核心代码骨架跑通，抽取策略实施中。

---

## 我们要解决的问题

跨 agent（Claude Code / Claude web / OpenClaw / ChatGPT / ...）的对话历史又长又散：

1. **回看找不到重点** —— 上百轮消息混着 tool call、跑题、自我纠正
2. **跨家不互通** —— 同一话题在多个 agent 上聊过，知识碎片化
3. **学过的留不下** —— 聊完了 = 散了，没形成可复盘的资产
4. **agent 学不到** —— agent 完成任务的执行痕迹一次性消失，同类问题反复重犯
5. **零散信息读不下去** —— 单独的 fact / entity graph 缺叙事，抓不住注意力

---

## 为什么不用现成方案

| 系统 | 解决什么 | 我们的不同 |
|---|---|---|
| [NotebookLM](https://notebooklm.google.com/) | 单一 source RAG | 跨 agent 聚合，不依赖单一厂商 |
| [Mem0](https://mem0.ai/) / [Zep](https://www.getzep.com/) / [agentmemory](https://github.com/rohitg00/agentmemory) | agent-side long-term memory | **面向用户复盘 + 双学习路径**，memory 是底层 |
| [Karpathy LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) | LLM 编译 static wiki | **叙事驱动 + 复核回路**（不是静态 wiki） |
| [Google OKF](https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing) | 跨厂商 markdown 知识互操作 | 对齐 OKF，叠加 narrative + review + skill 层 |
| [Claude Reflection](https://www.anthropic.com/) | 时间窗 narrative（月报） | 借鉴 hero 样式，**加复核 + 规则回写**闭环 |
| [Obsidian](https://obsidian.md/) | 手写 markdown 笔记 | **自动抽取 + 挑逗**，narrative 上批注自然进入 blog |

**独一份的三件事**：
1. **叙事驱动而非零散知识堆** —— 不是静态 wiki 也不是月报快照，是可复用模板 × 可批注 × 可回环
2. **双学习路径 blog vs skill** —— 明确区分人手写和 agent 自沉淀
3. **rule 复用回路** —— 每条 rule 有精确度反馈，同问题再犯会显式提示"这条规则不精确"

---

## 系统抽象

**6 视图 · 三分栏**（v20260825 IA）：

```
共同的材料 · SHARED
  叙事 · NARRATIVE     ← 主视图：可读文章 · 3 模式内联切换
                          时间窗（Reflection 风格）/ 按项目 / 按提问
  知识 · KNOWLEDGE     ← 按 kind 检索：fact / intent / insight / rule / skill
  项目 · PROJECTS      ← 注意力分布：会话密度 + 未解意图 + 已确认率
  会话 · SESSIONS      ← L0.conv 原始材料，可锚回引用

人的一侧 · HUMAN
  练习台 · PRACTICE    ← 复核 + 练习 + 写作合三为一（三 tab）
    问答卡  active recall：先答再翻对照，再 4 选 1 判定
    待复核  4 选 1：确认写回 / 我来改写 / 与已有合并 / 丢弃
    写作    blog 选题 + 大纲 + 素材篮 + 已发布

agent 的一侧 · AGENT
  技能 · SKILLS        ← 执行痕迹凝练的可执行做法（同问题再犯 → 需迭代）
                          右栏 memory-pack vN 编译面板 → 写回 agent / 导出 AGENTS.md
```

**5 个数据 primitive**：

| primitive | 定义 | 谁产出 |
|---|---|---|
| **Fact** | 多源可验证具体断言 | agent 从会话抽取 |
| **Intent** | 用户问题/目标，pending/resolved | agent 从会话识别（trigger 好奇心的一等公民） |
| **Insight** | 跨 fact 派生/统计观察（需要独立 pass） | agent |
| **Rule** | 经用户复核确认后升级的规则 | 用户 promote |
| **Narrative** | agent 合成的可读文章（非持久） | agent 按模板合成 |

**双学习路径**：
- **blog**（`data/works/blog/`）：人手写，用于分享 / 内化 / 未来的自己
- **skill**（`data/memory/skills/`）：agent 从执行 trace 沉淀"怎么做"，人审查

**关联层是一等公民**：`triggers` / `related` / `contradicts` / `supersedes` / `derived_from` / `promoted_from` —— 存在 markdown frontmatter 里，检索按"scope 是权重不是过滤器"原则加权。

详见 [`docs/`](./docs)。

---

## 核心哲学（不可逾越）

1. **反依赖、反替代，不反 LLM 生成** —— agent 合成的内容必须显式标来源 + 引原文；不默认进入 rule/skill/blog
2. **叙事驱动** —— 零散 fact 抓不住注意力，narrative 用主题 + metric + 段落把相关材料组织成可读故事
3. **双学习路径别混** —— blog 是人的，skill 是 agent 的，走不同流程
4. **挑逗不交付** —— 系统不替用户写 blog / 不替用户得结论 / 不代人签规则
5. **引擎可换、数据 portable** —— plain markdown，git / Obsidian / vi 都能读，换 agent 只换 runner

---

## 状态

| 模块 | 状态 | 位置 |
|---|---|---|
| **设计文档 v20260825** | ✅ 定型（IA 三分栏） | `docs/` |
| **UI 设计原型** | ✅ 已出（Claude Design v20260825） | `design/v20260825/` |
| **L0.conv importer** | ✅ 跑通（Claude web + Claude Code） | `importers/` |
| **Agent runner / orchestrator / specs 骨架** | ✅ 跑通 | `agent/` |
| **facts / intents 抽取（v1）** | 🔬 spec 待实现 | `agent/specs/` |
| **insights 派生 pass** | 📐 设计完成，待实现 | `docs/data-model.md § 3.2` |
| **关联层（triggers/related/contradicts）** | 📐 schema 完成，待实现 | `docs/memory-schema.md § 5` |
| **narrative 3 模式（内联切换）** | 📐 设计完成，待实现 | `docs/data-model.md § 2.3` |
| **练习台 · 待复核 tab + memory-pack 编译** | 📐 设计完成，待实现 | `docs/agent-tools.md` |
| **练习台 · 问答卡（active recall）** | 📐 v20260825 新增，待实现 | `docs/core-design.md § 4.1` |
| **练习台 · 写作 tab（blog 选题+大纲）** | 📐 v20260825 新增，待实现 | `docs/core-design.md § 4.3` |
| **viewer（6 视图 · 三分栏 SPA）** | 🚧 React + TS 骨架跑通（六视图渲染 · fixture 驱动） | `viewer/web/` + `viewer/server.py` |
| **LLM Wiki 对比实验** | ✅ 可复现（v1/v2 均已跑通） | `experiment/` |

---

## 快速试试

```bash
git clone https://github.com/LuluuLii/notebook-anything.git
cd notebook-anything

# 已有 Claude web export？导入
python3 -m importers.claude_web data/raw/<your-export.zip>

# 有 Claude Code 本地 session？默认扫 ~/.claude/projects
python3 -m importers.claude_code

# 结果在 data/conversations/anthropic/<surface>/<yyyy-mm>/<id>.json
```

## 跑 viewer

viewer 是 **React + TypeScript SPA**（`viewer/web/`）+ **Python stdlib HTTP API**
（`viewer/server.py`）。抽取管道未就位时，UI 数据走
`viewer/fixtures/design_v20260825.json`（从 Claude Design 稿剥的种子数据）；
"会话"视图无论如何都会读 `data/conversations/` 的真实导入。

**首次准备**（`viewer/web/` 目录）：

```bash
cd viewer/web
npm install
```

**开发模式**（前后端分离，改代码热更）：

```bash
# 一个终端：后端 API（不托管 SPA）
python3 -m viewer.server --port 8765 --web-dev

# 另一个终端：Vite dev server（proxy /api → 8765）
cd viewer/web && npm run dev
# 打开 http://localhost:5173
```

**生产模式**（一个进程）：

```bash
cd viewer/web && npm run build
cd ../..
python3 -m viewer.server --port 8765
# 打开 http://localhost:8765
```

**端点**（`viewer/server.py` 里定义）：`/api/manifest` · `/api/narrative` ·
`/api/narrative/evidence?key=...` · `/api/intents/open` · `/api/practice/{queue,cards,topics,basket}` ·
`/api/knowledge?kind=...` · `/api/projects` · `/api/sessions` · `/api/skills`。
真实抽取上线后逐个 endpoint 从 fixture 切到 `data/memory/`。

**跑对比实验**（可选，不依赖 notebook-anything 本体）：

```bash
export NOTEBOOK_SOURCE_VAULT=~/path/to/your/markdown/vault
bash experiment/setup.sh
# 按 experiment/RUNBOOK.md 分别跑 v1 (Karpathy skill) 和 v2 (agentmemory)
```

---

## 文档

**设计文档**（`docs/`）：

- [`core-design.md`](./docs/core-design.md) —— 产品最高层：为什么做、6 视图三分栏 IA、5 primitive、双学习路径（v20260825）
- [`data-model.md`](./docs/data-model.md) —— 数据层：narrative 3 模式、关联层、scope-as-weight 检索
- [`memory-schema.md`](./docs/memory-schema.md) —— facts/intents/insights/rules/skills 字段 schema
- [`agent-tools.md`](./docs/agent-tools.md) —— agent 暴露给 runner 的工具（含 narrative 3-stage pipeline）
- [`runner-contract.md`](./docs/runner-contract.md) —— agent 执行三层契约
- [`conversation-schema.md`](./docs/conversation-schema.md) —— L0.conv 跨 provider 统一 schema
- [`deployment.md`](./docs/deployment.md) —— code 走 git / data 走 iCloud
- [`research-references.md`](./docs/research-references.md) —— 关联层深化 + 未来备选

**实验文档**：

- [`experiment/README.md`](./experiment/README.md) + [`experiment/RUNBOOK.md`](./experiment/RUNBOOK.md) —— LLM Wiki v1/v2 对比复现
- `design/v20260825/Notebook.dc.html` —— Claude Design 产出的产品原型（当前实施对照）
- `design/v20260810/Notebook.dc.html` —— 上一版（保留作为演进参考）

---

## 目录结构

```
notebook-anything/
├ AGENTS.md               ← 记忆包编译产物（agent 载入）
├ docs/                   ← 8 份设计文档
├ design/v20260825/       ← 产品原型 HTML（当前实施对照，三分栏 IA）
├ design/v20260810/       ← 上一版原型（保留）
├ agent/                  ← notebook agent 代码
├ importers/              ← L0.conv importer
├ viewer/                 ← v0 静态渲染（待重构为 SPA）
├ experiment/             ← LLM Wiki v1/v2 对比实验
├ .claude/                ← Claude Code project 配置（gitignore）
├ data/                   ← 用户数据（gitignore，走 iCloud）
└ README.md
```

---

## 贡献 / 讨论

个人项目，欢迎 issue / discussion。特别欢迎：

- 你在其他 agent（OpenClaw / Hermes / ...）上跑 notebook-anything 的经验
- 你自己的 fact / intent / insight 抽取 prompt 调优
- narrative 模板设计反馈（尤其想看你不同场景下的模板变体）

---

## 依赖

- **Python** 3.11+（stdlib only；用 `tomllib`）
- **Claude Code** 已登录（[claude.com/product/claude-code](https://claude.com/product/claude-code)）
- **Node 18+**（experiment 部分要跑 agentmemory）

---

## License

MIT · 见 [LICENSE](./LICENSE)
