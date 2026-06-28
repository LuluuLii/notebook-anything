# Unified Conversation Schema (v0 draft)

跨 agent 对话的统一数据模型。所有 importer（Claude web / Claude Code / ChatGPT / 未来其它）都把原始 export 转成这个结构，所有 viewer / 检索 / 笔记功能都只读这个结构。

设计原则：

- **小而稳**：v0 只放"几乎所有来源都有"的字段，源系统独有的塞 `metadata`，不污染顶层。
- **保真**：每条 message 保留 `raw` 字段存原始 JSON 片段，导入是无损的，schema 升级时不用回头找 export 文件。
- **树形而非线性**：用 `parent_id` 表达分支/重试。Claude 和 ChatGPT 都支持 edit/retry，扁平数组会丢失这部分信息。
- **provider-agnostic 但可追溯**：每条 conversation 都带 `provider_name` 和 `source_id`，能反向查回原始链接。
- **对齐 OTel GenAI semantic conventions**：字段名尽量与 OTel 的 `gen_ai.*` 命名一致（详见末尾"OTel 对齐"小节），未来如果想把 Claude Code 的 tool trace 直接通过 OTel collector 导进来，结构是天然兼容的。

---

## Conversation

```ts
type Conversation = {
  id: string;              // 我们自己生成的稳定 ID（建议 provider_name + ":" + source_id）
  provider_name: Provider; // 来源厂商，对齐 OTel `gen_ai.provider.name`
  source_id: string;       // 来源系统里的原始 ID
  source_url?: string;     // 能跳回原始对话的链接（如果有）

  title: string;           // 标题，多数来源会自动起一个
  created_at: string;      // ISO 8601
  updated_at: string;      // ISO 8601

  workspace?: string;      // Claude project / ChatGPT folder / Claude Code 的 cwd
  request_model?: string;  // 主要请求的模型（对齐 `gen_ai.request.model`）
  response_model?: string; // 主要实际响应的模型（对齐 `gen_ai.response.model`）

  messages: Message[];     // 扁平数组，靠 parent_id 还原树
  usage?: Usage;           // 整个会话聚合的 token 使用量（importer 累加）

  metadata: Record<string, unknown>;  // 源系统独有的，不强求结构
};

// 对齐 OTel `gen_ai.provider.name` enum，按需扩展
type Provider =
  | "anthropic"           // 涵盖 claude_web 和 claude_code，用 metadata.surface 区分
  | "openai"              // 涵盖 chatgpt_web 和 openai api
  | "gcp.gemini"
  | "gcp.vertex_ai"
  | "aws.bedrock"
  | "deepseek"
  | "mistral_ai"
  | "x_ai"
  | string;               // 留扩展位
```

> **注意 `provider_name` 不等于 "surface"**：Claude 网页和 Claude Code 都是 `anthropic`，但呈现形态不同。importer 把"网页 / CLI / IDE"这种区分写进 `metadata.surface`（值如 `claude_web` / `claude_code` / `chatgpt_web`）。这样保持与 OTel 对齐的同时，也保留了原本"来源"的语义。

## Message

```ts
type Message = {
  id: string;
  parent_id: string | null;            // null = 根；多个 child 表示分支/重试
  role: "user" | "assistant" | "system" | "tool";
  created_at: string;

  content: ContentBlock[];             // 多模态，永远是数组

  response_model?: string;             // 对齐 `gen_ai.response.model`，仅 assistant
  finish_reasons?: string[];           // 对齐 `gen_ai.response.finish_reasons`，多 candidate 时是数组
  operation_name?: OperationName;      // 对齐 `gen_ai.operation.name`
  usage?: Usage;                       // 这一条 message 的 token 消耗

  references?: Reference[];            // 这条消息引用了哪些消息/artifact，给将来引用图留口子
  metadata: Record<string, unknown>;
  raw?: unknown;                       // 原始 JSON 片段（无损保真）
};

// 对齐 OTel `gen_ai.operation.name` enum
type OperationName =
  | "chat"
  | "text_completion"
  | "generate_content"
  | "embeddings"
  | "execute_tool"
  | "create_agent"
  | "invoke_agent"
  | "invoke_workflow"
  | "retrieval";
```

