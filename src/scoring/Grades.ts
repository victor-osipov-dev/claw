export type Grade = "bronze" | "silver" | "gold" | "fail";

export interface GradeThresholds {
  bronze: number;
  silver: number;
  gold: number;
}

export const gradeFromScore = (score: number, thresholds: GradeThresholds): Grade => {
  if (score >= thresholds.gold) return "gold";
  if (score >= thresholds.silver) return "silver";
  if (score >= thresholds.bronze) return "bronze";
  return "fail";
};

export const gradeLabel = (grade: Grade | null): string => {
  switch (grade) {
    case "gold":
      return "Золото";
    case "silver":
      return "Серебро";
    case "bronze":
      return "Бронза";
    case "fail":
      return "Провал";
    default:
      return "—";
  }
};

export const gradeSymbol = (grade: Grade | null): string => {
  switch (grade) {
    case "gold":
      return "III";
    case "silver":
      return "II";
    case "bronze":
      return "I";
    case "fail":
      return "×";
    default:
      return "–";
  }
};

export const gradeColor = (grade: Grade | null): string => {
  switch (grade) {
    case "gold":
      return "#ffd166";
    case "silver":
      return "#c9d6e6";
    case "bronze":
      return "#d18b55";
    case "fail":
      return "#ff6b6b";
    default:
      return "#667892";
  }
};

export const bestGrade = (a: Grade | null, b: Grade | null): Grade | null => {
  const rank = (g: Grade | null): number =>
    g === "gold" ? 3 : g === "silver" ? 2 : g === "bronze" ? 1 : 0;
  return rank(a) >= rank(b) ? a : b;
};
