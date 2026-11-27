import type { GameSession } from "../core/GameSession";
import type { GameApi } from "./GameApi";
import { ControlsUI } from "./ControlsUI";
import { el, button, iconButton } from "./UiKit";
import { formatClock } from "../core/Utils";
import { formatKeyCode } from "../core/Settings";

export class GameHUD {
  readonly element: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly chipErrors: HTMLElement;
  private readonly chipDrops: HTMLElement;
  private readonly chipGrip: HTMLElement;
  private readonly objectiveTitle: HTMLElement;
  private readonly objectiveLine: HTMLElement;
  private readonly progressBar: HTMLElement;
  private readonly progressText: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly tutorialPanel: HTMLElement;
  private readonly tutorialStep: HTMLElement;
  private readonly tutorialTitle: HTMLElement;
  private readonly tutorialDesc: HTMLElement;
  private readonly tutorialBars: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly helpOverlay: HTMLElement;
  private readonly controls: ControlsUI;
  private lastHint = "";
  private helpPausedGame = false;
  private readonly removeObserver: () => void;

  constructor(
    private readonly game: GameApi,
    private readonly session: GameSession,
  ) {
    this.element = el("div", "game-hud");
    if (session.tutorial) this.element.classList.add("has-tutorial");

    // Objective panel
    const objective = el("div", "hud-objective");
    if (session.tutorial) objective.classList.add("tutorial-objective");
    objective.append(el("div", "eyebrow", session.tutorial ? "Обучение" : "Текущая задача"));
    this.objectiveTitle = el("h3", "", session.level.title);
    this.objectiveLine = el("div", "objective-line", session.level.missionType);
    const progressLabel = el("div", "hud-progress-label");
    this.progressText = el("span", "", "0 / 0");
    progressLabel.append(el("span", "", "Прогресс"), this.progressText);
    this.progressBar = el("div", "progress");
    const fill = el("i");
    this.progressBar.append(fill);
    objective.append(this.objectiveTitle, this.objectiveLine, progressLabel, this.progressBar);
    if (session.tutorial) {
      const skipMobile = button("Пропустить обучение", "tutorial-skip-mobile", () => {
        session.tutorial?.skip();
      });
      objective.append(skipMobile);
    }

    // Center
    const center = el("div", "hud-center");
    this.timer = el("div", `hud-timer ${session.tutorial ? "tutorial" : ""}`, "0:00");
    const stats = el("div", "hud-stats");
    this.chipErrors = el("span", "hud-chip", "Ошибки: 0");
    this.chipDrops = el("span", "hud-chip", "Падения: 0");
    this.chipGrip = el("span", "hud-chip", "Захват: 0%");
    stats.append(this.chipErrors, this.chipDrops, this.chipGrip);
    center.append(this.timer, stats);

    const top = el("div", "hud-top");
    top.append(objective, center);

    const right = el("div", "hud-right");
    const pauseBtn = iconButton("II", "Пауза (Esc)", () => session.togglePause());
    const cameraBtn = iconButton("⟳", "Сбросить камеру (C)", () => game.sceneManager.resetCamera());
    const helpBtn = iconButton("?", "Управление", () => this.openHelp());
    right.append(pauseBtn, cameraBtn, helpBtn);
    top.append(right);

    // Hint + tutorial
    this.hint = el("div", "hud-hint", session.currentHint);
    this.tutorialPanel = el("div", "tutorial-panel");
    this.tutorialPanel.style.display = session.tutorial ? "flex" : "none";
    this.tutorialStep = el("div", "tutorial-step", "1");
    const tutorialBody = el("div", "tutorial-body");
    const tutorialKicker = el("div", "tb-kicker", "Интерактивное обучение");
    this.tutorialTitle = el("div", "tb-title", "");
    this.tutorialDesc = el("div", "tb-desc", "");
    this.tutorialBars = el("div", "tb-progress");
    tutorialBody.append(tutorialKicker, this.tutorialTitle, this.tutorialDesc, this.tutorialBars);
    const tutorialActions = el("div", "tutorial-actions");
    const repeat = button("Повторить", "btn tiny ghost", () => session.repeatTutorialHint());
    const skip = button("Пропустить", "btn tiny ghost", () => {
      if (session.tutorial) session.tutorial.skip();
    });
    tutorialActions.append(repeat, skip);
    this.tutorialPanel.append(this.tutorialStep, tutorialBody, tutorialActions);

    // Controls
    this.controls = new ControlsUI(session, game.settings);

    // Pause overlay
    this.pauseOverlay = this.buildPauseOverlay();
    this.helpOverlay = this.buildHelpOverlay();
    this.helpOverlay.classList.add("hidden");

    this.element.append(top, this.hint, this.tutorialPanel, this.controls.desktop, this.controls.mobile, this.pauseOverlay, this.helpOverlay);

    const scene = game.sceneManager.scene;
    const observer = scene.onAfterRenderObservable.add(() => this.update());
    this.removeObserver = () => scene.onAfterRenderObservable.remove(observer);
    this.update();
  }

