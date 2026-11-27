import type { GradeThresholds } from "../scoring/Grades";
import type { ScoreWeights } from "../scoring/ScoreManager";

export type ToyKind = "teddy" | "cube" | "ball" | "star" | "duck" | "heavy" | "fragile" | "robot";

export interface ToyDefinition {
  id: string;
  kind: ToyKind;
  label: string;
  color: string;
  accent?: string;
  colorName: string;
  mass: number;
  /** World-space spawn position (centre of the physical toy). */
  position: [number, number, number];
  rotationY?: number;
  targetZone?: string;
  required?: boolean;
}

export interface ZoneDefinition {
  id: string;
  label: string;
  color: string;
  /** Centre of the bin floor. */
  position: [number, number, number];
  /** Full width and depth of the bin opening. */
  size: [number, number];
  wallHeight: number;
  requiredColor?: string;
  marker?: string;
}

export interface CameraDefinition {
  alpha: number;
  beta: number;
  radius: number;
  target: [number, number, number];
  minRadius?: number;
  maxRadius?: number;
  alphaRange?: number;
  betaRange?: number;
}

export interface LevelScoringConfig {
  weights: ScoreWeights;
  thresholds: GradeThresholds;
}

export interface RecommendedBuild {
  reach: number;
  gripStrength: number;
  note: string;
}

export interface LevelConfig {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  description: string;
  missionType: string;
  difficulty: 1 | 2 | 3;
  locationId: string;
  prerequisite?: string;
  timeLimit: number;
  parTime: number;
  hint: string;
  failureHint: string;
  camera: CameraDefinition;
  toys: ToyDefinition[];
  zones: ZoneDefinition[];
  scoring: LevelScoringConfig;
  unlocks: string[];
  recommended?: RecommendedBuild;
  tutorial?: boolean;
}

export const requiredToys = (level: LevelConfig): ToyDefinition[] =>
  level.toys.filter((toy) => toy.required !== false && Boolean(toy.targetZone));

export const zoneById = (level: LevelConfig, id: string): ZoneDefinition | undefined =>
  level.zones.find((zone) => zone.id === id);

export const levelProgressLabel = (level: LevelConfig): string => {
  const count = requiredToys(level).length;
  return count === 1 ? "1 предмет" : `${count} предмета`;
};
