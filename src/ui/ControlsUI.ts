import type { GameSession } from "../core/GameSession";
import type { GameSettings } from "../core/Settings";
import type { ControlChannel } from "../claw/JointController";
import { el, button, makeRange, formatChannelValue, formatChannelRange, keyForAction } from "./UiKit";
import { formatKeyCode } from "../core/Settings";

interface ChannelRow {
  root: HTMLElement;
  value: HTMLElement;
}

export class ControlsUI {
  readonly desktop: HTMLElement;
  readonly mobile: HTMLElement;
  private readonly rows = new Map<string, ChannelRow>();
  private readonly mobileChips = new Map<string, HTMLElement>();
  private readonly activeName: HTMLElement;
  private readonly activeValue: HTMLElement;
  private readonly activeSlider: HTMLInputElement;
  private readonly gripDot: HTMLElement;
  private readonly gripText: HTMLElement;
  private readonly mobileSlider: HTMLInputElement;
  private readonly mobileSliderLabel: HTMLElement;
  private readonly mobileSliderValue: HTMLElement;
  private readonly mobileGrip: HTMLButtonElement;
  private readonly keybinds: GameSettings["keybinds"];
  private activeSliderDragging = false;
  private mobileSliderDragging = false;
  private lastActiveId: string | null = null;

  constructor(
    private readonly session: GameSession,
    settings: GameSettings,
  ) {
    this.keybinds = settings.keybinds;

    this.desktop = el("div", "controls-panel");
    const head = el("div", "controls-head");
    head.append(el("span", "", "Пульт клешни"), el("span", "tiny dim", "КЛАВИШИ"));
    const list = el("div", "channel-list");

    for (let i = 0; i < session.channels.length; i++) {
      const channel = session.channels[i];
      const row = button("", "channel");
      const name = el("span", "channel-name", channel.shortLabel);
      const value = el("span", "channel-val", formatChannelValue(channel));
      const keys = el("span", "channel-keys");
      if (i < 8) {
        keys.append(
          el("span", "keycap", keyForAction(this.keybinds, `ctl${i}.neg`)),
          el("span", "keycap", keyForAction(this.keybinds, `ctl${i}.pos`)),
        );
      }
      row.append(name, value, keys);
      row.title = `${channel.label} · ${formatChannelRange(channel)}`;
      row.addEventListener("click", () => {
        session.selectChannel(channel.id);
        this.refresh();
      });
      list.append(row);
      this.rows.set(channel.id, { root: row, value });
    }

    const activeBox = el("div", "active-channel-box");
    const acTop = el("div", "ac-top");
    this.activeName = el("span", "ac-name", "Активный сустав");
    this.activeValue = el("span", "ac-value", "");
    acTop.append(this.activeName, this.activeValue);
    this.activeSlider = makeRange(0, 1, 0.01, 0);
    this.activeSlider.min = "0";
    this.activeSlider.max = "1";
    this.activeSlider.addEventListener("pointerdown", () => {
      this.activeSliderDragging = true;
    });
    window.addEventListener("pointerup", () => {
      this.activeSliderDragging = false;
    });
    this.activeSlider.addEventListener("input", () => {
      const id = this.lastActiveId;
      if (id) session.setChannelValue(id, Number(this.activeSlider.value));
      const channel = this.activeChannel();
      if (channel) this.activeValue.textContent = formatChannelValue(channel);
    });
    const gripRow = el("div", "grip-state");
    this.gripDot = el("span", "grip-dot");
    this.gripText = el("span", "", "Захват открыт");
    gripRow.append(this.gripDot, this.gripText);
    activeBox.append(acTop, this.activeSlider, gripRow);

    this.desktop.append(head, list, activeBox);

    // Mobile controls
    this.mobile = el("div", "mobile-controls");
    const chips = el("div", "mobile-channels");
    for (const channel of session.channels) {
      const chip = button(channel.shortLabel, "mobile-channel");
      chip.addEventListener("click", () => {
        session.selectChannel(channel.id);
        this.refresh();
      });
      chips.append(chip);
      this.mobileChips.set(channel.id, chip);
    }

    const pad = el("div", "mobile-pad");
    const joystick = el("div", "joystick");
    const knob = el("div", "joystick-knob");
    joystick.append(knob, el("div", "joystick-label", "БАЗА / СУСТАВ"));
    session.input.mobile.bindJoystick(joystick, knob);

    const actions = el("div", "mobile-actions");
    const sliderRow = el("div", "mobile-slider-row");
    this.mobileSliderLabel = el("span", "ms-label", "Параметр");
    this.mobileSliderValue = el("span", "ms-value", "");
    this.mobileSlider = makeRange(0, 1, 0.01, 0);
    this.mobileSlider.addEventListener("pointerdown", () => {
      this.mobileSliderDragging = true;
    });
    window.addEventListener("pointerup", () => {
      this.mobileSliderDragging = false;
    });
    this.mobileSlider.addEventListener("input", () => {
      const id = this.lastActiveId;
      if (id) session.setChannelValue(id, Number(this.mobileSlider.value));
    });
    sliderRow.append(this.mobileSliderLabel, this.mobileSlider, this.mobileSliderValue);

    const gripMobile = el("button", "grab-btn", "ЗАХВАТ");
    gripMobile.type = "button";
    session.input.mobile.bindGripButton(gripMobile);
    this.mobileGrip = gripMobile;

    actions.append(sliderRow, gripMobile);
    pad.append(joystick, actions);
    this.mobile.append(chips, pad);

    this.refresh();
  }

