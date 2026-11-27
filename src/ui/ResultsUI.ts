import type { LevelResult } from "../scoring/ScoreManager";
import type { LevelConfig } from "../levels/LevelConfig";
import { el, button } from "./UiKit";
import { formatTime } from "../core/Utils";
import { gradeLabel } from "../scoring/Grades";

export interface ResultsOptions {
  result: LevelResult;
  level: LevelConfig;
  unlockedNames: string[];
  newBest: boolean;
  nextLevel: LevelConfig | null;
  fromWorkshop: boolean;
  onRetry: () => void;
  onNext: () => void;
  onLevels: () => void;
  onMenu: () => void;
  onWorkshop: () => void;
}

export class ResultsUI {
  readonly element: HTMLElement;

  constructor(options: ResultsOptions) {
    const { result, level } = options;
    const completed = result.completed;
    this.element = el("div", "overlay");
    const modal = el("div", "modal results-modal");

    if (options.newBest && completed) {
      modal.append(el("div", "new-record", "Новый личный рекорд"));
    }

    const grade = el("div", `results-grade grade-${completed ? result.grade : "fail"}`, completed ? String(result.score) : "×");
    modal.append(grade);
    modal.append(
      el("div", "modal-title", completed ? "Задание выполнено" : "Задание провалено"),
      el(
        "div",
        "modal-sub",
        completed
          ? `${level.title} · ${gradeLabel(result.grade)}`
          : result.failedReason ?? "Попробуйте ещё раз",
      ),
    );

    if (completed) {
      const score = el("div", "results-score");
      score.append(document.createTextNode(String(result.score)), el("span", "", "очков"));
      modal.append(score);
      modal.append(
        el(
          "div",
          "small dim center",
          `Время ${result.breakdown.time} · Ошибки ${result.breakdown.errors} · Точность ${result.breakdown.accuracy} (условные баллы)`,
        ),
      );
    }

    const grid = el("div", "result-grid");
    const stat = (label: string, value: string, className = ""): HTMLElement => {
      const node = el("div", "result-stat");
      node.append(el("span", "", label), el("b", className, value));
      return node;
    };
    grid.append(
      stat("Время", formatTime(result.time)),
      stat("Ошибки", String(result.errors), result.errors ? "bad" : "good"),
      stat("Падения", String(result.drops), result.drops ? "bad" : "good"),
      stat("Точность", `${Math.round(result.accuracy * 100)}%`, result.accuracy > 0.7 ? "good" : ""),
      stat("Доставлено", `${result.delivered} / ${result.total}`),
      stat("Оценка", gradeLabel(result.grade), completed ? "" : "bad"),
    );
    modal.append(grid);

    if (options.unlockedNames.length) {
      const banner = el("div", "unlock-banner");
      banner.append(el("b", "", "Новые детали: "), document.createTextNode(options.unlockedNames.join(", ")));
      modal.append(banner);
    }

    const actions = el("div", "modal-actions");
    if (completed && options.nextLevel) {
      actions.append(button("Далее →", "btn primary", () => {
        this.element.remove();
        options.onNext();
      }));
    } else if (completed) {
      actions.append(button("К заданиям", "btn primary", () => {
        this.element.remove();
        options.onLevels();
      }));
    } else {
      actions.append(button("Повторить", "btn primary", () => {
        this.element.remove();
        options.onRetry();
      }));
    }
    actions.append(button("Ещё раз", "btn", () => {
      this.element.remove();
      options.onRetry();
    }));
    if (options.fromWorkshop) {
      actions.append(button("В мастерскую", "btn ghost", () => {
        this.element.remove();
        options.onWorkshop();
      }));
    }
    actions.append(
      button("К заданиям", "btn ghost", () => {
        this.element.remove();
        options.onLevels();
      }),
      button("В меню", "btn ghost", () => {
        this.element.remove();
        options.onMenu();
      }),
    );
    modal.append(actions);
    this.element.append(modal);
  }
}

export const buildTutorialCompleteOverlay = (
  onLevels: () => void,
  onMenu: () => void,
  onWorkshop: () => void,
  skipped = false,
): HTMLElement => {
  const overlay = el("div", "overlay");
  const modal = el("div", "modal results-modal");
  const grade = el("div", `results-grade ${skipped ? "grade-fail" : "grade-gold"}`, skipped ? "…" : "✓");
  modal.append(
    grade,
    el("div", "modal-title", skipped ? "Обучение пропущено" : "Обучение завершено"),
    el(
      "div",
      "modal-sub",
      skipped
        ? "Вы можете вернуться к обучению в любой момент из главного меню. Основные задания уже доступны."
        : "Вы освоили движение, захват, перенос, поворот основания, телескоп и одновременное управление суставами. Пора испытать себя в автомате.",
    ),
  );
  const list = el("div", "help-block");
  list.style.textAlign = "left";
  list.append(
    el("p", "", "Управление настроено: клавиши можно изменить в настройках, а на телефоне доступны джойстик и ползунки."),
    el("p", "", "Перед сложными заданиями загляните в мастерскую: длина, углы и сила захвата влияют на результат."),
  );
  modal.append(list);
  const actions = el("div", "modal-actions");
  actions.append(
    button("К заданиям", "btn primary", () => {
      overlay.remove();
      onLevels();
    }),
    button("В мастерскую", "btn", () => {
      overlay.remove();
      onWorkshop();
    }),
    button("В меню", "btn ghost", () => {
      overlay.remove();
      onMenu();
    }),
  );
  modal.append(actions);
  overlay.append(modal);
  return overlay;
};
