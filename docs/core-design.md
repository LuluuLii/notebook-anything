# notebook-anything · 核心设计

> 这是产品和系统的最高层设计文档。回答**为什么做、给谁用、形态是什么**。
> 数据层的细节见 [`data-model.md`](./data-model.md)；
> 记忆层的字段细节见 [`memory-schema.md`](./memory-schema.md)；
> agent 执行契约见 [`runner-contract.md`](./runner-contract.md)；
> 部署与同步策略见 [`deployment.md`](./deployment.md)。

---

## 1. 我们要解决的问题

跨 agent（Claude web / Claude Code / ChatGPT / OpenClaw / ...）的对话历史**又长又散**，导致用户：

1. **回看找不到重点**：一条 conversation 几百条消息混着工具调用、自我纠正、跑题，复盘成本高
2. **跨家不互通**：同一个话题在不同 agent 上聊过，知识是碎片化的、不可叠加的
3. **学过的留不下来**：聊完了 = 知识也散了，没有形成可复盘、可分享、可演进的资产

NotebookLM 试图回答 1 但只能用 Google 自家 agent；ChatGPT 的 memory、Claude 的 project memory 都只服务于 agent 本身的执行，不服务用户的"沉淀和创作"。

## 2. 核心哲学（不可逾越的红线）

### 2.1 「反依赖、反替代」，不反 LLM 生成

LLM 生成的摘要、综述、抽取出的 fact —— 都可以用，**只要不让用户产生"看完就以为自己懂了"的依赖错觉**。
具体表现：

- 任何 agent 合成的内容必须**显式标注来源 + 引原文 quote**
- 任何 agent 合成的内容**不默认进入用户的"作品"**，需要用户主动 promote
- 用户的最终沉淀必须是**用户自己改写或确认过的**，不是 agent 直接给的

### 2.2 「挑逗、不交付」

系统不替用户写「作品」，不替用户得结论。它的角色是：

- 提供**钩子（trigger）** —— "你聊过 N 次 X，要不要回看下"、"这个未解之问半年没动了"
- 提供**素材组织（L1b 视图）** —— "你之前讨论 X 时这几条 fact 是相关的"
- 提供**对话陪伴** —— 在用户自己整理时帮忙检索、对比、提原文

**结论永远留给用户自己得**。

### 2.3 「引擎可换、数据 portable」

底层 agent 引擎是 Claude Code 也好、未来换 OpenClaw / Hermes 也好，**用户的数据资产必须 portable**。具体约束：

- 所有持久化数据是**plain text + markdown**，git 可读、Obsidian 可读、vi 可读
- agent 通过 [`runner-contract.md`](./runner-contract.md) 与系统对接，换引擎只换 runner

---

## 3. 用户画像

**主用户**：技术工作者 / 知识工作者，长期使用多个 AI agent 工作，**重视知识沉淀和个人成长**，已经在用或愿意用 Obsidian / Logseq / VS Code 等 markdown 工具的人。有输出、记录和分享意愿。

不是面向：
- 偶尔用一下 chatbot 的轻度用户（不需要这套）
- 完全不愿意管文件、要"全自动答案"的人（产品哲学不匹配）

---

## 4. 系统抽象

系统分**数据层**和**执行层**，两者正交。

### 4.1 数据层（4 层 + 横切）

```
L2 「作品」      ← 用户主导：blog / skill。手写或重度改写，可分享
─────────────────────────────────────────
L1b 「视图」     ← agent 合成：wiki page / knowledge map / 复盘 picture
                  query 驱动、临时生成、引文密度高、不可编辑
─────────────────────────────────────────
L1a 「记忆」     ← agent 抽取：facts / episodic / preference / gap (+ procedural 留位)
                  对齐 CoALA agent memory 分类。markdown + frontmatter 存
                  用户通过对话纠错，不直接 edit
─────────────────────────────────────────
L0 「原材料」    ← conv: 对话记录（chatbot / agent session）
                  lib: 文件 / 文件夹 / URL / web search 结果
─────────────────────────────────────────

横切：workbook     ← 用户的草稿/笔记空间，L1b 和 L2 之间的过渡区
                    在这里"摘取" L1 素材 + 和 agent 对话，成熟后 graduate 到 L2
```

详细见 [`data-model.md`](./data-model.md)。

### 4.2 执行层

```
              ┌──── 前台：响应用户 query、组装 L1b、对话陪伴
   notebook    │
   agent  ────┤
              └──── 后台：抽取 L1a、定期 consolidation、纠错传播、衰减
                          （dual-phase update：online 抽取 + offline 整理）
```

底层执行器目前用 Claude Code，未来通过 runner 抽象切换。详细见 [`runner-contract.md`](./runner-contract.md)。

---

## 5. 产品形态与用户动线

### 5.1 三个入口（任选其一）

