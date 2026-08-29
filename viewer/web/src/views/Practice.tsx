import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  usePracticeCards, usePracticeQueue, usePracticeTopics, usePracticeBasket,
} from "../api/client";
import type { EvidenceItem } from "../types";

type Tab = "cards" | "queue" | "write";

function tabLabel(t: Tab): string {
  return t === "cards" ? "问答卡" : t === "queue" ? "待复核" : "写作";
}

export default function Practice() {
  const { tab: tabParam } = useParams<{ tab: string }>();
  const nav = useNavigate();
  const tab = (tabParam === "queue" || tabParam === "write" ? tabParam : "cards") as Tab;

  const setTab = (t: Tab) => nav(`/practice/${t}`);

  return (
    <div style={{ padding: "26px 32px 60px", display: "flex", gap: 26, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 0, maxWidth: 720 }}>
        <div style={{ fontSize: 11, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
          练习台 · 人的一侧
        </div>
        <h1 style={{ fontSize: 25, fontWeight: 400, margin: "7px 0 5px" }}>练习台</h1>
        <p style={{ fontSize: 13, lineHeight: 1.7, color: "var(--color-neutral-700)", maxWidth: 560 }}>
          先作答再看对照、把答清楚的写进知识、把想明白的写成文章。agent 抽取的条目也在这里等你判定。
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 0, margin: "16px 0 18px", borderBottom: "1px solid var(--color-divider)" }}>
          {(["cards", "queue", "write"] as Tab[]).map((t) => (
            <TabButton key={t} label={tabLabel(t)} active={tab === t} onClick={() => setTab(t)} />
          ))}
        </div>

        {tab === "cards" && <CardsTab />}
        {tab === "queue" && <QueueTab />}
        {tab === "write" && <WriteTab />}
      </div>

      <div style={{ flex: "1 1 300px", minWidth: 290, maxWidth: 340, position: "sticky", top: 26, borderLeft: "1px solid var(--color-divider)", paddingLeft: 22 }}>
        {tab === "cards" && <CardsRail />}
        {tab === "queue" && <QueueRail />}
        {tab === "write" && <WriteRail />}
      </div>
    </div>
  );
}

function TabButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      style={{
        padding: "7px 14px", fontSize: 13, whiteSpace: "nowrap", cursor: "pointer",
        borderBottom: `2px solid ${active ? "var(--color-accent)" : "transparent"}`,
        color: active ? "var(--color-accent-700)" : "var(--color-neutral-700)",
      }}
    >
      {label}
    </div>
  );
}

/* ---- Cards ---------------------------------------------------------------- */

