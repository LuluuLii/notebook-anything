import { useState } from "react";
import { useKnowledge, useManifest } from "../api/client";

const KIND_OPTIONS = [
  { key: "all", label: "全部" },
  { key: "insight", label: "洞察 Insights" },
  { key: "fact", label: "事实 Facts" },
  { key: "intent", label: "意图 Intents" },
];

export default function Knowledge() {
  const [kind, setKind] = useState("all");
  const [selected, setSelected] = useState<string>("k1");
  const { data } = useKnowledge(kind);
  const { data: manifest } = useManifest();

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const detail = items.find(k => k.id === selected) || items[0];
  const pending = manifest?.counts.review_pending ?? 0;

  return (
    <div style={{ padding: "26px 32px 60px" }}>
      <div style={{ fontSize: 11, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
        知识 · KNOWLEDGE
      </div>
      <h1 style={{ fontSize: 25, fontWeight: 400, margin: "7px 0 16px" }}>知识</h1>

      <div style={{
        display: "grid",
        gridTemplateColumns: "minmax(120px, 150px) minmax(260px, 1fr) minmax(230px, 310px)",
        gap: 0,
        borderTop: "1px solid var(--color-divider)",
      }}>
        <div style={{ borderRight: "1px solid var(--color-divider)", padding: "22px 20px 22px 0" }}>
          <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 12 }}>
            类型
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3, marginBottom: 24 }}>
            {KIND_OPTIONS.map((k) => (
              <div
                key={k.key}
                onClick={() => setKind(k.key)}
                style={{
                  fontSize: 13.5, padding: "5px 8px", cursor: "pointer", borderRadius: 2,
                  background: kind === k.key ? "color-mix(in srgb, var(--color-accent) 12%, transparent)" : "transparent",
                  color: kind === k.key ? "var(--color-accent-700)" : "inherit",
                }}
              >
                {k.label}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 12 }}>
            状态
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, color: "var(--color-neutral-700)" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>已确认</span><span style={{ fontVariantNumeric: "tabular-nums" }}>24</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>待复核</span><span style={{ fontVariantNumeric: "tabular-nums", color: "var(--color-accent-700)" }}>{pending}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>单一来源</span><span style={{ fontVariantNumeric: "tabular-nums" }}>9</span>
            </div>
          </div>
        </div>

        <div style={{ padding: "22px 24px" }}>
          <div style={{ fontSize: 11.5, color: "var(--color-neutral-600)", marginBottom: 14, fontVariantNumeric: "tabular-nums" }}>
            {items.length} / {total} 条
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {items.map((k) => (
              <div
                key={k.id}
                onClick={() => setSelected(k.id)}
                style={{
                  padding: "12px 12px",
                  borderBottom: "1px solid var(--color-divider)",
                  cursor: "pointer",
                  background: k.id === selected ? "color-mix(in srgb, var(--color-accent) 7%, transparent)" : "transparent",
                }}
              >
                <div style={{ display: "flex", gap: 10, alignItems: "baseline", justifyContent: "space-between" }}>
                  <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
                    {k.kindLabel}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>
                    {k.meta}
                  </div>
                </div>
                <div style={{ fontSize: 14, lineHeight: 1.7, marginTop: 6 }}>{k.text}</div>
                <div style={{ display: "flex", gap: 12, marginTop: 9, fontSize: 11.5, color: "var(--color-neutral-600)" }}>
                  <span>{k.project}</span>
                  <span>{k.evidenceLabel}</span>
                  <span style={{ color: "var(--color-accent-700)" }}>{k.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ borderLeft: "1px solid var(--color-divider)", padding: "22px 0 22px 24px" }}>
          {detail && (
            <>
              <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)" }}>
                详情与关联
              </div>
              <div style={{ fontFamily: "'Cormorant Garamond', 'Noto Serif SC', serif", fontSize: 18, lineHeight: 1.45, margin: "8px 0 12px" }}>
                {detail.text}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--color-neutral-700)", lineHeight: 1.8, marginBottom: 18 }}>
                {detail.note}
              </div>

              <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 9 }}>
                证据链
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                {detail.ev.map((e, i) => (
                  <div key={i} style={{ borderLeft: "2px solid var(--color-accent-300)", padding: "2px 0 2px 12px" }}>
                    <div style={{ fontSize: 13, lineHeight: 1.7 }}>{e.text}</div>
                    <div style={{ fontSize: 11, color: "var(--color-neutral-600)", marginTop: 5, fontVariantNumeric: "tabular-nums" }}>
                      {e.source}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 9 }}>
                它连着什么
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {detail.links.map((l, i) => (
                  <div key={i} style={{ display: "flex", gap: 9, alignItems: "baseline", fontSize: 13 }}>
                    <span style={{ color: "var(--color-accent)", fontSize: 11 }}>{l.rel}</span>
                    <span style={{ lineHeight: 1.65 }}>{l.text}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
