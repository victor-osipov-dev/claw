import type { GameApi } from "./GameApi";
import { el, button, gradeBadge, iconButton } from "./UiKit";
import { getClawStats, validateClaw } from "../claw/ClawBuilder";
import { PART_UNLOCK_LABELS } from "../claw/ClawConfig";
import type { LevelConfig } from "../levels/LevelConfig";
import { formatTime } from "../core/Utils";
import { gradeLabel } from "../scoring/Grades";

export class LevelSelectUI {
  readonly element: HTMLElement;

  constructor(private readonly game: GameApi) {
    this.element = el("div", "screen page-screen levels-screen");
    const header = el("div", "page-header");
    const back = iconButton("←", "Назад в меню", () => game.showMainMenu());
    const titleBlock = el("div", "grow");
    const title = el("h1", "page-title", "Испытания");
    title.append(el("small", "", "Выберите задание и проверьте свою конструкцию"));
    titleBlock.append(title);
    const workshop = button("Мастерская", "btn small", () => game.showWorkshop());
    workshop.innerHTML = `<span>⌁</span><span>Мастерская</span>`;
    header.append(back, titleBlock, workshop);

    const body = el("div", "page-body");
    const activeClaw = game.getActiveClaw();
    const stats = getClawStats(activeClaw);
    const validation = validateClaw(activeClaw);

    const clawSummary = el("div", "claw-summary");
    const clawInfo = el("div", "grow");
    const clawTitle = el("div", "row");
    clawTitle.style.gap = "7px";
    clawTitle.append(el("span", "name", activeClaw.name), el("span", "tag", "активна"));
    clawInfo.append(
      clawTitle,
      el(
        "div",
        "meta",
        `${activeClaw.parts.length} деталей · ${stats.joints} суставов · вылет ${stats.reach.toFixed(2)} м · захват ${stats.gripStrength.toFixed(0)} Н · ${stats.mass.toFixed(1)} кг`,
      ),
    );
    const statusTag = el(
      "span",
      `tag ${validation.valid ? "ok" : "bad"}`,
      validation.valid ? "Конструкция проверена" : "Есть ошибки сборки",
    );
    clawSummary.append(clawInfo, statusTag);

    const location = el("div", "card location-card");
    const locInfo = el("div", "location-info");
    locInfo.append(
      el("div", "eyebrow", "Локация 01"),
      el("div", "location-title", game.levels.location.name),
      el("div", "location-desc", game.levels.location.description),
    );
    const progress = game.levels.getProgressSummary(game.progress);
    const meta = el("div", "location-meta");
    const metaItem = (label: string, value: string): HTMLElement => {
      const span = el("span");
      span.append(document.createTextNode(`${label}: `), el("b", "", value));
      return span;
    };
    meta.append(
      metaItem("Заданий", String(progress.total)),
      metaItem("Пройдено", String(progress.completed)),
      metaItem("Лучший результат", String(game.progress.getTotalBestScore())),
    );
    locInfo.append(meta);
    const locProgress = el("div");
    locProgress.style.minWidth = "180px";
    locProgress.style.maxWidth = "260px";
    locProgress.style.flex = "1";
    const progressLabel = el("div", "row between");
    progressLabel.style.marginBottom = "6px";
    progressLabel.append(
      el("span", "small muted", "Прогресс локации"),
      el("span", "small", `${Math.round(progress.percent * 100)}%`),
    );
    const bar = el("div", "progress");
    const fill = el("i");
    fill.style.width = `${progress.percent * 100}%`;
    bar.append(fill);
    locProgress.append(progressLabel, bar);
    location.append(locInfo, locProgress);

    const grid = el("div", "level-grid");
    for (const level of game.levels.levels) {
      grid.append(this.makeLevelCard(level));
    }

    body.append(clawSummary, location, grid);

    const future = el("div", "future-locations");
    future.append(el("div", "eyebrow", "Следующие локации"));
    const futureGrid = el("div", "future-grid");
    for (const loc of game.levels.futureLocations) {
      const card = el("div", "future-card");
      card.append(el("span", "", loc.name), el("span", "dim", loc.status));
      futureGrid.append(card);
    }
    future.append(futureGrid);
    body.append(future);

    this.element.append(header, body);
  }