function CardsTab() {
  const { data } = usePracticeCards();
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [judged, setJudged] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("");

  const cards = data?.items ?? [];
  const card = cards[idx];
  if (!card) return <div className="status-pad">加载中…</div>;

  const nextCard = () => {
    setIdx((i) => (i + 1) % cards.length);
    setRevealed(false);
    setStatus("");
  };

  const judge = (a: "right" | "mine" | "unsure") => {
    const label = {
      right: "已确认为知识，21 天后再问你一次",
      mine: "已按你的版本改写，署名已保留",
      unsure: "已生成一条给 agent 的澄清请求",
    }[a];
    setStatus(label);
    setJudged({ ...judged, [card.id]: a });
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 5, marginBottom: 14 }}>
        {cards.map((c, i) => (
          <div
            key={c.id}
            style={{
              height: 3, flex: 1,
              background: judged[c.id]
                ? "var(--color-accent)"
                : i === idx
                ? "var(--color-accent-500)"
                : "var(--color-neutral-300)",
            }}
          />
        ))}
      </div>

      <div style={{ border: "1px solid var(--color-divider)", borderRadius: 3 }}>
        <div style={{
          display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline",
          padding: "11px 18px", borderBottom: "1px solid var(--color-divider)",
          background: "color-mix(in srgb, var(--color-accent) 5%, transparent)",
        }}>
          <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
            {card.origin}
          </div>
          <div style={{ fontSize: 11, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>
            {card.meta}
          </div>
        </div>

        <div style={{ padding: "22px 18px 20px" }}>
          <div style={{ fontFamily: "'Cormorant Garamond', 'Noto Serif SC', serif", fontSize: 20, lineHeight: 1.45 }}>
            {card.q}
          </div>
          <div style={{ fontSize: 12, color: "var(--color-neutral-600)", marginTop: 8 }}>{card.hint}</div>

          <textarea
            placeholder="先别翻答案。用两三句写下你现在的理解——不确定的地方也写出来。"
            style={{
              width: "100%", minHeight: 104, resize: "vertical",
              marginTop: 16, padding: "12px 13px",
              fontFamily: "'Lora', 'Noto Serif SC', serif",
              fontSize: 14, lineHeight: 1.8,
              background: "transparent", border: "1px solid var(--color-divider)",
              borderRadius: 3, color: "var(--color-text)", boxSizing: "border-box",
            }}
          />

          <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
            <div
              onClick={() => setRevealed(true)}
              style={{
                padding: "7px 16px", border: "1px solid var(--color-accent)",
                color: "var(--color-accent-700)", borderRadius: 3, fontSize: 12.5, cursor: "pointer",
              }}
            >
              {revealed ? "已翻开对照" : "我答完了，看对照"}
            </div>
            <div
              onClick={nextCard}
              style={{
                padding: "7px 16px", border: "1px solid var(--color-divider)",
                borderRadius: 3, fontSize: 12.5, cursor: "pointer",
              }}
            >
              跳过这张
            </div>
            <div style={{ fontSize: 11.5, color: "var(--color-neutral-600)" }}>
              先作答再看对照，记得更牢
            </div>
          </div>

          {revealed && (
            <div className="na-fade" style={{ marginTop: 18, borderTop: "1px solid var(--color-divider)", paddingTop: 16 }}>
              <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 8 }}>
                对照 · agent 当时的记录
              </div>
              <div style={{ borderLeft: "2px solid var(--color-accent-300)", padding: "2px 0 2px 12px", fontSize: 14, lineHeight: 1.85 }}>
                {card.answer}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--color-neutral-600)", marginTop: 7, fontVariantNumeric: "tabular-nums" }}>
                {card.answerSource}
              </div>

              <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", margin: "16px 0 8px" }}>
                你的判定
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {[
                  { key: "right" as const, title: "我说对了 —— 把它确认为知识", sub: "写入知识台并标记已确认，下次复习推到 21 天后" },
                  { key: "mine" as const, title: "我的说法更准 —— 以我的版本改写", sub: "用你写的那段替换 agent 的记录，署名保留" },
                  { key: "unsure" as const, title: "我也不确定 —— 生成一条给 agent 的澄清", sub: "下次它遇到同类问题时先问你，而不是自行假设" },
                ].map((opt) => (
                  <div
                    key={opt.key}
                    onClick={() => judge(opt.key)}
                    style={{
                      border: "1px solid var(--color-divider)", borderRadius: 3,
                      padding: "10px 13px", cursor: "pointer",
                    }}
                  >
                    <div style={{ fontSize: 13.5 }}>{opt.title}</div>
                    <div style={{ fontSize: 11.5, color: "var(--color-neutral-600)", marginTop: 3 }}>{opt.sub}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 12 }}>
                <div
                  onClick={nextCard}
                  style={{
                    padding: "7px 16px", border: "1px solid var(--color-divider)",
                    borderRadius: 3, fontSize: 12.5, cursor: "pointer",
                  }}
                >
                  下一张
                </div>
                <div style={{ fontSize: 11.5, color: "var(--color-accent-700)" }}>{status}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CardsRail() {
  const { data } = usePracticeCards();
  const stats = data?.stats ?? { right: 0, mine: 0, unsure: 0 };
  const evidence = data?.items[0]?.ev ?? [];

  return (
    <div>
      <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 12 }}>
        你的练习记录
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, paddingBottom: 14, borderBottom: "1px solid var(--color-divider)" }}>
        {[
          { v: stats.right, label: "答对" },
          { v: stats.mine, label: "我改写", accent: true },
          { v: stats.unsure, label: "存疑" },
        ].map((s, i) => (
          <div key={i}>
            <div style={{
              fontFamily: "'Cormorant Garamond', serif", fontSize: 24, lineHeight: 1,
              fontVariantNumeric: "tabular-nums",
              color: s.accent ? "var(--color-accent-700)" : "inherit",
            }}>
              {s.v}
            </div>
            <div style={{ fontSize: 10.5, color: "var(--color-neutral-600)", marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 12.5, lineHeight: 1.8, color: "var(--color-neutral-700)", margin: "14px 0 18px" }}>
        被你改写过的条目，日后被推翻的概率是未改写条目的 1/4。这是这个工作台唯一在乎的指标。
      </div>

      <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 10 }}>
        这张卡的出处
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
        {evidence.map((e, i) => <MiniEvidence key={i} e={e} />)}
      </div>
      <div style={{ marginTop: 16, borderTop: "1px solid var(--color-divider)", paddingTop: 14, fontSize: 12.5, lineHeight: 1.8, color: "var(--color-neutral-700)" }}>
        答清楚的卡片会变成知识台里的一条；连着答不清楚的，会变成一篇值得写的文章。
      </div>
    </div>
  );
}

