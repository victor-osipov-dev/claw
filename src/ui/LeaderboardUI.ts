import type { GameApi } from "./GameApi";
import { el, button, iconButton, gradeBadge } from "./UiKit";
import { formatDate, formatTime } from "../core/Utils";
import { gradeLabel } from "../scoring/Grades";
import type { LeaderboardEntry } from "../core/GameState";

export class LeaderboardUI {
  readonly element: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly content: HTMLElement;
  private selected = "overall";

  constructor(private readonly game: GameApi) {
    this.element = el("div", "screen page-screen");
    const header = el("div", "page-header");
    const back = iconButton("←", "Назад", () => game.showMainMenu());
    const title = el("div", "grow");
    const h1 = el("h1", "page-title", "Таблица рекордов");
    h1.append(el("small", "", "Локальные результаты · онлайн-рейтинг появится позже"));
    title.append(h1);
    header.append(back, title);

    const body = el("div", "page-body");
    this.tabs = el("div", "lb-tabs");
    this.content = el("div");

    const bestGrid = el("div", "best-grid");
    const cards = game.leaderboard.getBestCards(game.levels.levels);
    for (const card of cards) {
      const best = el("div", "best-card");
      best.append(
        el("div", "bc-name", card.title),
        el("div", "bc-score", card.completed ? String(card.score) : "—"),
        el(
          "div",
          "bc-sub",
          card.completed ? `${formatTime(card.time)} · ${card.errors} ошиб.` : "нет результата",
        ),
      );
      if (card.grade) best.append(gradeBadge(card.grade as never));
      bestGrid.append(best);
    }
    body.append(
      el("div", "eyebrow", "Лучшие результаты по заданиям"),
      bestGrid,
      this.tabs,
      this.content,
      el(
        "div",
        "small dim",
        "Игра одиночная. Результаты сохраняются локально; серверная проверка и онлайн-таблица рекордов запланированы отдельным этапом.",
      ),
    );

    this.element.append(header, body);
    this.buildTabs();
    this.render();
  }

  private buildTabs(): void {
    const tabs: Array<{ id: string; label: string }> = [
      { id: "overall", label: "Общий зачёт" },
      ...this.game.levels.levels.map((level) => ({ id: level.id, label: level.title })),
    ];
    for (const tab of tabs) {
      const node = button(tab.label, `lb-tab ${this.selected === tab.id ? "active" : ""}`);
      node.addEventListener("click", () => {
        this.selected = tab.id;
        this.buildTabs();
        this.render();
      });
      // Replace existing tabs content safely.
      if (tab.id === "overall") this.tabs.innerHTML = "";
      this.tabs.append(node);
    }
  }

  private render(): void {
    this.content.innerHTML = "";
    const entries =
      this.selected === "overall"
        ? this.game.leaderboard.getOverallEntries()
        : this.game.leaderboard.getLevelEntries(this.selected);
    const wrap = el("div", "lb-wrap");
    if (!entries.length) {
      wrap.append(el("div", "lb-empty", "Пока нет завершённых попыток. Пройдите первое задание!"));
      this.content.append(wrap);
      return;
    }

    const table = el("table", "lb-table");
    const thead = el("thead");
    const headRow = el("tr");
    const columns =
      this.selected === "overall"
        ? ["#", "Игрок", "Задание", "Очки", "Время", "Ошибки", "Оценка", "Дата"]
        : ["#", "Игрок", "Очки", "Время", "Ошибки", "Оценка", "Дата"];
    for (const col of columns) headRow.append(el("th", "", col));
    thead.append(headRow);
    const tbody = el("tbody");
    entries.forEach((entry, index) => tbody.append(this.rowFor(entry, index)));
    table.append(thead, tbody);
    wrap.append(table);
    this.content.append(wrap);
  }

  private rowFor(entry: LeaderboardEntry, index: number): HTMLElement {
    const tr = el("tr", entry.playerName === this.game.progress.playerName ? "me" : "");
    const rankClass = index === 0 ? "top1" : index === 1 ? "top2" : index === 2 ? "top3" : "";
    tr.append(el("td", `lb-rank ${rankClass}`, String(index + 1)));
    tr.append(el("td", "", entry.playerName));
    if (this.selected === "overall") tr.append(el("td", "", entry.levelTitle));
    tr.append(el("td", "lb-score", String(entry.score)));
    tr.append(el("td", "", formatTime(entry.time)));
    tr.append(el("td", "", String(entry.errors)));
    const gradeCell = el("td");
    gradeCell.append(gradeBadge(entry.grade, true));
    tr.append(gradeCell);
    tr.append(el("td", "dim", formatDate(entry.date)));
    return tr;
  }
}
