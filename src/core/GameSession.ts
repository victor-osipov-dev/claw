import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { SceneManager } from "../core/SceneManager";
import type { AssetManager } from "../core/AssetManager";
import type { ClawConfig } from "../claw/ClawConfig";
import { Claw } from "../claw/Claw";
import { LevelLoader, type LevelWorld, type ZoneRuntime } from "../levels/LevelLoader";
import type { LevelConfig } from "../levels/LevelConfig";
import { MissionManager } from "../missions/MissionManager";
import { ScoreManager, type LevelResult } from "../scoring/ScoreManager";
import { GrabSystem } from "../physics/GrabSystem";
import { CollisionManager } from "../physics/CollisionManager";
import { InputManager } from "../input/InputManager";
import { TutorialManager } from "../tutorial/TutorialManager";
import type { ControlChannel } from "../claw/JointController";
import { Toy } from "../levels/Toy";
import { clamp, formatTime } from "../core/Utils";
import type { GameSettings } from "../core/Settings";

export interface SessionOptions {
  level: LevelConfig;
  clawConfig: ClawConfig;
  settings: GameSettings;
  tutorial?: TutorialManager | null;
  fromWorkshop?: boolean;
  onResult: (result: LevelResult) => void;
  onTutorialFinished: () => void;
  onExit: (target: "menu" | "levels" | "workshop") => void;
  onRestart: () => void;
  onToast: (message: string, kind?: "success" | "error" | "warn" | "info") => void;
}

interface ToyZoneState {
  zoneId: string | null;
  since: number;
  wrongCooldown: number;
  wrongNotified: boolean;
}

export class GameSession {
  readonly level: LevelConfig;
  readonly world: LevelWorld;
  readonly claw: Claw;
  readonly mission: MissionManager;
  readonly input: InputManager;
  readonly tutorial: TutorialManager | null;
  readonly grab = new GrabSystem();
  readonly collisions: CollisionManager;
  activeChannelId: string | null = null;
  paused = false;
  finished = false;
  private readonly sceneManager: SceneManager;
  private readonly assets: AssetManager;
  private readonly options: SessionOptions;
  private readonly toyZones = new Map<string, ToyZoneState>();
  private readonly observers: Array<() => void> = [];
  private pointerObserver: Observer<PointerInfo> | null = null;
  private readonly beacon: Mesh;
  private beaconTarget: Toy | ZoneRuntime | null = null;
  private lastAnchor: Vector3;
  private finishTimer: number | null = null;
  private message = "";
  private messageUntil = 0;
  private messageKind: "info" | "success" | "error" | "warn" = "info";
  private disposed = false;
  private failHandled = false;
  private lastHeavyWarning = 0;