## ContentBlock（discriminated union）

```ts
type ContentBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; text: string }                                // Claude extended thinking / GPT reasoning
  | { type: "image"; mime: string; url?: string; data_base64?: string }
  | { type: "file"; name: string; mime: string; url?: string; size?: number }
  | { type: "tool_use"; tool_call_id: string; name: string; arguments: unknown }   // 对齐 `gen_ai.tool.call.id` / `gen_ai.tool.name` / `gen_ai.tool.call.arguments`
  | { type: "tool_result"; tool_call_id: string; result: unknown; is_error?: boolean } // 对齐 `gen_ai.tool.call.result`
  | { type: "artifact"; artifact_id: string; kind: string; title?: string; content: string };  // Claude artifacts / GPT canvas
```

`tool_use` / `tool_result` 用同一个 `tool_call_id` 配对，方便 viewer 折叠展示（"Bash: ls → 10 行输出"这种）。这对解决"细节太多"很关键，因为绝大多数会话噪声来自工具调用展开。

## Usage（对齐 OTel `gen_ai.usage.*`）

```ts
type Usage = {
  input_tokens?: number;                  // `gen_ai.usage.input_tokens`
  output_tokens?: number;                 // `gen_ai.usage.output_tokens`
  cache_creation_input_tokens?: number;   // `gen_ai.usage.cache_creation.input_tokens`
  cache_read_input_tokens?: number;       // `gen_ai.usage.cache_read.input_tokens`
  reasoning_output_tokens?: number;       // `gen_ai.usage.reasoning.output_tokens`，Claude thinking / o1 推理消耗
};
```

Anthropic 和 OpenAI 的 API 都直接返回这些字段，importer 拷过来零成本。Conversation 级别的 `usage` 是 importer 对所有 Message 求和（不是源系统提供的）。

## Reference（引用图，预留扩展）

```ts
type Reference = {
  target_message_id: string;
  target_conversation_id?: string;     // 跨会话引用时填
  kind: "quote" | "follow_up" | "related" | string;
  note?: string;                       // 用户写的引用理由
};
```

v0 不会主动产生 `references`，留这个字段是为了：未来用户在 viewer 里手动"把消息 A 标为对消息 B 的回应"时，有地方落地，不用再改 schema。

---

## Surface 映射速查

`provider_name` 写厂商，`metadata.surface` 区分呈现形态：

| 字段 / 概念 | surface=claude_web | surface=claude_code | surface=chatgpt_web |
|---|---|---|---|
| provider_name | `anthropic` | `anthropic` | `openai` |
| 原始格式 | `conversations.json`（一个数组多个会话）+ 单独 export | `~/.claude/projects/*/sessions/*.jsonl`（每行一条事件） | `conversations.json`（含 message tree） |
| 分支 / retry | `parent_message_uuid` | 单线为主，rewind 会产生分支 | `mapping` 里 `parent` 字段 |
| 工具调用 | `tool_use` / `tool_result` content blocks | 同 Claude API 格式 | `tool_calls`（Code Interpreter / Web 等） |
| 思考 | `thinking` block | 同 | `reasoning` / `o1`-类隐藏推理 |
| Artifacts / Canvas | `artifact` content block | 无 | `canvas` |
| workspace | Claude project | session 所在 cwd | folder / GPT 名 |
| usage | API 响应里有 | session 文件里有 | export 中部分有 |

---

## 存储与目录布局（v0）

按 `provider_name/surface` 两级分目录，方便单 provider 多 surface 共存：

```
data/
  conversations/
    anthropic/
      claude_web/2026-05/<conversation_id>.json
      claude_code/2026-05/<conversation_id>.json
    openai/
      chatgpt_web/2026-05/<conversation_id>.json
  raw/                       # 原始 export 文件归档，永不修改
    anthropic/claude_web/<date>.zip
    openai/chatgpt_web/<date>.zip
```

