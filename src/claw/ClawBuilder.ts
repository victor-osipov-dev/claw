import {
  CATALOG,
  type CatalogEntry,
  type ClawConfig,
  type ClawPartConfig,
  createPartFromCatalog,
  createDefaultClaw,
  partCurrentLength,
  partLinkLength,
  isJointPart,
} from "./ClawConfig";
import { clamp, rad } from "../core/Utils";

export interface ClawStats {
  reach: number;
  maxReach: number;
  mass: number;
  joints: number;
  gripStrength: number;
  maxLiftKg: number;
  partCount: number;
}

export interface ClawValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: ClawStats;
}

export const MAX_PARTS = 10;
export const MAX_JOINTS = 8;

/** Returns labels of parts that are present in the build but not unlocked yet. */
export const getLockedParts = (
  config: ClawConfig,
  unlocked: ReadonlySet<string>,
): string[] => {
  const locked: string[] = [];
  for (const part of config.parts) {
    let unlockId: string | null = null;
    if (part.type === "telescopic") unlockId = "telescopic";
    if (part.type === "gripper" && part.variant === "power") unlockId = "grip_power";
    if (part.type === "gripper" && part.variant === "precision") unlockId = "grip_precision";
    if (part.type === "joint" && part.variant === "servo") unlockId = "servo";
    if (part.type === "segment" && part.variant === "carbon") unlockId = "carbon";
    if (unlockId && !unlocked.has(unlockId)) locked.push(part.label);
  }
  return locked;
};

export const getClawStats = (config: ClawConfig): ClawStats => {
  let reach = 0;
  let maxReach = 0;
  let mass = 0;
  let joints = 0;
  let gripStrength = 0;

  for (const part of config.parts) {
    reach += partCurrentLength(part);
    if (part.type === "telescopic") {
      maxReach += part.maxLength;
    } else {
      maxReach += partLinkLength(part);
    }
    mass += part.mass;
    if (isJointPart(part)) joints++;
    if (part.type === "gripper") gripStrength = part.gripStrength;
  }

  return {
    reach,
    maxReach,
    mass,
    joints,
    gripStrength,
    maxLiftKg: gripStrength / 9.81,
    partCount: config.parts.length,
  };
};

export const validateClaw = (config: ClawConfig): ClawValidation => {
  const errors: string[] = [];
  const warnings: string[] = [];
  const stats = getClawStats(config);

  if (!config.parts.length) {
    errors.push("Конструкция пуста.");
  } else {
    const first = config.parts[0];
    const last = config.parts[config.parts.length - 1];
    if (first.type !== "turret") errors.push("Первым элементом должно быть основание.");
    if (last.type !== "gripper") errors.push("Конструкция должна заканчиваться захватом.");
    if (config.parts.filter((p) => p.type === "turret").length !== 1) {
      errors.push("В конструкции должно быть ровно одно основание.");
    }
    if (config.parts.filter((p) => p.type === "gripper").length > 1) {
      errors.push("Можно установить только один захват.");
    }
    if (!config.parts.some((p) => p.type === "segment" || p.type === "telescopic")) {
      errors.push("Нужен хотя бы один соединительный сегмент.");
    }
    if (config.parts.length > MAX_PARTS) {
      errors.push(`Максимум деталей в конструкции: ${MAX_PARTS}.`);
    }
    if (stats.joints > MAX_JOINTS) {
      errors.push(`Максимум управляемых суставов: ${MAX_JOINTS}.`);
    }
    const telescopeCount = config.parts.filter((p) => p.type === "telescopic").length;
    if (stats.joints + telescopeCount > 8) {
      errors.push("Максимум 8 управляемых каналов (суставы и телескопы вместе).");
    }
  }

  for (const part of config.parts) {
    if (part.type === "segment" && (part.length < 0.35 || part.length > 2.1)) {
      errors.push(`«${part.label}»: длина штанги должна быть от 0.35 до 2.1 м.`);
    }
    if (part.type === "telescopic") {
      if (part.minLength < 0.3 || part.maxLength > 1.6) {
        errors.push(`«${part.label}»: диапазон телескопа должен быть в пределах 0.3–1.6 м.`);
      }
      if (part.minLength >= part.maxLength) {
        errors.push(`«${part.label}»: минимальная длина должна быть меньше максимальной.`);
      }
    }
    if (isJointPart(part)) {
      if (part.minAngle >= part.maxAngle) {
        errors.push(`«${part.label}»: минимальный угол должен быть меньше максимального.`);
      }
      if (part.speed < 0.15 || part.speed > 3.5) {
        errors.push(`«${part.label}»: скорость сустава вне допустимого диапазона.`);
      }
    }
    if (part.type === "gripper") {
      if (part.gripStrength < 8) errors.push("Сила захвата слишком мала.");
      if (!Number.isFinite(part.mass) || part.mass <= 0) errors.push("Масса детали должна быть положительной.");
    }
  }

  if (stats.maxReach < 2.45) {
    warnings.push("Вылет клешни меньше 2.45 м — до дальних призов можно не достать.");
  }
  if (stats.maxReach > 5.1) {
    warnings.push("Очень длинная конструкция: управлять ею будет сложнее.");
  }
  if (stats.gripStrength > 0 && stats.gripStrength < 20) {
    warnings.push("Слабая сила захвата: тяжёлые предметы будут выскальзывать.");
  }

  return { valid: errors.length === 0, errors, warnings, stats };
};

