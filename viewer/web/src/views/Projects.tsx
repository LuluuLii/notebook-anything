import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useProjects } from "../api/client";

export default function Projects() {
  const { data } = useProjects();
  const [openProject, setOpenProject] = useState<string>("结算网关");
  const nav = useNavigate();

  return (
    <div style={{ padding: "26px 32px 60px" }}>
      <div style={{ fontSize: 11, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
        项目 · PROJECTS
      </div>
      <h1 style={{ fontSize: 25, fontWeight: 400, margin: "7px 0 5px" }}>项目</h1>
      <p style={{ fontSize: 13, lineHeight: 1.7, color: "var(--color-neutral-700)", maxWidth: 560, marginBottom: 18 }}>
        条形是近 14 日的会话密度。未解意图越多、确认率越低的项目，越值得先花一次复核。
      </p>

      <div style={{ display: "flex", flexDirection: "column", borderTop: "1px solid var(--color-divider)" }}>
        {(data?.items ?? []).map((p) => {
          const on = openProject === p.name;
          return (
            <div key={p.name}>
              <div
                onClick={() => setOpenProject(on ? "" : p.name)}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(150px, 190px) minmax(110px, 1fr) 68px 78px 92px",
                  gap: 14, alignItems: "center",
                  padding: "14px 4px",
                  borderBottom: "1px solid var(--color-divider)",
                  cursor: "pointer",
                  background: on ? "color-mix(in srgb, var(--color-accent) 6%, transparent)" : "transparent",
                }}
              >
                <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                  <span style={{ color: "var(--color-accent)", fontSize: 11, width: 9 }}>{on ? "▾" : "▸"}</span>
                  <span>
                    <span style={{ fontSize: 15 }}>{p.name}</span>
                    <span style={{ display: "block", fontSize: 11.5, color: "var(--color-neutral-600)", marginTop: 4 }}>
                      {p.last}
                    </span>
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 34 }}>
                  {p.bars.map((b, i) => (
                    <div
                      key={i}
                      style={{
                        flex: 1, height: b.h,
                        background: "var(--color-accent-200)",
                        borderTop: "1px solid var(--color-accent-500)",
                      }}
                    />
                  ))}
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 22, fontVariantNumeric: "tabular-nums" }}>
                    {p.sessions}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--color-neutral-600)" }}>会话</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{
                    fontFamily: "'Cormorant Garamond', serif", fontSize: 22, fontVariantNumeric: "tabular-nums",
                    color: "var(--color-accent-700)",
                  }}>
                    {p.open}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--color-neutral-600)" }}>未解意图</div>
                </div>
                <div>
                  <div style={{ height: 4, background: "var(--color-neutral-300)" }}>
                    <div style={{ height: 4, background: "var(--color-accent)", width: `${p.pct}%` }} />
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--color-neutral-600)", marginTop: 5 }}>{p.pct}% 已确认</div>
                </div>
              </div>

              {on && (
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 0,
                  borderBottom: "1px solid var(--color-divider)",
                  background: "color-mix(in srgb, var(--color-accent) 4%, transparent)",
                }}>
                  <div style={{ padding: "18px 22px 20px 26px", borderRight: "1px solid var(--color-divider)" }}>
                    <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 10 }}>
                      会话 · {p.sessions}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                      {p.sessionList.map((x, i) => (
                        <div key={i}>
                          <div style={{ fontSize: 13, lineHeight: 1.6 }}>{x.title}</div>
                          <div style={{ fontSize: 11, color: "var(--color-neutral-600)", marginTop: 3, fontVariantNumeric: "tabular-nums" }}>
                            {x.sub}
                          </div>
                        </div>
                      ))}
                      <div style={{ fontSize: 11.5, color: "var(--color-neutral-500)" }}>{p.sessionsMore}</div>
                    </div>
                  </div>

                  <div style={{ padding: "18px 22px 20px", borderRight: "1px solid var(--color-divider)" }}>
                    <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-accent-700)", marginBottom: 10 }}>
                      未解意图 · {p.open}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                      {p.intentList.map((x, i) => (
                        <div key={i} style={{ borderLeft: "2px solid var(--color-accent-300)", paddingLeft: 10 }}>
                          <div style={{ fontSize: 13, lineHeight: 1.65 }}>{x.title}</div>
                          <div style={{ fontSize: 11, color: "var(--color-neutral-600)", marginTop: 3 }}>{x.sub}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ padding: "18px 26px 20px 22px" }}>
                    <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 10 }}>
                      已确认知识 · {p.pct}%
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                      {p.confirmedList.map((x, i) => (
                        <div key={i}>
                          <div style={{ fontSize: 13, lineHeight: 1.65 }}>{x.title}</div>
                          <div style={{ fontSize: 11, color: "var(--color-accent-700)", marginTop: 3 }}>{x.sub}</div>
                        </div>
                      ))}
                      <div
                        onClick={() => nav("/knowledge")}
                        style={{
                          fontSize: 12, color: "var(--color-accent-700)",
                          cursor: "pointer", borderBottom: "1px dotted var(--color-accent)",
                          alignSelf: "flex-start",
                        }}
                      >
                        在知识里查看全部 →
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
