import { useQuery } from "@tanstack/react-query";
import type {
  Manifest, EvidenceItem, NarrativePayload, OpenIntent, QueueItem,
  PracticeCard, Topic, BasketItem, PublishedItem, KnowledgeItem,
  ProjectDetail, SessionRow, Skill, SkillVersion, PackLine,
} from "../types";

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path} → ${r.status}`);
  return r.json();
}

export const useManifest = () =>
  useQuery({ queryKey: ["manifest"], queryFn: () => get<Manifest>("/api/manifest") });

export const useNarrative = () =>
  useQuery({ queryKey: ["narrative"], queryFn: () => get<NarrativePayload>("/api/narrative") });

export const useEvidence = (key: string) =>
  useQuery({
    queryKey: ["evidence", key],
    queryFn: () => get<{ key: string; items: EvidenceItem[] }>(`/api/narrative/evidence?key=${encodeURIComponent(key)}`),
  });

export const useOpenIntents = () =>
  useQuery({ queryKey: ["intents-open"], queryFn: () => get<{ items: OpenIntent[] }>("/api/intents/open") });

export const usePracticeQueue = () =>
  useQuery({ queryKey: ["practice-queue"], queryFn: () => get<{ items: QueueItem[] }>("/api/practice/queue") });

export const usePracticeCards = () =>
  useQuery({
    queryKey: ["practice-cards"],
    queryFn: () => get<{ items: PracticeCard[]; stats: { right: number; mine: number; unsure: number } }>("/api/practice/cards"),
  });

export const usePracticeTopics = () =>
  useQuery({ queryKey: ["practice-topics"], queryFn: () => get<{ items: Topic[] }>("/api/practice/topics") });

export const usePracticeBasket = () =>
  useQuery({
    queryKey: ["practice-basket"],
    queryFn: () => get<{ items: BasketItem[]; published: PublishedItem[] }>("/api/practice/basket"),
  });

export const useKnowledge = (kind: string) =>
  useQuery({
    queryKey: ["knowledge", kind],
    queryFn: () => get<{ items: KnowledgeItem[]; total: number }>(`/api/knowledge?kind=${encodeURIComponent(kind)}`),
  });

export const useProjects = () =>
  useQuery({ queryKey: ["projects"], queryFn: () => get<{ items: ProjectDetail[] }>("/api/projects") });

export const useSessions = () =>
  useQuery({ queryKey: ["sessions"], queryFn: () => get<{ items: SessionRow[]; source: string }>("/api/sessions") });

export const useSkills = () =>
  useQuery({
    queryKey: ["skills"],
    queryFn: () => get<{ items: Skill[]; versions: SkillVersion[]; memory_pack: PackLine[] }>("/api/skills"),
  });
