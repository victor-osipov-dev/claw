import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { Scene } from "@babylonjs/core/scene";
import { SceneManager } from "./SceneManager";
import { AssetManager } from "./AssetManager";
import { GameState } from "./GameState";
import { PhysicsManager } from "../physics/PhysicsManager";
import { ProgressManager } from "../progression/ProgressManager";
import { UnlockManager } from "../progression/UnlockManager";
import { LevelManager } from "../levels/LevelManager";
import { LeaderboardManager } from "../scoring/LeaderboardManager";
import { GameSession } from "./GameSession";
import { TutorialManager, TUTORIAL_LEVEL } from "../tutorial/TutorialManager";
import { createTutorialClaw, type ClawConfig, cloneClawConfig, PART_UNLOCK_LABELS } from "../claw/ClawConfig";
import { getLockedParts, validateClaw } from "../claw/ClawBuilder";
import { clamp } from "./Utils";
import type { GameSettings } from "./Settings";
import type { LevelResult } from "../scoring/ScoreManager";
import type { GameApi, StartLevelOptions, ConfirmOptions } from "../ui/GameApi";
import { MainMenu } from "../ui/MainMenu";
import { LevelSelectUI } from "../ui/LevelSelectUI";
import { WorkshopUI } from "../ui/WorkshopUI";
import { GameHUD } from "../ui/GameHUD";
import { LeaderboardUI } from "../ui/LeaderboardUI";
import { SettingsUI } from "../ui/SettingsUI";
import { ResultsUI, buildTutorialCompleteOverlay } from "../ui/ResultsUI";
import { Claw } from "../claw/Claw";
import { el, button } from "../ui/UiKit";

interface ScreenHandle {
  element: HTMLElement;
  dispose?: () => void;
}

interface MenuShowcase {
  root: TransformNode;
  claw: Claw;
  observer: Observer<Scene>;
}

export class Game implements GameApi {
  readonly state: GameState;
  readonly sceneManager: SceneManager;
  readonly assets: AssetManager;
  readonly progress: ProgressManager;
  readonly unlocks: UnlockManager;
  readonly levels: LevelManager;
  readonly leaderboard: LeaderboardManager;
  readonly uiRoot: HTMLElement;
  readonly toastLayer: HTMLElement;

  session: GameSession | null = null;
  private screen: ScreenHandle | null = null;
  private showcase: MenuShowcase | null = null;
  private currentLevelId: string | null = null;
  private currentConfig: ClawConfig | null = null;
  private fromWorkshop = false;
  private activeBaseRadius: number | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private toastCount = 0;
  private modalCount = 0;

