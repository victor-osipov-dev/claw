import type { GameApi } from "./GameApi";
import { WorkshopPreview } from "./WorkshopPreview";
import {
  el,
  button,
  iconButton,
  clearNode,
  makeRange,
  formatChannelValue,
  keyForAction,
} from "./UiKit";
import {
  CATALOG,
  type ClawConfig,
  type ClawPartConfig,
  type CatalogEntry,
  cloneClawConfig,
  createDefaultClaw,
  jointAxisLabel,
  partCurrentLength,
  partTypeLabel,
} from "../claw/ClawConfig";
import {
  addPartToClaw,
  getClawStats,
  getLockedParts,
  movePartInClaw,
  removePartFromClaw,
  updatePartInClaw,
  validateClaw,
  type ClawValidation,
} from "../claw/ClawBuilder";
import { ClawSerializer } from "../claw/ClawSerializer";
import { deg, downloadText, rad, formatDate } from "../core/Utils";

const SECTIONS: Array<{ key: CatalogEntry["section"]; label: string }> = [
  { key: "links", label: "Соединительные элементы" },
  { key: "joints", label: "Суставы" },
  { key: "grippers", label: "Захваты" },
];

export class WorkshopUI {
  readonly element: HTMLElement;
  private readonly preview: WorkshopPreview;
  private draft: ClawConfig;
  private selectedPartId: string | null;
  private readonly catalogBody: HTMLElement;
  private readonly propsBody: HTMLElement;
  private readonly validationBox: HTMLElement;
  private readonly statsBox: HTMLElement;
  private readonly titleNode: HTMLElement;
  private readonly metaNode: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly headerActions: HTMLElement;
  private modal: HTMLElement | null = null;
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(private readonly game: GameApi) {
    this.draft = cloneClawConfig(game.getActiveClaw(), false);
    this.selectedPartId = this.draft.parts[0]?.id ?? null;
    this.preview = new WorkshopPreview(game.sceneManager, game.assets);
    this.preview.onSelectPart = (partId) => {
      this.selectedPartId = partId;
      this.renderProperties();
    };

    this.element = el("div", "screen workshop-screen");

    this.titleNode = el("div", "workshop-title", this.draft.name);
    this.metaNode = el("small", "", "Мастерская · предпросмотр без физики");
    this.titleNode.append(this.metaNode);

    const header = el("div", "workshop-header");
    const back = iconButton("←", "Назад в меню", () => {
      this.game.showMainMenu();
    });
    const titleWrap = el("div", "grow");
    titleWrap.append(this.titleNode);
    this.headerActions = el("div", "row");
    const mobileCatalog = button("＋", "btn small mobile-catalog-btn", () => this.openCatalogModal());
    mobileCatalog.title = "Добавить деталь";
    const moreBtn = iconButton("⋯", "Ещё", () => this.openMoreModal());
    moreBtn.classList.add("workshop-more-btn");
    const newBtn = iconButton("＋", "Новая конструкция", () => this.newClaw());
    newBtn.classList.add("workshop-new-btn");
    const savedBtn = button("⌂ Мои клешни", "btn small workshop-saved-btn", () => this.openSavedModal());
    const testBtn = button("▶ Тест", "btn small primary", () => this.testClaw());
    this.headerActions.append(mobileCatalog, moreBtn, newBtn, savedBtn, testBtn);
    header.append(back, titleWrap, this.headerActions);

    const body = el("div", "workshop-body");

    const catalogPanel = el("aside", "workshop-panel workshop-catalog-panel");
    const catalogHead = el("div", "panel-head");
    catalogHead.append(el("span", "", "Каталог деталей"), el("span", "tag", "MVP"));
    this.catalogBody = el("div", "panel-scroll");
    catalogPanel.append(catalogHead, this.catalogBody);

    const viewport = el("div", "workshop-viewport");
    const viewportActions = el("div", "viewport-actions");
    viewportActions.append(
      iconButton("⟳", "Сбросить камеру", () => this.preview.resetCamera()),
    );
    viewport.append(
      viewportActions,
      el("div", "viewport-hint", "Кликните деталь в сцене · колесо — масштаб · ЛКМ — обзор"),
    );

    const propsPanel = el("aside", "workshop-panel workshop-props-panel");
    const propsHead = el("div", "panel-head");
    propsHead.append(el("span", "", "Конструкция"), el("span", "tag", "сборка"));
    this.propsBody = el("div", "panel-scroll");
    propsPanel.append(propsHead, this.propsBody);

    body.append(catalogPanel, viewport, propsPanel);

    const footer = el("div", "workshop-footer");
    this.nameInput = el("input", "save-name");
    this.nameInput.type = "text";
    this.nameInput.maxLength = 24;
    this.nameInput.value = this.draft.name;
    this.nameInput.setAttribute("placeholder", "Название клешни");
    this.nameInput.addEventListener("input", () => {
      this.draft.name = this.nameInput.value.trim() || "Без названия";
      this.titleNode.firstChild &&
        (this.titleNode.firstChild.textContent = this.draft.name);
    });

    const saveBtn = button("Сохранить", "btn small", () => this.saveClaw());
    const copyBtn = button("Копия", "btn small ghost workshop-secondary-btn", () => this.copyClaw());
    const exportBtn = button("Экспорт", "btn small ghost workshop-secondary-btn", () => this.exportClaw());
    const importBtn = button("Импорт", "btn small ghost workshop-secondary-btn", () => this.openImportModal());
    const testBtn2 = button("Проверить в автомате", "btn small primary", () => this.testClaw());
    footer.append(this.nameInput, saveBtn, copyBtn, exportBtn, importBtn, testBtn2);

    this.element.append(header, body, footer);

    this.statsBox = el("div");
    this.validationBox = el("div", "validation-box");
    this.preview.setConfig(this.draft, this.selectedPartId);
    this.rebuildAll();

    this.element.addEventListener("pointerdown", (event) => {
      // Prevent UI clicks from being interpreted as 3D picks by the scene.
      event.stopPropagation();
    });
  }

