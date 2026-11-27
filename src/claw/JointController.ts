import type { ClawPart } from "./ClawPart";
import type { Joint } from "./Joint";
import { clamp, moveTowards } from "../core/Utils";

export interface ControlChannel {
  id: string;
  partId: string;
  kind: "joint" | "telescope";
  label: string;
  shortLabel: string;
  unit: "deg" | "m";
  min: number;
  max: number;
  speed: number;
  value: number;
  jointIndex: number;
}

interface Entry {
  channel: ControlChannel;
  joint?: Joint;
  part?: ClawPart;
}

export interface ChannelMove {
  channel: ControlChannel;
  delta: number;
}

/**
 * Owns all independently controlled joints and telescopic extensions.
 * Input is expressed as a direction per channel; values are speed-limited and
 * clamped by the limits stored on each joint.
 */
export class JointController {
  readonly channels: ControlChannel[] = [];
  private readonly entries = new Map<string, Entry>();
  private readonly inputs = new Map<string, number>();
  private readonly directTargets = new Map<string, number>();
  onMoved: ((move: ChannelMove) => void) | null = null;

  registerJoint(part: ClawPart): ControlChannel | null {
    const joint = part.joint;
    if (!joint) return null;
    const channel: ControlChannel = {
      id: `joint:${part.config.id}`,
      partId: part.config.id,
      kind: "joint",
      label: `${part.config.label} · ${joint.axis === "yaw" ? "поворот" : joint.axis === "roll" ? "вращение" : "сгибание"}`,
      shortLabel: part.config.label,
      unit: "deg",
      min: joint.minAngle,
      max: joint.maxAngle,
      speed: joint.speed,
      value: joint.angle,
      jointIndex: joint.jointIndex,
    };
    this.entries.set(channel.id, { channel, joint, part });
    this.channels.push(channel);
    return channel;
  }

  registerTelescope(part: ClawPart): ControlChannel | null {
    if (part.config.type !== "telescopic") return null;
    const max = Math.max(0, part.config.maxLength - part.config.length);
    const channel: ControlChannel = {
      id: `tele:${part.config.id}`,
      partId: part.config.id,
      kind: "telescope",
      label: `${part.config.label} · выдвижение`,
      shortLabel: `${part.config.label} ↕`,
      unit: "m",
      min: 0,
      max,
      speed: part.config.extensionSpeed,
      value: part.config.extension,
      jointIndex: part.config.axis !== "fixed" ? part.joint?.jointIndex ?? 0 : 0,
    };
    this.entries.set(channel.id, { channel, part });
    this.channels.push(channel);
    return channel;
  }

  setInput(channelId: string, direction: number): void {
    if (Math.abs(direction) < 0.001) {
      this.inputs.delete(channelId);
      return;
    }
    // Manual input takes precedence over a queued slider target.
    this.directTargets.delete(channelId);
    this.inputs.set(channelId, Math.sign(direction));
  }

  clearInputs(): void {
    this.inputs.clear();
  }

  setChannelValue(channelId: string, value: number): void {
    const entry = this.entries.get(channelId);
    if (!entry) return;
    const clamped = clamp(value, entry.channel.min, entry.channel.max);
    const delta = clamped - entry.channel.value;
    entry.channel.value = clamped;
    if (entry.joint) {
      entry.joint.setAngle(clamped);
    } else if (entry.part) {
      entry.part.applyExtension(clamped);
    }
    if (Math.abs(delta) > 0.00001) {
      this.onMoved?.({ channel: entry.channel, delta });
    }
  }

  getChannel(channelId: string): ControlChannel | undefined {
    return this.entries.get(channelId)?.channel;
  }

  getChannelValue(channelId: string): number {
    return this.entries.get(channelId)?.channel.value ?? 0;
  }

  getChannelDirections(): Map<string, number> {
    return new Map(this.inputs);
  }

  update(dt: number): ChannelMove[] {
    const moves: ChannelMove[] = [];

    // Absolute targets (sliders) are still driven at the joint's rated speed.
    for (const [channelId, target] of this.directTargets) {
      const entry = this.entries.get(channelId);
      if (!entry) {
        this.directTargets.delete(channelId);
        continue;
      }
      const { channel, joint, part } = entry;
      const deltaLimit = channel.speed * dt;
      const clampedTarget = clamp(target, channel.min, channel.max);
      const next = moveTowards(channel.value, clampedTarget, deltaLimit);
      const delta = next - channel.value;
      if (Math.abs(delta) > 0.000001) {
        channel.value = next;
        if (joint) joint.setAngle(next);
        else if (part) part.applyExtension(next);
        moves.push({ channel, delta });
      }
      if (Math.abs(clampedTarget - next) < 0.0001) this.directTargets.delete(channelId);
    }

    for (const [channelId, direction] of this.inputs) {
      const entry = this.entries.get(channelId);
      if (!entry) continue;
      const { channel, joint, part } = entry;
      const deltaLimit = channel.speed * dt;
      const next = clamp(channel.value + direction * deltaLimit, channel.min, channel.max);
      const delta = next - channel.value;
      if (Math.abs(delta) < 0.000001) continue;
      channel.value = next;
      if (joint) joint.setAngle(next);
      else if (part) part.applyExtension(next);
      moves.push({ channel, delta });
    }

    for (const move of moves) this.onMoved?.(move);
    return moves;
  }

  /** Queue an absolute value, applied on the next update (used by mobile sliders). */
  queueValue(channelId: string, value: number): void {
    this.directTargets.set(channelId, value);
  }

  resetToConfig(): void {
    for (const entry of this.entries.values()) {
      if (entry.joint) entry.joint.setAngle(entry.part?.config.angle ?? entry.channel.value);
    }
  }

  getChannelCount(): number {
    return this.channels.length;
  }
}
