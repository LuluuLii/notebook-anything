# LLM Wiki 对比实验 · Runbook

**目标**：用同一批 markdown 素材（比如你的 Obsidian vault），让 Karpathy LLM Wiki v1（Astro-Han skill）和 agentmemory（Rohit Ghumare 的 LLM Wiki v2 引擎）各建一份 wiki/memory，对比它们和 notebook-anything L1a 抽取策略的差异。

**为什么做**：三家都在解决"从 raw source 到 structured knowledge"，但选择不同的技术路径。跑一遍能给你自己的直觉：**在你自己的数据上**，哪一家的产物形态最接近你想要的知识资产。

> **需要**：Node 18+、npm、git、curl、python3、[Claude Code](https://claude.com/product/claude-code) 已登录、Claude API 订阅或 API key（跑 sonnet）

---

## 一次性 setup

```bash
# 指定你的 markdown vault 路径（含大量 .md 的目录）
export NOTEBOOK_SOURCE_VAULT=/path/to/your/vault

# 从项目根跑
bash experiment/setup.sh
```

`setup.sh` 会自动：

1. 检查依赖（node/npm/git/curl/python3）
2. 探测 / 询问 markdown vault 路径
3. 把 vault symlink 进 `experiment/v1-karpathy/raw/` 和 `experiment/v2-agentmemory/raw/`（**只读**）
4. Git clone 完整的 Astro-Han/karpathy-llm-wiki 到 `.claude/skills/karpathy-llm-wiki/`
5. `npm install -g @agentmemory/agentmemory` 装 v2 引擎
6. 启动 agentmemory 本地 server（`localhost:3111`，viewer `localhost:3113`）
7. 生成 `experiment/vault-inventory.md`（本地，gitignore）

**幂等**：重复跑不会重装。

---

## 步骤 1 · 跑 v1 (Karpathy skill)

在项目根打开新终端：

```bash
cd experiment/v1-karpathy
claude --model sonnet
```

进 Claude Code session 后，粘贴：

```
Use the karpathy-llm-wiki skill to build a complete wiki from all markdown files under raw/.

Steps:
1. Initialize wiki/ (create index.md and log.md)
2. Ingest EVERY markdown file under raw/ recursively:
   - Read the file
   - Classify into a topic subdirectory in wiki/
   - Compile into or update the appropriate wiki article
   - Cascade updates to related articles
3. Handle multiple sources per topic — merge and cross-link
4. Final: verify wiki/index.md covers all topics, wiki/log.md records every ingest

Report progress in batches of 10 sources. If any file errors out, skip it and log the error.

Note: raw/ points to my vault (symlink) — DO NOT modify raw/ files, only read.
```

**预估**：md 数 × ~30-60s/文件（Sonnet）。100 个文件 ≈ 1 小时。

**产物**：`v1-karpathy/wiki/**/*.md`（含 `index.md` + `log.md`）

---

## 步骤 2 · 跑 v2 (agentmemory)

再开一个新终端：

```bash
cd experiment/v2-agentmemory
claude --model sonnet
```

**首次先装 plugin**（只做一次）：

```
/plugin marketplace add rohitg00/agentmemory
/plugin install agentmemory
```

会问权限 scope，选 **"Install for you, in this repo only"**（避免污染其他项目）。

装完粘贴 ingest prompt：

```
Please use the agentmemory tools (available now via MCP) to ingest all markdown files under raw/ into my memory system.

Steps:
1. Walk raw/ recursively, list all *.md files
2. For each file: read content, call agentmemory to observe / remember / crystallize as appropriate
   Prefer using: mem::observe, mem::remember, mem::crystallize, mem::consolidate
3. Build up semantic + episodic + procedural memory categories
4. After ingest, run mem::consolidate-pipeline to compress and dedupe
5. Report: how many memories created per category, key entities extracted

Note: raw/ is a symlink to my vault — read-only. Memories are stored under experiment/data/.
```

**产物**：
- `experiment/data/state_store.db/` — agentmemory KV 存储
- `experiment/data/stream_store/` — event stream
- 浏览器打开 `http://localhost:3113` 就能看

---

## 步骤 3 · 看结果

### v2 · 内置 viewer

```bash
open http://localhost:3113
```

agentmemory 自带 web UI，能看 memory 全景、按 type / entity / time 过滤、graph view。

### v1 · markdown 三种打开方式

**A. Obsidian（推荐）**：把 `experiment/v1-karpathy/wiki/` 作为**新增 vault** 打开（`Obsidian → Open another vault → 选文件夹`），支持双链、graph view、backlinks —— 最贴合 Karpathy 设计意图

**B. VS Code preview**：

```bash
code experiment/v1-karpathy/wiki/
```

用 `Ctrl+Shift+V` 逐个 md 看

**C. mdbook 静态站**：

```bash
brew install mdbook
cd experiment/v1-karpathy
mdbook init wiki-site --title "v1 wiki" && cp -r wiki/* wiki-site/src/
mdbook serve wiki-site --open
```

浏览器自动打开可导航 HTML 站。

---

## 可选进阶

### 让 v2 也吃 Claude Code session（Round B）

agentmemory 原生支持 Claude Code JSONL：

```bash
# 归档现有 memory
cd experiment
mv data round-a-obsidian

# 从 experiment/ 重启 server（Round B 数据会落新 data/）
pkill -f "^agentmemory$" 2>/dev/null; sleep 2
nohup agentmemory > /tmp/agentmemory.log 2>&1 &
sleep 5

# 导入你的 Claude Code 项目历史 session
agentmemory import-jsonl ~/.claude/projects/<your-project-slug>
```

然后再开 Claude Code session 用中文 prompt 处理（提示见 `experiment/README.md`）。

### 启用 agentmemory 的 consolidation（LLM 压缩）

默认只做 raw observation。要开 LLM-based consolidation：

```bash
export CONSOLIDATION_ENABLED=true
export ANTHROPIC_API_KEY=sk-ant-...   # 或 OPENAI/OPENROUTER/GEMINI
pkill -f "^agentmemory$"; sleep 2
cd experiment && nohup agentmemory > /tmp/agentmemory.log 2>&1 &

# 触发一次全量 consolidation
curl -X POST http://localhost:3111/agentmemory/consolidate
```

---

## 中止 / 恢复

- **v1**: Claude Code Ctrl+C，wiki/ 里已写文件保留
- **v2**: 同上；memory 已 crystallize 的会持久化在 `experiment/data/`

---

## 已知边界

- **v1 会尝试重命名 raw/ 里的文件吗**？SKILL.md 明确 "immutable, never modify"，且 raw/ 是软链，权限层面即使 skill 试图改也失败
- **v2 数据落在 experiment/data/**：这个 `data/` 是 agentmemory 引擎的 KV 存储，和 notebook-anything 主项目的 `data/`（若用 iCloud 同步）不冲突。全部 gitignored
- **两轮不能同时跑**：agentmemory server 是单实例，v2 的两轮实验只能顺序做（先归档旧 data/ 再重启）

---

## 复用产物

跑完想把对比结论写成博客 / 分享，`experiment/comparison-report.md` 是留给你自己写的空文件（gitignored）。写完可以分享**结论**给别人，不必上传 wiki/memory 原始产物（那些是你的个人数据派生）。