  private buildPauseOverlay(): HTMLElement {
    const overlay = el("div", "overlay hidden");
    const modal = el("div", "modal");
    modal.append(
      el("div", "modal-title", "Пауза"),
      el("div", "modal-sub", `${this.session.level.title} · ${this.session.level.missionType}`),
    );
    const actions = el("div", "modal-actions");
    actions.append(
      button("Продолжить", "btn primary", () => this.session.resume()),
      button("Заново", "btn", () => this.session.restart()),
      button("Управление", "btn ghost", () => this.openHelp()),
      button("В мастерскую", "btn ghost", () => this.session.exit("workshop")),
      button("В меню", "btn ghost", () => this.session.exit("menu")),
    );
    modal.append(actions);
    overlay.append(modal);
    return overlay;
  }

  private buildHelpOverlay(): HTMLElement {
    const overlay = el("div", "overlay hidden");
    const modal = el("div", "modal wide");
    modal.append(
      el("div", "modal-title", "Управление"),
      el("div", "modal-sub", "Каждый сустав управляется отдельно. Настройте клавиши в меню «Настройки»."),
    );
    const content = el("div", "help-grid");
    const keysBlock = el("div", "help-block");
    keysBlock.append(el("h4", "", "Клавиатура"));
    const bindings = this.game.settings.keybinds;
    for (let i = 0; i < this.session.channels.length && i < 8; i++) {
      const channel = this.session.channels[i];
      const p = el("p");
      p.append(
        document.createTextNode(`${channel.label}: `),
        el("kbd", "", formatKeyCode(bindings[`ctl${i}.neg`] ?? "")),
        document.createTextNode(" / "),
        el("kbd", "", formatKeyCode(bindings[`ctl${i}.pos`] ?? "")),
      );
      keysBlock.append(p);
    }
    const gripP = el("p");
    gripP.append(
      document.createTextNode("Захват: удерживайте "),
      el("kbd", "", formatKeyCode(bindings.grip ?? "Space")),
    );
    keysBlock.append(gripP);
    const cameraP = el("p");
    cameraP.append(
      document.createTextNode("Камера: "),
      el("kbd", "", formatKeyCode(bindings.cameraReset ?? "KeyC")),
      document.createTextNode(", колесо — масштаб. Пауза: "),
      el("kbd", "", formatKeyCode(bindings.pause ?? "Escape")),
    );
    keysBlock.append(cameraP);

    const tipsBlock = el("div", "help-block");
    tipsBlock.append(el("h4", "", "Как играть"));
    tipsBlock.append(
      el("p", "", "1. Опустите захват над призом, удерживая клавишу плеча или джойстик."),
      el("p", "", "2. Зажмите губки и поднимите предмет. Если сила захвата меньше веса, груз выскользнет."),
      el("p", "", "3. Поверните основание к нужному лотку и плавно отпустите захват."),
      el("p", "", "4. Красные предметы — в левый лоток, синие — в правый. Точность сброса влияет на оценку."),
      el("p", "", "На телефоне: горизонталь джойстика — основание, вертикаль — выбранный сустав; ползунок — точная настройка."),
    );

    content.append(keysBlock, tipsBlock);
    const actions = el("div", "modal-actions");
    actions.append(button("Понятно", "btn primary", () => this.closeHelp()));
    modal.append(content, actions);
    overlay.append(modal);
    return overlay;
  }

