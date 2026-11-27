import type { ControlChannel, ChannelMove } from "../claw/JointController";
import type { LevelConfig } from "../levels/LevelConfig";
import { CLAW_MACHINE_LEVELS } from "../levels/locations/clawMachine";

export interface TutorialStep {
  title: string;
  description: string;
  hint: string;
  beacon: "gripper" | "toy" | "zone" | null;
  channelHint?: number;
}

export interface TutorialEventState {
  closure: number;
  held: boolean;
  delivered: boolean;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export const TUTORIAL_LEVEL: LevelConfig = (() => {
  const base = CLAW_MACHINE_LEVELS[0];
  return {
    ...base,
    id: "tutorial",
    title: "Обучение",
    subtitle: "Управление клешнёй",
    description: "Семь коротких уроков: от движения плеча до управления несколькими суставами.",
    missionType: "Обучение",
    timeLimit: 3600,
    parTime: 60,
    tutorial: true,
    unlocks: [],
    toys: [
      {
        id: "tutorial_teddy",
        kind: "teddy",
        label: "Учебный мишка",
        color: "#8fd8ff",
        accent: "#2e6e93",
        colorName: "blue",
        mass: 0.7,
        position: [0.15, 0.3, 1.35],
        targetZone: "zone_right",
        required: true,
      },
    ],
    zones: base.zones.map((zone) => ({ ...zone })),
    scoring: {
      weights: { time: 0, errors: 0, accuracy: 1 },
      thresholds: { bronze: 0, silver: 0, gold: 0 },
    },
  };
})();

const STEPS: TutorialStep[] = [
  {
    title: "Движение вверх и вниз",
    description: "Нажмите и удерживайте клавишу плеча, чтобы опустить клешню, затем поднимите её.",
    hint: "Плечо: W / S. На телефоне — вертикаль джойстика.",
    beacon: "gripper",
    channelHint: 1,
  },
  {
    title: "Открытие и закрытие захвата",
    description: "Закройте, а затем снова откройте губки захвата.",
    hint: "Удерживайте пробел (или кнопку «Захват»), чтобы сжать губки.",
    beacon: "gripper",
  },
  {
    title: "Поднятие предмета",
    description: "Опустите захват на мишку и закройте губки, чтобы подхватить его.",
    hint: "Губки должны коснуться предмета. Следите за индикатором захвата.",
    beacon: "toy",
  },
  {
    title: "Перемещение предмета",
    description: "Не разжимая захват, поднимите и переместите мишку на расстояние больше полуметра.",
    hint: "Двигайте плечом и локтем, удерживая захват.",
    beacon: "zone",
    channelHint: 1,
  },
  {
    title: "Управление основанием",
    description: "Поверните основание клешни влево или вправо.",
    hint: "Поворот основания: Q / E. На телефоне — горизонталь джойстика.",
    beacon: null,
    channelHint: 0,
  },
  {
    title: "Изменение длины сегмента",
    description: "Выдвиньте или втяните телескопическую штангу.",
    hint: "Телескоп: R / F. На телефоне выберите канал телескопа и двигайте джойстик.",
    beacon: "toy",
  },
  {
    title: "Несколько суставов",
    description: "Одновременно управляйте двумя разными суставами — например, основанием и плечом.",
    hint: "На клавиатуре можно удерживать Q и W одновременно.",
    beacon: null,
  },
];

export class TutorialManager {
  readonly level = TUTORIAL_LEVEL;
  readonly steps = STEPS;
  index = 0;
  finished = false;
  skipped = false;
  onChange: (() => void) | null = null;
  onFinish: (() => void) | null = null;

  private stepAccumulators = new Map<string, number>();
  private gripWasClosed = false;
  private gripWasOpen = false;
  private grabDone = false;
  private carryDistance = 0;
  private recentChannels: Array<{ id: string; time: number }> = [];
  private elapsed = 0;

  get current(): TutorialStep {
    return this.steps[Math.min(this.index, this.steps.length - 1)];
  }

  get progress(): number {
    return clamp01(this.index / this.steps.length);
  }

  get currentNumber(): number {
    return Math.min(this.index + 1, this.steps.length);
  }

  get total(): number {
    return this.steps.length;
  }

  get channelHintId(): string | null {
    const hint = this.current.channelHint;
    return hint === undefined ? null : String(hint);
  }

  update(dt: number, state: TutorialEventState, anchorMoved: number): void {
    if (this.finished) return;
    this.elapsed += dt;

    if (this.index === 1) {
      if (state.closure > 0.82) this.gripWasClosed = true;
      if (this.gripWasClosed && state.closure < 0.2) this.gripWasOpen = true;
      if (this.gripWasOpen) this.advance();
    } else if (this.index === 2) {
      if (this.grabDone) this.advance();
    } else if (this.index === 3) {
      if (state.held) {
        this.carryDistance += anchorMoved;
        if (this.carryDistance > 0.65) this.advance();
      } else if (!state.delivered) {
        this.carryDistance = Math.max(0, this.carryDistance - dt * 0.2);
      }
    } else if (this.index === 6) {
      const now = this.elapsed;
      this.recentChannels = this.recentChannels.filter((entry) => now - entry.time < 1.4);
      const unique = new Set(this.recentChannels.map((entry) => entry.id));
      if (unique.size >= 2) this.advance();
    }
  }

  notifyChannelMove(move: ChannelMove): void {
    if (this.finished) return;
    const key = move.channel.id;
    const current = this.stepAccumulators.get(key) ?? 0;
    this.stepAccumulators.set(key, current + Math.abs(move.delta));

    if (move.channel.kind === "joint") {
      this.recentChannels.push({ id: key, time: this.elapsed });
    }

    if (this.index === 0) {
      const relevant = this.current.channelHint ?? 0;
      if (move.channel.kind === "joint" && move.channel.jointIndex === relevant) {
        if ((this.stepAccumulators.get(key) ?? 0) > 0.3) this.advance();
      }
    } else if (this.index === 4) {
      const relevant = this.current.channelHint ?? 0;
      if (move.channel.kind === "joint" && move.channel.jointIndex === relevant) {
        if ((this.stepAccumulators.get(key) ?? 0) > 0.45) this.advance();
      }
    } else if (this.index === 5) {
      if (move.channel.kind === "telescope" && (this.stepAccumulators.get(key) ?? 0) > 0.22) this.advance();
    }
  }

  notifyGrab(): void {
    this.grabDone = true;
    if (this.index === 2) this.advance();
  }

  notifyRelease(): void {
    if (this.index === 3) this.carryDistance = 0;
  }

  notifyDelivery(): void {
    if (this.finished) return;
    if (this.index >= 3) {
      this.advance();
    }
  }

  advance(): void {
    if (this.finished) return;
    this.index++;
    this.stepAccumulators.clear();
    this.gripWasClosed = false;
    this.gripWasOpen = false;
    this.grabDone = false;
    this.carryDistance = 0;
    this.recentChannels = [];
    if (this.index >= this.steps.length) {
      this.finished = true;
      this.onFinish?.();
    }
    this.onChange?.();
  }

  skip(): void {
    if (this.finished) return;
    this.index = this.steps.length;
    this.finished = true;
    this.skipped = true;
    this.onFinish?.();
    this.onChange?.();
  }

  reset(): void {
    this.index = 0;
    this.finished = false;
    this.stepAccumulators.clear();
    this.gripWasClosed = false;
    this.gripWasOpen = false;
    this.grabDone = false;
    this.carryDistance = 0;
    this.recentChannels = [];
    this.elapsed = 0;
    this.onChange?.();
  }
}
