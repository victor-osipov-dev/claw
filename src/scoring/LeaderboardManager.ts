import type { LeaderboardEntry } from "../core/GameState";
import type { LevelConfig } from "../levels/LevelConfig";
import type { ProgressManager } from "../progression/ProgressManager";
import type { LevelResult } from "./ScoreManager";
import { formatTime } from "../core/Utils";

export interface BestCard {
  levelId: string;
  title: string;
  score: number;
  time: number;
  errors: number;
  grade: string | null;
  completed: boolean;
}

export class LeaderboardManager {
  constructor(private readonly progress: ProgressManager) {}

  addResult(level: LevelConfig, result: LevelResult): void {
    if (!result.completed) return;
    this.progress.addLeaderboardEntry({
      levelId: level.id,
      levelTitle: level.title,
      score: result.score,
      time: result.time,
      errors: result.errors,
      accuracy: result.accuracy,
      grade: result.grade,
    });
  }

  getLevelEntries(levelId: string): LeaderboardEntry[] {
    return this.progress.getLeaderboard(levelId).slice(0, 50);
  }

  getOverallEntries(): LeaderboardEntry[] {
    return this.progress.getLeaderboard().slice(0, 50);
  }

  getBestCards(levels: LevelConfig[]): BestCard[] {
    return levels.map((level) => {
      const record = this.progress.getLevelRecord(level.id);
      return {
        levelId: level.id,
        title: level.title,
        score: record.bestScore,
        time: record.bestTime,
        errors: Number.isFinite(record.bestErrors) ? record.bestErrors : 0,
        grade: record.grade,
        completed: record.completed,
      };
    });
  }

  getPlayerBest(levelId: string): LeaderboardEntry | null {
    return this.progress.getLeaderboard(levelId)[0] ?? null;
  }

  getLevelSummary(levelId: string): string {
    const entries = this.getLevelEntries(levelId);
    if (!entries.length) return "Пока нет результатов";
    const best = entries[0];
    return `${formatTime(best.time)} · ${best.errors} ошиб.`;
  }
}