  private get validation(): ClawValidation {
    const validation = validateClaw(this.draft);
    const locked = getLockedParts(this.draft, this.game.progress.unlockedParts);
    if (locked.length) {
      validation.errors.push(`Заблокированные детали: ${locked.join(", ")}.`);
      validation.valid = false;
    }
    return validation;
  }

  private rebuildAll(): void {
    if (this.disposed) return;
    this.preview.setConfig(this.draft, this.selectedPartId);
    this.renderCatalog();
    this.renderProperties();
    this.updateHeader();
  }

  private updateHeader(): void {
    if (this.titleNode.firstChild) this.titleNode.firstChild.textContent = this.draft.name;
    const stats = getClawStats(this.draft);
    this.metaNode.textContent = `${this.draft.parts.length} деталей · ${stats.joints} суставов · ${stats.reach.toFixed(2)} м · ${stats.gripStrength.toFixed(0)} Н`;
    this.nameInput.value = this.draft.name;
  }

  private scheduleRebuild(): void {
    if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
    this.rebuildTimer = setTimeout(() => {
      this.rebuildTimer = null;
      this.rebuildAll();
    }, 90);
  }

  private renderCatalog(): void {
    clearNode(this.catalogBody);
    for (const section of SECTIONS) {
      const entries = CATALOG.filter((entry) => entry.section === section.key);
      if (!entries.length) continue;
      const sectionNode = el("div", "catalog-section");
      sectionNode.append(el("div", "catalog-label", section.label));
      for (const entry of entries) sectionNode.append(this.catalogItem(entry));
      this.catalogBody.append(sectionNode);
    }
    const hint = el("div", "small dim");
    hint.style.padding = "4px 2px";
    hint.textContent = "Добавляйте детали в конец цепи. Захват всегда замыкает конструкцию.";
    this.catalogBody.append(hint);
  }

