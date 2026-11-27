export const MAX_CHANNELS = 8;

export type KeybindMap = Record<string, string>;

export interface GameSettings {
  keybinds: KeybindMap;
  cameraSensitivity: number;
  quality: "auto" | "high" | "low";
  showHints: boolean;
  adaptiveResolution: boolean;
}

export const ACTION_LABELS: Record<string, string> = {
  grip: "Захват",
  pause: "Пауза",
  cameraReset: "Сбросить камеру",
};

for (let i = 0; i < MAX_CHANNELS; i++) {
  ACTION_LABELS[`ctl${i}.neg`] = `Канал ${i + 1} −`;
  ACTION_LABELS[`ctl${i}.pos`] = `Канал ${i + 1} +`;
}

export const DEFAULT_KEYBINDS: KeybindMap = {
  "ctl0.neg": "KeyQ",
  "ctl0.pos": "KeyE",
  "ctl1.neg": "KeyS",
  "ctl1.pos": "KeyW",
  "ctl2.neg": "KeyA",
  "ctl2.pos": "KeyD",
  "ctl3.neg": "KeyF",
  "ctl3.pos": "KeyR",
  "ctl4.neg": "Digit1",
  "ctl4.pos": "Digit2",
  "ctl5.neg": "Digit3",
  "ctl5.pos": "Digit4",
  "ctl6.neg": "Digit5",
  "ctl6.pos": "Digit6",
  "ctl7.neg": "Digit7",
  "ctl7.pos": "Digit8",
  grip: "Space",
  pause: "Escape",
  cameraReset: "KeyC",
};

export const DEFAULT_SETTINGS: GameSettings = {
  keybinds: { ...DEFAULT_KEYBINDS },
  cameraSensitivity: 1,
  quality: "auto",
  showHints: true,
  adaptiveResolution: true,
};

const KEY_LABELS: Record<string, string> = {
  Space: "Пробел",
  Escape: "Esc",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  ShiftLeft: "Shift",
  ShiftRight: "Shift",
  ControlLeft: "Ctrl",
  ControlRight: "Ctrl",
  AltLeft: "Alt",
  AltRight: "Alt",
  Enter: "Enter",
  Backspace: "⌫",
  Tab: "Tab",
};

export const formatKeyCode = (code: string): string => {
  if (!code) return "—";
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num${code.slice(6)}`;
  return code;
};

export const normaliseKeybinds = (raw: unknown): KeybindMap => {
  const result: KeybindMap = { ...DEFAULT_KEYBINDS };
  if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === "string" && value.length > 0 && key in result) {
        result[key] = value;
      }
    }
  }
  return result;
};

export const findKeybindConflict = (
  keybinds: KeybindMap,
  action: string,
  code: string,
): string | null => {
  for (const [otherAction, otherCode] of Object.entries(keybinds)) {
    if (otherAction !== action && otherCode === code) return otherAction;
  }
  return null;
};
