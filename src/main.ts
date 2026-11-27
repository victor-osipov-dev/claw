import "./styles.css";
import { Game } from "./core/Game";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement | null;
const bootScreen = document.getElementById("boot-screen");
const bootStatus = document.getElementById("boot-status");

const setStatus = (text: string, isError = false): void => {
  if (bootStatus) {
    bootStatus.textContent = text;
    if (isError) bootStatus.style.color = "#ff9a9a";
  }
};

const showBootError = (error: unknown): void => {
  console.error(error);
  const message = error instanceof Error ? error.message : String(error);
  setStatus(`Не удалось запустить игру: ${message}`, true);
  if (bootScreen) {
    const retry = document.createElement("button");
    retry.className = "btn primary";
    retry.style.marginTop = "14px";
    retry.textContent = "Перезагрузить";
    retry.addEventListener("click", () => window.location.reload());
    bootScreen.appendChild(retry);
  }
};

async function boot(): Promise<void> {
  if (!canvas) {
    showBootError(new Error("Canvas не найден"));
    return;
  }

  setStatus("Проверка графики…");
  try {
    const game = await Game.create(canvas);
    (window as unknown as { clawGame?: Game }).clawGame = game;
  } catch (error) {
    showBootError(error);
    return;
  }

  setStatus("Готово");
  bootScreen?.classList.add("hidden");
  window.setTimeout(() => bootScreen?.remove(), 600);
}

void boot();
