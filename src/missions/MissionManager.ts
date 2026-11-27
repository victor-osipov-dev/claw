import { Mission, type MissionSnapshot } from "./Mission";
import type { LevelConfig } from "../levels/LevelConfig";

export interface DeliveryResult {
  accepted: boolean;
  correctZone: boolean;
  requiredColor: boolean;
  accuracy: number;
}

export class MissionManager {
  private mission: Mission | null = null;
  onSnapshot: ((snapshot: MissionSnapshot) => void) | null = null;

  constructor(readonly level: LevelConfig) {}

  start(): Mission {
    this.mission = new Mission(this.level);
    this.mission.onComplete = () => this.emit();
    this.mission.onFail = () => this.emit();
    this.mission.onError = () => this.emit();
    this.mission.onObjectiveDone = () => this.emit();
    this.emit();
    return this.mission;
  }

  get current(): Mission | null {
    return this.mission;
  }

  tick(dt: number): void {
    this.mission?.tick(dt);
  }

  addError(reason: string, count = 1): void {
    this.mission?.addError(reason, count);
  }

  addDrop(reason?: string): void {
    this.mission?.addDrop(reason);
  }

  fail(reason: string): void {
    this.mission?.fail(reason);
  }

  handleDelivery(toyId: string, colorName: string, zoneId: string, zoneColor: string | undefined, accuracy: number): DeliveryResult {
    const mission = this.mission;
    if (!mission) return { accepted: false, correctZone: false, requiredColor: false, accuracy };
    const objective = mission.objectives.find((item) => item.toy.id === toyId);
    if (!objective || objective.done) {
      return { accepted: false, correctZone: false, requiredColor: false, accuracy };
    }

    const correctZone = objective.zone.id === zoneId;
    const requiredColor = !zoneColor || zoneColor === colorName;

    if (!correctZone) {
      mission.addError("Предмет в неправильном лотке");
      this.emit();
      return { accepted: false, correctZone, requiredColor, accuracy };
    }
    if (!requiredColor) {
      mission.addError("Цвет не соответствует лотку");
      this.emit();
      return { accepted: false, correctZone, requiredColor, accuracy };
    }

    const accepted = mission.recordDelivery(toyId, zoneId, accuracy);
    this.emit();
    return { accepted, correctZone, requiredColor, accuracy };
  }

  get snapshot(): MissionSnapshot | null {
    return this.mission?.getSnapshot() ?? null;
  }

  private emit(): void {
    if (!this.mission) return;
    this.onSnapshot?.(this.mission.getSnapshot());
  }
}
