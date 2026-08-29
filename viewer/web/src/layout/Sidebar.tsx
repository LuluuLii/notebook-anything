import { NavLink } from "react-router-dom";
import { useManifest } from "../api/client";

interface NavItemProps {
  to: string;
  label: string;
  count?: number | string;
  countAccent?: boolean;
}

function NavItem({ to, label, count, countAccent }: NavItemProps) {
  return (
    <NavLink
      to={to}
      style={({ isActive }) => ({
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 8,
        padding: "7px 10px",
        borderRadius: 3,
        cursor: "pointer",
        fontSize: 14,
        color: "var(--color-text)",
        textDecoration: "none",
        borderLeft: `2px solid ${isActive ? "var(--color-accent)" : "transparent"}`,
        background: isActive ? "color-mix(in srgb, var(--color-accent) 10%, transparent)" : "transparent",
        fontWeight: isActive ? 600 : 400,
      })}
    >
      <span>{label}</span>
      {count !== undefined && (
        <span
          style={{
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: 12.5,
            fontVariantNumeric: "tabular-nums",
            color: countAccent ? "var(--color-accent-700)" : "var(--color-neutral-500)",
            border: countAccent ? "1px solid var(--color-accent-300)" : "none",
            borderRadius: 9,
            padding: countAccent ? "0 6px" : 0,
          }}
        >
          {count}
        </span>
      )}
    </NavLink>
  );
}

function SectionLabel({ text }: { text: string }) {
  return (
    <div style={{
      fontSize: 9.5,
      letterSpacing: ".16em",
      textTransform: "uppercase",
      color: "var(--color-neutral-500)",
      padding: "12px 10px 5px",
    }}>
      {text}
    </div>
  );
}

export default function Sidebar() {
  const { data } = useManifest();
  const counts = data?.counts;
  const pulse = data?.week_pulse ?? [];
  const composition = data?.memory_composition ?? [];

  return (
    <aside style={{
      width: 196,
      flex: "0 0 196px",
      borderRight: "1px solid var(--color-divider)",
      padding: "30px 22px 24px",
      position: "sticky",
      top: 0,
      height: "100vh",
      display: "flex",
      flexDirection: "column",
      gap: 26,
      boxSizing: "border-box",
    }}>
      <div>
        <div style={{
          fontFamily: "'Cormorant Garamond', serif",
          fontSize: 22,
          letterSpacing: "-.01em",
          lineHeight: 1.1,
        }}>
          notebook<span style={{ color: "var(--color-accent)" }}>·</span>anything
        </div>
        <div style={{
          fontSize: 11,
          letterSpacing: ".14em",
          textTransform: "uppercase",
          color: "var(--color-neutral-600)",
          marginTop: 6,
        }}>
          人机共学工作台
        </div>
      </div>

      <nav style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <SectionLabel text="共同的材料" />
        <NavItem to="/narrative" label="叙事" count={counts?.narrative} />
        <NavItem to="/knowledge" label="知识" count={counts?.knowledge} />
        <NavItem to="/projects" label="项目" count={counts?.projects} />
        <NavItem to="/sessions" label="会话" count={counts?.sessions} />

        <SectionLabel text="人的一侧" />
        <NavItem to="/practice" label="练习台" count={counts?.review_pending} countAccent />

        <SectionLabel text="agent 的一侧" />
        <NavItem to="/skills" label="技能" count={counts?.skills} />
      </nav>

      <div style={{
        marginTop: "auto",
        borderTop: "1px solid var(--color-divider)",
        paddingTop: 16,
      }}>
        <div style={{
          fontSize: 10,
          letterSpacing: ".12em",
          textTransform: "uppercase",
          color: "var(--color-neutral-600)",
          marginBottom: 8,
        }}>
          本周脉搏 · {counts?.sessions ?? 0} 场会话
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 30, marginBottom: 10 }}>
          {pulse.map((h, i) => {
            const isMax = h === Math.max(...pulse);
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: `${h}%`,
                  background: isMax ? "var(--color-accent-300)" : "var(--color-accent-200)",
                  borderTop: `1px solid ${isMax ? "var(--color-accent-700)" : "var(--color-accent-500)"}`,
                }}
              />
            );
          })}
        </div>

        <div style={{
          fontSize: 10,
          letterSpacing: ".12em",
          textTransform: "uppercase",
          color: "var(--color-neutral-600)",
          margin: "14px 0 7px",
        }}>
          记忆构成
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--color-neutral-700)" }}>
          {composition.map((c) => (
            <div key={c.name} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{c.name}</span>
              <span style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: 13,
                fontVariantNumeric: "tabular-nums",
                color: c.accent ? "var(--color-accent-700)" : "inherit",
              }}>
                {c.n}
              </span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