  private catalogItem(entry: CatalogEntry): HTMLElement {
    const unlocked = this.game.unlocks.isPartUnlocked(entry.unlockId);
    const item = button("", `catalog-item ${unlocked ? "" : "locked"}`);
    item.type = "button";
    item.innerHTML = "";
    const icon = el("div", "catalog-icon", entry.icon);
    const info = el("div");
    info.style.minWidth = "0";
    info.append(el("div", "ci-name", entry.name), el("div", "ci-sub", entry.description));
    item.append(icon, info);
    if (!unlocked) {
      item.append(el("span", "lock-icon", "🔒"));
      item.title = entry.unlockId
        ? this.game.unlocks.getUnlockHint(entry.unlockId, this.game.levels.levels)
        : "Недоступно";
      item.addEventListener("click", () => {
        this.game.toast(item.title || "Деталь ещё не разблокирована", "warn");
      });
    } else {
      item.addEventListener("click", () => this.addCatalogEntry(entry));
    }
    return item;
  }

  private addCatalogEntry(entry: CatalogEntry): void {
    const oldIds = new Set(this.draft.parts.map((part) => part.id));
    const result = addPartToClaw(this.draft, entry.key, this.game.progress.unlockedParts);
    if (!result.ok) {
      this.game.toast(result.message ?? "Не удалось добавить деталь", "warn");
      return;
    }
    this.draft = result.config;
    const newPart =
      this.draft.parts.find((part) => !oldIds.has(part.id)) ??
      this.draft.parts[this.draft.parts.length - 1];
    this.selectedPartId = newPart?.id ?? this.selectedPartId;
    this.game.toast(`Добавлено: ${entry.name}`, "success");
    this.rebuildAll();
    this.closeModal();
  }