  private openHelp(): void {
    const wasPaused = this.session.paused;
    this.helpPausedGame = !wasPaused;
    if (!wasPaused && !this.session.finished) this.session.pause();
    this.pauseOverlay.classList.add("hidden");
    this.helpOverlay.classList.remove("hidden");
  }

  private closeHelp(): void {
    this.helpOverlay.classList.add("hidden");
    if (this.helpPausedGame && !this.session.finished) {
      this.session.resume();
      this.helpPausedGame = false;
    } else if (this.session.paused) {
      this.pauseOverlay.classList.remove("hidden");
    }
  }

  private update(): void {
    if (!this.element.isConnected) return;
    const snapshot = this.session.missionSnapshot;
    const tutorial = this.session.tutorial;

    this.timer.textContent = tutorial
      ? `Урок ${tutorial.currentNumber}/${tutorial.total}`
      : formatClock(snapshot?.timeLeft ?? 0);
    this.timer.classList.toggle(
      "warning",
      !tutorial && (snapshot?.timeLeft ?? 0) <= 15 && !this.session.finished,
    );

    const errors = snapshot?.errors ?? 0;
    const drops = snapshot?.drops ?? 0;
    this.chipErrors.innerHTML = `Ошибки: <b class="${errors > 0 ? "bad" : ""}">${errors}</b>`;
    this.chipDrops.innerHTML = `Падения: <b class="${drops > 0 ? "bad" : ""}">${drops}</b>`;
    this.chipGrip.innerHTML = `Захват: <b>${Math.round(this.session.gripClosure * 100)}%</b>`;

    let targetText = "";
    let delivered = 0;
    let total = 0;
    if (tutorial) {
      this.objectiveTitle.textContent = tutorial.current.title;
      const isCompact = window.matchMedia("(max-width: 900px)").matches;
      this.objectiveLine.textContent = isCompact
        ? tutorial.current.hint
        : tutorial.current.description;
      delivered = Math.min(tutorial.index + 1, tutorial.total);
      total = tutorial.total;
    } else if (snapshot) {
      delivered = snapshot.delivered;
      total = snapshot.total;
      const pending = snapshot.objectives.find((objective) => !objective.done);
      if (pending) {
        targetText = `Цель: «${pending.toy.label}» → ${pending.zone.label.toLowerCase()}`;
        this.objectiveTitle.textContent = snapshot.level.title;
        this.objectiveLine.textContent = targetText;
      } else {
        this.objectiveTitle.textContent = snapshot.level.title;
        this.objectiveLine.textContent = "Все предметы доставлены. Задание выполнено!";
      }
    }
    this.progressText.textContent = tutorial ? `Урок ${delivered} из ${total}` : `${delivered} / ${total}`;
    const fill = this.progressBar.firstElementChild as HTMLElement | null;
    if (fill) fill.style.width = `${total ? (delivered / total) * 100 : 0}%`;

    const hintText = this.session.currentHint;
    if (hintText !== this.lastHint) {
      this.hint.textContent = hintText;
      this.hint.classList.remove("flash");
      void this.hint.offsetWidth;
      this.hint.classList.add("flash");
      this.lastHint = hintText;
    }
    this.hint.style.display = hintText ? "" : "none";
    this.hint.style.opacity = this.session.finished ? "0" : "1";

    if (tutorial) {
      this.tutorialStep.textContent = String(tutorial.currentNumber);
      this.tutorialTitle.textContent = tutorial.current.title;
      this.tutorialDesc.textContent = tutorial.current.description;
      while (this.tutorialBars.firstChild) this.tutorialBars.removeChild(this.tutorialBars.firstChild);
      for (let i = 0; i < tutorial.total; i++) {
        const bar = el("i", i < tutorial.index ? "done" : i === tutorial.index ? "now" : "");
        this.tutorialBars.append(bar);
      }
    }

    this.pauseOverlay.classList.toggle("hidden", !this.session.paused || !this.helpOverlay.classList.contains("hidden"));
    this.controls.refresh();
  }

  dispose(): void {
    this.removeObserver();
    this.element.remove();
  }
}
