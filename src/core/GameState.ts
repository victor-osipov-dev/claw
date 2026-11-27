import type { ClawConfig } from "../claw/ClawConfig";
import { ClawSerializer } from "../claw/ClawSerializer";
import {
  DEFAULT_SETTINGS,
  normaliseKeybinds,
  type GameSettings,
} from "./Settings";
import { SaveStore } from "./SaveStore";
import type { Grade } from "../scoring/Grades";

export interface LevelRecord {
  completed: boolean;
  plays: number;
  bestScore: number;
  bestTime: number;
  bestErrors: number;
  bestAccuracy: number;
  grade: Grade | null;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  levelId: string;
  levelTitle: string;
  score: number;
  time: number;
  errors: number;
  accuracy: number;
  grade: Grade;
  date: number;
}

export interface SaveData {
  version: 1;
  playerName: string;
  tutorialDone: boolean;
  levels: Record<string, LevelRecord>;
  unlockedParts: string[];
  clawConfigs: ClawConfig[];
  activeClawId: string;
  leaderboard: LeaderboardEntry[];
  settings: GameSettings;
  createdAt: number;
  updatedAt: number;
}

export const emptyLevelRecord = (): LevelRecord => ({
  completed: false,
  plays: 0,
  bestScore: 0,
  bestTime: Number.POSITIVE_INFINITY,
  bestErrors: Number.POSITIVE_INFINITY,
  bestAccuracy: 0,
  grade: null,
});

const clampText = (value: unknown, fallback: string, maxLen = 24): string => {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
};

const normalizeClaws = (raw: unknown): ClawConfig[] => {
  const result: ClawConfig[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const normalized = ClawSerializer.normalize(item);
      if (normalized && !result.some((c) => c.id === normalized.id)) result.push(normalized);
      if (result.length >= 20) break;
    }
  }
  if (!result.length) result.push(ClawSerializer.defaults());
  return result;
};

const normalizeLevels = (raw: unknown): Record<string, LevelRecord> => {
  const result: Record<string, LevelRecord> = {};
  if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const r = value as Record<string, unknown>;
      result[key] = {
        completed: Boolean(r.completed),
        plays: typeof r.plays === "number" ? Math.max(0, Math.floor(r.plays)) : 0,
        bestScore: typeof r.bestScore === "number" ? Math.max(0, r.bestScore) : 0,
        bestTime:
          typeof r.bestTime === "number" && Number.isFinite(r.bestTime)
            ? Math.max(0, r.bestTime)
            : Number.POSITIVE_INFINITY,
        bestErrors:
          typeof r.bestErrors === "number" && Number.isFinite(r.bestErrors)
            ? Math.max(0, Math.floor(r.bestErrors))
            : Number.POSITIVE_INFINITY,
        bestAccuracy: typeof r.bestAccuracy === "number" ? Math.max(0, r.bestAccuracy) : 0,
        grade:
          r.grade === "gold" || r.grade === "silver" || r.grade === "bronze" || r.grade === "fail"
            ? r.grade
            : null,
      };
    }
  }
  return result;
};

const normalizeLeaderboard = (raw: unknown): LeaderboardEntry[] => {
  if (!Array.isArray(raw)) return [];
  const result: LeaderboardEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.levelId !== "string" || typeof e.score !== "number") continue;
    const grade =
      e.grade === "gold" || e.grade === "silver" || e.grade === "bronze" || e.grade === "fail"
        ? e.grade
        : "bronze";
    result.push({
      id: typeof e.id === "string" ? e.id : `run_${result.length}_${Date.now()}`,
      playerName: clampText(e.playerName, "Игрок"),
      levelId: e.levelId,
      levelTitle: typeof e.levelTitle === "string" ? e.levelTitle : e.levelId,
      score: Math.max(0, Math.round(e.score)),
      time: typeof e.time === "number" ? Math.max(0, e.time) : 0,
      errors: typeof e.errors === "number" ? Math.max(0, Math.round(e.errors)) : 0,
      accuracy: typeof e.accuracy === "number" ? Math.max(0, Math.min(1, e.accuracy)) : 0,
      grade,
      date: typeof e.date === "number" ? e.date : Date.now(),
    });
    if (result.length >= 200) break;
  }
  return result;
};

const normalizeSettings = (raw: unknown): GameSettings => {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    keybinds: normaliseKeybinds(source.keybinds),
    cameraSensitivity:
      typeof source.cameraSensitivity === "number"
        ? Math.max(0.4, Math.min(2, source.cameraSensitivity))
        : DEFAULT_SETTINGS.cameraSensitivity,
    quality:
      source.quality === "high" || source.quality === "low" || source.quality === "auto"
        ? source.quality
        : DEFAULT_SETTINGS.quality,
    showHints: source.showHints === undefined ? true : Boolean(source.showHints),
    adaptiveResolution:
      source.adaptiveResolution === undefined ? true : Boolean(source.adaptiveResolution),
  };
};

export const createDefaultSave = (): SaveData => {
  const claw = ClawSerializer.defaults();
  return {
    version: 1,
    playerName: "Игрок",
    tutorialDone: false,
    levels: {},
    unlockedParts: [],
    clawConfigs: [claw],
    activeClawId: claw.id,
    leaderboard: [],
    settings: {
      ...DEFAULT_SETTINGS,
      keybinds: { ...DEFAULT_SETTINGS.keybinds },
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
};

export const normalizeSave = (raw: unknown): SaveData => {
  if (!raw || typeof raw !== "object") return createDefaultSave();
  const source = raw as Record<string, unknown>;
  const claws = normalizeClaws(source.clawConfigs);
  const activeId =
    typeof source.activeClawId === "string" && claws.some((c) => c.id === source.activeClawId)
      ? source.activeClawId
      : claws[0].id;

  return {
    version: 1,
    playerName: clampText(source.playerName, "Игрок"),
    tutorialDone: Boolean(source.tutorialDone),
    levels: normalizeLevels(source.levels),
    unlockedParts: Array.isArray(source.unlockedParts)
      ? source.unlockedParts.filter((v): v is string => typeof v === "string")
      : [],
    clawConfigs: claws,
    activeClawId: activeId,
    leaderboard: normalizeLeaderboard(source.leaderboard),
    settings: normalizeSettings(source.settings),
    createdAt: typeof source.createdAt === "number" ? source.createdAt : Date.now(),
    updatedAt: Date.now(),
  };
};

export class GameState {
  readonly store = new SaveStore();
  data: SaveData = createDefaultSave();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSave = false;

  async load(): Promise<void> {
    await this.store.open();
    const raw = await this.store.read<unknown>();
    this.data = raw ? normalizeSave(raw) : createDefaultSave();
    if (!raw) await this.saveNow();
  }

  saveSoon(): void {
    this.data.updatedAt = Date.now();
    this.pendingSave = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (this.pendingSave) void this.saveNow();
    }, 250);
  }

  async saveNow(): Promise<void> {
    this.pendingSave = false;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.data.updatedAt = Date.now();
    await this.store.write(this.data);
  }

  async flush(): Promise<void> {
    if (this.pendingSave) await this.saveNow();
  }
}
