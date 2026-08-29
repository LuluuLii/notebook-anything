import { useSessions } from "../api/client";

export default function Sessions() {
  const { data } = useSessions();
  const sessions = data?.items ?? [];
  const src = data?.source ?? "fixture";

  return (
    <div style={{ padding: "26px 32px 60px" }}>
      <div style={{ fontSize: 11, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
        会话 · SESSIONS
      </div>
      <h1 style={{ fontSize: 25, fontWeight: 400, margin: "7px 0 5px" }}>会话</h1>
      <p style={{ fontSize: 13, lineHeight: 1.7, color: "var(--color-neutral-700)", maxWidth: 560, marginBottom: 8 }}>
        叙事里的每一处引用都能落回这里的某一轮对话。已被引用过的会话带有金色标记。
      </p>
      <div style={{ fontSize: 11, color: "var(--color-neutral-500)", marginBottom: 18 }}>
        {src === "real"
          ? `来源：data/conversations/ · 共 ${sessions.length} 场`
          : `来源：seed fixture · 抽取管道就位后自动切到真实数据`}
      </div>
      <div style={{ borderTop: "1px solid var(--color-divider)" }}>
        {sessions.slice(0, 200).map((s, i) => (
          <div
            key={i}
            style={{
              display: "grid",
              gridTemplateColumns: "140px minmax(200px, 1fr) 140px 62px 76px",
              gap: 14, alignItems: "baseline",
              padding: "11px 4px",
              borderBottom: "1px solid var(--color-divider)",
              cursor: "pointer",
            }}
          >
            <div style={{ fontSize: 12, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>
              {s.date}
            </div>
            <div style={{ fontSize: 13.5, lineHeight: 1.55, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {s.title}
            </div>
            <div style={{ fontSize: 12, color: "var(--color-neutral-700)" }}>{s.project}</div>
            <div style={{ fontSize: 12, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>{s.turns} 轮</div>
            <div style={{ fontSize: 11.5, color: "var(--color-accent-700)" }}>{s.cited}</div>
          </div>
        ))}
        {sessions.length > 200 && (
          <div style={{ padding: "18px 4px", fontSize: 12, color: "var(--color-neutral-500)" }}>
            仅显示前 200 条，共 {sessions.length} 条。分页 / 检索待做。
          </div>
        )}
      </div>
    </div>
  );
}
