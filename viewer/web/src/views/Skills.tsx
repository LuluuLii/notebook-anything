import { useState } from "react";
import { useSkills } from "../api/client";

export default function Skills() {
  const { data } = useSkills();
  const [selected, setSelected] = useState<string>("sk2");

  const skills = data?.items ?? [];
  const versions = data?.versions ?? [];
  const pack = data?.memory_pack ?? [];
  const skill = skills.find(s => s.id === selected) || skills[0];

  return (
    <div style={{ padding: "26px 32px 60px", display: "flex", gap: 26, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 0, maxWidth: 740 }}>
        <div style={{ fontSize: 11, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
          技能 · agent 的一侧
        </div>
        <h1 style={{ fontSize: 25, fontWeight: 400, margin: "7px 0 5px" }}>技能</h1>
        <p style={{ fontSize: 13, lineHeight: 1.7, color: "var(--color-neutral-700)", maxWidth: 580 }}>
          从执行痕迹凝练出的可执行做法。会话与知识是 agent 能读的记忆，技能是它能照着做的那一层。
        </p>

        <div style={{ height: 16 }} />

        <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 10 }}>
          技能清单 · 按复用检测的健康度排序
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {skills.map((s) => (
            <div
              key={s.id}
              onClick={() => setSelected(s.id)}
              style={{
                border: "1px solid var(--color-divider)",
                borderLeft: `2px solid ${s.bad ? "var(--color-accent)" : "var(--color-neutral-400)"}`,
                borderRadius: 3,
                padding: "12px 15px", cursor: "pointer",
                background: s.id === selected ? "color-mix(in srgb, var(--color-accent) 6%, transparent)" : "transparent",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
                <div style={{ fontSize: 14.5 }}>{s.name}</div>
                <div style={{ fontSize: 11, color: s.bad ? "var(--color-accent-700)" : "var(--color-neutral-600)", whiteSpace: "nowrap" }}>
                  {s.health}
                </div>
              </div>
              <div style={{ fontSize: 12.5, lineHeight: 1.7, color: "var(--color-neutral-700)", marginTop: 5 }}>
                {s.summary}
              </div>
              <div style={{
                display: "flex", gap: 14, flexWrap: "wrap", marginTop: 8,
                fontSize: 11, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums",
              }}>
                <span>复用 {s.uses} 次</span>
                <span>成功 {s.rate}</span>
                <span>上次 {s.last}</span>
                <span>{s.steps} 步</span>
              </div>
            </div>
          ))}
        </div>

        {skill && (
          <div style={{ marginTop: 24, border: "1px solid var(--color-divider)", borderRadius: 3 }}>
            <div style={{
              display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline",
              padding: "11px 16px", borderBottom: "1px solid var(--color-divider)",
              background: "color-mix(in srgb, var(--color-accent) 5%, transparent)",
            }}>
              <div style={{ fontSize: 12.5 }}>{skill.name}</div>
              <div style={{ fontSize: 11, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>
                {skill.version}
              </div>
            </div>
            <div style={{ padding: 18 }}>
              <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 10 }}>
                步骤 · 由 {skill.traces} 次执行痕迹凝练
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                {skill.steps_.map((st) => (
                  <div key={st.no} style={{ display: "grid", gridTemplateColumns: "22px minmax(0, 1fr) auto", gap: 11, alignItems: "baseline" }}>
                    <div style={{
                      fontFamily: "'Cormorant Garamond', serif",
                      fontSize: 15, fontVariantNumeric: "tabular-nums",
                      color: "var(--color-neutral-500)",
                    }}>
                      {st.no}
                    </div>
                    <div>
                      <div style={{ fontSize: 14, lineHeight: 1.65 }}>{st.text}</div>
                      <div style={{ fontSize: 11, color: "var(--color-neutral-600)", marginTop: 3 }}>{st.from}</div>
                    </div>
                    <div style={{ fontSize: 11, color: st.bad ? "var(--color-accent-700)" : "var(--color-neutral-500)", whiteSpace: "nowrap" }}>
                      {st.flag}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 18, borderTop: "1px solid var(--color-divider)", paddingTop: 14 }}>
                <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-accent-700)", marginBottom: 8 }}>
                  复用检测
                </div>
                <div style={{ fontSize: 13.5, lineHeight: 1.8 }}>{skill.detect}</div>
                <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
                  <div style={{
                    padding: "7px 15px", border: "1px solid var(--color-accent)",
                    color: "var(--color-accent-700)", borderRadius: 3, fontSize: 12.5, cursor: "pointer",
                  }}>
                    按我的说法改这一步
                  </div>
                  <div style={{
                    padding: "7px 15px", border: "1px solid var(--color-divider)",
                    borderRadius: 3, fontSize: 12.5, cursor: "pointer",
                  }}>
                    确认现状，冻结版本
                  </div>
                  <div style={{
                    padding: "7px 15px", border: "1px solid var(--color-divider)",
                    borderRadius: 3, fontSize: 12.5, cursor: "pointer",
                  }}>
                    拿去练习台出一张卡
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Memory pack + versions rail */}
      <div style={{ flex: "1 1 300px", minWidth: 290, maxWidth: 330, borderLeft: "1px solid var(--color-divider)", paddingLeft: 22 }}>
        <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 12 }}>
          写回给 agent
        </div>
        <div style={{ border: "1px solid var(--color-divider)", borderRadius: 3, padding: "13px 14px" }}>
          <div style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>memory-pack · v7 · 草稿</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10, fontSize: 12, color: "var(--color-neutral-700)" }}>
            {pack.map((p) => (
              <div key={p.name} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <span>{p.name}</span>
                <span style={{ fontVariantNumeric: "tabular-nums", color: p.accent ? "var(--color-accent-700)" : "inherit" }}>
                  {p.n}
                </span>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 13 }}>
            <div style={{
              padding: "6px 12px", textAlign: "center",
              border: "1px solid var(--color-accent)",
              color: "var(--color-accent-700)", borderRadius: 3, fontSize: 12, cursor: "pointer",
            }}>
              写回 agent
            </div>
            <div style={{
              padding: "6px 12px", textAlign: "center",
              border: "1px solid var(--color-divider)", borderRadius: 3, fontSize: 12, cursor: "pointer",
            }}>
              导出 SKILL.md + AGENTS.md
            </div>
          </div>
        </div>

        <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)", margin: "20px 0 10px" }}>
          迭代记录
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {versions.map((v) => (
            <div key={v.tag} style={{ padding: "12px 0", borderBottom: "1px solid var(--color-divider)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>
                <span style={{ color: "var(--color-accent-700)" }}>{v.tag}</span>
                <span>{v.date}</span>
              </div>
              <div style={{ fontSize: 12.5, lineHeight: 1.7, marginTop: 5 }}>{v.note}</div>
            </div>
          ))}
        </div>
        <div style={{
          marginTop: 18, fontSize: 12.5, lineHeight: 1.85, color: "var(--color-neutral-700)",
          borderLeft: "2px solid var(--color-accent-300)", paddingLeft: 12,
        }}>
          同一个问题再犯，说明的不是 agent 记性差，而是这条技能写得不准。复用检测就是拿来找这种句子的。
        </div>
      </div>
    </div>
  );
}