  private renderProperties(): void {
    clearNode(this.propsBody);

    this.statsBox.className = "stats-grid";
    this.statsBox.style.marginBottom = "10px";
    clearNode(this.statsBox);
    const stats = getClawStats(this.draft);
    const stat = (label: string, value: string): HTMLElement => {
      const cell = el("div");
      cell.append(el("span", "", label), el("b", "", value));
      return cell;
    };
    this.statsBox.append(
      stat("Вылет", `${stats.reach.toFixed(2)} м`),
      stat("Масса", `${stats.mass.toFixed(1)} кг`),
      stat("Суставы", String(stats.joints)),
      stat("Захват", `${stats.gripStrength.toFixed(0)} Н`),
    );
    this.propsBody.append(this.statsBox);

    const validation = this.validation;
    this.validationBox.className = `validation-box show ${validation.valid ? (validation.warnings.length ? "error" : "ok") : "error"}`;
    clearNode(this.validationBox);
    if (!validation.valid) {
      this.validationBox.append(el("b", "", "Проверьте конструкцию: "), document.createTextNode(validation.errors.join(" ")));
    } else if (validation.warnings.length) {
      this.validationBox.append(el("b", "", "Замечания: "), document.createTextNode(validation.warnings.join(" ")));
    } else {
      this.validationBox.textContent = "Конструкция допустима и готова к испытанию.";
    }
    this.propsBody.append(this.validationBox);

    // Chain list
    const chainLabel = el("div", "catalog-label", "Цепь компонентов");
    chainLabel.style.marginTop = "2px";
    this.propsBody.append(chainLabel);
    const list = el("div", "chain-list");
    this.draft.parts.forEach((part, index) => {
      const item = button("", `chain-item ${part.id === this.selectedPartId ? "selected" : ""} ${part.type === "gripper" ? "locked-tint" : ""}`);
      item.append(
        el("span", "ci-idx", String(index + 1)),
        el("span", "", part.label),
        el("span", "ci-type", partTypeLabel(part)),
      );
      item.addEventListener("click", () => {
        this.selectedPartId = part.id;
        this.preview.selectPart(part.id);
        this.renderProperties();
      });
      list.append(item);
    });
    this.propsBody.append(list);

    const selected = this.draft.parts.find((part) => part.id === this.selectedPartId) ?? this.draft.parts[0];
    if (!selected) {
      this.propsBody.append(el("div", "small dim", "В конструкции нет деталей. Добавьте основание."));
      return;
    }
    this.selectedPartId = selected.id;
    this.propsBody.append(this.selectedPartPanel(selected));

    const channelsLabel = el("div", "catalog-label", "Пульт для проверки");
    channelsLabel.style.marginTop = "14px";
    this.propsBody.append(channelsLabel);
    const channels = this.preview.getClaw()?.channels ?? [];
    if (!channels.length) {
      this.propsBody.append(el("div", "small dim", "Управляемых суставов нет."));
    }
    for (const channel of channels) {
      const row = el("div", "prop-row");
      const label = el("label");
      const value = el("b", "", formatChannelValue(channel));
      const actionIndex = channels.indexOf(channel);
      const valueRow = el("span", "row");
      valueRow.append(value);
      label.append(
        el("span", "", `${channel.shortLabel} ${channel.kind === "telescope" ? "· длина" : ""}`),
        valueRow,
      );
      const key = keyForAction(this.game.settings.keybinds, `ctl${actionIndex}.neg`);
      const key2 = keyForAction(this.game.settings.keybinds, `ctl${actionIndex}.pos`);
      if (actionIndex < 8) {
        label.append(el("span", "tiny dim", `${key}/${key2}`));
      }
      const range = makeRange(channel.min, channel.max, channel.kind === "telescope" ? 0.01 : rad(1), channel.value);
      range.addEventListener("input", () => {
        const valueNow = Number(range.value);
        value.textContent = channel.kind === "telescope" ? `${valueNow.toFixed(2)} м` : `${Math.round(deg(valueNow))}°`;
        this.preview.setChannelValue(channel.id, valueNow);
        const part = this.draft.parts.find((item) => item.id === channel.partId);
        if (part) {
          if (channel.kind === "telescope") part.extension = valueNow;
          else part.angle = valueNow;
          this.draft.updatedAt = Date.now();
        }
      });
      row.append(label, range);
      this.propsBody.append(row);
    }
  }

