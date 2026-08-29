// Data shapes mirror viewer/fixtures/design_v20260825.json.
// Keep in step with backend response contracts.

export interface Manifest {
  counts: {
    narrative: number;
    knowledge: number;
    projects: number;
    sessions: number;
    review_pending: number;
    skills: number;
    blogs: number;
    promoted: number;
  };
  week_pulse: number[];
  memory_composition: Array<{ name: string; n: number; accent?: boolean }>;
}

export interface EvidenceItem {
  kind: string;
  date?: string;
  text: string;
  source: string;
}

export interface TimeSpendItem {
  name: string;
  pct: number;
  label: string;
  detail: string;
  color: string;
}

export interface HeroStat {
  value: string;
  label: string;
  accent?: boolean;
}

export interface Paragraph {
  id: string;
  html_kind: "text" | "annotation";
  text: string;
  evidence_label?: string;
  date?: string;
  parent?: string;
}

export interface ProjectHero {
  title: string;
  sessions: number;
  open: number;
  pct: number;
  lede: string;
}

export interface GenerationStage {
  no: string;
  name: string;
  detail: string;
}

export interface NarrativePayload {
  past_queries: string[];
  time_spend: TimeSpendItem[];
  time_hero: {
    title_prefix: string;
    title_accent: string;
    lede: string;
    stats: HeroStat[];
  };
  project_hero: Record<string, ProjectHero>;
  query_hero: {
    query: string;
    lede: string;
    stats: HeroStat[];
  };
  paragraphs: Paragraph[];
  rail_titles: Record<string, string>;
  rail_subtitles: Record<string, string>;
  generation_stages: GenerationStage[];
  project_bars: Record<string, Array<{ h: string }>>;
}

export interface OpenIntent {
  id: string;
  days: number;
  text: string;
  project: string;
  evidence: string;
}

export interface QueueItem {
  id: string;
  kind: string;
  meta: string;
  text: string;
  ev: EvidenceItem[];
}

export interface PracticeCard {
  id: string;
  origin: string;
  meta: string;
  q: string;
  hint: string;
  answer: string;
  answerSource: string;
  ev: EvidenceItem[];
}

export interface TopicOutline {
  no: string;
  name: string;
  ask: string;
  cite: string;
}
export interface Topic {
  id: string;
  title: string;
  state: string;
  why: string;
  material: string;
  length: string;
  outline: TopicOutline[];
}

export interface BasketItem { text: string; source: string; }
export interface PublishedItem { title: string; date: string; }

export interface KnowledgeItem {
  id: string;
  kind: string;
  kindLabel: string;
  text: string;
  project: string;
  meta: string;
  evidenceLabel: string;
  status: string;
  note: string;
  ev: Array<{ text: string; source: string }>;
  links: Array<{ rel: string; text: string }>;
}

export interface ProjectDetail {
  name: string;
  last: string;
  sessions: number;
  open: number;
  pct: number;
  bars: Array<{ h: string }>;
  sessionList: Array<{ title: string; sub: string }>;
  sessionsMore: string;
  intentList: Array<{ title: string; sub: string }>;
  confirmedList: Array<{ title: string; sub: string }>;
}

export interface SessionRow {
  date: string;
  title: string;
  project: string;
  turns: number;
  cited: string;
}

export interface SkillStep {
  no: string;
  text: string;
  from: string;
  flag: string;
  bad: boolean;
}
export interface Skill {
  id: string;
  name: string;
  uses: number;
  rate: string;
  last: string;
  steps: number;
  health: string;
  bad: boolean;
  summary: string;
  version: string;
  traces: number;
  detect: string;
  steps_: SkillStep[];
}
export interface SkillVersion {
  tag: string;
  date: string;
  note: string;
}
export interface PackLine { name: string; n: string; accent?: boolean; }

export type ViewKey = "narrative" | "knowledge" | "projects" | "sessions" | "practice" | "skills";
