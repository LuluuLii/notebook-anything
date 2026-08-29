import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNarrative, useEvidence, useOpenIntents, useManifest } from "../api/client";
import type { EvidenceItem, HeroStat } from "../types";

type Mode = "time" | "project" | "query";
type Range = 7 | 30;

const KIND_STYLE: Record<string, { edge: string; bd: string; bg: string; fg: string; strength: string }> = {
  "事实":     { edge: "var(--color-accent-500)", bd: "1px solid var(--color-accent-500)", bg: "var(--color-accent-500)", fg: "var(--color-bg)", strength: "可依赖" },
  "洞察":     { edge: "var(--color-accent-700)", bd: "1px solid var(--color-accent-700)", bg: "var(--color-accent-200)", fg: "var(--color-accent-700)", strength: "需你确认" },
  "派生":     { edge: "var(--color-accent-700)", bd: "1px solid var(--color-accent-700)", bg: "var(--color-accent-200)", fg: "var(--color-accent-700)", strength: "统计推得" },
  "意图":     { edge: "var(--color-neutral-500)", bd: "1px dashed var(--color-neutral-600)", bg: "transparent", fg: "var(--color-neutral-700)", strength: "未收口" },
  "会话":     { edge: "var(--color-neutral-400)", bd: "1px solid var(--color-neutral-400)", bg: "transparent", fg: "var(--color-neutral-600)", strength: "原文" },
  "你的批注": { edge: "var(--color-accent)", bd: "1px solid var(--color-accent)", bg: "color-mix(in srgb, var(--color-accent) 14%, transparent)", fg: "var(--color-accent-700)", strength: "你写的" },
};

function styleFor(kind: string) {
  return KIND_STYLE[kind] || KIND_STYLE["会话"];
}

function HeroStats({ stats }: { stats: HeroStat[] }) {
  return (
    <div style={{
      borderTop: "1px solid var(--color-divider)",
      borderBottom: "1px solid var(--color-divider)",
      padding: "14px 0",
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))",
      gap: 14,
    }}>
      {stats.map((s, i) => (
        <div key={i}>
          <div style={{
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: 23,
            lineHeight: 1,
            fontVariantNumeric: "tabular-nums",
            color: s.accent ? "var(--color-accent-700)" : "inherit",
          }}>
            {s.value}
          </div>
          <div style={{
            fontSize: 10,
            letterSpacing: ".12em",
            textTransform: "uppercase",
            color: "var(--color-neutral-600)",
            marginTop: 5,
          }}>
            {s.label}
          </div>
        </div>
      ))}
    </div>
  );
}

