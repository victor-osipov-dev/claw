import {
  type ClawConfig,
  type ClawPartConfig,
  type PartType,
  createDefaultClaw,
  createPart,
  createTutorialClaw,
  makeClawConfig,
} from "./ClawConfig";
import { clamp, uid } from "../core/Utils";

const PART_TYPES: PartType[] = ["turret", "segment", "joint", "telescopic", "gripper"];

const num = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const str = (value: unknown, fallback: string): string =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;

export interface ClawExport {
  format: "claw-evolution/claw";
  version: 1;
  claw: ClawConfig;
}

export class ClawSerializer {
  static serialize(config: ClawConfig): string {
    const payload: ClawExport = {
      format: "claw-evolution/claw",
      version: 1,
      claw: config,
    };
    return JSON.stringify(payload, null, 2);
  }

  static deserialize(json: string): ClawConfig | null {
    try {
      const parsed = JSON.parse(json) as unknown;
      if (!parsed || typeof parsed !== "object") return null;
      const maybe = parsed as { claw?: unknown; format?: string };
      const raw = maybe.claw ?? parsed;
      return ClawSerializer.normalize(raw);
    } catch {
      return null;
    }
  }

  static normalize(raw: unknown): ClawConfig | null {
    if (!raw || typeof raw !== "object") return null;
    const obj = raw as Record<string, unknown>;
    if (!Array.isArray(obj.parts) || obj.parts.length === 0) return null;

    const parts: ClawPartConfig[] = [];
    for (const rawPart of obj.parts) {
      if (!rawPart || typeof rawPart !== "object") continue;
      const p = rawPart as Record<string, unknown>;
      const type = PART_TYPES.includes(p.type as PartType) ? (p.type as PartType) : null;
      if (!type) continue;
      const base = createPart(type, str(p.variant, "standard"), str(p.id, uid("part")));
      const part: ClawPartConfig = {
        ...base,
        label: str(p.label, base.label),
        length: clamp(num(p.length, base.length), 0, 3),
        mass: clamp(num(p.mass, base.mass), 0.05, 40),
        axis:
          p.axis === "yaw" || p.axis === "pitch" || p.axis === "roll" || p.axis === "fixed"
            ? p.axis
            : base.axis,
        minAngle: clamp(num(p.minAngle, base.minAngle), -Math.PI, Math.PI),
        maxAngle: clamp(num(p.maxAngle, base.maxAngle), -Math.PI, Math.PI),
        angle: num(p.angle, base.angle),
        speed: clamp(num(p.speed, base.speed), 0.1, 4),
        minLength: clamp(num(p.minLength, base.minLength), 0, 2),
        maxLength: clamp(num(p.maxLength, base.maxLength), 0, 2),
        extension: Math.max(0, num(p.extension, base.extension)),
        extensionSpeed: clamp(num(p.extensionSpeed, base.extensionSpeed), 0.05, 2),
        gripStrength: clamp(num(p.gripStrength, base.gripStrength), 0, 90),
        jawWidth: clamp(num(p.jawWidth, base.jawWidth), 0.05, 0.3),
      };
      if (part.type === "turret") part.axis = "yaw";
      if (part.type === "gripper") part.axis = "fixed";
      if (part.type === "telescopic") {
        if (part.maxLength <= part.minLength) part.maxLength = part.minLength + 0.1;
        part.length = clamp(part.length, part.minLength, part.maxLength);
        part.extension = clamp(part.extension, 0, part.maxLength - part.minLength);
      }
      if (part.minAngle >= part.maxAngle) {
        part.minAngle = base.minAngle;
        part.maxAngle = base.maxAngle;
      }
      part.angle = clamp(part.angle, part.minAngle, part.maxAngle);
      parts.push(part);
    }

    if (!parts.length) return null;
    const id = str(obj.id, uid("claw"));
    const name = str(obj.name, "Импортированная клешня");
    const config = makeClawConfig(name, parts, id);
    config.createdAt = num(obj.createdAt, Date.now());
    config.updatedAt = Date.now();
    return config;
  }

  static defaults(): ClawConfig {
    return createDefaultClaw();
  }

  static tutorial(): ClawConfig {
    return createTutorialClaw();
  }
}