  private constructor(
    state: GameState,
    sceneManager: SceneManager,
    assets: AssetManager,
  ) {
    this.state = state;
    this.sceneManager = sceneManager;
    this.assets = assets;
    this.progress = new ProgressManager(state);
    this.unlocks = new UnlockManager(this.progress);
    this.levels = new LevelManager();
    this.leaderboard = new LeaderboardManager(this.progress);

    const ui = document.getElementById("ui");
    const toast = document.getElementById("toast-layer");
    if (!ui) throw new Error("UI root not found");
    this.uiRoot = ui;
    this.toastLayer = toast ?? document.body;

    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.session && !this.session.paused && !this.session.finished) {
        this.session.pause();
      }
    });
    window.addEventListener("pagehide", () => {
      void this.state.flush();
    });
    window.addEventListener("resize", () => {
      if (!this.session || this.activeBaseRadius === null) return;
      if (this.resizeTimer) clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        this.resizeTimer = null;
        if (this.session && this.activeBaseRadius !== null) {
          this.fitCameraToViewport(this.activeBaseRadius);
        }
      }, 120);
    });
  }

  static async create(canvas: HTMLCanvasElement): Promise<Game> {
    const state = new GameState();
    await state.load();
    const sceneManager = new SceneManager(canvas, state.data.settings);
    await PhysicsManager.initialize(sceneManager.scene);
    const assets = new AssetManager(sceneManager.scene);
    const game = new Game(state, sceneManager, assets);
    game.showMainMenu();
    return game;
  }

  get settings(): GameSettings {
    return this.state.data.settings;
  }

  getActiveClaw(): ClawConfig {
    return this.progress.activeClaw;
  }

  isLevelUnlocked(level: import("../levels/LevelConfig").LevelConfig): boolean {
    return this.levels.isUnlocked(level, this.unlocks);
  }

  // ---------------------------------------------------------------- Screens

  showMainMenu(): void {
    this.clearScreenAndSession();
    this.activeBaseRadius = null;
    this.uiRoot.replaceChildren();
    this.ensureMenuScene();
    const menu = new MainMenu(this);
    this.setScreen({ element: menu.element });
  }

  showLevels(): void {
    this.clearScreenAndSession();
    this.activeBaseRadius = null;
    this.uiRoot.replaceChildren();
    this.ensureMenuScene();
    const screen = new LevelSelectUI(this);
    this.setScreen({ element: screen.element });
  }

  showWorkshop(): void {
    this.clearScreenAndSession();
    this.activeBaseRadius = null;
    this.uiRoot.replaceChildren();
    this.disposeShowcase();
    this.sceneManager.setCameraMode("workshop");
    const workshop = new WorkshopUI(this);
    this.setScreen({
      element: workshop.element,
      dispose: () => workshop.dispose(),
    });
  }

  showLeaderboard(): void {
    this.clearScreenAndSession();
    this.activeBaseRadius = null;
    this.uiRoot.replaceChildren();
    this.ensureMenuScene();
    const screen = new LeaderboardUI(this);
    this.setScreen({ element: screen.element });
  }

  showSettings(): void {
    this.clearScreenAndSession();
    this.activeBaseRadius = null;
    this.uiRoot.replaceChildren();
    this.ensureMenuScene();
    const screen = new SettingsUI(this);
    this.setScreen({
      element: screen.element,
      dispose: () => screen.dispose(),
    });
  }

  private setScreen(handle: ScreenHandle): void {
    this.screen = handle;
    this.uiRoot.appendChild(handle.element);
  }

  private clearScreenAndSession(): void {
    const screen = this.screen;
    this.screen = null;
    if (screen) {
      try {
        screen.dispose?.();
      } catch (err) {
        console.warn("[Game] screen dispose failed", err);
      }
      screen.element.remove();
    }
    this.disposeSession();
  }

  private disposeSession(): void {
    if (!this.session) return;
    const session = this.session;
    this.session = null;
    try {
      session.dispose();
    } catch (err) {
      console.warn("[Game] session dispose failed", err);
    }
  }

  // ------------------------------------------------------------ Menu scene

  private ensureMenuScene(): void {
    if (this.showcase) {
      this.sceneManager.setCameraMode("menu");
      this.sceneManager.camera.target.copyFromFloats(0.35, 1.5, 0.9);
      this.sceneManager.camera.radius = 8.4;
      return;
    }
    this.sceneManager.setCameraMode("menu");
    this.sceneManager.camera.target.copyFromFloats(0.35, 1.5, 0.9);
    this.sceneManager.camera.radius = 8.4;

    const scene = this.sceneManager.scene;
    const assets = this.assets;
    const root = new TransformNode("menu_showcase", scene);
    const dark = assets.material("menu_dark", "#080d18", { specular: false });
    const panel = assets.material("menu_panel", "#121b2d", { specular: false });
    const metal = assets.metal("#43536b");
    const cyan = assets.neon("#4dd7ff");
    const pink = assets.neon("#ff4f9a");

    const platform = MeshBuilder.CreateCylinder("menu_platform", { diameter: 5.6, height: 0.22, tessellation: 64 }, scene);
    platform.parent = root;
    platform.position.set(0.35, -0.16, 0.9);
    platform.material = panel;
    platform.isPickable = false;

    const ring = MeshBuilder.CreateTorus("menu_ring", { diameter: 5.65, thickness: 0.028, tessellation: 64 }, scene);
    ring.parent = root;
    ring.position.set(0.35, -0.035, 0.9);
    ring.material = cyan;
    ring.isPickable = false;

    const innerRing = MeshBuilder.CreateTorus("menu_ring2", { diameter: 3.8, thickness: 0.012, tessellation: 64 }, scene);
    innerRing.parent = root;
    innerRing.position.set(0.35, -0.045, 0.9);
    innerRing.material = assets.neon("#1d5266");
    innerRing.isPickable = false;

    const floor = MeshBuilder.CreateGround("menu_floor", { width: 16, height: 16 }, scene);
    floor.parent = root;
    floor.position.set(0.35, -0.28, 0.9);
    floor.material = dark;
    floor.isPickable = false;

    const back = MeshBuilder.CreateBox("menu_back", { width: 12, height: 6, depth: 0.2 }, scene);
    back.parent = root;
    back.position.set(0.35, 2.1, -4.2);
    back.material = dark;
    back.isPickable = false;

    for (let i = 0; i < 8; i++) {
      const line = MeshBuilder.CreateBox("menu_line", { width: 11, height: 0.012, depth: 0.02 }, scene);
      line.parent = root;
      line.position.set(0.35, -0.1 + i * 0.7, -4.06);
      line.material = assets.neon(i % 2 === 0 ? "#123749" : "#3b1528");
      line.isPickable = false;
    }

    const pylon = MeshBuilder.CreateBox("menu_pylon", { width: 0.2, height: 3.5, depth: 0.2 }, scene);
    pylon.parent = root;
    pylon.position.set(0.35, 1.2, -0.9);
    pylon.material = metal;
    pylon.isPickable = false;

    const beam = MeshBuilder.CreateBox("menu_beam", { width: 2.4, height: 0.16, depth: 0.26 }, scene);
    beam.parent = root;
    beam.position.set(0.35, 2.95, -0.3);
    beam.material = metal;
    beam.isPickable = false;

    const beamGlow = MeshBuilder.CreateBox("menu_beam_glow", { width: 2.42, height: 0.02, depth: 0.28 }, scene);
    beamGlow.parent = root;
    beamGlow.position.set(0.35, 2.86, -0.3);
    beamGlow.material = pink;
    beamGlow.isPickable = false;

    const claw = new Claw(scene, assets, this.getActiveClaw(), {
      position: new Vector3(0.35, 2.85, -0.2),
      physicsEnabled: false,
    });

    const turret = claw.channels.find((channel) => channel.kind === "joint" && channel.jointIndex === 0);
    const shoulder = claw.channels.find((channel) => channel.kind === "joint" && channel.jointIndex === 1);
    const telescope = claw.channels.find((channel) => channel.kind === "telescope");
    const shoulderBase = shoulder?.value ?? 0;
    let time = 0;

    const observer = scene.onBeforeRenderObservable.add(() => {
      const dt = clamp(scene.getEngine().getDeltaTime() / 1000, 0.001, 0.05);
      time += dt;
      if (turret) claw.setChannelValue(turret.id, Math.sin(time * 0.35) * 0.85);
      if (shoulder) claw.setChannelValue(shoulder.id, shoulderBase + Math.sin(time * 0.55) * 0.12);
      if (telescope) claw.setChannelValue(telescope.id, 0.12 + (Math.sin(time * 0.45) * 0.5 + 0.5) * 0.32);
      claw.setGripPressed(Math.sin(time * 0.7) > 0.1);
      claw.update(dt);
    });

    this.showcase = { root, claw, observer };
  }

  private disposeShowcase(): void {
    if (!this.showcase) return;
    const showcase = this.showcase;
    this.showcase = null;
    this.sceneManager.scene.onBeforeRenderObservable.remove(showcase.observer);
    showcase.claw.dispose();
    showcase.root.dispose(false, false);
  }

  // --------------------------------------------------------------- Sessions

  startLevel(levelId: string, options: StartLevelOptions = {}): void {
    const level = this.levels.getLevel(levelId);
    if (!level) {
      this.toast("Задание не найдено", "error");
      return;
    }
    const config = cloneClawConfig(options.configOverride ?? this.getActiveClaw(), false);
    const validation = validateClaw(config);
    const locked = getLockedParts(config, this.progress.unlockedParts);
    if (!validation.valid || locked.length) {
      this.toast(
        locked.length
          ? `Заблокированные детали: ${locked.join(", ")}`
          : validation.errors[0] ?? "Конструкция недопустима",
        "error",
      );
      this.showWorkshop();
      return;
    }
    if (!this.isLevelUnlocked(level)) {
      this.toast("Сначала пройдите предыдущее задание", "warn");
      return;
    }

    this.clearScreenAndSession();
    this.uiRoot.replaceChildren();
    this.disposeShowcase();
    this.sceneManager.setCameraMode("game", level.camera);
    this.activeBaseRadius = level.camera.radius;
    this.fitCameraToViewport(level.camera.radius);

    const fromWorkshop = options.fromWorkshop ?? false;
    this.currentLevelId = level.id;
    this.currentConfig = config;
    this.fromWorkshop = fromWorkshop;

    this.launchSession(level, config, null, fromWorkshop);
  }

  startTutorial(): void {
    this.clearScreenAndSession();
    this.uiRoot.replaceChildren();
    this.disposeShowcase();
    const tutorial = new TutorialManager();
    const config = createTutorialClaw();
    this.sceneManager.setCameraMode("game", TUTORIAL_LEVEL.camera);
    this.activeBaseRadius = TUTORIAL_LEVEL.camera.radius;
    this.fitCameraToViewport(TUTORIAL_LEVEL.camera.radius);
    this.currentLevelId = TUTORIAL_LEVEL.id;
    this.currentConfig = config;
    this.fromWorkshop = false;
    this.launchSession(TUTORIAL_LEVEL, config, tutorial, false);
  }

  private launchSession(
    level: import("../levels/LevelConfig").LevelConfig,
    config: ClawConfig,
    tutorial: TutorialManager | null,
    fromWorkshop: boolean,
  ): void {
    const session = new GameSession(this.sceneManager, this.assets, {
      level,
      clawConfig: config,
      settings: this.settings,
      tutorial,
      fromWorkshop,
      onResult: (result) => this.handleLevelResult(result, fromWorkshop),
      onTutorialFinished: () => this.handleTutorialFinished(),
      onExit: (target) => {
        if (target === "menu") this.showMainMenu();
        else if (target === "levels") this.showLevels();
        else this.showWorkshop();
      },
      onRestart: () => {
        if (level.id === TUTORIAL_LEVEL.id) this.startTutorial();
        else this.startLevel(level.id, { configOverride: config, fromWorkshop });
      },
      onToast: (message, kind) => this.toast(message, kind),
    });
    this.session = session;
    const hud = new GameHUD(this, session);
    this.setScreen({
      element: hud.element,
      dispose: () => hud.dispose(),
    });
    session.start();
    if (tutorial) {
      this.toast("Учебная клешня · ваша конструкция не изменена", "info");
    }
  }

  private fitCameraToViewport(baseRadius: number): void {
    const canvas = this.sceneManager.canvas;
    const aspect = canvas.width / Math.max(1, canvas.height);
    const camera = this.sceneManager.camera;
    if (aspect < 1) {
      camera.radius = baseRadius + 4.2;
      camera.target.x = 0;
    } else if (aspect < 1.5) {
      camera.radius = baseRadius + 1.1;
      camera.target.x = 0.1;
    }
    camera.upperRadiusLimit = Math.max(camera.upperRadiusLimit ?? 13, camera.radius + 1.5);
    this.sceneManager.setDefaultRadius(camera.radius);
  }

  handleLevelResult(result: LevelResult, fromWorkshop: boolean): void {
    const level = this.levels.getLevel(result.levelId);
    if (!level) return;
    const previous = this.progress.getLevelRecord(level.id);
    const previousScore = previous.bestScore;
    const previousPlays = previous.plays;
    const recorded = this.progress.recordResult(result, level.unlocks);
    result.unlocked = recorded.unlocked;
    result.newBest = result.completed && previousPlays > 0 && result.score > previousScore;
    if (result.completed) {
      this.leaderboard.addResult(level, result);
      this.state.saveSoon();
    }

    const unlockedNames = result.unlocked.map((id) => PART_UNLOCK_LABELS[id] ?? id);
    if (unlockedNames.length) {
      this.toast(`Открыто: ${unlockedNames.join(", ")}`, "success");
    }

    const next = this.levels.nextLevel(level.id);
    const nextUnlocked = next && this.isLevelUnlocked(next) ? next : null;
    const results = new ResultsUI({
      result,
      level,
      unlockedNames,
      newBest: result.newBest,
      nextLevel: nextUnlocked,
      fromWorkshop,
      onRetry: () =>
        this.startLevel(level.id, {
          configOverride: this.currentConfig ?? this.getActiveClaw(),
          fromWorkshop,
        }),
      onNext: () => {
        if (nextUnlocked) this.startLevel(nextUnlocked.id);
      },
      onLevels: () => this.showLevels(),
      onMenu: () => this.showMainMenu(),
      onWorkshop: () => this.showWorkshop(),
    });
    this.uiRoot.appendChild(results.element);
  }

  private handleTutorialFinished(): void {
    const tutorial = this.session?.tutorial;
    if (!tutorial) return;
    if (!tutorial.skipped) {
      this.progress.markTutorialDone();
      this.toast("Обучение пройдено. Уроки доступны для повтора.", "success");
    }
    const overlay = buildTutorialCompleteOverlay(
      () => this.showLevels(),
      () => this.showMainMenu(),
      () => this.showWorkshop(),
      tutorial.skipped,
    );
    this.uiRoot.appendChild(overlay);
  }

  // -------------------------------------------------------------- Utilities

  toast(message: string, kind: "success" | "error" | "warn" | "info" = "info"): void {
    const node = el("div", `toast ${kind === "info" ? "" : kind}`, message);
    this.toastLayer.appendChild(node);
    this.toastCount++;
    while (this.toastLayer.children.length > 3) {
      this.toastLayer.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      node.classList.add("out");
      window.setTimeout(() => node.remove(), 260);
    }, 2500);
  }

  confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
      const overlay = el("div", "overlay");
      overlay.style.zIndex = String(30 + this.modalCount++);
      const modal = el("div", "modal");
      modal.append(
        el("div", "modal-title", options.title),
        el("div", "modal-sub", options.message),
      );
      const actions = el("div", "modal-actions");
      const finish = (value: boolean) => {
        overlay.remove();
        this.modalCount = Math.max(0, this.modalCount - 1);
        resolve(value);
      };
      actions.append(
        button(options.confirmLabel ?? "Подтвердить", options.danger ? "btn pink" : "btn primary", () => finish(true)),
        button(options.cancelLabel ?? "Отмена", "btn ghost", () => finish(false)),
      );
      modal.append(actions);
      overlay.append(modal);
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) finish(false);
      });
      this.uiRoot.appendChild(overlay);
    });
  }

  updateSettings(settings: GameSettings): void {
    this.state.data.settings = {
      ...settings,
      keybinds: { ...settings.keybinds },
    };
    this.sceneManager.setSettings(this.state.data.settings);
    this.session?.input.setKeybinds(this.state.data.settings.keybinds);
    this.session?.input.desktop.setKeybinds(this.state.data.settings.keybinds);
    this.state.saveSoon();
  }
}