const hasUnlocked = (entry: CatalogEntry, unlocked: ReadonlySet<string>): boolean =>
  !entry.unlockId || unlocked.has(entry.unlockId);

const nextLabel = (config: ClawConfig, type: string): string => {
  const labels: Record<string, string> = {
    segment: "Штанга",
    joint: "Сустав",
    telescopic: "Телескоп",
    gripper: "Захват",
    turret: "Основание",
  };
  const base = labels[type] ?? "Деталь";
  const count = config.parts.filter((p) => p.type === type).length;
  return count > 0 ? `${base} ${count + 1}` : base;
};

export const addPartToClaw = (
  config: ClawConfig,
  catalogKey: string,
  unlocked: ReadonlySet<string>,
): { config: ClawConfig; ok: boolean; message?: string } => {
  const entry = CATALOG.find((item) => item.key === catalogKey);
  if (!entry) return { config, ok: false, message: "Деталь не найдена." };
  if (!hasUnlocked(entry, unlocked)) {
    return { config, ok: false, message: "Эта деталь ещё не разблокирована." };
  }

  const next: ClawConfig = JSON.parse(JSON.stringify(config)) as ClawConfig;
  const part = createPartFromCatalog(catalogKey);
  if (!part) return { config, ok: false, message: "Не удалось создать деталь." };

  if (part.type === "gripper") {
    const existingIndex = next.parts.findIndex((p) => p.type === "gripper");
    part.label = entry.name;
    if (existingIndex >= 0) {
      part.id = next.parts[existingIndex].id;
      next.parts[existingIndex] = part;
    } else {
      next.parts.push(part);
    }
  } else {
    if (next.parts.length >= MAX_PARTS) {
      return { config, ok: false, message: `Максимум деталей: ${MAX_PARTS}.` };
    }
    part.label = nextLabel(next, part.type);
    const gripperIndex = next.parts.findIndex((p) => p.type === "gripper");
    if (gripperIndex >= 0) next.parts.splice(gripperIndex, 0, part);
    else next.parts.push(part);
  }

  next.updatedAt = Date.now();
  return { config: next, ok: true };
};

/**
 * Removes a part and every part after it. Because the claw is a chain, all
 * following parts are children of the removed part, so detaching them together
 * keeps the hierarchy consistent.
 */
