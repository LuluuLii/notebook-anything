# notebook-anything · 核心设计（v20260825）

> **notebook-anything · 人机共学工作台**
>
> 一个把 AI 对话历史沉淀为**双向共学材料**的工作台：agent 把执行经验和推理结果沉淀成可查记忆，人从叙事视角看清自己的注意力和认知漂移，然后回过头改写 / 确认那些结论 —— 这些确认后的规则再回喂给 agent，形成"人机对齐的复用回路"。
>
> 数据层细节见 [`data-model.md`](./data-model.md)；记忆字段细节见 [`memory-schema.md`](./memory-schema.md)；agent 工具契约见 [`agent-tools.md`](./agent-tools.md)；部署见 [`deployment.md`](./deployment.md)。

---

## 1. 我们要解决的问题

跨 agent（Claude Code / Claude web / OpenClaw / ChatGPT / ...）的对话历史**又长又散**，导致：

1. **回看找不到重点**：几百轮消息混着 tool call、自我纠正、跑题
2. **跨家不互通**：同一话题在不同 agent 上聊过，知识是碎片
3. **学过的留不下来**：聊完了 = 知识散了，形不成可复盘、可分享、可演进的资产
4. **agent 学不到**：agent 完成任务的执行痕迹一次性消失，同类问题反复重犯
5. **零散信息读不下去**：单独抽出来的 fact / entity graph 缺少叙事结构，人的注意力抓不住

**NotebookLM** 试图回答 1 但只能用 Google 自家 agent；**Karpathy LLM Wiki** 编译 wiki 但对话流不是它的目标 raw；**Mem0/Zep/agentmemory** 服务 agent 自己不服务用户；**Claude Reflection** 有很好的叙事外壳但只反映最近，没有可复用的规则回路。

---

## 2. 核心哲学（不可逾越的红线）

### 2.1 「反依赖、反替代」，不反 LLM 生成

LLM 生成的摘要、insight、narrative —— 都可以用，**只要不让用户产生"看完就以为自己懂了"的依赖错觉**。

- 任何 agent 合成的内容必须**显式标来源 + 引原文 quote**
- 任何 agent 合成的内容**不默认进入 rule / skill / blog**，需要用户主动确认 / 改写
- 用户的最终沉淀必须是**用户自己审过或改写过的**，不是 agent 直接给的

### 2.2 「叙事驱动，不是零散信息堆」

**Narrative 是主视图**。原因：零散的 fact / entity / graph 缺少人的注意力抓手，读不下去。narrative 用主题、metric、叙事段落把相关的 fact/insight/intent **组织成一个可读故事**，读到最后自然引导到"要不要复盘 / 沉淀"。

Karpathy LLM Wiki 输出静态 wiki 页，读者要自己组织；agentmemory 输出结构化 memory graph，读者要自己发现关联。**我们在中间加一层叙事投影**。

### 2.3 「双学习路径：blog 是人的，skill 是 agent 的」

沉淀有两条独立路径，**别混在一起**：

| 路径 | 生产者 | 素材 | 消费者 | 目的 |
|---|---|---|---|---|
| **blog** | **人** 手写 | narrative + 自己的思考 | 分享 / 未来的自己 | 主动学习、内化、传播 |
| **skill** | agent **执行 trace** 凝练 | tool call / 决策序列 / 反复出现的做法 | agent 复用 + 人审查 | 让 agent 记住"怎么做" |

blog 是人为自己学会而写；skill 是 agent 沉淀"执行方法论"给自己复用（人审查是否精准）。**人一般不知道 agent 怎么完成任务的**，skill 是唯一透明化那个过程的路径。

### 2.4 「挑逗、不交付」

系统不替用户写 blog、不替用户得结论。它的角色：

- 提供**叙事**（narrative）—— 主线 + 分叉 + 未解，唤起注意力
- 提供**复核入口**（review queue）—— 让每条待定的 fact/insight/rule 都必须经过 4 选 1：确认 / 改写 / 合并 / 丢弃
- 提供**关联** —— 一条 fact 跳到相关的 fact / intent / conflict
- 提供**复用回路** —— rule 写回 agent 后同问题再犯，系统显式提示"这条规则不精确"

**结论永远留给用户自己得，规则永远留给用户自己签字。**

### 2.5 「引擎可换、数据 portable」

- 所有持久化数据是 **plain text + markdown**，git / Obsidian / vi 都能读
- 抽取 / 合成 agent 通过 [`runner-contract.md`](./runner-contract.md) 对接，换引擎只换 runner

---

## 3. 用户画像

**主用户**：技术工作者 / 知识工作者，长期使用多个 AI agent 工作，**同时**：

