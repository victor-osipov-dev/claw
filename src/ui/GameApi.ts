import type { AssetManager } from "../core/AssetManager";
import type { SceneManager } from "../core/SceneManager";
import type { GameSettings } from "../core/Settings";
import type { GameSession } from "../core/GameSession";
import type { ClawConfig } from "../claw/ClawConfig";
import type { LevelConfig } from "../levels/LevelConfig";
import type { LevelManager } from "../levels/LevelManager";
import type { ProgressManager } from "../progression/ProgressManager";
import type { UnlockManager } from "../progression/UnlockManager";
import type { LeaderboardManager } from "../scoring/LeaderboardManager";
import type { LevelResult } from "../scoring/ScoreManager";

export interface StartLevelOptions {
  configOverride?: ClawConfig;
  fromWorkshop?: boolean;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface GameApi {
  readonly sceneManager: SceneManager;
  readonly assets: AssetManager;
  readonly progress: ProgressManager;
  readonly unlocks: UnlockManager;
  readonly levels: LevelManager;
  readonly leaderboard: LeaderboardManager;
  readonly settings: GameSettings;
  readonly session: GameSession | null;
  showMainMenu(): void;
  showLevels(): void;
  showWorkshop(): void;
  showLeaderboard(): void;
  showSettings(): void;
  startLevel(levelId: string, options?: StartLevelOptions): void;
  startTutorial(): void;
  toast(message: string, kind?: "success" | "error" | "warn" | "info"): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
  updateSettings(settings: GameSettings): void;
  getActiveClaw(): ClawConfig;
  isLevelUnlocked(level: LevelConfig): boolean;
  handleLevelResult(result: LevelResult, fromWorkshop: boolean): void;
}