  constructor(sceneManager: SceneManager, assets: AssetManager, options: SessionOptions) {
    this.sceneManager = sceneManager;
    this.assets = assets;
    this.options = options;
    this.level = options.level;
    this.tutorial = options.tutorial ?? null;

    const scene = sceneManager.scene;
    this.world = LevelLoader.load(scene, assets, options.level);
    const physicsMaterial = {
      friction: 0.55,
      staticFriction: 0.7,
      restitution: 0.02,
    };
    this.claw = new Claw(scene, assets, options.clawConfig, {
      position: this.world.mountPosition,
      physicsEnabled: true,
      getPhysicsMaterial: () => physicsMaterial,
    });
    this.claw.onChannelMoved = (move) => this.handleChannelMoved(move);
    this.collisions = new CollisionManager(scene, this.world.toys);

    this.mission = new MissionManager(options.level);
    const mission = this.mission.start();
    mission.onError = (reason) => this.showMessage(reason, "warn", 2200);
    mission.onObjectiveDone = (objective) => {
      const total = mission.total;
      const delivered = mission.delivered;
      this.showMessage(
        `Доставлено: ${objective.toy.label} (${delivered}/${total})`,
        "success",
        2600,
      );
    };

    this.input = new InputManager(options.settings.keybinds);
    this.input.onPause = () => this.togglePause();
    this.input.onCameraReset = () => this.sceneManager.resetCamera();

    for (const toy of this.world.toys) {
      this.toyZones.set(toy.def.id, {
        zoneId: null,
        since: 0,
        wrongCooldown: 0,
        wrongNotified: false,
      });
    }

    const initial = this.claw.channels[1] ?? this.claw.channels[0];
    this.activeChannelId = initial?.id ?? null;
    this.input.setActiveChannel(this.activeChannelId);

    this.grab.onGrab = (event) => {
      this.showMessage(`Захват: ${event.toy.def.label}`, "success", 2200);
      this.tutorial?.notifyGrab();
    };
    this.grab.onSlip = (event) => {
      const reason =
        event.reason === "impact"
          ? "Удар — груз выскользнул из губок"
          : `Груз выскользнул: не хватило силы захвата (${this.claw.gripStrength.toFixed(0)} Н)`;
      this.mission.addDrop(reason);
      this.showMessage(reason, "error", 3200);
      this.tutorial?.notifyRelease();
    };
    this.grab.onRelease = (event) => {
      if (event.reason === "manual") {
        this.handleManualRelease(event.toy);
      }
    };
    this.collisions.onImpact = (event) => {
      if (this.grab.heldToy === event.toy) return;
      if (event.toy.delivered) return;
      this.showMessage(`Удар: ${event.toy.def.label}`, "warn", 1400);
    };

    this.beacon = MeshBuilder.CreateTorus(
      "tutorial_beacon",
      { diameter: 0.55, thickness: 0.035, tessellation: 32 },
      scene,
    );
    this.beacon.rotation.x = Math.PI / 2;
    this.beacon.isPickable = false;
    this.beacon.material = assets.neon("#ffd166");
    this.beacon.setEnabled(false);

    this.lastAnchor = this.claw.getAnchorPosition();
    if (this.tutorial) {
      this.tutorial.onChange = () => this.onTutorialStepChanged();
      this.tutorial.onFinish = () => this.finishTutorial();
      this.onTutorialStepChanged();
    } else {
      this.showMessage(this.level.hint, "info", 9000);
    }
  }

  get channels(): ControlChannel[] {
    return this.claw.channels;
  }

  get activeChannel(): ControlChannel | null {
    return this.claw.channels.find((channel) => channel.id === this.activeChannelId) ?? null;
  }

  get missionSnapshot() {
    return this.mission.snapshot;
  }

  get holdToy(): Toy | null {
    return this.grab.heldToy;
  }

  get gripClosure(): number {
    return this.claw.gripClosure;
  }

  get gripPressed(): boolean {
    return this.input.gripPressed;
  }

  get currentHint(): string {
    if (performance.now() < this.messageUntil) return this.message;
    if (this.tutorial) return this.tutorial.current.hint;
    if (!this.options.settings.showHints) return "";
    if (this.holdToy) return "Удерживайте захват. Плавно поднимите и переместите предмет к лотку.";
    return this.level.hint;
  }

  get currentHintKind(): "info" | "success" | "error" | "warn" {
    return performance.now() < this.messageUntil ? this.messageKind : "info";
  }

  get timeText(): string {
    const snapshot = this.mission.snapshot;
    if (!snapshot) return "0:00";
    if (this.tutorial) return `Урок ${this.tutorial.currentNumber}/${this.tutorial.total}`;
    return formatTime(snapshot.timeLeft);
  }