- 重视个人知识沉淀、有写博客 / 教程 / SOP 的意愿
- 希望 agent 越用越懂自己的做事习惯（不只是"记住偏好"，是"记住方法论"）
- 已经在用或愿意用 Obsidian / VS Code / Logseq 等 markdown 工具

不面向：

- 偶尔用一下 chatbot 的轻度用户（不需要这套）
- 完全不愿意管文件、要"全自动答案"的人（哲学不匹配）

---

## 4. 系统抽象

### 4.1 六视图 · 三分栏（v20260825 IA）

导航按"这块材料属于谁"分三栏。**共同的材料**是人和 agent 共用的底料；**人的一侧**是复核 / 练习 / 写作发生的地方；**agent 的一侧**是它自沉淀的做法。视图数还是 6，但归属分明。

```
┌─── 共同的材料 · SHARED ──────────────────────────────────────┐
│  叙事 · NARRATIVE           ← 主视图 · 3 模式内联切换        │
│    时间窗 / 按项目 / 按提问                                    │
│    段落可点触发右栏证据；含"悬而未决"意图区                    │
│                                                                │
│  知识 · KNOWLEDGE           ← 全库检索                        │
│    按 kind（fact / insight / intent）+ 状态过滤               │
│                                                                │
│  项目 · PROJECTS            ← 注意力分布                      │
│    按项目看会话密度 + 未解意图 + 已确认率                     │
│                                                                │
│  会话 · SESSIONS            ← 原始材料                        │
│    L0.conv 全量浏览；被引用过的会话有金色标记                  │
└────────────────────────────────────────────────────────────────┘

┌─── 人的一侧 · HUMAN ─────────────────────────────────────────┐
│  练习台 · PRACTICE          ← 复核 + 练习 + 写作合三为一      │
│    · 问答卡（active recall：先答再翻对照，再 4 选 1 判定）    │
│    · 待复核（原 4 选 1 队列：确认 / 改写 / 合并 / 丢弃）      │
│    · 写作（blog 选题 + 大纲 + 素材篮 + 已发布）               │
└────────────────────────────────────────────────────────────────┘

┌─── agent 的一侧 · AGENT ─────────────────────────────────────┐
│  技能 · SKILLS              ← 从执行痕迹凝练的可执行做法      │
│    左栏：技能清单 + 步骤 + 复用检测（同问题再犯 → 需迭代）    │
│    右栏：memory-pack vN 编译面板（rules + open intents        │
│           + 已确认知识 → 写回 agent / 导出 AGENTS.md）        │
└────────────────────────────────────────────────────────────────┘
```

**为什么这样切**：

- **共同的材料**是"事实底料"——叙事、知识、项目、会话都是"这些数据摆在那里，人和 agent 都能读"。它们本身没有立场。
- **人的一侧**只有一个视图，因为人的三件事（复核 agent 抽出来的候选、通过问答卡回忆已确认的知识、写 blog 内化）都是同一件事的三个 tab：**把散的确认过 + 记牢过 + 写下来**。三 tab 共享同一个左栏工作区，右栏跟着 tab 变（问答卡→出处、写作→素材篮、待复核→证据链）。
- **agent 的一侧**只有一个视图，因为 agent 只有一种自沉淀（skill）。memory-pack 是从共同材料 + 人签字过的 rule 编译出来给 agent 载入的产物，编译面板收在 skill 视图右栏——**因为 agent 是它的消费者**。

**旧版对照**（v20260810 → v20260825）：

- 旧"复核台"独立视图 → 融进"练习台 · 待复核" tab
- 旧"记忆包"独立视图 → 收进"技能"视图右栏 memory-pack 面板（agent 是消费者，跟 skill 同栏）
- 新增"练习台 · 问答卡" tab：active recall 循环，服务人自己的记忆巩固
- 新增"练习台 · 写作" tab：blog 选题+大纲，明确 blog 归"人的一侧"
- 叙事新增右栏证据面板（原 v20260810 只是段落挂 chip），常驻显示

### 4.2 五个数据 primitive（新）

| primitive | 定义 | 谁产出 | 例 |
|---|---|---|---|
| **Fact** | 多源可验证的具体断言 | agent 从会话抽取 | "结算网关的权限边界在调用方之外，重试不改变结果" |
| **Intent** | 用户提出的问题 / 目标，带 pending/resolved 状态；**是 trigger 好奇心的一等公民** | agent 从会话识别 | "本地嵌入能否替代远端召回？悬置 11 天" |
| **Insight** | **跨 fact 派生 / 统计观察**，需要单独一个 pass 才能产出 | agent 跑在全量 fact 上做统计 | "你倾向先怀疑网络，实际 5/7 出在权限" |
| **Rule** | Insight/Fact **经用户复核确认后升级的规则**，写进 AGENTS.md 给 agent 复用 | 用户复核动作 | "只读诊断在宿主执行，凭据不进沙箱" |
| **Narrative** | agent 合成的可读文章，非持久化，query 驱动重生成 | agent 按模板合成 | "把三次返工，收成一条可复用的规则" |

