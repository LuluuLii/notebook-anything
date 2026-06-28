# Runner / Orchestrator / Spec —— subagent 执行三层契约（v0）

notebook-anything 的所有 subagent（review / 提示 / 整理）都遵循同一套执行契约，目的：

- **引擎可换**：今天跑在 Claude Code 上、明天跑在 openclaw 或 hermes 上，只换 Runner 实现
- **调度可调**：哪个 spec 该用哪个模型、几次重试、怎么裁切上下文 —— 集中在 Orchestrator 一层，便于实验
- **能力定义可读**：每个 subagent 是一份 YAML spec，不写代码也能 review

## 三层

```
┌──────────────────────────────────────────────────────┐
│ Spec                                                 │
│ agent/specs/<name>.toml                              │
│   - inputs / outputs schema                          │
│   - system_prompt / user_prompt_template             │
│   - required_capabilities: [llm_chat, file_read, ...] │
│ 引擎无关。这是 subagent 的"定义"。                   │
└──────────────────────────────────────────────────────┘
                      ▲
                      │ orchestrator.dispatch(spec_name, context)
┌──────────────────────────────────────────────────────┐
│ Orchestrator                                         │
│ agent/orchestrator/default.py                        │
│   - 路由：spec_name → runner_kind, model             │
│   - 重试 / fallback / 上下文裁切策略                 │
│   - 成本与延迟 telemetry                             │
│ 这一层是"调度大脑"，可以热替换调优。                │
└──────────────────────────────────────────────────────┘
                      ▲
                      │ runner.run(spec, context, model)
┌──────────────────────────────────────────────────────┐
│ Runner                                               │
│ agent/runner/{base.py, claude_code.py, ...}          │
│   - 拿 spec + context，调对应引擎，返回 JSON         │
│   - 引擎相关的脏活：CLI 拼装、stdout 解析、code-fence │
│ 这一层是"引擎适配器"，每个引擎一份实现。            │
└──────────────────────────────────────────────────────┘
```

## 接口

```python
# Runner（base.py）
class Runner(Protocol):
    name: str  # "claude_code" / "openclaw" / "hermes"
    def run(self, spec: Spec, context: dict, model: str) -> RunResult: ...

class RunResult(NamedTuple):
    output: dict | None     # 解析后的 JSON；失败为 None
    raw: str                # 原始 stdout
    cost_usd: float
    duration_s: float
    input_tokens: int
    output_tokens: int
    error: str | None
```

```python
# Spec（YAML loader 出来的对象）
class Spec(NamedTuple):
    name: str
    description: str
    inputs: dict           # JSON schema-ish
    outputs: dict          # JSON schema-ish
    system_prompt: str
    user_prompt_template: str   # 用 {placeholder} 占位
    required_capabilities: list[str]
```

```python
# Orchestrator（default.py）
def dispatch(spec_name: str, context: dict, *, runner: Runner | None = None) -> RunResult:
    """根据 spec 路由到模型 + 处理重试。运行细节由 Runner 完成。"""
```

## 红线

1. **Spec 不能引用具体引擎**。如果 spec 里出现 "claude --model" 之类，是错的。
2. **Runner 不能写 Tier 1/2 文件**。Runner 只负责返回结构化输出；持久化由调用方做。
   - 理由：换引擎时不应该担心副作用泄漏。
3. **Orchestrator 不重写 Spec 字段**。它只决定"用哪个 Runner / 模型 / 重试几次"，不动 prompt 内容。
   - 理由：prompt 调优应该在 spec 文件里 review，不应该藏在 orchestrator 代码里。

## v0 默认调度策略

| Spec | Runner | 模型 | 重试 | 备注 |
|---|---|---|---|---|
| `knowledge_probe` | claude_code | haiku | 2 | 单 conv 抽 insight |
| _(未来)_ `knowledge_journey` | claude_code | sonnet | 1 | 跨 conv 聚合演进 |
| _(未来)_ `skill_extract` | claude_code | haiku | 2 | 抽 tool_use 序列 |
