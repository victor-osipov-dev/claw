import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  PhysicsAggregate,
  type PhysicsAggregateParameters,
} from "@babylonjs/core/Physics/v2/physicsAggregate";
import {
  PhysicsMotionType,
  PhysicsPrestepType,
  PhysicsShapeType,
} from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import type { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { ToyDefinition } from "./LevelConfig";
import type { AssetManager } from "../core/AssetManager";
import { rad } from "../core/Utils";

interface ToyPhysicsConfig {
  shape: PhysicsShapeType;
  radius?: number;
  boxSize?: Vector3;
  capsule?: { radius: number; pointA: Vector3; pointB: Vector3 };
}

const physicsConfigFor = (kind: ToyDefinition["kind"]): ToyPhysicsConfig => {
  switch (kind) {
    case "teddy":
      return { shape: PhysicsShapeType.SPHERE, radius: 0.29 };
    case "ball":
      return { shape: PhysicsShapeType.SPHERE, radius: 0.25 };
    case "star":
      return { shape: PhysicsShapeType.SPHERE, radius: 0.25 };
    case "duck":
      return { shape: PhysicsShapeType.SPHERE, radius: 0.26 };
    case "fragile":
      return { shape: PhysicsShapeType.SPHERE, radius: 0.235 };
    case "heavy":
      return { shape: PhysicsShapeType.BOX, boxSize: new Vector3(0.5, 0.5, 0.5) };
    case "cube":
      return { shape: PhysicsShapeType.BOX, boxSize: new Vector3(0.44, 0.44, 0.44) };
    case "robot":
      return { shape: PhysicsShapeType.BOX, boxSize: new Vector3(0.4, 0.5, 0.34) };
  }
};

export class Toy {
  readonly def: ToyDefinition;
  readonly root: Mesh;
  readonly aggregate: PhysicsAggregate;
  readonly body: PhysicsBody;
  readonly spawnPosition: Vector3;
  readonly spawnRotation: Quaternion;
  readonly grabRadius: number;
  disposed = false;
  lastWrongZoneAt = 0;
  delivered = false;
  private collectObserver: Observer<Scene> | null = null;

  constructor(
    private readonly scene: Scene,
    readonly assets: AssetManager,
    def: ToyDefinition,
  ) {
    this.def = def;
    this.spawnPosition = new Vector3(...def.position);
    this.spawnRotation = Quaternion.RotationYawPitchRoll(def.rotationY ?? 0, 0, 0);
    this.grabRadius =
      def.kind === "cube" || def.kind === "heavy" || def.kind === "robot"
        ? 0.32
        : def.kind === "teddy" || def.kind === "duck"
          ? 0.3
          : 0.26;

    const cfg = physicsConfigFor(def.kind);
    const rootSize =
      cfg.shape === PhysicsShapeType.BOX
        ? cfg.boxSize ?? new Vector3(0.44, 0.44, 0.44)
        : new Vector3(0.56, 0.56, 0.56);

    this.root = MeshBuilder.CreateBox(
      `toy_${def.id}`,
      { width: rootSize.x, height: rootSize.y, depth: rootSize.z },
      scene,
    );
    this.root.position.copyFrom(this.spawnPosition);
    this.root.rotationQuaternion = this.spawnRotation.clone();
    this.root.material = assets.material("toy_core", "#181f2e", { specular: false });
    this.root.visibility = 0;
    this.root.isPickable = false;

    const options: PhysicsAggregateParameters = {
      mass: def.mass,
      friction: 0.62,
      restitution: 0.14,
      startAsleep: false,
    };
    if (cfg.shape === PhysicsShapeType.SPHERE && cfg.radius !== undefined) {
      options.radius = cfg.radius;
    }
    if (cfg.capsule) {
      options.radius = cfg.capsule.radius;
      options.pointA = cfg.capsule.pointA;
      options.pointB = cfg.capsule.pointB;
    }

    this.aggregate = new PhysicsAggregate(this.root, cfg.shape, options, scene);
    this.body = this.aggregate.body;
    this.body.setLinearDamping(0.1);
    this.body.setAngularDamping(0.45);

    this.buildVisual();
  }

  private mat(color: string, emissive = 0, alpha = 1) {
    return this.assets.material(`toy_${this.def.id}`, color, { emissive, alpha });
  }

  private sphere(name: string, diameter: number, position: Vector3, color: string, scale?: Vector3): Mesh {
    const mesh = MeshBuilder.CreateSphere(
      `${this.root.name}_${name}`,
      { diameter, segments: 14 },
      this.scene,
    );
    mesh.parent = this.root;
    mesh.position.copyFrom(position);
    if (scale) mesh.scaling.copyFrom(scale);
    mesh.material = this.mat(color);
    mesh.isPickable = false;
    return mesh;
  }

  private box(
    name: string,
    size: { width: number; height: number; depth: number },
    position: Vector3,
    color: string,
    rotation?: Vector3,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(
      `${this.root.name}_${name}`,
      size,
      this.scene,
    );
    mesh.parent = this.root;
    mesh.position.copyFrom(position);
    if (rotation) mesh.rotation.copyFrom(rotation);
    mesh.material = this.mat(color);
    mesh.isPickable = false;
    return mesh;
  }

  private cone(name: string, diameter: number, height: number, position: Vector3, color: string, rotation?: Vector3): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
      `${this.root.name}_${name}`,
      { diameterTop: 0, diameterBottom: diameter, height, tessellation: 12 },
      this.scene,
    );
    mesh.parent = this.root;
    mesh.position.copyFrom(position);
    if (rotation) mesh.rotation.copyFrom(rotation);
    mesh.material = this.mat(color);
    mesh.isPickable = false;
    return mesh;
  }

  private cylinder(
    name: string,
    diameter: number,
    height: number,
    position: Vector3,
    color: string,
    tessellation = 16,
    rotation?: Vector3,
  ): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
      `${this.root.name}_${name}`,
      { diameter, height, tessellation },
      this.scene,
    );
    mesh.parent = this.root;
    mesh.position.copyFrom(position);
    if (rotation) mesh.rotation.copyFrom(rotation);
    mesh.material = this.mat(color);
    mesh.isPickable = false;
    return mesh;
  }

  private torus(
    name: string,
    diameter: number,
    thickness: number,
    position: Vector3,
    color: string,
    rotation?: Vector3,
  ): Mesh {
    const mesh = MeshBuilder.CreateTorus(
      `${this.root.name}_${name}`,
      { diameter, thickness, tessellation: 18 },
      this.scene,
    );
    mesh.parent = this.root;
    mesh.position.copyFrom(position);
    if (rotation) mesh.rotation.copyFrom(rotation);
    mesh.material = this.mat(color, 0.12);
    mesh.isPickable = false;
    return mesh;
  }

  private buildVisual(): void {
    const c = this.def.color;
    const a = this.def.accent ?? "#ffffff";
    const dark = "#141a26";
    const eye = "#0b0f17";

    switch (this.def.kind) {
      case "teddy": {
        this.sphere("body", 0.42, new Vector3(0, -0.03, 0), c, new Vector3(1, 1.08, 0.95));
        this.sphere("head", 0.3, new Vector3(0, 0.2, 0.02), c, new Vector3(1, 0.95, 0.95));
        this.sphere("earL", 0.13, new Vector3(-0.115, 0.32, 0.02), c);
        this.sphere("earR", 0.13, new Vector3(0.115, 0.32, 0.02), c);
        this.sphere("earInL", 0.065, new Vector3(-0.115, 0.325, 0.075), a);
        this.sphere("earInR", 0.065, new Vector3(0.115, 0.325, 0.075), a);
        this.sphere("muzzle", 0.13, new Vector3(0, 0.17, 0.15), a, new Vector3(1, 0.8, 0.7));
        this.sphere("eyeL", 0.045, new Vector3(-0.062, 0.245, 0.15), eye);
        this.sphere("eyeR", 0.045, new Vector3(0.062, 0.245, 0.15), eye);
        this.sphere("armL", 0.13, new Vector3(-0.205, 0.0, 0.01), c, new Vector3(0.9, 1.3, 0.8));
        this.sphere("armR", 0.13, new Vector3(0.205, 0.0, 0.01), c, new Vector3(0.9, 1.3, 0.8));
        this.sphere("legL", 0.15, new Vector3(-0.11, -0.22, 0.02), c, new Vector3(1, 1.1, 0.9));
        this.sphere("legR", 0.15, new Vector3(0.11, -0.22, 0.02), c, new Vector3(1, 1.1, 0.9));
        this.sphere("bow", 0.12, new Vector3(0, 0.02, 0.15), a, new Vector3(1.4, 0.7, 0.6));
        break;
      }
      case "ball": {
        this.sphere("ball", 0.47, Vector3.Zero(), c);
        this.torus("stripe", 0.48, 0.045, Vector3.Zero(), a, new Vector3(rad(20), rad(25), rad(10)));
        this.torus("stripe2", 0.48, 0.025, Vector3.Zero(), "#ffffff", new Vector3(rad(78), rad(12), 0));
        break;
      }
      case "cube": {
        this.box("cube", { width: 0.42, height: 0.42, depth: 0.42 }, Vector3.Zero(), c);
        this.box("edgeX", { width: 0.44, height: 0.07, depth: 0.07 }, new Vector3(0, 0.19, 0.19), a);
        this.box("edgeY", { width: 0.07, height: 0.44, depth: 0.07 }, new Vector3(0.19, 0, 0.19), a);
        this.box("badge", { width: 0.16, height: 0.16, depth: 0.02 }, new Vector3(0, 0, 0.215), dark);
        this.box("badge2", { width: 0.08, height: 0.08, depth: 0.02 }, new Vector3(0, 0, 0.228), a);
        break;
      }
      case "duck": {
        this.sphere("body", 0.36, new Vector3(0, -0.06, 0), c, new Vector3(1.18, 0.86, 0.94));
        this.sphere("head", 0.27, new Vector3(0, 0.14, 0.07), c);
        this.cone("beak", 0.12, 0.16, new Vector3(0, 0.12, 0.23), a, new Vector3(rad(90), 0, 0));
        this.sphere("eyeL", 0.04, new Vector3(-0.08, 0.19, 0.17), eye);
        this.sphere("eyeR", 0.04, new Vector3(0.08, 0.19, 0.17), eye);
        this.sphere("wingL", 0.2, new Vector3(-0.14, -0.06, 0), a, new Vector3(0.4, 0.8, 0.7));
        this.sphere("wingR", 0.2, new Vector3(0.14, -0.06, 0), a, new Vector3(0.4, 0.8, 0.7));
        break;
      }
      case "heavy": {
        this.box("core", { width: 0.5, height: 0.5, depth: 0.5 }, Vector3.Zero(), c);
        this.box("bandX", { width: 0.52, height: 0.1, depth: 0.52 }, Vector3.Zero(), a);
        this.box("bandZ", { width: 0.52, height: 0.52, depth: 0.1 }, Vector3.Zero(), "#243045");
        for (const [x, z] of [
          [-0.2, -0.2],
          [0.2, -0.2],
          [-0.2, 0.2],
          [0.2, 0.2],
        ] as Array<[number, number]>) {
          this.sphere("bolt", 0.07, new Vector3(x, 0.24, z), "#e7eefb");
        }
        break;
      }
      case "fragile": {
        this.sphere("egg", 0.42, new Vector3(0, 0.01, 0), c, new Vector3(1, 1.3, 1));
        this.torus("band", 0.4, 0.035, new Vector3(0, -0.12, 0), a, new Vector3(rad(15), 0, 0));
        this.sphere("shine", 0.08, new Vector3(-0.1, 0.15, 0.12), "#ffffff");
        this.sphere("crack1", 0.035, new Vector3(0.02, 0.25, 0.13), a);
        this.sphere("crack2", 0.028, new Vector3(0.07, 0.19, 0.14), a);
        break;
      }
      case "star": {
        this.cylinder("core", 0.34, 0.16, Vector3.Zero(), c, 5, new Vector3(rad(90), 0, 0));
        for (let i = 0; i < 5; i++) {
          const angle = (i / 5) * Math.PI * 2;
          this.cone(
            `point${i}`,
            0.16,
            0.18,
            new Vector3(Math.cos(angle) * 0.2, 0.01, Math.sin(angle) * 0.2),
            a,
            new Vector3(rad(90), -angle + Math.PI / 2, 0),
          );
        }
        this.sphere("hub", 0.14, Vector3.Zero(), a);
        break;
      }
      case "robot": {
        this.box("body", { width: 0.32, height: 0.32, depth: 0.26 }, new Vector3(0, -0.1, 0), c);
        this.box("head", { width: 0.26, height: 0.2, depth: 0.22 }, new Vector3(0, 0.14, 0), c);
        this.box("visor", { width: 0.2, height: 0.07, depth: 0.02 }, new Vector3(0, 0.15, 0.12), a);
        this.cylinder("antenna", 0.025, 0.12, new Vector3(0, 0.29, 0), "#9fb2c8");
        this.sphere("tip", 0.06, new Vector3(0, 0.36, 0), a);
        this.box("armL", { width: 0.07, height: 0.25, depth: 0.08 }, new Vector3(-0.19, -0.1, 0), a);
        this.box("armR", { width: 0.07, height: 0.25, depth: 0.08 }, new Vector3(0.19, -0.1, 0), a);
        break;
      }
    }
  }

  get position(): Vector3 {
    return this.root.getAbsolutePosition();
  }

  get velocity(): Vector3 {
    return this.body.getLinearVelocity();
  }

  get speed(): number {
    return this.velocity.length();
  }

  get angularSpeed(): number {
    return this.body.getAngularVelocity().length();
  }

  freeze(): void {
    this.body.setMotionType(PhysicsMotionType.STATIC);
  }

  /** Shrinks into the prize chute, then removes the toy and its body. */
  collect(): void {
    if (this.collectObserver) return;
    this.freeze();
    const start = performance.now();
    this.collectObserver = this.scene.onBeforeRenderObservable.add(() => {
      if (this.disposed) {
        if (this.collectObserver) {
          this.scene.onBeforeRenderObservable.remove(this.collectObserver);
          this.collectObserver = null;
        }
        return;
      }
      const t = Math.min(1, (performance.now() - start) / 420);
      const scale = Math.max(0.02, 1 - t);
      this.root.scaling.set(scale, scale, scale);
      if (t >= 1) {
        if (this.collectObserver) {
          this.scene.onBeforeRenderObservable.remove(this.collectObserver);
          this.collectObserver = null;
        }
        this.dispose();
      }
    });
  }

  unfreeze(): void {
    if (this.body.getMotionType() !== PhysicsMotionType.DYNAMIC) {
      this.body.setMotionType(PhysicsMotionType.DYNAMIC);
    }
  }

  teleport(position: Vector3, rotation?: Quaternion): void {
    this.body.setLinearVelocity(Vector3.Zero());
    this.body.setAngularVelocity(Vector3.Zero());
    this.root.position.copyFrom(position);
    if (rotation) {
      this.root.rotationQuaternion = rotation.clone();
    }
    this.body.setPrestepType(PhysicsPrestepType.TELEPORT);
    this.body.disablePreStep = false;
    setTimeout(() => {
      if (!this.disposed) this.body.disablePreStep = true;
    }, 90);
  }

  respawn(): void {
    this.delivered = false;
    this.unfreeze();
    this.teleport(this.spawnPosition, this.spawnRotation);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.collectObserver) {
      this.scene.onBeforeRenderObservable.remove(this.collectObserver);
      this.collectObserver = null;
    }
    this.aggregate.dispose();
    this.root.dispose();
  }
}