**关联层**（跨 primitive）：
- `triggers` / `triggered_by`（intent ↔ fact）
- `related` / `contradicts` / `supersedes`（fact ↔ fact）
- `derived_from`（insight ← facts）
- `promoted_from`（rule ← fact/insight）

### 4.3 双学习路径的沉淀去向（v20260825 三分栏映射）

```
                共同的材料 · SHARED
        ┌─────────────────────────────────┐
        │  叙事 / 知识 / 项目 / 会话      │
        │  （agent 抽取 + 人的批注共存）   │
        └─────────────────────────────────┘
                    │             │
       激发好奇 / 挑到候选         │ 引用为素材
                    ▼             ▼
        ┌─── 人的一侧 · 练习台 ──────────┐
        │  · 问答卡（active recall）      │
        │  · 待复核（4 选 1）             │
        │  · 写作（blog 大纲）            │
        └─────────┬────────────┬──────────┘
                  │            │
         签字 promote           人手写
                  ▼            ▼
            ┌── rule ──┐   ┌── blog ──┐
            │ (人签字) │   │ (人手写)  │
            └─────┬────┘   └────┬─────┘
                  │              │
                  └──────┬───────┘
                         ▼
        ┌─── agent 的一侧 · 技能视图 ──────┐
        │  memory-pack vN 编译面板：       │
        │    rules + open intents          │
        │    + 已确认知识（可选带 blog）    │
        │  → 写回 agent / 导出 AGENTS.md   │
        └──────────┬───────────────────────┘
                   ▼
              agent 执行
                   │
              执行 trace
                   ▼
             ┌── skill ──┐
             │ (agent 自沉淀，收在技能视图 │
             │  左栏，人在同一页审查)      │
             └──────┬────┘
                    │
              人审查/改写后
              升级为下一版 memory-pack
```

**要点**：blog 和 skill 分居两栏（人的一侧 / agent 的一侧），但**同一个 memory-pack 编译面板是两者的汇流点**——rule 是人签字的产物，skill 是 agent 自沉淀的产物，两者都要能被下一次 agent 执行读到。blog 只在人主动选中"随包写回"时才进 memory-pack（默认不进——它是给未来的自己看的，不是给 agent 读的）。

### 4.4 执行层

一个 notebook agent（底层跑 Claude Code 或其它 runner）：

- **前台**：响应 query、组装 narrative（3 阶段 pipeline：选材→聚焦→写作）
- **后台**：抽取 fact/intent/insight、consolidate、关联发现、agent 自身执行 trace 转 skill

底层通过 [`runner-contract.md`](./runner-contract.md) 三层契约（Runner / Orchestrator / Spec）解耦。

---

## 5. 产品动线

### 5.1 三个入口

```
入口 A：叙事首页               入口 B：直接问               入口 C：编辑器接入
"近 7 日"默认渲染              自由输入 query 生成          data/ 用 Obsidian 打开
（Reflection 风格 hero）        "关于 X 我学过什么"          纯 markdown 也能翻
```

### 5.2 主动线

```
[1] 打开首页 → 看近 7 日 narrative（主线 / 分叉 / 一件事）
       ↓
[2] 点击段落 → 右栏常驻的证据面板出 fact/insight/intent（分色 chip）
       ↓
[3] 觉得某条待确认 → 去练习台 · 待复核 tab · 4 选 1
       ↓
[4] 确认 → 升级为 rule → 进技能视图右栏 memory-pack 草稿
       ↓
[5] "写回 agent" → agent 下次执行时读入
       ↓
[6] 若同问题再犯 → 技能视图那条 skill 标"需迭代 · 同问题再犯 N 次" → 回到 [3]
       ↓
[7] 想沉淀成人的知识 → 练习台 · 写作 tab 选题 + 素材篮 → blog（也可在 Obsidian 里改）
       ↓
[8] 隔一段时间 → 练习台 · 问答卡 tab（active recall）→ 答不清楚的那条自动回到待复核
```

### 5.3 后台动线