  private makeLevelCard(level: LevelConfig): HTMLElement {
    const record = this.game.progress.getLevelRecord(level.id);
    const unlocked = this.game.isLevelUnlocked(level);
    const card = el("div", `level-card ${unlocked ? "unlocked" : "locked"} ${record.completed ? "completed" : ""}`);

    const top = el("div", "level-top");
    const index = el("div", "level-index", String(level.order).padStart(2, "0"));
    const nameBlock = el("div", "grow");
    nameBlock.append(
      el("div", "level-name", level.title),
      el("div", "level-type", level.missionType),
    );
    top.append(index, nameBlock);
    if (record.completed) top.append(gradeBadge(record.grade));

    const desc = el("div", "level-desc", level.description);
    const tags = el("div", "level-tags");
    tags.append(el("span", `tag ${level.difficulty === 1 ? "ok" : level.difficulty === 2 ? "warn" : "bad"}`, difficultyLabel(level.difficulty)));
    tags.append(el("span", "tag", `⏱ ${formatTime(level.timeLimit)}`));
    if (level.unlocks.length) {
      const rewardNames = level.unlocks
        .map((id) => PART_UNLOCK_LABELS[id] ?? id)
        .join(", ");
      tags.append(el("span", "tag ok", `★ ${rewardNames}`));
    }
    const clawStats = getClawStats(this.game.getActiveClaw());
    if (level.recommended) {
      const reachOk = clawStats.reach >= level.recommended.reach - 0.05;
      const gripOk = clawStats.gripStrength >= level.recommended.gripStrength - 0.5;
      tags.append(el("span", `tag ${reachOk ? "ok" : "bad"}`, reachOk ? "Вылет ✓" : "Вылет мал"));
      tags.append(el("span", `tag ${gripOk ? "ok" : "bad"}`, gripOk ? "Захват ✓" : "Захват слаб"));
    }

    const footer = el("div", "level-footer");
    const best = el("div", "level-best");
    if (record.completed) {
      best.innerHTML = `Лучший: <b>${record.bestScore}</b> · ${formatTime(record.bestTime)} · ${record.bestErrors} ошиб.<br><span class="dim">${gradeLabel(record.grade)}</span>`;
    } else {
      best.textContent = !unlocked && level.prerequisite
        ? "Сначала пройдите предыдущее задание"
        : "Ещё не пройдено";
    }
    const play = button(unlocked ? (record.completed ? "Ещё раз" : "Начать") : "Закрыто", `btn small ${unlocked ? (record.completed ? "" : "primary") : "ghost"}`);
    play.disabled = !unlocked;
    play.addEventListener("click", (event) => {
      event.stopPropagation();
      if (unlocked) this.game.startLevel(level.id);
    });
    footer.append(best, play);

    card.append(top, desc, tags, footer);
    if (unlocked) {
      card.addEventListener("click", () => this.game.startLevel(level.id));
      card.style.cursor = "pointer";
    } else {
      const prerequisite = gameLevelName(this.game, level.prerequisite);
      const lock = el("div", "level-lock");
      lock.append(
        el("span", "level-lock-icon", "🔒"),
        el("span", "level-lock-note", `Откроется после задания «${prerequisite}»`),
      );
      card.append(lock);
    }

    if (record.plays > 0) {
      const plays = el("span", "tag", `попыток: ${record.plays}`);
      tags.append(plays);
    }

    return card;
  }
}

const difficultyLabel = (difficulty: 1 | 2 | 3): string =>
  difficulty === 1 ? "Лёгкое" : difficulty === 2 ? "Среднее" : "Сложное";

const gameLevelName = (game: GameApi, id?: string): string => {
  if (!id) return "предыдущее задание";
  return game.levels.getLevel(id)?.title ?? "предыдущее задание";
};