export const removePartFromClaw = (
  config: ClawConfig,
  partId: string,
): { config: ClawConfig; ok: boolean; removed: number; message?: string } => {
  const index = config.parts.findIndex((p) => p.id === partId);
  if (index < 0) return { config, ok: false, removed: 0, message: "Деталь не найдена." };
  if (index === 0) {
    return { config, ok: false, removed: 0, message: "Основание удалить нельзя. Используйте «Новая конструкция»." };
  }
  const next: ClawConfig = JSON.parse(JSON.stringify(config)) as ClawConfig;
  const removed = next.parts.length - index;
  next.parts.splice(index, removed);
  next.updatedAt = Date.now();
  return { config: next, ok: true, removed };
};

export const movePartInClaw = (
  config: ClawConfig,
  partId: string,
  direction: -1 | 1,
): { config: ClawConfig; ok: boolean } => {
  const index = config.parts.findIndex((p) => p.id === partId);
  const minIndex = 1;
  const maxIndex = config.parts.length - 2;
  if (index < 0 || index < minIndex || index > maxIndex) return { config, ok: false };

  const target = index + direction;
  if (target < minIndex || target > maxIndex) return { config, ok: false };
  if (config.parts[target].type === "turret" || config.parts[target].type === "gripper") {
    return { config, ok: false };
  }

  const next: ClawConfig = JSON.parse(JSON.stringify(config)) as ClawConfig;
  [next.parts[index], next.parts[target]] = [next.parts[target], next.parts[index]];
  next.updatedAt = Date.now();
  return { config: next, ok: true };
};

export const updatePartInClaw = (
  config: ClawConfig,
  partId: string,
  patch: Partial<ClawPartConfig>,
): ClawConfig => {
  const next: ClawConfig = JSON.parse(JSON.stringify(config)) as ClawConfig;
  const part = next.parts.find((p) => p.id === partId);
  if (!part) return config;

  Object.assign(part, patch);

  // Keep values coherent for the builder UI.
  if (part.type === "segment") {
    part.length = clamp(part.length, 0.35, 2.1);
    part.minLength = 0;
    part.maxLength = 0;
    part.extension = 0;
  }
  if (part.type === "telescopic") {
    part.minLength = clamp(part.minLength, 0.3, 1.55);
    part.maxLength = clamp(part.maxLength, part.minLength + 0.05, 1.6);
    part.length = part.minLength;
    part.extension = clamp(part.extension, 0, part.maxLength - part.minLength);
    part.extensionSpeed = clamp(part.extensionSpeed, 0.1, 1.5);
  }
  if (isJointPart(part)) {
    part.minAngle = clamp(part.minAngle, -Math.PI, Math.PI);
    part.maxAngle = clamp(part.maxAngle, -Math.PI, Math.PI);
    if (part.minAngle > part.maxAngle - rad(2)) {
      if (patch.minAngle !== undefined) part.minAngle = part.maxAngle - rad(2);
      else part.maxAngle = part.minAngle + rad(2);
    }
    part.angle = clamp(part.angle, part.minAngle, part.maxAngle);
    part.speed = clamp(part.speed, 0.15, 3.5);
  }
  if (part.type === "turret") {
    part.axis = "yaw";
  }
  if (part.type === "gripper") {
    part.axis = "fixed";
    part.gripStrength = clamp(part.gripStrength, 8, 80);
    part.length = clamp(part.length, 0.18, 0.4);
    part.jawWidth = clamp(part.jawWidth, 0.07, 0.22);
  }

  next.updatedAt = Date.now();
  return next;
};

export const setPartAngle = (config: ClawConfig, partId: string, angle: number): ClawConfig => {
  const part = config.parts.find((p) => p.id === partId);
  if (!part) return config;
  return updatePartInClaw(config, partId, { angle: clamp(angle, part.minAngle, part.maxAngle) });
};

export const setPartExtension = (config: ClawConfig, partId: string, extension: number): ClawConfig => {
  const part = config.parts.find((p) => p.id === partId);
  if (!part) return config;
  return updatePartInClaw(config, partId, {
    extension: clamp(extension, 0, Math.max(0, part.maxLength - part.minLength)),
  });
};

export const createNewClaw = (): ClawConfig => createDefaultClaw();
