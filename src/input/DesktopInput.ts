import type { KeybindMap } from "../core/Settings";
import { formatKeyCode } from "../core/Settings";

export class DesktopInput {
  private pressed = new Set<string>();
  private keybinds: KeybindMap;
  private attached = false;
  onPause: (() => void) | null = null;
  onCameraReset: (() => void) | null = null;
  private readonly keydown = (event: KeyboardEvent) => this.handleKeyDown(event);
  private readonly keyup = (event: KeyboardEvent) => this.handleKeyUp(event);
  private readonly blur = () => this.pressed.clear();

  constructor(keybinds: KeybindMap) {
    this.keybinds = keybinds;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener("keydown", this.keydown, { passive: false });
    window.addEventListener("keyup", this.keyup, { passive: false });
    window.addEventListener("blur", this.blur);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener("keydown", this.keydown);
    window.removeEventListener("keyup", this.keyup);
    window.removeEventListener("blur", this.blur);
    this.pressed.clear();
  }

  setKeybinds(keybinds: KeybindMap): void {
    this.keybinds = keybinds;
  }

  private isEditableTarget(event: KeyboardEvent): boolean {
    const target = event.target as HTMLElement | null;
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.isEditableTarget(event)) return;
    const pauseCode = this.keybinds.pause;
    if (event.code === pauseCode) {
      event.preventDefault();
      this.onPause?.();
      return;
    }
    const cameraCode = this.keybinds.cameraReset;
    if (event.code === cameraCode) {
      event.preventDefault();
      this.onCameraReset?.();
      return;
    }
    const isBound = Object.values(this.keybinds).includes(event.code);
    if (isBound) event.preventDefault();
    this.pressed.add(event.code);
  }

  private handleKeyUp(event: KeyboardEvent): void {
    this.pressed.delete(event.code);
  }

  isActionDown(action: string): boolean {
    const code = this.keybinds[action];
    return Boolean(code && this.pressed.has(code));
  }

  getDirection(negAction: string, posAction: string): number {
    const neg = this.isActionDown(negAction) ? -1 : 0;
    const pos = this.isActionDown(posAction) ? 1 : 0;
    return neg + pos;
  }

  getKeyLabel(action: string): string {
    return formatKeyCode(this.keybinds[action] ?? "");
  }

  clear(): void {
    this.pressed.clear();
  }
}
