# experiment/ · LLM Wiki 对比实验

> notebook-anything 的对照基准实验：用同一批 markdown 素材让业界两个已有的 LLM Wiki 实现（Karpathy v1、agentmemory v2）分别建 wiki/memory，作为对比参照。

---

## 为什么做这个实验

notebook-anything 要解决"多 agent 对话历史→个人知识资产"这个问题，L1a 抽取是核心之一。业界已经有两条现成的路径：

- **Karpathy LLM Wiki (v1)**：LLM 编译 raw sources 成 markdown wiki articles + entity/concept pages
- **agentmemory (v2 参考实现)**：Rohit Ghumare 基于 v2 设计的实际引擎，含 4-tier 记忆、confidence 分数、hybrid search、consolidation pipeline

在动手写 notebook-anything 的 L1a 抽取器之前，先用同一批 markdown 素材跑这两家的官方实现，能：

1. **看清各自的产出形态和限制**（narrative markdown vs 结构化 KV）
2. **定位差异化空间**（比如：这两家都不管"对话流→结构化片段"的翻译层，恰好是我们要主攻的）
3. **借鉴他们做得好的东西**（confidence scoring、consolidation triggering、event hooks 等，见 `docs/research-references.md`）
4. **给"用 v1/v2 直接凑合就行"的想法一个客观回答**

对比的**结论**会同步到 `docs/research-references.md`，指导 notebook-anything 的抽取策略设计。

---

## 目录结构

```
experiment/
├ README.md              ← 本文件（在 git）
├ RUNBOOK.md             ← 复现步骤（在 git）
├ setup.sh               ← 幂等复现脚本（在 git）
├ vault-inventory.md     ← 本地生成，gitignored（含个人文件名）
├ comparison-report.md   ← 各人自己写，gitignored
├ v1-karpathy/           ← v1 workspace
│   ├ raw/               ← symlink 到你的 vault（gitignored）
│   └ wiki/              ← LLM 生成的 wiki（gitignored，个人派生）
├ v2-agentmemory/        ← v2 workspace（Claude Code cd 到这里进 session）
│   └ raw/               ← 同上
├ data/                  ← agentmemory KV 存储（gitignored）
└ round-*/               ← 各轮次归档（gitignored）
```

v1 skill 实际装到 `.claude/skills/karpathy-llm-wiki/`（项目根），Claude Code 从任何 cwd 都能识别；不装到 experiment/ 里，避免每个 experiment workspace 重复安装。

---

## 快速开始

```bash
export NOTEBOOK_SOURCE_VAULT=/path/to/your/markdown/vault
bash experiment/setup.sh
# 然后按 RUNBOOK.md 分别跑 v1 和 v2
```

详细步骤见 [`RUNBOOK.md`](./RUNBOOK.md)。

---

## 什么样的输出算"好"

主观判断，但按这些维度打分：

- **抽取深度**：一条 fact 是"agent memory benchmarks" 这种 domain 标签，还是 "LongMemEval 的 attribute reasoning 是跨条聚合" 这种自成一体的断言？
- **跨源联系**：多个 md 里出现同一 entity，wiki 是否合并？矛盾是否被检测？
- **可读性**：打开 wiki 主页能否快速定位"这个 vault 说了什么"？
- **可分享性**：wiki 页面是不是 self-contained、能截图、能分享？

对比不追求"分出胜负"，追求"看清各方擅长和短板，指导 notebook-anything 的差异化聚焦"。

---

## 用户主导的路径选择

跑完后你可以：

- **用 v1 输出**：在 Obsidian 里当第二个 vault 长期维护
- **用 v2 输出**：把 agentmemory 一直挂着当 background memory server
- **用 notebook-anything**：等我们做完 L1a 抽取（对话流特化）+ trigger 首页 + workbook

三者不冲突，可以并存。

---

## 中文提示

Karpathy skill 自动保留源语言（Obsidian 是啥语言就啥语言）；agentmemory 输出的语言取决于**你 prompt 用什么语言**。想让 v2 输出中文，prompt 里显式要求即可，例如：

```
所有 memory 的 title / content 用中文，但保留英文技术专有名词
（agent、DOM、token、MCP 等）不翻译。
```

具体 prompt 模板见 `RUNBOOK.md` 步骤 2。
