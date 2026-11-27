import { rad } from "../core/Utils";

export type PartType = "turret" | "segment" | "joint" | "telescopic" | "gripper";
export type JointAxis = "yaw" | "pitch" | "roll" | "fixed";
export type GripperVariant = "standard" | "power" | "precision";

export interface ClawPartConfig {
  id: string;
  type: PartType;
  variant: string;
  label: string;
  /** Fixed link length in metres (for telescopic this is the retracted length). */
  length: number;
  mass: number;
  /** Rotation axis of the joint at this part's base. */
  axis: JointAxis;
  minAngle: number;
  maxAngle: number;
  angle: number;
  /** rad / s */
  speed: number;
  minLength: number;
  maxLength: number;
  extension: number;
  extensionSpeed: number;
  gripStrength: number;
  jawWidth: number;
}

export interface ClawConfig {
  id: string;
  name: string;
  parts: ClawPartConfig[];
  createdAt: number;
  updatedAt: number;
}

export interface CatalogEntry {
  key: string;
  type: PartType;
  variant: string;
  name: string;
  description: string;
  icon: string;
  unlockId?: string;
  section: "links" | "joints" | "grippers";
}

export const PART_UNLOCK_LABELS: Record<string, string> = {
  telescopic: "Телескопическая штанга",
  grip_power: "Усиленный захват",
  grip_precision: "Прецизионный захват",
  servo: "Сервопривод",
  carbon: "Облегчённая штанга",
};

export const CATALOG: CatalogEntry[] = [
  {
    key: "segment",
    type: "segment",
    variant: "standard",
    name: "Прямая штанга",
    description: "Прочное звено с регулируемой длиной.",
    icon: "━",
    section: "links",
  },
  {
    key: "segment_light",
    type: "segment",
    variant: "carbon",
    name: "Облегчённая штанга",
    description: "Карбоновая штанга: меньше масса, та же длина.",
    icon: "╍",
    unlockId: "carbon",
    section: "links",
  },
  {
    key: "telescopic",
    type: "telescopic",
    variant: "standard",
    name: "Телескопическая штанга",
    description: "Выдвигается во время игры. R / F.",
    icon: "↕",
    unlockId: "telescopic",
    section: "links",
  },
  {
    key: "joint",
    type: "joint",
    variant: "standard",
    name: "Вращательный сустав",
    description: "Дополнительная степень свободы без длины.",
    icon: "◉",
    section: "joints",
  },
  {
    key: "servo",
    type: "joint",
    variant: "servo",
    name: "Сервопривод",
    description: "Быстрый и точный сустав с широкими углами.",
    icon: "⌁",
    unlockId: "servo",
    section: "joints",
  },
  {
    key: "gripper_standard",
    type: "gripper",
    variant: "standard",
    name: "Двухпалый захват",
    description: "Базовый захват. Сила удержания 18 Н.",
    icon: "⋈",
    section: "grippers",
  },
  {
    key: "gripper_power",
    type: "gripper",
    variant: "power",
    name: "Усиленный захват",
    description: "Широкие губки и сила удержания 44 Н.",
    icon: "⫶",
    unlockId: "grip_power",
    section: "grippers",
  },
  {
    key: "gripper_precision",
    type: "gripper",
    variant: "precision",
    name: "Прецизионный захват",
    description: "Узкие губки, сила 32 Н и повышенная точность.",
    icon: "⌖",
    unlockId: "grip_precision",
    section: "grippers",
  },
];

export const getCatalogEntry = (key: string): CatalogEntry | undefined =>
  CATALOG.find((entry) => entry.key === key);

const baseNames: Record<string, string> = {
  turret: "Основание",
  segment: "Штанга",
  joint: "Сустав",
  telescopic: "Телескоп",
  gripper: "Захват",
};