  start(): void {
    const scene = this.sceneManager.scene;
    this.input.attach();
    const before = scene.onBeforePhysicsObservable.add(() => this.beforeStep());
    const after = scene.onAfterPhysicsObservable.add(() => this.afterStep());
    this.observers.push(() => scene.onBeforePhysicsObservable.remove(before));
    this.observers.push(() => scene.onAfterPhysicsObservable.remove(after));

    this.pointerObserver = scene.onPointerObservable.add((info) => {
      if (info.type !== PointerEventTypes.POINTERDOWN || this.paused || this.finished) return;
      const pick = scene.pick(scene.pointerX, scene.pointerY, (mesh) =>
        Boolean((mesh.metadata as { partId?: string } | undefined)?.partId),
      );
      const partId = (pick?.pickedMesh?.metadata as { partId?: string } | undefined)?.partId;
      if (!partId) return;
      const channel =
        this.claw.channels.find((item) => item.partId === partId && item.kind === "joint") ??
        this.claw.channels.find((item) => item.partId === partId);
      if (channel) {
        this.selectChannel(channel.id);
        this.claw.selectPart(partId);
        this.showMessage(`Выбран: ${channel.shortLabel}`, "info", 1200);
      }
    });
    this.selectChannel(this.activeChannelId);
  }

  selectChannel(channelId: string | null): void {
    this.activeChannelId = channelId;
    this.input.setActiveChannel(channelId);
  }

  repeatTutorialHint(): void {
    if (!this.tutorial) return;
    this.showMessage(this.tutorial.current.hint, "info", 6500);
  }

  setChannelValue(channelId: string, value: number): void {
    // Slider input is treated as a target reached at the joint's rated speed,
    // not as a teleport. This keeps held objects physically stable.
    this.claw.controller.queueValue(channelId, value);
  }

  togglePause(): void {
    if (this.finished) return;
    if (this.paused) this.resume();
    else this.pause();
  }

  pause(): void {
    if (this.paused || this.finished) return;
    this.paused = true;
    this.input.clear();
    this.claw.clearInputs();
    this.sceneManager.scene.physicsEnabled = false;
  }

  resume(): void {
    if (!this.paused || this.finished) return;
    this.paused = false;
    this.sceneManager.scene.physicsEnabled = true;
    this.input.clear();
    this.claw.clearInputs();
  }

  restart(): void {
    this.options.onRestart();
  }

  exit(target: "menu" | "levels" | "workshop"): void {
    this.options.onExit(target);
  }

  showMessage(text: string, kind: "info" | "success" | "error" | "warn" = "info", ms = 2200): void {
    this.message = text;
    this.messageKind = kind;
    this.messageUntil = performance.now() + ms;
  }

  private beforeStep(): void {
    if (this.paused || this.finished || this.disposed) return;
    const dt = 1 / 60;

    this.input.applyPendingValues(this.claw.channels, (channelId, value) =>
      this.claw.setChannelValue(channelId, value),
    );

    for (let i = 0; i < this.claw.channels.length; i++) {
      const channel = this.claw.channels[i];
      this.claw.setChannelInput(channel.id, this.input.getChannelDirection(channel, i));
    }

    const gripPressed = this.input.gripPressed;
    if (!gripPressed && this.grab.isHolding) {
      this.grab.release("manual");
    }
    this.claw.setGripPressed(gripPressed);
    this.claw.update(dt);

    if (gripPressed && !this.grab.isHolding && this.claw.gripClosure > 0.22) {
      this.tryContactGrab();
    }

    if (this.grab.isHolding) {
      const anchor = this.claw.getAnchorNode();
      if (anchor) this.grab.update(anchor, dt);
    }

    this.collisions.sampleSpeeds();
    this.mission.tick(dt);

    const anchorNow = this.claw.getAnchorPosition();
    const anchorMoved = Vector3.Distance(anchorNow, this.lastAnchor);
    this.lastAnchor.copyFrom(anchorNow);

    if (this.tutorial) {
      const toy = this.world.toys.find((item) => item.def.required !== false);
      this.tutorial.update(
        dt,
        {
          closure: this.claw.gripClosure,
          held: this.grab.isHolding,
          delivered: toy?.delivered ?? false,
        },
        this.grab.isHolding ? anchorMoved : 0,
      );
    }

    this.updateBeacon(dt);
    this.checkMissionStatus();
  }