```
新 conv import
       ↓
extract facts + intents（per conv）
       ↓
（定期 / N 个新 conv 触发）
       ↓
derive insights（跨 fact 统计 pass）
       ↓
detect associations（triggers / contradicts / related）
       ↓
        ┌─ 首页 trigger 更新（"新增 M 条待复核 / 新发现 K 个模式"）
        └─ agent 执行 trace 分析 → 候选 skill
```

---

## 6. 三类 narrative 模板

模板不是硬约束，是**给 agent 的注意力引导**。没有模板，agent 面对成千上万条 fact/insight 会写成意识流散文，读者抓不住重点。

### 6.1 时间窗 narrative（近 7 日 / 近 30 日）· Reflection 风格 hero

```
┌── hero ──────────────────────────────────────────┐
│ Your reflection · Based on your conversations    │
│ ─ Past 7d ▾   [refresh]                          │
│                                                    │
│ ## <一句话主题>                                    │
│ <2-3 句 prose，setting 这周主要在做什么>          │
│                                                    │
│ MOST ACTIVE DAY · PEAK HOUR · TOTAL CONVERSATIONS │
│    Friday       10 AM         42                  │
│                                                    │
│ WHAT YOU SPENT TIME ON                            │
│ ━━━━━━━━━━━━━━━━ 38% Drafting strategy docs      │
│ ━━━━━━━━━━ 23% Email and inbox                   │
│ ━━━ 15% ...                                       │
└────────────────────────────────────────────────────┘

三段：
  一 · 这周的主线（已站住的 fact + 关键 insight）
  二 · 分叉与悬而未决（悬置 intent、单一来源 fact、冲突）
  三 · 如果只带走一件事（action-oriented 收尾）
```

### 6.2 项目 narrative

```
┌── hero ──────────────────────────────────────────┐
│ 项目复盘 · <项目名>                                │
│ 最后活动 X 小时前 · N 场会话（14 日）· M% 已确认  │
│                                                    │
│ ## <项目内的主线>                                  │
│ ─ 14 日活动条形图 ─                                │
│                                                    │
│ 未解意图 K 条 · 已确认知识 P 条 · 冲突 Q 条        │
└────────────────────────────────────────────────────┘

三段：
  一 · 这个项目上你学到了什么
  二 · 卡在哪（intent + 冲突）
  三 · 该收口哪一处
```

### 6.3 Query narrative

```
┌── hero ──────────────────────────────────────────┐
│ 关于「<用户问的问题>」                             │
│ 检索到 F fact · I intent · N insight（跨 M 个月） │
│                                                    │
│ ## <把 query 重述成可回答的判断>                   │
│ 时间线：────●───●──●────●───────                  │
│           最早提及 ← 认知演进 → 最近               │
└────────────────────────────────────────────────────┘

三段：
  一 · 现在能确定的
  二 · 还没想清楚的
  三 · 下一步可以怎么验证
```

**共通骨架**：hero 区 + 三段 + 段落可点触发右栏证据 + 结尾必备 action 栏。

---

## 7. 关联优先于窗口（关键设计原则）

**Scope 是权重不是过滤器。** 生成"近 7 日 narrative"时也要读 3 个月前的一条关联 fact，只要它和本周内容语义相关。

理由：不给关联，narrative 就永远只是"这段时间发生了什么"—— 缺失"这次和之前的关联/演进/冲突"—— 而后者才是"高维度的知识"。

具体实现（详见 [`data-model.md`](./data-model.md)）：

```
narrative 生成时的候选池：
  scope 内 facts × 权重 1.0
+ scope 内 intents × 权重 1.5      ← intent 加权
+ scope 外但和 scope 内高关联的 facts × 权重 0.6
+ 所有 open intents × 权重 0.4     ← 悬置 intent 永远有资格进
```

按 token 预算裁剪，但 scope 外关联的 fact 会被塞进 prompt。

---

## 8. v1 产品边界

**v1 做**：

- L0.conv importer（Claude web + Claude Code）—— 已完成
- 抽取 fact / intent（per conv）
- 抽取 insight（cross-conv 统计 pass）
- 关联检测（triggers / related / contradicts）
- 三类 narrative 模板（7d / project / query）—— 在叙事视图内联切换
- 练习台 · 待复核 tab（4 选 1）+ memory-pack 编译（收在技能视图右栏）
- 练习台 · 问答卡 tab（active recall；答不清楚的回流待复核）
- 练习台 · 写作 tab（blog 选题 / 大纲 / 素材篮）
- 6 视图 viewer · 三分栏 IA（共同的材料 / 人的一侧 / agent 的一侧）

**v1.5 做**：

