import type { GameApi } from "./GameApi";
import { el, button, gradeBadge } from "./UiKit";

export class MainMenu {
  readonly element: HTMLElement;

  constructor(private readonly game: GameApi) {
    const progress = game.progress;
    const completed = game.levels.getProgressSummary(progress);
    const activeClaw = game.getActiveClaw();
    const bestGrade = progress.getBestGrade();
    const unlockedParts = progress.unlockedParts.size;

    this.element = el("div", "screen main-menu");

    const top = el("div", "menu-top");
    const brand = el("div", "brand-block");
    const kicker = el("div", "brand-kicker");
    kicker.append(el("i"), el("span", "", "Механическая лаборатория"));
    const title = el("h1", "game-title");
    title.append(document.createTextNode("Claw"));
    title.append(el("span", "", "Evolution"));
    const subtitle = el(
      "p",
      "game-subtitle",
      "Соберите собственную клешню, настройте каждый сустав и испытайте конструкцию в ночном зале игровых автоматов. Сила, точность и инженерия — всё в ваших руках.",
    );
    brand.append(kicker, title, subtitle);
    const version = el("div", "menu-version", "MVP · v0.1");
    top.append(brand, version);

    const bottom = el("div", "menu-bottom");
    const actions = el("div", "menu-actions");

    const play = button("", "btn primary");
    play.innerHTML = `<span class="icon">▶</span><span>Играть</span><span class="sub">${completed.completed}/${completed.total}</span>`;
    play.addEventListener("click", () => game.showLevels());

    const tutorial = button("", "btn");
    tutorial.innerHTML = `<span class="icon">◎</span><span>Обучение</span><span class="sub">${progress.tutorialDone ? "пройдено" : "7 уроков"}</span>`;
    tutorial.addEventListener("click", () => game.startTutorial());

    const workshop = button("", "btn");
    workshop.innerHTML = `<span class="icon">⌁</span><span>Мастерская</span><span class="sub">сборка</span>`;
    workshop.addEventListener("click", () => game.showWorkshop());

    const leaderboard = button("", "btn ghost");
    leaderboard.innerHTML = `<span class="icon">≡</span><span>Рекорды</span><span class="sub">локально</span>`;
    leaderboard.addEventListener("click", () => game.showLeaderboard());

    const settings = button("", "btn ghost");
    settings.innerHTML = `<span class="icon">⚙</span><span>Настройки</span><span class="sub">управление</span>`;
    settings.addEventListener("click", () => game.showSettings());

    actions.append(play, tutorial, workshop, leaderboard, settings);

    const stats = el("div", "menu-stats");
    const stat = (value: string, label: string): HTMLElement => {
      const card = el("div", "stat-card");
      card.append(el("b", "", value), el("span", "", label));
      return card;
    };
    const gradeCard = el("div", "stat-card");
    const gradeValue = el("b");
    gradeValue.style.display = "flex";
    gradeValue.style.alignItems = "center";
    gradeValue.style.gap = "7px";
    gradeValue.append(gradeBadge(bestGrade), el("span", "", bestGrade ? gradeName(bestGrade) : "—"));
    gradeCard.append(gradeValue, el("span", "", "Лучшая оценка"));
    stats.append(
      stat(`${completed.completed}/${completed.total}`, "Задания"),
      stat(String(progress.getTotalBestScore()), "Очки"),
      stat(String(unlockedParts), "Деталей"),
      gradeCard,
    );

    const clawLine = el("div", "row");
    clawLine.style.marginTop = "4px";
    clawLine.style.gap = "7px";
    clawLine.append(
      el("span", "small dim", "Активная клешня:"),
      el("span", "small", activeClaw.name),
    );

    bottom.append(actions, stats);
    const tip = el("div", "menu-tip", "Собери · Настрой · Захвати");
    this.element.append(top, clawLine, bottom, tip);
  }
}

const gradeName = (grade: string): string => {
  switch (grade) {
    case "gold":
      return "Золото";
    case "silver":
      return "Серебро";
    case "bronze":
      return "Бронза";
    default:
      return "—";
  }
};

