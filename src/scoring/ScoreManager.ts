import type { Grade, GradeThresholds } from "./Grades";
import { gradeFromScore } from "./Grades";
import type { LevelConfig } from "../levels/LevelConfig";

export interface MissionStats {
  time: number;
  errors: number;
  drops: number;
  accuracy: number;
  completed: boolean;
  delivered: number;
  total: number;
}

export interface ScoreWeights {
  time: number;
  errors: number;
  accuracy: number;
}

export interface ScoreBreakdown {
  time: number;
  errors: number;
  accuracy: number;
  total: number;
}

export interface LevelResult {
  levelId: string;
  levelTitle: string;
  completed: boolean;
  score: number;
  breakdown: ScoreBreakdown;
  grade: Grade;
  time: number;
  errors: number;
  drops: number;
  accuracy: number;
  delivered: number;
  total: number;
  failedReason?: string;
  newBest: boolean;
  unlocked: string[];
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export class ScoreManager {
  /**
   * Score formula lives entirely in level configuration. The weights are
   * normalised, so levels can tune them without touching gameplay code.
   */
  static calculate(
    level: LevelConfig,
    stats: MissionStats,
    failedReason?: string,
  ): { score: number; breakdown: ScoreBreakdown; grade: Grade } {
    if (!stats.completed) {
      return {
        score: 0,
        breakdown: { time: 0, errors: 0, accuracy: 0, total: 0 },
        grade: failedReason ? "fail" : "fail",
      };
    }

    const weights: ScoreWeights = level.scoring.weights;
    const weightSum = Math.max(0.001, weights.time + weights.errors + weights.accuracy);

    const timeTarget = Math.max(1, level.parTime);
    const timeScore = clamp01(1.25 - (stats.time / timeTarget) * 0.75);
    const errorsScore = clamp01(1 - stats.errors * 0.16 - stats.drops * 0.08);
    const accuracyScore = clamp01(stats.accuracy);

    const weighted =
      (timeScore * weights.time + errorsScore * weights.errors + accuracyScore * weights.accuracy) /
      weightSum;

    // A completed task always earns at least the bronze rating.
    const score = Math.max(
      level.scoring.thresholds.bronze,
      Math.max(1, Math.round(1000 * weighted)),
    );
    return {
      score,
      breakdown: {
        time: Math.round(timeScore * 100),
        errors: Math.round(errorsScore * 100),
        accuracy: Math.round(accuracyScore * 100),
        total: score,
      },
      grade: gradeFromScore(score, level.scoring.thresholds as GradeThresholds),
    };
  }
}

export const scoreManager = new ScoreManager();