- skill 抽取（从 agent 执行 trace）
- Obsidian 插件 / VS Code 插件（辅助 blog 写作）
- 复用回路检测（rule 精确度反馈）

**v2 做**：

- ChatGPT importer
- L0.lib（文件 / URL / web search）
- 多设备协同 / 团队共享
- Ebbinghaus 衰减 + importance scoring

**永远不做**：

- 替用户写 blog / 替用户得结论
- 未经用户确认就把 fact/insight 升级成 rule
- 把 skill 藏在黑箱里让 agent 自读（skill 永远是 markdown 可审）

---

## 9. 与同类系统的差异化

| 系统 | 解决的问题 | 我们的不同 |
|---|---|---|
| **NotebookLM** | 单一 source RAG + 总结 | 跨 agent 历史聚合，不依赖单一厂商 |
| **Mem0 / Letta / Zep / agentmemory** | agent 端 long-term memory 服务 | **面向用户复盘 + 双学习路径**，agent memory 是底层不是产品 |
| **Karpathy LLM Wiki** | LLM 自维护本地 markdown wiki | **叙事驱动 + 复核回路**（不是静态 wiki），raw 是对话流 |
| **Google OKF** | 跨厂商 markdown 知识互操作 | 我们主动对齐 OKF 兼容，但叠加 narrative + review + skill 层 |
| **Claude Reflection** | 时间窗 narrative 反映最近 | 我们借鉴 hero 样式，但**加复核 + 规则回写**闭环 |
| **Obsidian / Logseq** | 手写笔记 | **自动抽取 + 主动挑逗**，人在叙事上批注 → 自然进入 blog |

**独一份的三件事**：
1. **叙事驱动而非零散知识** —— Karpathy 是静态 wiki，Reflection 是月报快照；我们是可复用模板 × 可批注 × 可回环
2. **双学习路径 blog vs skill** —— 明确区分人手写和 agent 自沉淀
3. **rule 复用回路** —— 每条 rule 有精确度反馈，同问题再犯会显式提示

---

## 10. 决策记录（不可遗忘的约束）

| 决策 | 日期 | 原因 |
|---|---|---|
| 反 LLM 生成 → 反依赖反替代 | 2026-05-17 | 用户原话："不希望用户依赖信息" |
| memory 存 markdown + frontmatter | 2026-06-28 | agent 编辑 + 用户 vi + portable + git-friendly |
| 主动对齐 OKF v0.1 字段 | 2026-06-28 | 抢生态红利，字段是 OKF 超集 |
| 三层数据（旧 L0/L1a/L1b/L2）→ 五 primitive + 双路径（v20260810）| 2026-08-10 | Claude design 迭代出更清晰的产品形态 |
| **narrative 是主视图**，且有 3 种模板骨架 | 2026-08-10 | 没模板 agent 写成意识流散文；有模板才能引导注意力 |
| **intent 升格为一等 primitive**（不是 fact 的一种） | 2026-08-10 | 用户原话："intent 可以 trigger 好奇心和回忆" |
| **insight 独立 pass**（跨 fact 统计），不是单会话抽取 | 2026-08-10 | insight 是"5/7 出在权限"这种统计观察 |
| **scope as weight not filter** | 2026-08-10 | 生成 7d narrative 也用得到 3 个月前的关联 fact |
| **skill vs blog 双路径** 分开做 | 2026-08-10 | 生产者/消费者/演进方式都不同，混在一起概念垮 |
| **rule 是 promoted fact/insight**，写进 AGENTS.md | 2026-08-10 | 明确"人签字"的边界；rule 有精确度反馈 |
| memory pack = compiled AGENTS.md，不是数据库 | 2026-08-10 | agent 载入友好、人可读可 diff、有版本 |
| **导航按三分栏组织**（共同的材料 / 人的一侧 / agent 的一侧）| 2026-08-25 | 明确每块材料属于谁：底料共用、复核和写作属人、skill 属 agent |
| **复核台 + 写作合并为"练习台"三 tab**（问答卡 / 待复核 / 写作）| 2026-08-25 | 这三件事都是"把散的确认过 + 记牢过 + 写下来"，同一工作区更自然 |
| **memory-pack 面板收进技能视图右栏**（不再独立视图） | 2026-08-25 | agent 是它的消费者，跟 skill 同栏；对 agent 的所有输出汇一处 |
| **新增"问答卡"active recall 循环** | 2026-08-25 | 已确认知识需要主动回忆维持；答不清楚的自动回流待复核，形成闭环 |
| **叙事右栏证据面板常驻**（原只挂 chip） | 2026-08-25 | 用户读段落时不用点也能看到证据在什么位置——降低"信"agent 的心智负担 |