  private selectedPartPanel(part: ClawPartConfig): HTMLElement {
    const panel = el("div");
    const head = el("div", "row between");
    head.style.margin = "12px 0 8px";
    const nameWrap = el("div");
    nameWrap.append(
      el("div", "eyebrow", partTypeLabel(part)),
      el("div", "small", part.label),
    );
    const actions = el("div", "row");
    const up = iconButton("↑", "Выше в цепи", () => this.movePart(part, -1));
    const down = iconButton("↓", "Ниже в цепи", () => this.movePart(part, 1));
    const del = iconButton("✕", "Удалить деталь и дочерние элементы", () => this.deletePart(part));
    up.disabled = part.type === "turret" || this.draft.parts.indexOf(part) <= 1;
    down.disabled = part.type === "turret" || part.type === "gripper" || this.draft.parts.indexOf(part) >= this.draft.parts.length - 2;
    actions.append(up, down, del);
    head.append(nameWrap, actions);
    panel.append(head);

    if (part.type === "segment") {
      panel.append(
        this.sliderProp(
          "Длина",
          `${part.length.toFixed(2)} м`,
          0.35,
          2.1,
          0.05,
          part.length,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(2)} м`;
            this.updatePart(part.id, { length: value }, false);
          },
          () => this.scheduleRebuild(),
        ),
      );
      panel.append(el("div", "small dim", `Масса: ${part.mass.toFixed(2)} кг`));
    }

    if (part.type === "telescopic") {
      panel.append(
        this.sliderProp(
          "Втянутая длина",
          `${part.minLength.toFixed(2)} м`,
          0.3,
          1.25,
          0.05,
          part.minLength,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(2)} м`;
            this.updatePart(part.id, { minLength: value, length: value }, false);
          },
          () => this.scheduleRebuild(),
        ),
        this.sliderProp(
          "Максимальная длина",
          `${part.maxLength.toFixed(2)} м`,
          0.5,
          1.6,
          0.05,
          part.maxLength,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(2)} м`;
            this.updatePart(part.id, { maxLength: value }, false);
          },
          () => this.scheduleRebuild(),
        ),
        this.sliderProp(
          "Текущее выдвижение",
          `${part.extension.toFixed(2)} м`,
          0,
          Math.max(0.01, part.maxLength - part.minLength),
          0.01,
          part.extension,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(2)} м`;
            this.updatePart(part.id, { extension: value }, false);
            const channel = this.preview.getClaw()?.channels.find((item) => item.partId === part.id && item.kind === "telescope");
            if (channel) this.preview.setChannelValue(channel.id, value);
          },
        ),
        this.sliderProp(
          "Скорость выдвижения",
          `${part.extensionSpeed.toFixed(2)} м/с`,
          0.1,
          1.5,
          0.05,
          part.extensionSpeed,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(2)} м/с`;
            this.updatePart(part.id, { extensionSpeed: value }, false);
          },
          () => this.scheduleRebuild(),
        ),
      );
      panel.append(el("div", "small dim", `Масса: ${part.mass.toFixed(2)} кг · сейчас ${partCurrentLength(part).toFixed(2)} м`));
    }

    if (part.type === "turret" || part.type === "segment" || part.type === "telescopic" || part.type === "joint") {
      if (part.type !== "turret") {
        const axisRow = el("div", "prop-row");
        axisRow.append(el("label", "", "Ось сустава"));
        const seg = el("div", "seg-options");
        const axes: Array<"pitch" | "yaw" | "roll"> = ["pitch", "yaw", "roll"];
        for (const axis of axes) {
          const b = button(jointAxisLabel(axis), axis === part.axis ? "active" : "");
          b.addEventListener("click", () => {
            this.updatePart(part.id, { axis }, true);
          });
          seg.append(b);
        }
        axisRow.append(seg);
        panel.append(axisRow);
      }

      panel.append(
        this.sliderProp(
          "Мин. угол",
          `${Math.round(deg(part.minAngle))}°`,
          -180,
          179,
          1,
          deg(part.minAngle),
          (value, labelNode) => {
            labelNode.textContent = `${Math.round(value)}°`;
            this.updatePart(part.id, { minAngle: rad(value) }, false);
          },
          () => this.scheduleRebuild(),
        ),
        this.sliderProp(
          "Макс. угол",
          `${Math.round(deg(part.maxAngle))}°`,
          -179,
          180,
          1,
          deg(part.maxAngle),
          (value, labelNode) => {
            labelNode.textContent = `${Math.round(value)}°`;
            this.updatePart(part.id, { maxAngle: rad(value) }, false);
          },
          () => this.scheduleRebuild(),
        ),
        this.sliderProp(
          "Скорость",
          `${part.speed.toFixed(2)} рад/с`,
          0.15,
          3.5,
          0.05,
          part.speed,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(2)} рад/с`;
            this.updatePart(part.id, { speed: value }, false);
          },
          () => this.scheduleRebuild(),
        ),
        this.sliderProp(
          "Стартовый угол",
          `${Math.round(deg(part.angle))}°`,
          deg(part.minAngle),
          deg(part.maxAngle),
          1,
          deg(part.angle),
          (value, labelNode) => {
            labelNode.textContent = `${Math.round(value)}°`;
            this.updatePart(part.id, { angle: rad(value) }, false);
            const channel = this.preview.getClaw()?.channels.find((item) => item.partId === part.id && item.kind === "joint");
            if (channel) this.preview.setChannelValue(channel.id, rad(value));
          },
        ),
      );
      panel.append(el("div", "small dim", `Масса: ${part.mass.toFixed(2)} кг`));
    }

    if (part.type === "gripper") {
      const maxStrength = part.variant === "power" ? 60 : part.variant === "precision" ? 42 : 26;
      panel.append(
        this.sliderProp(
          "Сила захвата",
          `${part.gripStrength.toFixed(0)} Н`,
          8,
          maxStrength,
          1,
          part.gripStrength,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(0)} Н`;
            this.updatePart(part.id, { gripStrength: value }, false);
          },
        ),
        this.sliderProp(
          "Раствор губок",
          `${(part.jawWidth * 100).toFixed(0)} см`,
          7,
          22,
          0.5,
          part.jawWidth * 100,
          (value, labelNode) => {
            labelNode.textContent = `${value.toFixed(0)} см`;
            this.updatePart(part.id, { jawWidth: value / 100 }, false);
          },
          () => this.scheduleRebuild(),
        ),
      );
      panel.append(el("div", "small dim", `Максимальный подъём: ${(part.gripStrength / 9.81).toFixed(2)} кг`));
    }

    return panel;
  }

  private sliderProp(
    label: string,
    valueText: string,
    min: number,
    max: number,
    step: number,
    value: number,
    onInput: (value: number, labelNode: HTMLElement) => void,
    onChange?: () => void,
  ): HTMLElement {
    const row = el("div", "prop-row");
    const labelNode = el("label");
    labelNode.append(el("span", "", label), el("b", "", valueText));
    const range = makeRange(min, max, step, value);
    range.addEventListener("input", () => onInput(Number(range.value), labelNode.querySelector("b") as HTMLElement));
    if (onChange) range.addEventListener("change", onChange);
    row.append(labelNode, range);
    return row;
  }

  private updatePart(partId: string, patch: Partial<ClawPartConfig>, rebuild: boolean): void {
    this.draft = updatePartInClaw(this.draft, partId, patch);
    // Refresh stats/validation without destroying the active control.
    const stats = getClawStats(this.draft);
    if (this.statsBox.isConnected) {
      const values = this.statsBox.querySelectorAll("b");
      if (values.length >= 4) {
        values[0].textContent = `${stats.reach.toFixed(2)} м`;
        values[1].textContent = `${stats.mass.toFixed(1)} кг`;
        values[2].textContent = String(stats.joints);
        values[3].textContent = `${stats.gripStrength.toFixed(0)} Н`;
      }
    }
    this.updateHeader();
    if (rebuild) this.scheduleRebuild();
  }

  private movePart(part: ClawPartConfig, direction: -1 | 1): void {
    const result = movePartInClaw(this.draft, part.id, direction);
    if (!result.ok) {
      this.game.toast("Деталь нельзя переместить дальше.", "warn");
      return;
    }
    this.draft = result.config;
    this.rebuildAll();
  }

  private deletePart(part: ClawPartConfig): void {
    void this.game
      .confirm({
        title: "Удалить деталь?",
        message: `Деталь «${part.label}» и все дочерние элементы после неё будут удалены из конструкции.`,
        confirmLabel: "Удалить",
        danger: true,
      })
      .then((confirmed) => {
        if (!confirmed) return;
        const result = removePartFromClaw(this.draft, part.id);
        if (!result.ok) {
          this.game.toast(result.message ?? "Не удалось удалить деталь", "warn");
          return;
        }
        this.draft = result.config;
        this.selectedPartId = this.draft.parts[Math.max(0, this.draft.parts.length - 1)]?.id ?? null;
        this.game.toast(
          result.removed > 1 ? `Удалено деталей: ${result.removed}` : "Деталь удалена",
          "info",
        );
        this.rebuildAll();
      });
  }

  private saveClaw(): void {
    this.draft.name = (this.nameInput.value || this.draft.name).trim().slice(0, 24) || "Без названия";
    this.game.progress.saveClaw(this.draft, true);
    this.game.toast(`Сохранено: ${this.draft.name}`, "success");
    this.updateHeader();
    this.renderProperties();
  }

  private copyClaw(): void {
    const copy = this.game.progress.duplicateClaw(this.draft);
    this.draft = cloneClawConfig(copy, false);
    this.selectedPartId = this.draft.parts[0]?.id ?? null;
    this.game.toast("Создана копия конструкции", "success");
    this.rebuildAll();
  }

  private newClaw(): void {
    void this.game
      .confirm({
        title: "Новая конструкция?",
        message: "Текущие несохранённые изменения будут потеряны. Продолжить?",
        confirmLabel: "Создать",
      })
      .then((confirmed) => {
        if (!confirmed) return;
        this.draft = createDefaultClaw();
        this.draft.name = "Новая клешня";
        this.selectedPartId = this.draft.parts[0]?.id ?? null;
        this.rebuildAll();
      });
  }

  private testClaw(): void {
    const validation = this.validation;
    if (!validation.valid) {
      this.game.toast(validation.errors[0] ?? "Конструкция не готова к испытанию", "error");
      this.validationBox.classList.add("show");
      return;
    }
    this.draft.name = (this.nameInput.value || this.draft.name).trim() || "Без названия";
    this.game.progress.saveClaw(this.draft, true);
    this.game.startLevel("level_1", {
      configOverride: cloneClawConfig(this.draft, false),
      fromWorkshop: true,
    });
  }

  private exportClaw(): void {
    const json = ClawSerializer.serialize(this.draft);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(json)
        .then(() => this.game.toast("JSON скопирован в буфер обмена", "success"))
        .catch(() => {
          downloadText(`${this.draft.name}.json`, json);
          this.game.toast("JSON сохранён в файл", "success");
        });
    } else {
      downloadText(`${this.draft.name}.json`, json);
      this.game.toast("JSON сохранён в файл", "success");
    }
  }

  private openCatalogModal(): void {
    const overlay = this.createModal("Каталог деталей", "Выберите деталь, чтобы добавить её в цепь.");
    const content = el("div");
    content.style.maxHeight = "55vh";
    content.style.overflow = "auto";
    for (const section of SECTIONS) {
      const entries = CATALOG.filter((entry) => entry.section === section.key);
      if (!entries.length) continue;
      const sectionNode = el("div", "catalog-section");
      sectionNode.append(el("div", "catalog-label", section.label));
      for (const entry of entries) sectionNode.append(this.catalogItem(entry));
      content.append(sectionNode);
    }
    overlay.querySelector(".modal")?.append(content);
  }

  private openMoreModal(): void {
    const overlay = this.createModal("Мастерская", "Дополнительные действия с конструкцией.");
    const modal = overlay.querySelector(".modal") as HTMLElement;
    const list = el("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "6px";
    const action = (label: string, handler: () => void): void => {
      list.append(
        button(label, "btn small", () => {
          this.closeModal();
          handler();
        }),
      );
    };
    action("Новая конструкция", () => this.newClaw());
    action("Мои клешни", () => this.openSavedModal());
    action("Создать копию", () => this.copyClaw());
    action("Экспорт JSON", () => this.exportClaw());
    action("Импорт JSON", () => this.openImportModal());
    action("Сбросить камеру", () => this.preview.resetCamera());
    modal.append(list);
  }

  private openSavedModal(): void {
    const overlay = this.createModal("Мои клешни", "Сохранённые варианты конструкции.");
    const modal = overlay.querySelector(".modal") as HTMLElement;
    const list = el("div");
    const claws = [...this.game.progress.claws].sort((a, b) => b.updatedAt - a.updatedAt);
    for (const claw of claws) {
      const row = el("div", "chain-item");
      row.style.marginBottom = "6px";
      row.style.padding = "9px";
      const info = el("div", "grow");
      info.append(el("div", "small", claw.name));
      const stats = getClawStats(claw);
      info.append(
        el(
          "div",
          "tiny dim",
          `${claw.parts.length} деталей · ${stats.gripStrength.toFixed(0)} Н · ${formatDate(claw.updatedAt)}`,
        ),
      );
      const load = button("Загрузить", "btn tiny", () => {
        this.game.progress.setActiveClaw(claw.id);
        this.draft = cloneClawConfig(claw, false);
        this.selectedPartId = this.draft.parts[0]?.id ?? null;
        this.rebuildAll();
        this.closeModal();
        this.game.toast(`Загружено: ${claw.name}`, "success");
      });
      const del = button("✕", "icon-btn", () => {
        void this.game
          .confirm({
            title: "Удалить конструкцию?",
            message: `«${claw.name}» будет удалена из сохранённых.`,
            confirmLabel: "Удалить",
            danger: true,
          })
          .then((confirmed) => {
            if (!confirmed) return;
            this.game.progress.deleteClaw(claw.id);
            this.closeModal();
            this.openSavedModal();
          });
      });
      del.style.width = "28px";
      del.style.height = "28px";
      row.append(info, load, del);
      list.append(row);
    }
    if (!claws.length) list.append(el("div", "small dim", "Нет сохранённых конструкций."));
    const actions = el("div", "modal-actions");
    actions.append(
      button("Новая конструкция", "btn small", () => {
        this.closeModal();
        this.newClaw();
      }),
      button("Импорт JSON", "btn small ghost", () => {
        this.closeModal();
        this.openImportModal();
      }),
    );
    modal.append(list, actions);
  }

  private openImportModal(): void {
    const overlay = this.createModal("Импорт конструкции", "Вставьте JSON, экспортированный из Claw Evolution.");
    const modal = overlay.querySelector(".modal") as HTMLElement;
    const textarea = el("textarea");
    textarea.style.width = "100%";
    textarea.style.height = "160px";
    textarea.style.background = "rgba(8, 14, 26, 0.9)";
    textarea.style.border = "1px solid rgba(126,160,208,0.25)";
    textarea.style.borderRadius = "8px";
    textarea.style.color = "var(--text)";
    textarea.style.padding = "10px";
    textarea.style.fontFamily = "ui-monospace, Consolas, monospace";
    textarea.style.fontSize = "11px";
    const actions = el("div", "modal-actions");
    actions.append(
      button("Импортировать", "btn primary", () => {
        const parsed = ClawSerializer.deserialize(textarea.value);
        if (!parsed) {
          this.game.toast("Не удалось прочитать JSON конструкции", "error");
          return;
        }
        const locked = getLockedParts(parsed, this.game.progress.unlockedParts);
        if (locked.length) {
          this.game.toast(`В конструкции есть заблокированные детали: ${locked.join(", ")}`, "error");
          return;
        }
        this.draft = parsed;
        this.selectedPartId = this.draft.parts[0]?.id ?? null;
        this.rebuildAll();
        this.closeModal();
        this.game.toast(`Импортировано: ${parsed.name}`, "success");
      }),
      button("Отмена", "btn ghost", () => this.closeModal()),
    );
    modal.append(textarea, actions);
  }

  private createModal(title: string, subtitle: string): HTMLElement {
    this.closeModal();
    const overlay = el("div", "overlay");
    const modal = el("div", "modal wide");
    modal.append(el("div", "modal-title", title), el("div", "modal-sub", subtitle));
    const close = button("Закрыть", "btn small ghost", () => this.closeModal());
    modal.append(close);
    overlay.append(modal);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) this.closeModal();
    });
    this.element.append(overlay);
    this.modal = overlay;
    return overlay;
  }

  private closeModal(): void {
    this.modal?.remove();
    this.modal = null;
  }

  dispose(): void {
    this.disposed = true;
    if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
    this.closeModal();
    this.preview.dispose();
  }
}
