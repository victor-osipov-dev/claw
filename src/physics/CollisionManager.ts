import type { Scene } from "@babylonjs/core/scene";
import type { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import type { IPhysicsCollisionEvent } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import type { Toy } from "../levels/Toy";

export interface ImpactEvent {
  toy: Toy;
  speed: number;
  otherName: string;
}

/**
 * Tracks hard impacts between prizes and the environment. Used for drop
 * penalties and feedback. Only a handful of dynamic objects exist, so a
 * per-body collision callback is cheap here.
 */
export class CollisionManager {
  private readonly bodyToToy = new Map<PhysicsBody, Toy>();
  private readonly previousSpeeds = new Map<string, number>();
  private readonly observers: Array<() => void> = [];
  private readonly lastImpact = new Map<string, number>();
  onImpact: ((event: ImpactEvent) => void) | null = null;

  constructor(private readonly scene: Scene, toys: Toy[]) {
    for (const toy of toys) {
      this.bodyToToy.set(toy.body, toy);
      toy.body.setCollisionCallbackEnabled(true);
      const observer = toy.body.getCollisionObservable().add((event) => this.handleCollision(event));
      this.observers.push(() => {
        try {
          toy.body.getCollisionObservable().remove(observer);
        } catch {
          // body may already be disposed
        }
      });
    }
  }

  sampleSpeeds(): void {
    for (const toy of this.bodyToToy.values()) {
      if (toy.disposed) continue;
      const speed = toy.speed;
      const previous = this.previousSpeeds.get(toy.def.id) ?? 0;
      this.previousSpeeds.set(toy.def.id, Math.max(previous * 0.85, speed));
    }
  }

  resetSpeed(toyId: string): void {
    this.previousSpeeds.delete(toyId);
  }

  private handleCollision(event: IPhysicsCollisionEvent): void {
    const toyA = this.bodyToToy.get(event.collider);
    const toyB = this.bodyToToy.get(event.collidedAgainst);
    const toy = toyA ?? toyB;
    if (!toy) return;
    const other = toyA ? event.collidedAgainst : event.collider;
    if (!other || this.bodyToToy.has(other)) return;

    const meta = other.transformNode.metadata as { partId?: string; clawRoot?: boolean } | undefined;
    if (meta?.partId || meta?.clawRoot) return;

    const now = performance.now();
    const previousAt = this.lastImpact.get(toy.def.id) ?? 0;
    if (now - previousAt < 650) return;
    this.lastImpact.set(toy.def.id, now);

    const speed = this.previousSpeeds.get(toy.def.id) ?? toy.speed;
    if (speed < 3.4) return;
    this.onImpact?.({
      toy,
      speed,
      otherName: other.transformNode.name,
    });
  }

  dispose(): void {
    for (const remove of this.observers) remove();
    this.observers.length = 0;
    this.bodyToToy.clear();
  }
}