  private activeChannel(): ControlChannel | null {
    return this.session.activeChannel;
  }

  refresh(): void {
    const active = this.activeChannel();
    const activeId = active?.id ?? null;

    for (const channel of this.session.channels) {
      const row = this.rows.get(channel.id);
      if (row) {
        row.root.classList.toggle("active", channel.id === activeId);
        row.value.textContent = formatChannelValue(channel);
      }
      const chip = this.mobileChips.get(channel.id);
      if (chip) chip.classList.toggle("active", channel.id === activeId);
    }

    if (active) {
      this.activeName.textContent = active.label;
      this.activeValue.textContent = formatChannelValue(active);
      this.mobileSliderLabel.textContent = active.shortLabel;
      this.mobileSliderValue.textContent = formatChannelValue(active);
      if (!this.activeSliderDragging && activeId === this.lastActiveId) {
        // keep slider in sync while keyboard moves the joint
        this.activeSlider.value = String(active.value);
      }
      if (!this.mobileSliderDragging && activeId === this.lastActiveId) {
        this.mobileSlider.value = String(active.value);
      }
      if (activeId !== this.lastActiveId) {
        this.activeSlider.min = String(active.min);
        this.activeSlider.max = String(active.max);
        this.activeSlider.step = active.kind === "telescope" ? "0.005" : "0.005";
        this.activeSlider.value = String(active.value);
        this.mobileSlider.min = String(active.min);
        this.mobileSlider.max = String(active.max);
        this.mobileSlider.step = "0.005";
        this.mobileSlider.value = String(active.value);
        this.lastActiveId = activeId;
      }
    }

    const closure = this.session.gripClosure;
    const holding = Boolean(this.session.holdToy);
    this.gripDot.className = `grip-dot ${holding ? "holding" : closure > 0.4 ? "closed" : ""}`;
    this.gripText.textContent = holding
      ? `Удерживает: ${this.session.holdToy?.def.label ?? ""}`
      : closure > 0.8
        ? "Захват закрыт"
        : closure > 0.15
          ? "Захват сжимается…"
          : "Захват открыт";

    const gripKey = formatKeyCode(this.keybinds.grip ?? "Space");
    const isMobile = window.matchMedia("(max-width: 700px)").matches;
    this.mobileGrip.textContent = isMobile
      ? holding
        ? "УДЕРЖИВАТЬ"
        : "ЗАХВАТ"
      : holding
        ? `УДЕРЖИВАТЬ (${gripKey})`
        : `ЗАХВАТ (${gripKey})`;
    this.mobileGrip.classList.toggle("held", this.session.gripPressed);
  }

  setVisible(desktop: boolean, mobile: boolean): void {
    this.desktop.style.display = desktop ? "flex" : "none";
    this.mobile.style.display = mobile ? "flex" : "none";
  }
}