- 一个会话一个 JSON：好 grep、好 git diff、好手动审查。规模到瓶颈时再上 SQLite/DuckDB，不预先优化。
- `raw/` 永远保留原始 export，importer 只读它，输出到 `conversations/`。导入逻辑变了可以重跑，不会丢东西。

---

## OTel 对齐：采用了什么，没采用什么

**采用的命名（直接借用 `gen_ai.*` 后缀）：**
- `provider_name` ← `gen_ai.provider.name`（及其 enum）
- `request_model` / `response_model` ← `gen_ai.request.model` / `gen_ai.response.model`
- `finish_reasons[]` ← `gen_ai.response.finish_reasons`
- `operation_name` ← `gen_ai.operation.name`（及其 enum）
- `usage.*` ← `gen_ai.usage.*`（含 cache 和 reasoning tokens）
- `tool_call_id` / `tool.name` / `arguments` / `result` ← `gen_ai.tool.call.id` / `gen_ai.tool.name` / `gen_ai.tool.call.arguments` / `gen_ai.tool.call.result`
- `conversation.id` 概念 ← `gen_ai.conversation.id`

**没采用的：**
- OTel 的 span / event / metric 三层结构 —— 它服务的是单次请求的 observability，我们要的是离线、长生命周期的归档树，强行套会扭曲数据。
- `gen_ai.evaluation.*`（评估打分）—— 我们不是 eval 平台。
- `gen_ai.request.temperature / top_p / ...`（采样参数）—— export 里一般拿不到，先不进顶层 schema，importer 如果偶然能拿到可塞 `metadata`。
- `gen_ai.agent.*`（agent 元数据）—— 第一期单 agent，先不引入。

**OTel 状态提示**：截至 2026-05，整个 GenAI semantic conventions 仍然标记为 `Development`（experimental），未来字段名还可能调整。我们对齐它是为了"将来想接入 OTel 工具链时不用翻译层"，不是把它当不可变契约。如果上游改名，我们跟着迁移即可。

## 故意不放进 v0 的东西（防止过度设计）

- 嵌入向量 / 语义检索 → 解决"找重点"前先看朴素全文检索 + 折叠视图够不够。
- 用户笔记 / 高亮 / 标签 → 等 viewer 形态稳定再加，避免现在猜。
- 跨会话引用 / 知识图算法 → 二期；schema 里 `references` 字段只是数据落地点，可视化和推断逻辑都不在 v0。
- 同步协议 / 多端 → 先单机。
- 自动生成的会话 outline / 摘要 → 见末尾"开放问题"。

---

## 下一步

1. 拿一份你自己的 Claude `conversations.json` 和 ChatGPT export，跑一遍 importer 原型，看 schema 在真实数据上有没有崩。
2. 在导入后的 JSON 上做一个最小 viewer（建议先 CLI / 单页 HTML，不上前端框架），重点验证两个东西：
   - 工具调用折叠后，回看长会话是不是真的清爽了；
   - 分支/重试的可视化怎么呈现最直觉。
3. viewer 形态稳定后，再讨论浏览器插件 / 富前端。

## 延后决策（已确认方向，等基础跑通后再设计）

- **Overview / outline panel**（2026-05-17 用户确认要做，但延后到 importer + 基础 viewer 之后）：从全局视角定位对话内容、服务"找重点"痛点。设计时需要在"反 LLM 生成"哲学的边界上谨慎：
  - **倾向 (a)**：纯规则提取 —— 用 user message 作为天然锚点 + 工具调用归并 + 标题级文本分段，**完全不调用 LLM**，本质是"放大用户已经说过的话"。
  - **折中 (b)**：opt-in 的 LLM 摘要 outline，但生成结果用户可编辑、编辑后系统不再覆盖。
  - **(c) 完全不做**已被排除。

  schema 层面 v0 不需要为 outline 加字段：outline 可以作为派生数据存到 `data/overlays/<conversation_id>.json`，与主 conversation JSON 解耦，方便迭代时整体重算。等真实长对话数据上手后再定 (a) 还是 (b)。
