import { CATALOG, PART_UNLOCK_LABELS, type CatalogEntry } from "../claw/ClawConfig";
import type { ProgressManager } from "./ProgressManager";
import type { LevelConfig } from "../levels/LevelConfig";

export class UnlockManager {
  constructor(private readonly progress: ProgressManager) {}

  isPartUnlocked(unlockId?: string): boolean {
    if (!unlockId) return true;
    return this.progress.unlockedParts.has(unlockId);
  }

  getCatalogState(): Array<{ entry: CatalogEntry; unlocked: boolean }> {
    return CATALOG.map((entry) => ({
      entry,
      unlocked: this.isPartUnlocked(entry.unlockId),
    }));
  }

  getUnlockLabel(unlockId: string): string {
    return PART_UNLOCK_LABELS[unlockId] ?? unlockId;
  }

  isLevelUnlocked(level: LevelConfig, levels: LevelConfig[]): boolean {
    if (!level.prerequisite) return true;
    const index = levels.findIndex((item) => item.id === level.prerequisite);
    if (index < 0) return true;
    const previous = levels[index];
    return this.progress.getLevelRecord(previous.id).completed;
  }

  /** Human-readable hint about how to obtain a locked part. */
  getUnlockHint(unlockId: string, levels: LevelConfig[]): string {
    const grantingLevel = levels.find((level) => level.unlocks.includes(unlockId));
    if (grantingLevel) {
      return `Откроется за задание «${grantingLevel.title}»`;
    }
    return "Откроется за выполнение заданий";
  }
}