function MiniEvidence({ e }: { e: EvidenceItem }) {
  return (
    <div style={{ border: "1px solid var(--color-divider)", borderLeft: "2px solid var(--color-neutral-400)", borderRadius: 3, padding: "10px 11px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <span style={{
          fontSize: 9.5, letterSpacing: ".1em", textTransform: "uppercase",
          padding: "2px 7px", borderRadius: 2, border: "1px solid var(--color-neutral-400)",
          color: "var(--color-neutral-600)",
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
      <div style={{ fontSize: 11, color: "var(--color-neutral-600)", marginTop: 7, fontVariantNumeric: "tabular-nums" }}>
        {e.source}
      </div>
    </div>
  );
}

/* ---- Queue ---------------------------------------------------------------- */

function QueueTab() {
  const { data } = usePracticeQueue();
  const [acted, setActed] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string>("q1");

  const items = data?.items ?? [];
  const done = Object.keys(acted).length;
  const pct = items.length ? `${Math.round((done / items.length) * 100)}%` : "0%";

  const act = (id: string, action: "confirm" | "edit" | "merge" | "drop") => {
    const label = { confirm: "已确认 · 将写回", edit: "改写中…", merge: "已合并到已有条目", drop: "已丢弃" }[action];
    setActed({ ...acted, [id]: label });
    setSelected(id);
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "0 0 20px" }}>
        <div style={{ flex: 1, height: 2, background: "var(--color-neutral-300)", position: "relative" }}>
          <div style={{ height: 2, background: "var(--color-accent)", width: pct }} />
        </div>
        <div style={{ fontSize: 12, fontVariantNumeric: "tabular-nums", color: "var(--color-neutral-700)" }}>
          {done} / {items.length} 条已处理
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {items.map((q) => (
          <div
            key={q.id}
            onClick={() => setSelected(q.id)}
            style={{
              border: "1px solid var(--color-divider)", borderRadius: 3,
              padding: "14px 16px", cursor: "pointer",
              background: q.id === selected ? "color-mix(in srgb, var(--color-accent) 6%, transparent)" : "transparent",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
              <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
                {q.kind}
              </div>
              <div style={{ fontSize: 11, color: "var(--color-neutral-600)", fontVariantNumeric: "tabular-nums" }}>
                {q.meta}
              </div>
            </div>
            <div style={{ fontSize: 14.5, lineHeight: 1.7, marginTop: 8 }}>{q.text}</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
              {(["confirm", "edit", "merge", "drop"] as const).map((a) => (
                <div
                  key={a}
                  onClick={(e) => { e.stopPropagation(); act(q.id, a); }}
                  style={{
                    padding: "5px 13px",
                    border: `1px solid ${a === "confirm" ? "var(--color-accent)" : "var(--color-divider)"}`,
                    color: a === "confirm" ? "var(--color-accent-700)" : a === "drop" ? "var(--color-neutral-600)" : "inherit",
                    borderRadius: 2, fontSize: 12.5,
                  }}
                >
                  {a === "confirm" ? "确认并写回" : a === "edit" ? "我来改写" : a === "merge" ? "与已有合并" : "丢弃"}
                </div>
              ))}
              <div style={{ marginLeft: "auto", fontSize: 12, color: "var(--color-accent-700)" }}>{acted[q.id]}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function QueueRail() {
  const { data } = usePracticeQueue();
  const q = data?.items[0];
  if (!q) return null;
  return (
    <div>
      <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)" }}>
        这条从哪来
      </div>
      <div style={{ fontFamily: "'Cormorant Garamond', 'Noto Serif SC', serif", fontSize: 17, lineHeight: 1.45, margin: "8px 0 13px" }}>
        {q.text}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
        {q.ev.map((e, i) => <MiniEvidence key={i} e={e} />)}
      </div>
    </div>
  );
}

/* ---- Write ---------------------------------------------------------------- */

function WriteTab() {
  const { data } = usePracticeTopics();
  const [topicId, setTopicId] = useState<string>("t1");

  const topics = data?.items ?? [];
  const topic = topics.find(t => t.id === topicId) || topics[0];

  return (
    <div>
      <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 10 }}>
        可以写的选题 · 由已确认的知识聚成
      </div>
      <div style={{ display: "flex", flexDirection: "column", borderTop: "1px solid var(--color-divider)" }}>
        {topics.map((t) => (
          <div
            key={t.id}
            onClick={() => setTopicId(t.id)}
            style={{
              padding: "14px 10px 14px 0",
              borderBottom: "1px solid var(--color-divider)",
              cursor: "pointer",
              background: t.id === topicId ? "color-mix(in srgb, var(--color-accent) 6%, transparent)" : "transparent",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
              <div style={{ fontSize: 14.5 }}>{t.title}</div>
              <div style={{ fontSize: 11, color: "var(--color-accent-700)", whiteSpace: "nowrap" }}>{t.state}</div>
            </div>
            <div style={{ fontSize: 12.5, lineHeight: 1.7, color: "var(--color-neutral-700)", marginTop: 4 }}>{t.why}</div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6, fontSize: 11, color: "var(--color-neutral-600)" }}>
              <span>{t.material}</span><span>{t.length}</span>
            </div>
          </div>
        ))}
      </div>

      {topic && (
        <div style={{ marginTop: 22, border: "1px solid var(--color-divider)", borderRadius: 3 }}>
          <div style={{
            display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline",
            padding: "11px 16px", borderBottom: "1px solid var(--color-divider)",
            background: "color-mix(in srgb, var(--color-accent) 5%, transparent)",
          }}>
            <div style={{ fontSize: 12.5 }}>{topic.title}</div>
            <div style={{ fontSize: 11, color: "var(--color-neutral-600)" }}>草稿 · 自动保存</div>
          </div>
          <div style={{ padding: "16px 18px" }}>
            <div style={{ fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 9 }}>
              结构脚手架 · 每节都挂着可引用的材料
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {topic.outline.map((o) => (
                <div key={o.no} style={{ display: "grid", gridTemplateColumns: "22px minmax(0, 1fr)", gap: 11, alignItems: "baseline" }}>
                  <div style={{
                    fontFamily: "'Cormorant Garamond', serif",
                    fontSize: 15, fontVariantNumeric: "tabular-nums",
                    color: "var(--color-neutral-500)",
                  }}>
                    {o.no}
                  </div>
                  <div>
                    <div style={{ fontSize: 14 }}>{o.name}</div>
                    <div style={{ fontSize: 12, lineHeight: 1.7, color: "var(--color-neutral-700)", marginTop: 2 }}>{o.ask}</div>
                    <div style={{ fontSize: 11, color: "var(--color-accent-700)", marginTop: 4 }}>{o.cite}</div>
                  </div>
                </div>
              ))}
            </div>
            <textarea
              placeholder="从第一节开始写。写不动的地方就把疑问留在原处——那通常正是下一张问答卡。"
              style={{
                width: "100%", minHeight: 150, resize: "vertical",
                marginTop: 14, padding: "12px 13px",
                fontFamily: "'Lora', 'Noto Serif SC', serif",
                fontSize: 14, lineHeight: 1.9,
                background: "transparent",
                border: "1px solid var(--color-divider)", borderRadius: 3,
                color: "var(--color-text)", boxSizing: "border-box",
              }}
            />
            <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
              <div style={{
                padding: "7px 16px", border: "1px solid var(--color-accent)",
                color: "var(--color-accent-700)", borderRadius: 3, fontSize: 12.5, cursor: "pointer",
              }}>
                发布为博客
              </div>
              <div style={{
                padding: "7px 16px", border: "1px solid var(--color-divider)",
                borderRadius: 3, fontSize: 12.5, cursor: "pointer",
              }}>
                存为 wiki 条目
              </div>
              <div style={{ fontSize: 11.5, color: "var(--color-neutral-600)" }}>
                发布后这篇会作为一层记忆被 agent 读到
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WriteRail() {
  const { data } = usePracticeBasket();
  return (
    <div>
      <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 12 }}>
        素材篮 · 可直接引用
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {(data?.items ?? []).map((b, i) => (
          <div key={i} style={{ borderLeft: "2px solid var(--color-accent-300)", padding: "2px 0 2px 12px" }}>
            <div style={{ fontSize: 12.5, lineHeight: 1.7 }}>{b.text}</div>
            <div style={{ fontSize: 11, color: "var(--color-neutral-600)", marginTop: 4 }}>{b.source}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 18, borderTop: "1px solid var(--color-divider)", paddingTop: 14 }}>
        <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-neutral-600)", marginBottom: 10 }}>
          已发布
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {(data?.published ?? []).map((p, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
              <span style={{ fontSize: 12.5, lineHeight: 1.6 }}>{p.title}</span>
              <span style={{ fontSize: 11, color: "var(--color-neutral-600)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                {p.date}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
