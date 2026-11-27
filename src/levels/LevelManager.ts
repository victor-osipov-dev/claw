import type { LevelConfig } from "./LevelConfig";
import { CLAW_MACHINE_LOCATION, FUTURE_LOCATIONS } from "./locations/clawMachine";
import type { UnlockManager } from "../progression/UnlockManager";
import type { ProgressManager } from "../progression/ProgressManager";

export class LevelManager {
  readonly location = CLAW_MACHINE_LOCATION;
  readonly levels: LevelConfig[] = [...CLAW_MACHINE_LOCATION.levels].sort((a, b) => a.order - b.order);
  readonly futureLocations = FUTURE_LOCATIONS;

  getLevel(id: string): LevelConfig | undefined {
    return this.levels.find((level) => level.id === id);
  }

  firstLevel(): LevelConfig {
    return this.levels[0];
  }

  nextLevel(levelId: string): LevelConfig | undefined {
    const index = this.levels.findIndex((level) => level.id === levelId);
    if (index < 0) return undefined;
    return this.levels[index + 1];
  }

  isUnlocked(level: LevelConfig, unlocks: UnlockManager): boolean {
    return unlocks.isLevelUnlocked(level, this.levels);
  }

  getUnlockedLevels(unlocks: UnlockManager): LevelConfig[] {
    return this.levels.filter((level) => this.isUnlocked(level, unlocks));
  }

  getLevelNumber(levelId: string): number {
    const index = this.levels.findIndex((level) => level.id === levelId);
    return index + 1;
  }

  getProgressSummary(progress: ProgressManager): { completed: number; total: number; percent: number } {
    const completed = this.levels.filter((level) => progress.getLevelRecord(level.id).completed).length;
    return {
      completed,
      total: this.levels.length,
      percent: this.levels.length ? completed / this.levels.length : 0,
    };
  }
}