export const createPart = (type: PartType, variant = "standard", id?: string): ClawPartConfig => {
  const part: ClawPartConfig = {
    id: id ?? `part_${Math.random().toString(36).slice(2, 9)}`,
    type,
    variant,
    label: baseNames[type] ?? "Деталь",
    length: 0,
    mass: 0.5,
    axis: "fixed",
    minAngle: 0,
    maxAngle: 0,
    angle: 0,
    speed: 1.2,
    minLength: 0,
    maxLength: 0,
    extension: 0,
    extensionSpeed: 0.5,
    gripStrength: 0,
    jawWidth: 0.12,
  };

  switch (type) {
    case "turret":
      part.mass = 3.2;
      part.axis = "yaw";
      part.minAngle = rad(-175);
      part.maxAngle = rad(175);
      part.angle = 0;
      part.speed = 1.8;
      break;
    case "segment":
      part.length = 1.8;
      part.mass = 1.15;
      part.axis = "pitch";
      part.minAngle = rad(8);
      part.maxAngle = rad(169);
      part.angle = rad(22);
      part.speed = 1.15;
      if (variant === "carbon") {
        part.label = "Лёгкая штанга";
        part.mass = 0.7;
        part.axis = "pitch";
      }
      break;
    case "joint":
      part.mass = 0.55;
      part.axis = "pitch";
      part.minAngle = rad(-80);
      part.maxAngle = rad(80);
      part.angle = 0;
      part.speed = 1.5;
      if (variant === "servo") {
        part.label = "Сервопривод";
        part.mass = 0.75;
        part.minAngle = rad(-110);
        part.maxAngle = rad(110);
        part.speed = 2.5;
      }
      break;
    case "telescopic":
      part.mass = 1.25;
      part.length = 0.75;
      part.minLength = 0.45;
      part.maxLength = 1.3;
      part.extension = 0;
      part.extensionSpeed = 0.5;
      part.axis = "pitch";
      part.minAngle = rad(8);
      part.maxAngle = rad(169);
      part.angle = rad(18);
      part.speed = 1.05;
      break;
    case "gripper":
      part.mass = 0.9;
      part.length = 0.26;
      part.axis = "fixed";
      part.gripStrength = 18;
      part.jawWidth = 0.12;
      if (variant === "power") {
        part.label = "Усиленный захват";
        part.mass = 1.35;
        part.gripStrength = 44;
        part.jawWidth = 0.16;
      } else if (variant === "precision") {
        part.label = "Прецизионный захват";
        part.mass = 1.0;
        part.gripStrength = 32;
        part.jawWidth = 0.1;
      }
      break;
  }

  return part;
};

export const createPartFromCatalog = (key: string): ClawPartConfig | null => {
  const entry = getCatalogEntry(key);
  if (!entry) return null;
  return createPart(entry.type, entry.variant);
};

export const createTurret = (): ClawPartConfig => createPart("turret");

export const createGripper = (variant = "standard"): ClawPartConfig => createPart("gripper", variant);

export const makeClawConfig = (name: string, parts: ClawPartConfig[], id?: string): ClawConfig => {
  const now = Date.now();
  return {
    id: id ?? `claw_${Math.random().toString(36).slice(2, 9)}`,
    name,
    parts,
    createdAt: now,
    updatedAt: now,
  };
};

export const createDefaultClaw = (id?: string): ClawConfig => {
  const turret = createTurret();
  const arm1 = createPart("segment");
  arm1.label = "Плечо";
  arm1.length = 1.8;
  arm1.angle = rad(126);

  const arm2 = createPart("segment");
  arm2.label = "Предплечье";
  arm2.length = 1.25;
  arm2.angle = rad(12);

  const gripper = createGripper("standard");
  return makeClawConfig("Стандарт", [turret, arm1, arm2, gripper], id);
};

export const createTutorialClaw = (): ClawConfig => {
  const turret = createTurret();
  const arm1 = createPart("segment");
  arm1.label = "Плечо";
  arm1.length = 1.55;
  arm1.angle = rad(126);

  const arm2 = createPart("segment");
  arm2.label = "Предплечье";
  arm2.length = 0.95;
  arm2.angle = rad(10);

  const telescope = createPart("telescopic");
  telescope.label = "Телескоп";
  telescope.length = 0.6;
  telescope.extension = 0.1;
  telescope.minLength = 0.45;
  telescope.maxLength = 1.25;
  telescope.angle = rad(8);

  const gripper = createGripper("standard");
  return makeClawConfig("Учебная клешня", [turret, arm1, arm2, telescope, gripper]);
};

export const cloneClawConfig = (config: ClawConfig, newId = false): ClawConfig => {
  const clone: ClawConfig = JSON.parse(JSON.stringify(config)) as ClawConfig;
  if (newId) {
    clone.id = `claw_${Math.random().toString(36).slice(2, 9)}`;
    clone.name = `${config.name} (копия)`;
    clone.createdAt = Date.now();
  }
  clone.updatedAt = Date.now();
  return clone;
};

/** The length of the link between this part's pivot and the next pivot. */
export const partLinkLength = (part: ClawPartConfig): number => {
  if (part.type === "segment" || part.type === "telescopic" || part.type === "gripper") {
    return part.length;
  }
  return 0;
};

export const partCurrentLength = (part: ClawPartConfig): number => {
  if (part.type === "telescopic") {
    return part.length + Math.max(0, part.extension);
  }
  return partLinkLength(part);
};

export const isJointPart = (part: ClawPartConfig): boolean => part.axis !== "fixed";

export const jointAxisLabel = (axis: JointAxis): string => {
  switch (axis) {
    case "yaw":
      return "Поворот";
    case "pitch":
      return "Сгибание";
    case "roll":
      return "Осевое вращение";
    default:
      return "Фиксировано";
  }
};

export const partTypeLabel = (part: ClawPartConfig): string => {
  switch (part.type) {
    case "turret":
      return "основание";
    case "segment":
      return "штанга";
    case "joint":
      return part.variant === "servo" ? "сервопривод" : "сустав";
    case "telescopic":
      return "телескоп";
    case "gripper":
      return "захват";
  }
};
