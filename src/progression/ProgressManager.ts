import type { ClawConfig } from "../claw/ClawConfig";
import { cloneClawConfig } from "../claw/ClawConfig";
import {
  emptyLevelRecord,
  type GameState,
  type LeaderboardEntry,
  type LevelRecord,
} from "../core/GameState";
import type { Grade } from "../scoring/Grades";
import { bestGrade } from "../scoring/Grades";
import type { LevelResult } from "../scoring/ScoreManager";
import { uid } from "../core/Utils";

export class ProgressManager {
  constructor(readonly state: GameState) {}

  get playerName(): string {
    return this.state.data.playerName;
  }

  setPlayerName(name: string): void {
    const trimmed = name.trim().slice(0, 24);
    if (!trimmed) return;
    this.state.data.playerName = trimmed;
    this.state.saveSoon();
  }

  get tutorialDone(): boolean {
    return this.state.data.tutorialDone;
  }

  markTutorialDone(): void {
    if (!this.state.data.tutorialDone) {
      this.state.data.tutorialDone = true;
      this.state.saveSoon();
    }
  }

  resetTutorial(): void {
    this.state.data.tutorialDone = false;
    this.state.saveSoon();
  }

  get claws(): ClawConfig[] {
    return this.state.data.clawConfigs;
  }

  get activeClaw(): ClawConfig {
    const active = this.claws.find((claw) => claw.id === this.state.data.activeClawId);
    if (active) return active;
    const first = this.claws[0];
    this.state.data.activeClawId = first.id;
    return first;
  }

  setActiveClaw(id: string): void {
    if (this.claws.some((claw) => claw.id === id)) {
      this.state.data.activeClawId = id;
      this.state.saveSoon();
    }
  }

  saveClaw(config: ClawConfig, activate = true): void {
    const index = this.state.data.clawConfigs.findIndex((claw) => claw.id === config.id);
    if (index >= 0) {
      this.state.data.clawConfigs[index] = cloneClawConfig(config, false);
    } else {
      if (this.state.data.clawConfigs.length >= 20) {
        this.state.data.clawConfigs.shift();
      }
      this.state.data.clawConfigs.push(cloneClawConfig(config, false));
    }
    if (activate) this.state.data.activeClawId = config.id;
    this.state.saveSoon();
  }

  duplicateClaw(config: ClawConfig): ClawConfig {
    const copy = cloneClawConfig(config, true);
    this.saveClaw(copy, true);
    return copy;
  }

  deleteClaw(id: string): boolean {
    const before = this.state.data.clawConfigs.length;
    this.state.data.clawConfigs = this.state.data.clawConfigs.filter((claw) => claw.id !== id);
    if (this.state.data.clawConfigs.length === before) return false;
    if (!this.state.data.clawConfigs.length) {
      this.state.data.clawConfigs.push(requireDefaultClaw());
    }
    if (this.state.data.activeClawId === id) {
      this.state.data.activeClawId = this.state.data.clawConfigs[0].id;
    }
    this.state.saveSoon();
    return true;
  }

  getLevelRecord(levelId: string): LevelRecord {
    return this.state.data.levels[levelId] ?? emptyLevelRecord();
  }

  get unlockedParts(): Set<string> {
    return new Set(this.state.data.unlockedParts);
  }

  grantParts(ids: string[]): string[] {
    const added: string[] = [];
    for (const id of ids) {
      if (!this.state.data.unlockedParts.includes(id)) {
        this.state.data.unlockedParts.push(id);
        added.push(id);
      }
    }
    if (added.length) this.state.saveSoon();
    return added;
  }

  recordResult(result: LevelResult, unlockIds: string[] = []): { newBest: boolean; unlocked: string[] } {
    const previous = this.getLevelRecord(result.levelId);
    const record: LevelRecord = {
      ...previous,
      completed: previous.completed || result.completed,
      plays: previous.plays + 1,
      bestScore: Math.max(previous.bestScore, result.score),
      bestTime: result.completed ? Math.min(previous.bestTime, result.time) : previous.bestTime,
      bestErrors:
        result.completed && result.errors < previous.bestErrors ? result.errors : previous.bestErrors,
      bestAccuracy: Math.max(previous.bestAccuracy, result.accuracy),
      grade: result.completed ? bestGrade(previous.grade, result.grade) : previous.grade,
    };
    this.state.data.levels[result.levelId] = record;

    const unlocked = result.completed ? this.grantParts(unlockIds) : [];
    this.state.saveSoon();
    return {
      newBest: result.completed && result.score > previous.bestScore && previous.plays > 0,
      unlocked,
    };
  }

  addLeaderboardEntry(input: Omit<LeaderboardEntry, "id" | "date" | "playerName">): void {
    const entry: LeaderboardEntry = {
      ...input,
      id: uid("run"),
      date: Date.now(),
      playerName: this.playerName,
    };
    this.state.data.leaderboard.push(entry);
    this.state.data.leaderboard.sort((a, b) => b.score - a.score || a.time - b.time);
    this.state.data.leaderboard = this.state.data.leaderboard.slice(0, 200);
    this.state.saveSoon();
  }

  getLeaderboard(levelId?: string): LeaderboardEntry[] {
    const list = levelId
      ? this.state.data.leaderboard.filter((entry) => entry.levelId === levelId)
      : [...this.state.data.leaderboard];
    return list.sort((a, b) => b.score - a.score || a.time - b.time);
  }

  getCompletedCount(): number {
    return Object.values(this.state.data.levels).filter((record) => record.completed).length;
  }

  getTotalBestScore(): number {
    return Object.values(this.state.data.levels).reduce((sum, record) => sum + record.bestScore, 0);
  }

  getBestGrade(): Grade | null {
    let grade: Grade | null = null;
    for (const record of Object.values(this.state.data.levels)) {
      grade = bestGrade(grade, record.grade);
    }
    return grade;
  }

  resetClaws(): void {
    const fresh = requireDefaultClaw();
    this.state.data.clawConfigs = [fresh];
    this.state.data.activeClawId = fresh.id;
    this.state.saveSoon();
  }

  resetProgress(keepConstructs = true): void {
    const settings = this.state.data.settings;
    const playerName = this.state.data.playerName;
    const claws = keepConstructs ? this.state.data.clawConfigs : [requireDefaultClaw()];
    const activeId = keepConstructs ? this.state.data.activeClawId : claws[0].id;

    this.state.data = {
      ...this.state.data,
      playerName,
      tutorialDone: false,
      levels: {},
      unlockedParts: [],
      leaderboard: [],
      clawConfigs: claws,
      activeClawId: activeId,
      settings,
      updatedAt: Date.now(),
    };
    this.state.saveSoon();
  }
}

// Imported lazily to keep the module cycle-free at runtime.
import { ClawSerializer } from "../claw/ClawSerializer";
const requireDefaultClaw = (): ClawConfig => ClawSerializer.defaults();