```
入口 A：trigger 首页        入口 B：直接 prompt 框        入口 C：编辑器插件
"你最近聊了 N 次 X"          自己输入要复盘的话题          在 Obsidian / VS Code 里
"未解之问还没动"             "我想梳理 OpenClaw gateway"   反向接入 notebook 数据
(钩子激发用户)              (用户已有明确意图)            (融入用户日常工作流)
```

### 5.2 主动线（从 trigger / prompt 进入后）

```
[1] trigger / prompt → 用户表达意图
       ↓
[2] notebook agent 查询 L1a memory + L0 原始对话
       ↓
[3] 合成 L1b 视图：相关 facts 聚合 + 演进时间线 + 关联 conv 锚点 + 未解问题
       ↓
[4] 用户在 sidebar workbook 里轻量标注、问 agent、记笔记
       ↓
[5] 用户切到 Obsidian / VS Code（插件读 data/workbooks/ 和 data/memory/）
       ↓
[6] 用户在自己熟悉的编辑器里重度打磨 → 标记为 L2 作品 → 移到 data/works/
```

**关键边界**：步骤 [3]-[4] 是消费 + 轻批注，步骤 [5]-[6] 才是创作。**轻重分工，前端不做重编辑器**。

### 5.3 后台动线（用户没主动操作时也在跑）

```
新 conv import （手动 / watcher 触发）
       ↓
notebook agent 后台抽取 facts / episodic / preference / gap → 写入 L1a
       ↓
（条件触发：定时 / N 个新 conv / 用户按"整理" 按钮）
       ↓
offline consolidation：合并近义、找矛盾标 supersedes、衰减归档
       ↓
更新 trigger 首页（"你又积累了 N 条 fact 关于 X / 之前的结论被新讨论刷新了"）
```

---

## 6. v1 产品边界（先做什么，不做什么）

**v1 做**：

- L0.conv 已经做完（Claude web + Claude Code importer），保持
- L0.lib 占位（目录结构有就行，不实现 file watcher 或 url snapshot）
- L1a 完整：抽取链路（先简化）+ markdown 存储 + 索引重建 + 状态管理
- L1b：trigger 首页 + query-driven 视图合成 + sidebar workbook
- L2：目录约定 `data/works/{blog,skill}/<slug>.md`，不做编辑器
- viewer：trigger 首页 + L1b 视图 + sidebar
- 执行：Claude Code 作为 runner

**v1 不做**：

- ChatGPT importer（等用户真有需求）
- Obsidian / VS Code 插件（v1.5）
- L0.lib 的 watcher / url snapshot（v1.5）
- procedural memory（skill 抽取）（v2，需要专门的策略讨论）
- 浏览器插件（明确放弃，editor 插件能直接读 data/）
- importance / decay scoring（不过早优化）
- 多设备同步策略（git push 私有仓库手动同步即可）

**永远不做**：

- 替用户写 "作品" / 替用户得结论
- 把 agent 合成的内容默认存为用户"作品"
- 把 L1b 视图做成可编辑文档（编辑动作应该在 workbook，不在视图）

---

## 7. 与同类系统的差异化

| 系统 | 解决的问题 | 我们的不同 |
|---|---|---|
| **NotebookLM** | 单一 source 内做 RAG + 总结 | 跨 agent 历史聚合，不依赖单一厂商 |
| **Mem0 / Letta / Zep** | agent 端的 long-term memory 服务 | 用户端的**沉淀与创作**工具，agent memory 是底层不是产品 |
| **Obsidian / Logseq** | 用户手写 markdown 笔记 | **自动抽取**用户已有对话，给手写笔记加一层素材源 |
| **Glasp / Readwise** | 高亮 + 复盘外部内容 | 复盘用户**自己产生**的对话内容 |
| **Karpathy LLM Wiki**（2026-04） | LLM 自维护的本地 markdown 知识库（raw = 论文/网页/笔记，curated） | 我们的 raw 是**多 agent 对话记录（带噪声、跑题、立场漂移）**；L1b **不持久化** —— 钩子驱动按需合成 |
| **LLM Wiki v2 / agentmemory**（Rohit Ghumare, 2026-05） | Karpathy v1 + agentmemory 工程经验：4 tier、Ebbinghaus 衰减、typed graph、hybrid search | 我们采纳 staging tier + contradicts + event hooks；其余作为**未来瓶颈备选方案**（[research-references.md](./research-references.md)） |
| **Google Open Knowledge Format**（2026-06） | 跨 agent / 跨厂商的 markdown 知识互操作标准 | 我们**主动对齐 OKF v0.1**（[memory-schema.md § 9](./memory-schema.md)），但叠加 workbook + L2 创作出口 |
| **OpenClaw memory-wiki**（2026-04） | agent 端的持久 claim+evidence wiki | 我们借鉴 claim/evidence 数据结构（含 confidence + 多种 evidence kind），但目标是**用户回看**而非 agent 自用 |
| **Claude Code Artifacts**（2026） | 单 session 产出 → 单个 HTML 页 → 私链分享 | L1b 视图借鉴**单页 HTML artifact 形态**（[data-model.md § 2.3](./data-model.md)），但来源是积累的 memory 而非单 session |

