import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Toy } from "../levels/Toy";
import { clamp } from "../core/Utils";

export type GrabEndReason = "manual" | "slip" | "impact";

export interface GrabEvent {
  toy: Toy;
  reason?: GrabEndReason;
  load?: number;
}

interface HeldObject {
  toy: Toy;
  localOffset: Vector3;
  localRotation: Quaternion;
  strength: number;
  time: number;
  linearDamping: number;
  angularDamping: number;
}

/**
 * Connection between a physically simulated prize and the gripper.
 * The object remains dynamic; forces act like a damped spring clamp whose
 * maximum force is the gripper's rated hold strength. Exceeding that strength
 * causes a real grip failure, not a scripted detach.
 */
export class GrabSystem {
  private held: HeldObject | null = null;
  onGrab: ((event: GrabEvent) => void) | null = null;
  onRelease: ((event: GrabEvent) => void) | null = null;
  onSlip: ((event: GrabEvent) => void) | null = null;

  get isHolding(): boolean {
    return this.held !== null;
  }

  get heldToy(): Toy | null {
    return this.held?.toy ?? null;
  }

  get heldTime(): number {
    return this.held?.time ?? 0;
  }

  get holdStrength(): number {
    return this.held?.strength ?? 0;
  }

  tryGrab(toy: Toy, anchor: TransformNode, strength: number): boolean {
    if (this.held) return false;
    if (toy.delivered) return false;

    const anchorPos = anchor.getAbsolutePosition();
    const anchorRot = anchor.absoluteRotationQuaternion;
    const toyPos = toy.position;
    if (Vector3.Distance(anchorPos, toyPos) > 0.55) return false;
    if (strength <= 0.1) return false;

    const delta = toyPos.subtract(anchorPos);
    const invRot = Quaternion.Inverse(anchorRot);
    const localOffset = Vector3.Zero();
    delta.rotateByQuaternionToRef(invRot, localOffset);
    // Pull the object toward the jaw centre without teleporting it.
    if (localOffset.length() > 0.11) localOffset.normalize().scaleInPlace(0.11);

    const toyRot = toy.root.rotationQuaternion ?? Quaternion.Identity();
    const localRotation = invRot.multiply(toyRot);

    const massProps = toy.body.getMassProperties();
    const bodyMass = massProps.mass ?? toy.def.mass;
    if (!Number.isFinite(bodyMass) || bodyMass <= 0) return false;
    if (bodyMass * 9.81 > strength * 1.02) return false;

    toy.body.setLinearDamping(1.6);
    toy.body.setAngularDamping(2.4);

    this.held = {
      toy,
      localOffset,
      localRotation,
      strength,
      time: 0,
      linearDamping: 0.1,
      angularDamping: 0.45,
    };
    this.onGrab?.({ toy });
    return true;
  }

  update(anchor: TransformNode, dt: number): void {
    const held = this.held;
    if (!held) return;
    const toy = held.toy;
    if (toy.disposed) {
      this.held = null;
      return;
    }
    const step = clamp(dt, 0.001, 0.05);
    held.time += step;

    const anchorPos = anchor.getAbsolutePosition();
    const anchorRot = anchor.absoluteRotationQuaternion;
    const offsetWorld = held.localOffset.clone();
    offsetWorld.rotateByQuaternionToRef(anchorRot, offsetWorld);
    const desiredPos = anchorPos.add(offsetWorld);
    const currentPos = toy.position;
    const error = desiredPos.subtract(currentPos);
    const velocity = toy.body.getLinearVelocity();
    const mass = Math.max(0.05, toy.def.mass);

    // Damped spring plus gravity compensation.
    const spring = error.scale(mass * 190);
    const damping = velocity.scale(-mass * 26);
    const gravityComp = new Vector3(0, mass * 9.81, 0);
    const force = spring.add(damping).add(gravityComp);
    const forceMagnitude = force.length();
    const maxForce = held.strength * 2.5;
    if (forceMagnitude > maxForce && forceMagnitude > 0.00001) {
      force.scaleInPlace(maxForce / forceMagnitude);
    }

    if (error.length() > 0.7) {
      this.end("slip", toy, forceMagnitude);
      return;
    }

    toy.body.applyForce(force, currentPos);

    // Keep the toy's orientation aligned with the gripper without teleporting.
    const desiredRot = anchorRot.multiply(held.localRotation);
    const currentRot = toy.root.rotationQuaternion ?? Quaternion.Identity();
    const qError = desiredRot.multiply(Quaternion.Inverse(currentRot));
    let w = qError.w;
    let x = qError.x;
    let y = qError.y;
    let z = qError.z;
    if (w < 0) {
      w = -w;
      x = -x;
      y = -y;
      z = -z;
    }
    const angle = 2 * Math.acos(clamp(w, -1, 1));
    const sinHalf = Math.sqrt(Math.max(0, 1 - w * w));
    let axis = new Vector3(0, 0, 0);
    if (sinHalf > 0.0001) axis = new Vector3(x / sinHalf, y / sinHalf, z / sinHalf);
    const angularVel = toy.body.getAngularVelocity();
    const torque = axis
      .scale(angle * mass * 26)
      .subtract(angularVel.scale(mass * 7.5));
    const torqueMagnitude = torque.length();
    const maxTorque = held.strength * 0.22;
    if (torqueMagnitude > maxTorque && torqueMagnitude > 0.00001) {
      torque.scaleInPlace(maxTorque / torqueMagnitude);
    }
    toy.body.applyTorque(torque);

    // Hard impacts can exceed the grip even if the spring is still in range.
    if (velocity.length() > 14) {
      this.end("impact", toy, forceMagnitude);
    }
  }

  release(reason: GrabEndReason = "manual"): void {
    if (!this.held) return;
    this.end(reason, this.held.toy, 0);
  }

  private end(reason: GrabEndReason, toy: Toy, load: number): void {
    if (!this.held) return;
    const held = this.held;
    this.held = null;
    if (!toy.disposed) {
      toy.body.setLinearDamping(held.linearDamping);
      toy.body.setAngularDamping(held.angularDamping);
    }
    const event: GrabEvent = { toy, reason, load };
    if (reason === "slip" || reason === "impact") {
      this.onSlip?.(event);
    }
    this.onRelease?.(event);
  }

  dispose(): void {
    if (this.held) {
      const toy = this.held.toy;
      if (!toy.disposed) {
        toy.body.setLinearDamping(0.1);
        toy.body.setAngularDamping(0.45);
      }
      this.held = null;
    }
  }
}