  private afterStep(): void {
    if (this.paused || this.finished || this.disposed) return;
    const now = performance.now() / 1000;
    for (const toy of this.world.toys) {
      if (toy.disposed) continue;

      if (toy.position.y < -2 || Math.abs(toy.position.x) > 5 || toy.position.z > 6) {
        toy.respawn();
        this.mission.addError("Предмет покинул рабочую зону");
        continue;
      }

      // The tutorial is driven by lessons, not by the mission objective, so
      // prizes stay movable and are never frozen mid-lesson.
      if (this.tutorial) continue;

      if (toy.delivered || this.grab.heldToy === toy) {
        this.resetToyZone(toy.def.id);
        continue;
      }

      const zone = this.findZoneForToy(toy);
      const state = this.toyZones.get(toy.def.id);
      if (!state) continue;

      if (!zone) {
        state.zoneId = null;
        state.since = 0;
        continue;
      }

      const inside = this.isToyInsideZone(toy, zone);
      if (!inside) {
        state.zoneId = null;
        state.since = 0;
        continue;
      }

      if (state.zoneId !== zone.def.id) {
        state.zoneId = zone.def.id;
        state.since = now;
        state.wrongCooldown = 0;
        state.wrongNotified = false;
        continue;
      }

      if (now - state.since < 0.45) continue;
      if (toy.speed > 1.4 || toy.angularSpeed > 5) {
        state.since = now;
        continue;
      }

      const required = toy.def.required !== false && Boolean(toy.def.targetZone);
      if (!required) {
        state.since = now;
        continue;
      }

      if (now < state.wrongCooldown || state.wrongNotified) continue;

      const accuracy = this.zoneAccuracy(zone, toy.position);
      const result = this.mission.handleDelivery(
        toy.def.id,
        toy.def.colorName,
        zone.def.id,
        zone.def.requiredColor,
        accuracy,
      );

      if (result.accepted) {
        toy.delivered = true;
        toy.collect();
        this.showMessage(`Доставлено: ${toy.def.label}`, "success", 2600);
        state.since = now;
      } else {
        state.since = now;
        state.wrongCooldown = now + 1.8;
        state.wrongNotified = true;
        if (!result.correctZone) {
          this.showMessage("Не тот лоток. Нужен другой.", "warn", 2200);
        } else if (!result.requiredColor) {
          this.showMessage("Цвет не подходит для этого лотка.", "warn", 2200);
        }
      }
    }
  }

  private findZoneForToy(toy: Toy): ZoneRuntime | null {
    for (const zone of this.world.zones) {
      if (this.isToyInsideZone(toy, zone)) return zone;
    }
    return null;
  }

  private isToyInsideZone(toy: Toy, zone: ZoneRuntime): boolean {
    const margin = Math.max(0.02, zone.halfX - 0.08);
    const marginZ = Math.max(0.02, zone.halfZ - 0.08);
    const pos = toy.position;
    return (
      Math.abs(pos.x - zone.center.x) <= margin &&
      Math.abs(pos.z - zone.center.z) <= marginZ &&
      pos.y <= zone.topY + 0.35 &&
      pos.y >= zone.center.y - 0.1
    );
  }

  private zoneAccuracy(zone: ZoneRuntime, point: Vector3): number {
    const dx = point.x - zone.center.x;
    const dz = point.z - zone.center.z;
    const radius = Math.max(0.08, Math.max(zone.halfX, zone.halfZ));
    const dist = Math.sqrt(dx * dx + dz * dz);
    return clamp(1 - dist / radius, 0, 1);
  }

  private resetToyZone(toyId: string): void {
    const state = this.toyZones.get(toyId);
    if (!state) return;
    state.zoneId = null;
    state.since = 0;
    state.wrongNotified = false;
  }

