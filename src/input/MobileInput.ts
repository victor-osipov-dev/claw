/** Touch state and DOM bindings for the mobile control pad. */
export class MobileInput {
  joystickX = 0;
  joystickY = 0;
  gripPressed = false;
  private readonly directions = new Map<string, number>();
  private readonly pendingValues = new Map<string, number>();
  private readonly cleanups: Array<() => void> = [];
  activeChannelId: string | null = null;

  bindJoystick(element: HTMLElement, knob: HTMLElement): void {
    let pointerId: number | null = null;

    const update = (clientX: number, clientY: number) => {
      const rect = element.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = Math.max(20, rect.width / 2 - 16);
      let dx = (clientX - cx) / radius;
      let dy = (clientY - cy) / radius;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      this.joystickX = dx;
      this.joystickY = dy;
      knob.style.transform = `translate(${dx * radius}px, ${dy * radius}px)`;
    };

    const down = (event: PointerEvent) => {
      pointerId = event.pointerId;
      element.setPointerCapture(event.pointerId);
      update(event.clientX, event.clientY);
      event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      update(event.clientX, event.clientY);
      event.preventDefault();
    };
    const up = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      pointerId = null;
      this.joystickX = 0;
      this.joystickY = 0;
      knob.style.transform = "translate(0px, 0px)";
      event.preventDefault();
    };

    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    this.cleanups.push(() => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
    });
  }

  bindHoldButton(button: HTMLElement, channelId: string, direction: number): void {
    const start = (event: PointerEvent) => {
      button.classList.add("held");
      this.directions.set(channelId, direction);
      button.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    };
    const stop = (event: PointerEvent) => {
      button.classList.remove("held");
      if (this.directions.get(channelId) === direction) this.directions.delete(channelId);
      event.preventDefault();
    };
    button.addEventListener("pointerdown", start);
    button.addEventListener("pointerup", stop);
    button.addEventListener("pointercancel", stop);
    button.addEventListener("pointerleave", stop);
    this.cleanups.push(() => {
      button.removeEventListener("pointerdown", start);
      button.removeEventListener("pointerup", stop);
      button.removeEventListener("pointercancel", stop);
      button.removeEventListener("pointerleave", stop);
    });
  }

  bindGripButton(button: HTMLElement): void {
    const start = (event: PointerEvent) => {
      this.gripPressed = true;
      button.classList.add("held");
      event.preventDefault();
    };
    const stop = (event: PointerEvent) => {
      this.gripPressed = false;
      button.classList.remove("held");
      event.preventDefault();
    };
    button.addEventListener("pointerdown", start);
    button.addEventListener("pointerup", stop);
    button.addEventListener("pointercancel", stop);
    button.addEventListener("pointerleave", stop);
    this.cleanups.push(() => {
      button.removeEventListener("pointerdown", start);
      button.removeEventListener("pointerup", stop);
      button.removeEventListener("pointercancel", stop);
      button.removeEventListener("pointerleave", stop);
    });
  }

  bindSlider(input: HTMLInputElement, channelId: string): void {
    const handler = () => {
      this.pendingValues.set(channelId, Number(input.value));
    };
    input.addEventListener("input", handler);
    this.cleanups.push(() => input.removeEventListener("input", handler));
  }

  setDirection(channelId: string, direction: number): void {
    if (direction === 0) this.directions.delete(channelId);
    else this.directions.set(channelId, Math.sign(direction));
  }

  getDirection(channelId: string): number {
    return this.directions.get(channelId) ?? 0;
  }

  consumePendingValues(): Map<string, number> {
    if (!this.pendingValues.size) return new Map();
    const values = new Map(this.pendingValues);
    this.pendingValues.clear();
    return values;
  }

  releaseAll(): void {
    this.directions.clear();
    this.gripPressed = false;
    this.joystickX = 0;
    this.joystickY = 0;
    this.pendingValues.clear();
  }

  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    this.releaseAll();
  }
}
