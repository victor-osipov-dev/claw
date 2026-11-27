import type { ControlChannel } from "../claw/JointController";
import type { KeybindMap } from "../core/Settings";
import { DesktopInput } from "./DesktopInput";
import { MobileInput } from "./MobileInput";

export class InputManager {
  readonly desktop: DesktopInput;
  readonly mobile = new MobileInput();
  onPause: (() => void) | null = null;
  onCameraReset: (() => void) | null = null;

  constructor(keybinds: KeybindMap) {
    this.desktop = new DesktopInput(keybinds);
    this.desktop.onPause = () => this.onPause?.();
    this.desktop.onCameraReset = () => this.onCameraReset?.();
  }

  attach(): void {
    this.desktop.attach();
  }

  detach(): void {
    this.desktop.detach();
    this.mobile.dispose();
  }

  setKeybinds(keybinds: KeybindMap): void {
    this.desktop.setKeybinds(keybinds);
  }

  setActiveChannel(channelId: string | null): void {
    this.mobile.activeChannelId = channelId;
  }

  /** Resolve a channel's direction from keyboard, touch buttons and joystick. */
  getChannelDirection(channel: ControlChannel, index: number): number {
    let direction = 0;
    if (index < 8) {
      direction += this.desktop.getDirection(`ctl${index}.neg`, `ctl${index}.pos`);
    }
    direction += this.mobile.getDirection(channel.id);

    if (index === 0) {
      direction += this.mobile.joystickX;
    }
    if (this.mobile.activeChannelId === channel.id) {
      direction += this.mobile.joystickY;
    }
    return Math.max(-1, Math.min(1, direction));
  }

  get gripPressed(): boolean {
    return this.desktop.isActionDown("grip") || this.mobile.gripPressed;
  }

  getKeyLabel(action: string): string {
    return this.desktop.getKeyLabel(action);
  }

  clear(): void {
    this.desktop.clear();
    this.mobile.releaseAll();
  }

  applyPendingValues(channels: ControlChannel[], clavSetValue: (channelId: string, value: number) => void): void {
    let values = this.mobile.consumePendingValues();
    if (!values.size) return;
    for (const channel of channels) {
      const target = values.get(channel.id);
      if (target !== undefined) clavSetValue(channel.id, target);
    }
    values = new Map();
  }
}