**唯一差异化的点**：把"用户和 agent 对话产生的内容"当成第一公民数据资产，**用 trigger 驱动按需合成 + workbook 桥 + 用户主导 L2 作品**。这套链条上：

- 上游素材源（Mem0 / Zep 类）只管收
- markdown 知识库（Karpathy / OKF 类）固化但不挑逗
- 笔记工具（Obsidian / Logseq 类）等用户手动写
- 我们 **「钩子 → 动态视图 → 摘取 → 创作」** 是一条完整 funnel，每一步用户都在主动选择

**我们的可移植承诺**：底层数据格式（markdown + frontmatter + OKF 兼容字段）就算用户哪天放弃 notebook-anything，也能被 Karpathy LLM Wiki / OKF visualizer / Obsidian 直接读，不锁死。

---

## 8. 决策记录（不可遗忘的约束）

| 决策 | 日期 | 原因 |
|---|---|---|
| 反 LLM 生成 → 改成"反依赖、反替代" | 2026-05-17 | 用户原话："不是不要 LLM 生成的信息，只是不希望用户依赖" |
| insights → 改名为 facts | 2026-06-28 | "insight" 暗示深刻洞察，实际只是 atomic claim，名实不符 |
| L1 拆成 L1a memory + L1b view | 2026-06-28 | memory 是持久积累，view 是临时合成，性质不同 |
| L1a 对齐 CoALA agent memory 分类 | 2026-06-28 | 业界共识标准，便于借鉴文献和切换技术栈 |
| L1b 不可编辑、不可保存为最终产物 | 2026-06-28 | 编辑动作应该在 workbook / L2，避免视图"被据为己有" |
| L2 不做重前端编辑器 | 2026-06-28 | 复用 Obsidian / VS Code，notebook 聚焦 L1 这一层 |
| memory 存 markdown + frontmatter 而非 JSON | 2026-06-28 | agent 直接编辑 + 用户可 vi + portable + git-friendly |
| 不做浏览器插件 | 2026-06-28 | local-first，editor 插件可直接读 data/ |
| 主动对齐 OKF v0.1 字段 | 2026-06-28 | 抢生态红利但不被绑死；我们的字段是 OKF 超集 |
| L1b 视图产出 = 单页 HTML artifact | 2026-06-28 | 借鉴 Claude Code Artifacts，比 card grid 可读性高，可分享 |
| 借鉴 OpenClaw confidence + evidence.kind 多类型 | 2026-06-28 | 区分"用户立场"和"agent 抽取的事实"的可信度，影响纠错传播范围 |
| L1b 不固化 wiki 页（区别于 Karpathy） | 2026-06-28 | 用户原话："太多的话对用户关注点是一个负担，应该根据用户每次想做的事情动态生成" |
| L1b 完全 free-form，不定 page type / design tokens | 2026-06-28 | 对齐 Claude Code Artifacts 和 LLM Wiki 做法：给 agent 词汇表+约定，不给模板 |
| data/ 改走 iCloud 同步，不进 git | 2026-06-28 | 会话历史体积大、隐私敏感；git 只跟 code |
| viewer/conversations 预渲染 HTML 弃用，改运行时渲染 | 2026-06-28 | 与 data/ 中的 JSON 重复；JS viewer 按需读 JSON 更轻 |
| 引入 staging tier（data/cache/working/） | 2026-06-28 | 借鉴 LLM Wiki v2 working memory；解耦抽取和持久化，给 agent 提议留缓冲 |
| 加 contradicts typed relation | 2026-06-28 | 借鉴 LLM Wiki v2；驱动 L1b contrast 视图，区别于 supersedes |
| event hooks 列表化为 10 个 | 2026-06-28 | 借鉴 LLM Wiki v2 的 6 hook，扩到我们 10 个；统一管理触发点 |
| 翻译"对话流→结构化片段"是我们独有工作量 | 2026-06-28 | raw sources 性质和 v1（papers）/ v2（agent traces）都不同，需要额外噪声过滤 + 立场提取层 |
| memory 写入只有 direct write + audit；不要 propose/apply/undo | 2026-06-29 | 用户原话："纠偏等操作本质都是依赖 agent 从会话中发现不一致然后通过推理采纳新的正确的说法"。哲学和机制统一：所有变更走同一路径 |
| 撤回机制 = 再聊一次让 agent 重写 | 2026-06-29 | 不设 undo button / undo API；用户直接 `vi` 文件兜底；保持单一写入路径 |
| subagents/ → agent/ 目录改名 | 2026-06-29 | 我们就一个主 agent + 它的工具，不是多个独立 agent |
