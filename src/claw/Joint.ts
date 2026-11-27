import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { clamp, moveTowards } from "../core/Utils";
import type { JointAxis } from "./ClawConfig";

export class Joint {
  private _angle: number;
  readonly jointIndex: number;

  constructor(
    readonly partId: string,
    readonly axis: Exclude<JointAxis, "fixed">,
    readonly node: TransformNode,
    readonly minAngle: number,
    readonly maxAngle: number,
    readonly speed: number,
    initialAngle: number,
    jointIndex: number,
  ) {
    this._angle = clamp(initialAngle, minAngle, maxAngle);
    this.jointIndex = jointIndex;
    this.apply();
  }

  get angle(): number {
    return this._angle;
  }

  setAngle(value: number): number {
    const next = clamp(value, this.minAngle, this.maxAngle);
    const delta = next - this._angle;
    this._angle = next;
    this.apply();
    return delta;
  }

  move(direction: number, dt: number): number {
    if (Math.abs(direction) < 0.001) return 0;
    const target = this._angle + Math.sign(direction) * this.speed * dt;
    const next = clamp(target, this.minAngle, this.maxAngle);
    const delta = next - this._angle;
    this._angle = next;
    this.apply();
    return delta;
  }

  private apply(): void {
    switch (this.axis) {
      case "yaw":
        this.node.rotation.y = this._angle;
        break;
      case "pitch":
        this.node.rotation.x = this._angle;
        break;
      case "roll":
        this.node.rotation.z = this._angle;
        break;
    }
  }

  /** Used by the workshop to animate a joint without exceeding the limits. */
  approach(target: number, dt: number, rate = 6): number {
    return this.setAngle(moveTowards(this._angle, clamp(target, this.minAngle, this.maxAngle), rate * dt));
  }
}