  private tryContactGrab(): void {
    const anchor = this.claw.getAnchorNode();
    if (!anchor) return;
    const anchorPos = anchor.getAbsolutePosition();
    const contacts = this.claw.getContactPoints();
    let bestToy: Toy | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const toy of this.world.toys) {
      if (toy.delivered || toy.disposed) continue;
      const pos = toy.position;
      if (Vector3.Distance(anchorPos, pos) > toy.grabRadius + 0.42) continue;
      let touched = false;
      for (const contact of contacts) {
        if (Vector3.Distance(contact, pos) <= toy.grabRadius + 0.075) {
          touched = true;
          break;
        }
      }
      if (!touched) continue;
      const dist = Vector3.Distance(anchorPos, pos);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestToy = toy;
      }
    }

    if (!bestToy) return;
    const load = bestToy.def.mass * 9.81;
    if (load > this.claw.gripStrength * 1.02) {
      const now = performance.now();
      if (now - this.lastHeavyWarning > 1600) {
        this.lastHeavyWarning = now;
        this.showMessage(
          `Не хватает силы захвата: нужно ${load.toFixed(0)} Н, доступно ${this.claw.gripStrength.toFixed(0)} Н`,
          "warn",
          2800,
        );
      }
      return;
    }
    const success = this.grab.tryGrab(bestToy, anchor, this.claw.gripStrength);
    if (success) {
      this.collisions.resetSpeed(bestToy.def.id);
    }
  }

  private handleManualRelease(toy: Toy): void {
    const pos = toy.position;
    const overZone = this.world.zones.some((zone) => {
      return (
        Math.abs(pos.x - zone.center.x) <= zone.halfX + 0.12 &&
        Math.abs(pos.z - zone.center.z) <= zone.halfZ + 0.12
      );
    });
    if (!overZone && pos.y > 0.82) {
      this.mission.addDrop("Предмет упал с высоты");
      this.showMessage("Предмет упал с высоты — штраф.", "warn", 2200);
    }
    this.tutorial?.notifyRelease();
  }

  private handleChannelMoved(move: import("../claw/JointController").ChannelMove): void {
    this.tutorial?.notifyChannelMove(move);
    const channel = move.channel;
    if (channel.kind === "telescope") {
      const max = Math.max(0.01, channel.max);
      if (channel.value > max - 0.001 || channel.value < 0.001) {
        // limits reached; no action, but keeps values coherent for HUD
      }
    }
  }

  private checkMissionStatus(): void {
    if (this.tutorial) return;
    const mission = this.mission.current;
    if (!mission || this.finished || this.failHandled) return;
    if (mission.status === "failed") {
      this.failHandled = true;
      this.scheduleFinish(false, mission.failedReason ?? "Задание провалено");
    } else if (mission.status === "complete") {
      this.scheduleFinish(true);
    }
  }

  private scheduleFinish(success: boolean, reason?: string): void {
    if (this.finished || this.finishTimer !== null) return;
    if (success) this.showMessage("Задание выполнено!", "success", 1500);
    else this.showMessage(reason ?? "Задание провалено", "error", 1800);
    this.finishTimer = window.setTimeout(() => {
      this.finishTimer = null;
      if (this.disposed) return;
      if (success) this.finishSuccess();
      else this.finishFailure(reason ?? "Задание провалено");
    }, success ? 1100 : 900);
  }

  private finishSuccess(): void {
    if (this.finished) return;
    this.finished = true;
    this.input.detach();
    const snapshot = this.mission.snapshot;
    if (!snapshot) return;
    const result = scoreResult(this.level, {
      time: snapshot.time,
      errors: snapshot.errors,
      drops: snapshot.drops,
      accuracy: snapshot.accuracy,
      completed: true,
      delivered: snapshot.delivered,
      total: snapshot.total,
    });
    this.options.onResult(result);
  }

  private finishFailure(reason: string): void {
    if (this.finished) return;
    this.finished = true;
    this.input.detach();
    const snapshot = this.mission.snapshot;
    const result = scoreResult(
      this.level,
      {
        time: snapshot?.time ?? 0,
        errors: snapshot?.errors ?? 0,
        drops: snapshot?.drops ?? 0,
        accuracy: snapshot?.accuracy ?? 0,
        completed: false,
        delivered: snapshot?.delivered ?? 0,
        total: snapshot?.total ?? 0,
      },
      reason,
    );
    this.options.onResult(result);
  }

  private finishTutorial(): void {
    if (this.finished) return;
    this.finished = true;
    this.input.detach();
    this.showMessage("Обучение завершено", "success", 2000);
    this.options.onTutorialFinished();
  }

  private onTutorialStepChanged(): void {
    if (!this.tutorial || !this.tutorial.current) return;
    const hint = this.tutorial.current.channelHint;
    if (hint !== undefined) {
      const channel = this.claw.channels.find((item) => item.jointIndex === hint);
      if (channel) {
        this.claw.hintChannel(channel.id);
        this.selectChannel(channel.id);
      }
    } else {
      this.claw.hintPart(null);
    }
    if (this.tutorial.index === 5) {
      const tele = this.claw.channels.find((item) => item.kind === "telescope");
      if (tele) {
        this.claw.hintChannel(tele.id);
        this.selectChannel(tele.id);
      }
    }
    if (this.tutorial.index === 6) {
      this.claw.hintPart(null);
      const shoulder = this.claw.channels.find((item) => item.kind === "joint" && item.jointIndex === 1);
      if (shoulder) this.selectChannel(shoulder.id);
    }
    this.beaconTarget = null;
    const beaconType = this.tutorial.current.beacon;
    if (beaconType === "toy") {
      const first = this.world.toys.find((toy) => toy.def.required !== false);
      this.beaconTarget = first ?? null;
    } else if (beaconType === "zone") {
      const targetId = this.world.toys.find((toy) => toy.def.required !== false)?.def.targetZone;
      this.beaconTarget = this.world.zones.find((zone) => zone.def.id === targetId) ?? null;
    } else if (beaconType === "gripper") {
      this.beaconTarget = null;
    }
    this.showMessage(this.tutorial.current.hint, "info", 6500);
  }

  private updateBeacon(dt: number): void {
    if (!this.tutorial || this.finished) {
      this.beacon.setEnabled(false);
      return;
    }
    const type = this.tutorial.current.beacon;
    if (!type) {
      this.beacon.setEnabled(false);
      return;
    }
    this.beacon.setEnabled(true);
    this.beacon.rotation.y += dt * 1.6;
    if (type === "gripper") {
      const anchor = this.claw.getAnchorPosition();
      this.beacon.position.set(anchor.x, anchor.y + 0.25, anchor.z);
    } else if (this.beaconTarget) {
      if (this.beaconTarget instanceof Toy) {
        const toy = this.beaconTarget;
        this.beacon.position.set(
          toy.position.x,
          toy.position.y + 0.55 + Math.sin(performance.now() / 400) * 0.04,
          toy.position.z,
        );
      } else {
        const zone = this.beaconTarget as ZoneRuntime;
        this.beacon.position.set(zone.center.x, zone.topY + 0.4, zone.center.z);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.finishTimer !== null) clearTimeout(this.finishTimer);
    for (const remove of this.observers) remove();
    this.observers.length = 0;
    if (this.pointerObserver) {
      this.sceneManager.scene.onPointerObservable.remove(this.pointerObserver);
      this.pointerObserver = null;
    }
    this.input.detach();
    this.grab.dispose();
    this.collisions.dispose();
    if (this.tutorial) {
      this.tutorial.onFinish = null;
      this.tutorial.onChange = null;
    }
    this.beacon.dispose();
    this.claw.dispose();
    this.world.dispose();
    this.sceneManager.scene.physicsEnabled = true;
  }
}

const scoreResult = (
  level: LevelConfig,
  stats: {
    time: number;
    errors: number;
    drops: number;
    accuracy: number;
    completed: boolean;
    delivered: number;
    total: number;
  },
  failedReason?: string,
): LevelResult => {
  const calculated = ScoreManager.calculate(level, stats, failedReason);
  return {
    levelId: level.id,
    levelTitle: level.title,
    completed: stats.completed,
    score: calculated.score,
    breakdown: calculated.breakdown,
    grade: stats.completed ? calculated.grade : "fail",
    time: stats.time,
    errors: stats.errors,
    drops: stats.drops,
    accuracy: stats.accuracy,
    delivered: stats.delivered,
    total: stats.total,
    failedReason,
    newBest: false,
    unlocked: [],
  };
};

