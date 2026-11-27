import type { LevelConfig, ToyDefinition, ZoneDefinition } from "../levels/LevelConfig";

export type ObjectiveState = "pending" | "done" | "failed";

export class Objective {
  readonly id: string;
  readonly toy: ToyDefinition;
  readonly zone: ZoneDefinition;
  state: ObjectiveState = "pending";
  accuracy = 0;
  deliveredAt = 0;

  constructor(toy: ToyDefinition, zone: ZoneDefinition) {
    this.id = `deliver_${toy.id}`;
    this.toy = toy;
    this.zone = zone;
  }

  get done(): boolean {
    return this.state === "done";
  }
}

export interface MissionSnapshot {
  level: LevelConfig;
  objectives: Objective[];
  errors: number;
  drops: number;
  delivered: number;
  total: number;
  accuracy: number;
  time: number;
  timeLeft: number;
  status: "running" | "complete" | "failed";
  failedReason?: string;
}

export class Mission {
  readonly level: LevelConfig;
  readonly objectives: Objective[] = [];
  errors = 0;
  drops = 0;
  elapsed = 0;
  status: "running" | "complete" | "failed" = "running";
  failedReason?: string;
  onComplete: (() => void) | null = null;
  onFail: ((reason: string) => void) | null = null;
  onObjectiveDone: ((objective: Objective) => void) | null = null;
  onError: ((reason: string, amount?: number) => void) | null = null;

  constructor(level: LevelConfig) {
    this.level = level;
    const zoneMap = new Map(level.zones.map((zone) => [zone.id, zone]));
    for (const toy of level.toys) {
      if (toy.required === false || !toy.targetZone) continue;
      const zone = zoneMap.get(toy.targetZone);
      if (!zone) continue;
      this.objectives.push(new Objective(toy, zone));
    }
  }

  get total(): number {
    return this.objectives.length;
  }

  get delivered(): number {
    return this.objectives.filter((objective) => objective.done).length;
  }

  get progress(): number {
    return this.total ? this.delivered / this.total : 0;
  }

  get accuracy(): number {
    const done = this.objectives.filter((objective) => objective.done);
    if (!done.length) return 0;
    return done.reduce((sum, objective) => sum + objective.accuracy, 0) / done.length;
  }

  get timeLeft(): number {
    return Math.max(0, this.level.timeLimit - this.elapsed);
  }

  get isComplete(): boolean {
    return this.objectives.every((objective) => objective.done);
  }

  getSnapshot(): MissionSnapshot {
    return {
      level: this.level,
      objectives: this.objectives,
      errors: this.errors,
      drops: this.drops,
      delivered: this.delivered,
      total: this.total,
      accuracy: this.accuracy,
      time: Math.min(this.elapsed, this.level.timeLimit),
      timeLeft: this.timeLeft,
      status: this.status,
      failedReason: this.failedReason,
    };
  }

  tick(dt: number): void {
    if (this.status !== "running") return;
    this.elapsed += dt;
    if (this.elapsed >= this.level.timeLimit) {
      this.fail("Время вышло");
    }
  }

  addError(reason: string, count = 1): void {
    if (this.status !== "running") return;
    this.errors += count;
    this.onError?.(reason, count);
  }

  addDrop(reason = "Предмет упал"): void {
    if (this.status !== "running") return;
    this.drops++;
    this.errors++;
    this.onError?.(reason, 1);
  }

  /** Returns true when a required toy was accepted into its target zone. */
  recordDelivery(toyId: string, zoneId: string, accuracy: number): boolean {
    if (this.status !== "running") return false;
    const objective = this.objectives.find((item) => item.toy.id === toyId);
    if (!objective || objective.done) return false;
    if (objective.zone.id !== zoneId) return false;
    objective.state = "done";
    objective.accuracy = Math.max(0, Math.min(1, accuracy));
    objective.deliveredAt = this.elapsed;
    this.onObjectiveDone?.(objective);
    if (this.isComplete) {
      this.status = "complete";
      this.onComplete?.();
    }
    return true;
  }

  fail(reason: string): void {
    if (this.status !== "running") return;
    this.status = "failed";
    this.failedReason = reason;
    this.onFail?.(reason);
  }
}
