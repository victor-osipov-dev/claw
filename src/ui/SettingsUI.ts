import type { GameApi } from "./GameApi";
import { el, button, iconButton } from "./UiKit";
import {
  ACTION_LABELS,
  DEFAULT_KEYBINDS,
  findKeybindConflict,
  formatKeyCode,
  type GameSettings,
} from "../core/Settings";
import { getClawStats } from "../claw/ClawBuilder";
import { jointAxisLabel, type ClawConfig } from "../claw/ClawConfig";
import { PhysicsManager } from "../physics/PhysicsManager";

interface KeybindingDescriptor {
  action: string;
  label: string;
}

export class SettingsUI {
  readonly element: HTMLElement;
  private readonly keybindList: HTMLElement;
  private listeningAction: string | null = null;
  private readonly keydownHandler: (event: KeyboardEvent) => void;

  constructor(private readonly game: GameApi) {
    this.element = el("div", "screen page-screen");
    const header = el("div", "page-header");
    const back = iconButton("←", "Назад", () => game.showMainMenu());
    const title = el("div", "grow");
    const h1 = el("h1", "page-title", "Настройки");
    h1.append(el("small", "", "Профиль, управление, графика и данные"));
    title.append(h1);
    header.append(back, title);

    const body = el("div", "page-body");
    const grid = el("div", "settings-grid");

    // Profile
    const profile = el("div", "settings-card glass");
    profile.append(el("h3", "", "Профиль"));
    const nameRow = el("div", "prop-row");
    nameRow.append(el("label", "", "Имя игрока"));
    const nameInput = el("input");
    nameInput.type = "text";
    nameInput.maxLength = 24;
    nameInput.value = game.progress.playerName;
    nameInput.addEventListener("change", () => {
      game.progress.setPlayerName(nameInput.value);
      game.toast("Имя сохранено", "success");
    });
    nameRow.append(nameInput);
    profile.append(nameRow);
    const activeClaw = game.getActiveClaw();
    const stats = getClawStats(activeClaw);
    const clawRow = el("div", "settings-row");
    clawRow.append(el("span", "sr-label", "Активная клешня"), el("span", "sr-value", activeClaw.name));
    profile.append(
      clawRow,
      this.statusRow("Вылет", `${stats.reach.toFixed(2)} м`),
      this.statusRow("Сила захвата", `${stats.gripStrength.toFixed(0)} Н`),
      this.statusRow("Деталей разблокировано", String(game.progress.unlockedParts.size)),
    );
    profile.append(
      el(
        "div",
        "small dim",
        "Прогресс сохраняется автоматически в IndexedDB этого браузера. Экспорт отдельной клешни доступен в мастерской.",
      ),
    );

    // Keybinds
    const keysCard = el("div", "settings-card glass");
    keysCard.append(el("h3", "", "Назначение клавиш"));
    keysCard.append(el("div", "small dim", "Нажмите на клавишу и введите новую. Esc — отмена."));
    this.keybindList = el("div", "keybind-list");
    this.keybindList.style.marginTop = "10px";
    keysCard.append(this.keybindList);
    const keyActions = el("div", "settings-actions");
    keyActions.append(
      button("Сбросить клавиши", "btn small ghost", () => {
        this.commit({ keybinds: { ...DEFAULT_KEYBINDS } });
        this.renderKeybinds();
        game.toast("Клавиши сброшены", "info");
      }),
    );
    keysCard.append(keyActions);

    // Graphics
    const graphics = el("div", "settings-card glass");
    graphics.append(el("h3", "", "Графика и камера"));
    const qualityRow = el("div", "settings-row");
    qualityRow.append(el("span", "sr-label", "Качество"));
    const qualitySelect = el("select");
    qualitySelect.style.maxWidth = "150px";
    for (const [value, label] of [
      ["auto", "Авто"],
      ["high", "Высокое"],
      ["low", "Производительность"],
    ] as const) {
      const option = el("option", "", label);
      option.value = value;
      qualitySelect.append(option);
    }
    qualitySelect.value = game.settings.quality;
    qualitySelect.addEventListener("change", () => {
      this.commit({ quality: qualitySelect.value as GameSettings["quality"] });
      game.toast("Качество применено", "success");
    });
    qualityRow.append(qualitySelect);
    graphics.append(qualityRow);

    const adaptiveRow = el("div", "settings-row");
    adaptiveRow.append(el("span", "sr-label", "Адаптивное разрешение"));
    const adaptiveBtn = button(game.settings.adaptiveResolution ? "Вкл" : "Выкл", "btn tiny", () => {
      this.commit({ adaptiveResolution: !game.settings.adaptiveResolution });
      adaptiveBtn.textContent = game.settings.adaptiveResolution ? "Вкл" : "Выкл";
    });
    adaptiveRow.append(adaptiveBtn);
    graphics.append(adaptiveRow);

    const hintsRow = el("div", "settings-row");
    hintsRow.append(el("span", "sr-label", "Подсказки в игре"));
    const hintsBtn = button(game.settings.showHints ? "Вкл" : "Выкл", "btn tiny", () => {
      this.commit({ showHints: !game.settings.showHints });
      hintsBtn.textContent = game.settings.showHints ? "Вкл" : "Выкл";
    });
    hintsRow.append(hintsBtn);
    graphics.append(hintsRow);

    const cameraRow = el("div", "prop-row");
    const cameraLabel = el("label");
    const cameraValue = el("b", "", game.settings.cameraSensitivity.toFixed(2));
    cameraLabel.append(el("span", "", "Чувствительность камеры"), cameraValue);
    const cameraRange = el("input");
    cameraRange.type = "range";
    cameraRange.min = "0.4";
    cameraRange.max = "2";
    cameraRange.step = "0.05";
    cameraRange.value = String(game.settings.cameraSensitivity);
    cameraRange.addEventListener("input", () => {
      cameraValue.textContent = Number(cameraRange.value).toFixed(2);
      this.commit({ cameraSensitivity: Number(cameraRange.value) });
    });
    cameraRow.append(cameraLabel, cameraRange);
    graphics.append(cameraRow);

    const webgpu = PhysicsManager.isWebGPUAvailable();
    graphics.append(
      this.statusRowHtml(
        "WebGPU",
        `<span class="status-dot ${webgpu ? "ok" : "bad"}"></span>${webgpu ? "доступен" : "недоступен"} · используется WebGL 2 (резерв)`,
      ),
      this.statusRow("Ориентир FPS", "60 · 30–60 на мобильных"),
    );

    // Data / danger
    const data = el("div", "settings-card glass danger-zone");
    data.append(el("h3", "", "Данные и прогресс"));
    data.append(
      el(
        "div",
        "small dim",
        "Сброс прогресса удалит оценки, открытые детали и рекорды. Сохранённые конструкции можно оставить.",
      ),
    );
    const dataActions = el("div", "settings-actions");
    dataActions.append(
      button("Сбросить обучение", "btn small ghost", () => {
        void game
          .confirm({
            title: "Сбросить обучение?",
            message: "Обучение можно будет пройти заново. Прогресс заданий не изменится.",
            confirmLabel: "Сбросить",
          })
          .then((ok) => {
            if (!ok) return;
            game.progress.resetTutorial();
            game.toast("Обучение сброшено", "info");
            game.showSettings();
          });
      }),
      button("Сбросить прогресс", "btn small", () => {
        void game
          .confirm({
            title: "Сбросить весь прогресс?",
            message: "Оценки, рекорды и открытые детали будут удалены. Сохранённые клешни останутся.",
            confirmLabel: "Сбросить прогресс",
            danger: true,
          })
          .then((ok) => {
            if (!ok) return;
            game.progress.resetProgress(true);
            game.toast("Прогресс сброшен", "warn");
            game.showSettings();
          });
      }),
      button("Удалить сохранения клешней", "btn small ghost", () => {
        void game
          .confirm({
            title: "Удалить все конструкции?",
            message: "Будут удалены все сохранённые варианты клешни, кроме стандартной. Прогресс заданий сохранится.",
            confirmLabel: "Удалить",
            danger: true,
          })
          .then((ok) => {
            if (!ok) return;
            game.progress.resetClaws();
            game.toast("Конструкции сброшены", "warn");
            game.showSettings();
          });
      }),
    );
    data.append(dataActions);

    grid.append(profile, keysCard, graphics, data);
    body.append(grid);
    this.element.append(header, body);

    this.keydownHandler = (event: KeyboardEvent) => {
      if (!this.listeningAction) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        this.listeningAction = null;
        this.renderKeybinds();
        return;
      }
      const action = this.listeningAction;
      this.listeningAction = null;
      const keybinds = { ...game.settings.keybinds };
      const conflict = findKeybindConflict(keybinds, action, event.code);
      const previous = keybinds[action];
      keybinds[action] = event.code;
      if (conflict && previous) keybinds[conflict] = previous;
      this.commit({ keybinds });
      this.renderKeybinds();
      game.toast(
        conflict
          ? "Клавиши поменялись местами, чтобы не было конфликта"
          : `Клавиша назначена: ${formatKeyCode(event.code)}`,
        conflict ? "warn" : "success",
      );
    };
    window.addEventListener("keydown", this.keydownHandler, true);
    this.renderKeybinds();
  }

  private statusRow(label: string, value: string): HTMLElement {
    const row = el("div", "settings-row");
    row.append(el("span", "sr-label", label), el("span", "sr-value", value));
    return row;
  }

  private statusRowHtml(label: string, html: string): HTMLElement {
    const row = el("div", "settings-row");
    row.append(el("span", "sr-label", label));
    const value = el("span", "sr-value");
    value.innerHTML = html;
    row.append(value);
    return row;
  }

  private descriptors(): KeybindingDescriptor[] {
    const result: KeybindingDescriptor[] = [];
    const claw = this.game.getActiveClaw();
    let index = 0;
    for (const part of claw.parts) {
      // Matches Claw runtime registration order: telescope extension first.
      if (part.type === "telescopic" && index < 8) {
        result.push({ action: `ctl${index}.neg`, label: `${part.label} · втянуть` });
        result.push({ action: `ctl${index}.pos`, label: `${part.label} · выдвинуть` });
        index++;
      }
      if (part.axis !== "fixed" && index < 8) {
        result.push({
          action: `ctl${index}.neg`,
          label: `${part.label} · ${jointAxisLabel(part.axis)} −`,
        });
        result.push({
          action: `ctl${index}.pos`,
          label: `${part.label} · ${jointAxisLabel(part.axis)} +`,
        });
        index++;
      }
    }
    result.push(
      { action: "grip", label: ACTION_LABELS.grip },
      { action: "pause", label: ACTION_LABELS.pause },
      { action: "cameraReset", label: ACTION_LABELS.cameraReset },
    );
    return result;
  }

  private renderKeybinds(): void {
    this.keybindList.innerHTML = "";
    for (const descriptor of this.descriptors()) {
      const row = el("div", `keybind-item ${this.listeningAction === descriptor.action ? "listening" : ""}`);
      const name = el("span", "", descriptor.label);
      name.style.overflow = "hidden";
      name.style.textOverflow = "ellipsis";
      name.style.whiteSpace = "nowrap";
      const key = button(
        this.listeningAction === descriptor.action
          ? "…"
          : formatKeyCode(this.game.settings.keybinds[descriptor.action] ?? ""),
        `keybind-key ${this.listeningAction === descriptor.action ? "waiting" : ""}`,
        () => {
          this.listeningAction = descriptor.action;
          this.renderKeybinds();
        },
      );
      row.append(name, key);
      this.keybindList.append(row);
    }
  }

  private commit(patch: Partial<GameSettings>): void {
    const next: GameSettings = {
      ...this.game.settings,
      ...patch,
      keybinds: patch.keybinds ?? { ...this.game.settings.keybinds },
    };
    this.game.updateSettings(next);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.keydownHandler, true);
  }
}