function EvidenceCard({ e }: { e: EvidenceItem }) {
  const st = styleFor(e.kind);
  return (
    <div style={{
      border: "1px solid var(--color-divider)",
      borderLeft: `2px solid ${st.edge}`,
      borderRadius: 3,
      padding: "10px 11px",
      cursor: "pointer",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <span style={{
          fontSize: 9.5,
          letterSpacing: ".1em",
          textTransform: "uppercase",
          padding: "2px 7px",
          borderRadius: 2,
          border: st.bd,
          background: st.bg,
          color: st.fg,
        }}>
          {e.kind}
        </span>
        {e.date && (
          <span style={{ fontSize: 10.5, color: "var(--color-neutral-500)", fontVariantNumeric: "tabular-nums" }}>
            {e.date}
          </span>
        )}
      </div>
      <div style={{ fontSize: 12.5, lineHeight: 1.65, marginTop: 7 }}>{e.text}</div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", marginTop: 8 }}>
        <span style={{ fontSize: 11, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>
          {e.source}
        </span>
        <span style={{ fontSize: 10.5, color: st.fg, whiteSpace: "nowrap" }}>{st.strength}</span>
      </div>
    </div>
  );
}

export default function Narrative() {
  const { data: n, isLoading } = useNarrative();
  const { data: intents } = useOpenIntents();
  const { data: manifest } = useManifest();
  const nav = useNavigate();

  const [mode, setMode] = useState<Mode>("time");
  const [range, setRange] = useState<Range>(7);
  const [narrProject, setNarrProject] = useState<string>("结算网关");
  const [para, setPara] = useState<string>("p1");
  const [note, setNote] = useState<string>("");
  const [noteStatus, setNoteStatus] = useState<string>("");

  const { data: evidence } = useEvidence(para);

  if (isLoading || !n) return <div className="status-pad">加载中…</div>;

  const isTime = mode === "time";
  const isProjectMode = mode === "project";
  const isQuery = mode === "query";

  const toolbarPlaceholder =
    mode === "query"
      ? "换一个问题重述这段时间，例如：我对 agent 记忆的理解变了吗？"
      : mode === "project"
      ? "在这个项目里追问，例如：哪条旧结论已经过期？"
      : "给这段时间换一个视角，例如：我最常返工的是哪类问题？";

  const proj = n.project_hero[narrProject];
  const projBars = n.project_bars[narrProject] || [];

  const railTitle = n.rail_titles[para] || "这一段的来源";
  const railSubtitle = n.rail_subtitles[para] || "";

  const pendingCount = manifest?.counts.review_pending ?? 0;

  return (
    <div style={{ display: "flex", alignItems: "stretch", minHeight: "100vh" }}>
      {/* left/main column */}
      <div style={{ flex: 1, minWidth: 0, padding: "26px 40px 60px" }}>
        {/* toolbar */}
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
          paddingBottom: 12,
          borderBottom: "1px solid var(--color-divider)",
        }}>
          <div style={{ display: "flex", border: "1px solid var(--color-divider)", borderRadius: 3, overflow: "hidden" }}>
            {(["time", "project", "query"] as Mode[]).map((m, i) => (
              <div
                key={m}
                onClick={() => setMode(m)}
                style={{
                  padding: "5px 14px",
                  fontSize: 12.5,
                  cursor: "pointer",
                  borderLeft: i > 0 ? "1px solid var(--color-divider)" : "none",
                  background: mode === m ? "color-mix(in srgb, var(--color-accent) 12%, transparent)" : "transparent",
                  color: mode === m ? "var(--color-accent-700)" : "var(--color-text)",
                }}
              >
                {m === "time" ? "时间窗" : m === "project" ? "按项目" : "按提问"}
              </div>
            ))}
          </div>
          <div style={{ flex: 1, minWidth: 260, display: "flex", gap: 8 }}>
            <input
              placeholder={toolbarPlaceholder}
              style={{
                flex: 1,
                padding: "7px 12px",
                fontFamily: "'Lora','Noto Serif SC',serif",
                fontSize: 12.5,
                background: "transparent",
                border: "1px solid var(--color-divider)",
                borderRadius: 3,
                color: "var(--color-text)",
              }}
            />
            <div style={{
              padding: "7px 16px",
              fontSize: 12.5,
              cursor: "pointer",
              border: "1px solid var(--color-accent)",
              color: "var(--color-accent-700)",
              borderRadius: 3,
              whiteSpace: "nowrap",
            }}>
              重新生成
            </div>
          </div>
        </div>

        <article style={{ maxWidth: 660, marginTop: 24 }}>
          {/* Hero */}
          {isTime && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <div style={{
                  fontSize: 10.5,
                  letterSpacing: ".16em",
                  textTransform: "uppercase",
                  color: "var(--color-accent-700)",
                }}>
                  时间窗叙事 · 近 {range} 日
                </div>
                <div style={{ display: "flex", gap: 2, border: "1px solid var(--color-divider)", borderRadius: 3, overflow: "hidden" }}>
                  {([7, 30] as Range[]).map((r, i) => (
                    <div
                      key={r}
                      onClick={() => setRange(r)}
                      style={{
                        padding: "3px 10px",
                        fontSize: 11.5,
                        cursor: "pointer",
                        borderLeft: i > 0 ? "1px solid var(--color-divider)" : "none",
                        background: range === r ? "color-mix(in srgb, var(--color-accent) 12%, transparent)" : "transparent",
                        color: range === r ? "var(--color-accent-700)" : "var(--color-neutral-700)",
                      }}
                    >
                      {r} 日
                    </div>
                  ))}
                </div>
              </div>
              <h1 style={{ fontSize: 26, lineHeight: 1.25, fontWeight: 400, margin: "8px 0", letterSpacing: "-.01em" }}>
                {n.time_hero.title_prefix}
                <span style={{ borderBottom: "1px solid var(--color-accent)" }}>{n.time_hero.title_accent}</span>
              </h1>
              <p style={{
                fontSize: 13.5, lineHeight: 1.72, color: "var(--color-neutral-700)",
                margin: "0 0 13px", textWrap: "pretty",
              }}>
                {n.time_hero.lede}
              </p>
              <HeroStats stats={n.time_hero.stats} />

              {/* time spend */}
              <div style={{ marginTop: 20 }}>
                <div style={{
                  fontSize: 10.5, letterSpacing: ".16em", textTransform: "uppercase",
                  color: "var(--color-neutral-600)", paddingBottom: 8, borderBottom: "1px solid var(--color-divider)",
                }}>
                  你的时间花在了什么上
                </div>
                <div style={{ display: "flex", gap: 4, margin: "12px 0 16px" }}>
                  {n.time_spend.map((t, i) => (
                    <div key={i} style={{ height: 9, borderRadius: 5, flex: t.pct, background: t.color }} />
                  ))}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "14px 26px" }}>
                  {n.time_spend.map((t, i) => (
                    <div key={i} style={{ display: "grid", gridTemplateColumns: "11px 1fr auto", gap: 9, alignItems: "baseline" }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: t.color, marginTop: 5 }} />
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{t.name}</div>
                        <div style={{ fontSize: 12, lineHeight: 1.6, color: "var(--color-neutral-700)", marginTop: 2 }}>
                          {t.detail}
                        </div>
                      </div>
                      <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 16, fontVariantNumeric: "tabular-nums", color: "var(--color-neutral-700)" }}>
                        {t.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {isProjectMode && proj && (
            <div>
              <div style={{ fontSize: 10.5, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
                项目叙事
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0 12px" }}>
                {Object.keys(n.project_hero).map((name) => {
                  const on = name === narrProject;
                  return (
                    <div
                      key={name}
                      onClick={() => setNarrProject(name)}
                      style={{
                        fontSize: 12,
                        padding: "3px 10px",
                        border: `1px solid ${on ? "var(--color-accent)" : "var(--color-divider)"}`,
                        color: on ? "var(--color-accent-700)" : "var(--color-neutral-700)",
                        background: on ? "color-mix(in srgb, var(--color-accent) 10%, transparent)" : "transparent",
                        borderRadius: 2,
                        cursor: "pointer",
                      }}
                    >
                      {name}
                    </div>
                  );
                })}
              </div>
              <h1 style={{ fontSize: 26, lineHeight: 1.25, fontWeight: 400, margin: "0 0 8px", letterSpacing: "-.01em" }}>
                {proj.title}
              </h1>
              <p style={{ fontSize: 13.5, lineHeight: 1.72, color: "var(--color-neutral-700)", margin: "0 0 13px" }}>
                {proj.lede}
              </p>
              <div style={{
                borderTop: "1px solid var(--color-divider)",
                borderBottom: "1px solid var(--color-divider)",
                padding: "14px 0",
                display: "grid",
                gridTemplateColumns: "minmax(200px, 1fr) repeat(auto-fit, minmax(84px, 1fr))",
                gap: 16,
                alignItems: "center",
              }}>
                <div>
                  <div style={{
                    fontSize: 10, letterSpacing: ".12em", textTransform: "uppercase",
                    color: "var(--color-neutral-600)", marginBottom: 7,
                  }}>
                    近 14 日会话密度
                  </div>
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 32 }}>
                    {projBars.map((b, i) => (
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
                </div>
                {[
                  { v: `${proj.sessions}`, label: "会话" },
                  { v: `${proj.open}`, label: "未解意图", accent: true },
                  { v: `${proj.pct}%`, label: "已确认" },
                ].map((s, i) => (
                  <div key={i}>
                    <div style={{
                      fontFamily: "'Cormorant Garamond', serif",
                      fontSize: 23, lineHeight: 1, fontVariantNumeric: "tabular-nums",
                      color: s.accent ? "var(--color-accent-700)" : "inherit",
                    }}>{s.v}</div>
                    <div style={{ fontSize: 10, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginTop: 5 }}>
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isQuery && (
            <div>
              <div style={{ fontSize: 10.5, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
                提问叙事 · 由你的问题成文
              </div>
              <div style={{ display: "flex", gap: 14, margin: "12px 0 0", alignItems: "flex-start" }}>
                <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 40, lineHeight: .8, color: "var(--color-accent-300)" }}>“</div>
                <h1 style={{ fontSize: 23, lineHeight: 1.35, fontWeight: 400, margin: 0, letterSpacing: "-.005em", fontStyle: "italic" }}>
                  {n.query_hero.query}
                </h1>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "14px 0 16px" }}>
                {n.past_queries.map((q) => (
                  <div key={q} style={{
                    fontSize: 11.5, padding: "3px 10px",
                    border: "1px solid var(--color-divider)", borderRadius: 2,
                    color: "var(--color-neutral-700)", cursor: "pointer",
                  }}>
                    {q}
                  </div>
                ))}
              </div>
              <p style={{ fontSize: 13.5, lineHeight: 1.72, color: "var(--color-neutral-700)", margin: "0 0 13px" }}>
                {n.query_hero.lede}
              </p>
              <HeroStats stats={n.query_hero.stats} />
            </div>
          )}

          <div style={{ height: 16 }} />

          {/* Article body */}
          <h3 style={{
            fontSize: 12, letterSpacing: ".14em", textTransform: "uppercase",
            fontWeight: 600, color: "var(--color-neutral-700)", margin: "0 0 10px",
          }}>
            一 · 这周的主线
          </h3>
          {n.paragraphs.filter(p => p.id === "p1" || p.id === "p2" || p.id === "p2_annotation").map((p) => {
            if (p.html_kind === "annotation") {
              return (
                <div key={p.id} style={{
                  margin: "0 0 18px 14px",
                  borderLeft: "2px solid var(--color-accent)",
                  padding: "11px 14px",
                  background: "color-mix(in srgb, var(--color-accent) 5%, transparent)",
                }}>
                  <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-accent-700)", marginBottom: 6 }}>
                    你的批注 · {p.date}
                  </div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.75 }}>{p.text}</div>
                </div>
              );
            }
            return (
              <p
                key={p.id}
                onClick={() => setPara(p.id)}
                style={{
                  fontSize: 14, lineHeight: 1.75, textAlign: "justify",
                  margin: "0 0 12px", paddingLeft: 13,
                  borderLeft: `2px solid ${para === p.id ? "var(--color-accent)" : "transparent"}`,
                  background: para === p.id ? "color-mix(in srgb, var(--color-accent) 5%, transparent)" : "transparent",
                  cursor: "pointer",
                }}
              >
                <span dangerouslySetInnerHTML={{ __html: p.text }} />
                {p.evidence_label && (
                  <>
                    {" "}
                    <span style={{
                      fontSize: 12, color: "var(--color-accent-700)",
                      borderBottom: "1px dotted var(--color-accent)", whiteSpace: "nowrap",
                    }}>
                      {p.evidence_label}
                    </span>
                  </>
                )}
              </p>
            );
          })}

          <h3 style={{
            fontSize: 13, letterSpacing: ".14em", textTransform: "uppercase",
            fontWeight: 600, color: "var(--color-neutral-700)", margin: "20px 0 10px",
          }}>
            二 · 分叉与悬而未决
          </h3>
          {n.paragraphs.filter(p => p.id === "p3" || p.id === "p4").map((p) => (
            <p
              key={p.id}
              onClick={() => setPara(p.id)}
              style={{
                fontSize: 14, lineHeight: 1.75, textAlign: "justify",
                margin: "0 0 12px", paddingLeft: 13,
                borderLeft: `2px solid ${para === p.id ? "var(--color-accent)" : "transparent"}`,
                background: para === p.id ? "color-mix(in srgb, var(--color-accent) 5%, transparent)" : "transparent",
                cursor: "pointer",
              }}
            >
              <span dangerouslySetInnerHTML={{ __html: p.text }} />
              {p.evidence_label && (
                <>
                  {" "}
                  <span style={{
                    fontSize: 12, color: "var(--color-accent-700)",
                    borderBottom: "1px dotted var(--color-accent)", whiteSpace: "nowrap",
                  }}>
                    {p.evidence_label}
                  </span>
                </>
              )}
            </p>
          ))}

          {/* Open intents */}
          <div style={{ margin: "26px 0 0", borderTop: "1px solid var(--color-divider)", paddingTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <h3 style={{
                fontSize: 13, letterSpacing: ".14em", textTransform: "uppercase",
                fontWeight: 600, color: "var(--color-neutral-700)", margin: 0,
              }}>
                悬而未决 · {intents?.items.length ?? 0} 个意图
              </h3>
              <div style={{ fontSize: 11.5, color: "var(--color-neutral-600)" }}>
                按悬置时长排序 · 越久越贵
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", marginTop: 10 }}>
              {(intents?.items ?? []).map((i) => (
                <div
                  key={i.id}
                  onClick={() => setPara(i.id)}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "34px minmax(0, 1fr)",
                    gap: "6px 12px",
                    alignItems: "baseline",
                    padding: "11px 8px 11px 0",
                    borderBottom: "1px solid var(--color-divider)",
                    cursor: "pointer",
                    background: para === i.id ? "color-mix(in srgb, var(--color-accent) 6%, transparent)" : "transparent",
                  }}
                >
                  <div style={{
                    fontFamily: "'Cormorant Garamond', serif",
                    fontSize: 19, lineHeight: 1, fontVariantNumeric: "tabular-nums",
                    color: i.days >= 10 ? "var(--color-accent-700)" : "var(--color-neutral-500)",
                  }}>
                    {i.days}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, lineHeight: 1.65 }}>{i.text}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", marginTop: 5, fontSize: 11, color: "var(--color-neutral-600)" }}>
                      <span>{i.project}</span>
                      <span>{i.evidence}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <h3 style={{
            fontSize: 13, letterSpacing: ".14em", textTransform: "uppercase",
            fontWeight: 600, color: "var(--color-neutral-700)", margin: "20px 0 10px",
          }}>
            三 · 如果只带走一件事
          </h3>
          {n.paragraphs.filter(p => p.id === "p5").map((p) => (
            <p
              key={p.id}
              onClick={() => setPara(p.id)}
              style={{
                fontSize: 14, lineHeight: 1.75, textAlign: "justify",
                margin: "0 0 12px", paddingLeft: 13,
                borderLeft: `2px solid ${para === p.id ? "var(--color-accent)" : "transparent"}`,
                background: para === p.id ? "color-mix(in srgb, var(--color-accent) 5%, transparent)" : "transparent",
                cursor: "pointer",
              }}
            >
              {p.text}
            </p>
          ))}

          <div style={{ marginTop: 26, paddingTop: 16, borderTop: "1px solid var(--color-divider)", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <div
              onClick={() => nav("/practice")}
              style={{
                padding: "7px 16px",
                border: "1px solid var(--color-accent)",
                color: "var(--color-accent-700)",
                borderRadius: 3, fontSize: 12.5, cursor: "pointer",
              }}
            >
              去练习台处理 {pendingCount} 条
            </div>
            <div
              onClick={() => nav("/skills")}
              style={{
                padding: "7px 16px",
                border: "1px solid var(--color-divider)",
                borderRadius: 3, fontSize: 12.5, cursor: "pointer",
              }}
            >
              看 agent 的技能
            </div>
            <div style={{ fontSize: 12, color: "var(--color-neutral-600)" }}>
              点击任意段落可查看它的证据、或写下你的纠错
            </div>
          </div>
        </article>
      </div>

      {/* right rail */}
      <div style={{
        width: 312, flex: "0 0 312px",
        borderLeft: "1px solid var(--color-divider)",
        padding: "26px 22px", position: "sticky", top: 0, height: "100vh", overflow: "auto",
        boxSizing: "border-box",
      }}>
        <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)" }}>
          {railTitle}
        </div>
        <div style={{
          fontFamily: "'Cormorant Garamond', 'Noto Serif SC', serif",
          fontSize: 17, lineHeight: 1.4, margin: "8px 0 14px",
        }}>
          {railSubtitle}
        </div>

        <div style={{
          display: "flex", gap: 10, flexWrap: "wrap",
          paddingBottom: 10, marginBottom: 12,
          borderBottom: "1px solid var(--color-divider)",
          fontSize: 10, letterSpacing: ".08em", textTransform: "uppercase",
          color: "var(--color-neutral-600)",
        }}>
          <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
            <span style={{ width: 7, height: 7, background: "var(--color-accent-500)" }} />事实
          </span>
          <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
            <span style={{ width: 7, height: 7, border: "1px solid var(--color-accent-700)", background: "var(--color-accent-200)" }} />洞察
          </span>
          <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
            <span style={{ width: 7, height: 7, border: "1px dashed var(--color-neutral-600)" }} />意图
          </span>
          <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
            <span style={{ width: 7, height: 7, border: "1px solid var(--color-neutral-400)" }} />原文
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 9 }} className="na-fade" key={para}>
          {(evidence?.items ?? []).map((e, i) => <EvidenceCard key={i} e={e} />)}
        </div>

        <div style={{ marginTop: 18, borderTop: "1px solid var(--color-divider)", paddingTop: 14 }}>
          <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 8 }}>
            写下你的判断
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="这段哪里不对？或者，你会怎么重述它。"
            style={{
              width: "100%", minHeight: 72, resize: "vertical",
              padding: "10px 12px",
              fontFamily: "'Lora', 'Noto Serif SC', serif",
              fontSize: 13.5, lineHeight: 1.7,
              background: "transparent",
              border: "1px solid var(--color-divider)",
              borderRadius: 3,
              color: "var(--color-text)",
              boxSizing: "border-box",
            }}
          />
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <div
              onClick={() => {
                setNoteStatus("已保存，并计入记忆包草稿");
                setTimeout(() => setNoteStatus(""), 2600);
              }}
              style={{
                padding: "7px 14px",
                border: "1px solid var(--color-accent)",
                color: "var(--color-accent-700)",
                borderRadius: 3, fontSize: 12.5, cursor: "pointer",
              }}
            >
              存为批注
            </div>
            <div style={{
              padding: "7px 14px",
              border: "1px solid var(--color-divider)",
              borderRadius: 3, fontSize: 12.5, cursor: "pointer",
            }}>
              标记为错误
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--color-accent-700)", marginTop: 10, minHeight: 16 }}>
            {noteStatus}
          </div>
        </div>
      </div>
    </div>
  );
}
