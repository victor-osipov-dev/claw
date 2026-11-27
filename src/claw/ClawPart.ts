import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import {
  PhysicsMotionType,
  PhysicsPrestepType,
} from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import {
  PhysicsShape,
  PhysicsShapeCapsule,
  PhysicsShapeCylinder,
  PhysicsShapeSphere,
} from "@babylonjs/core/Physics/v2/physicsShape";
import "@babylonjs/core/Rendering/outlineRenderer";
import type { PhysicsMaterial } from "@babylonjs/core/Physics/v2/physicsMaterial";
import type { ClawPartConfig } from "./ClawConfig";
import { partCurrentLength, partTypeLabel } from "./ClawConfig";
import { Joint } from "./Joint";
import type { AssetManager } from "../core/AssetManager";
import { clamp, rad } from "../core/Utils";

export class ClawPart {
  readonly pivot: TransformNode;
  readonly config: ClawPartConfig;
  readonly meshes: Mesh[] = [];
  readonly joint: Joint | null;
  private readonly scene: Scene;
  private readonly assets: AssetManager;
  private readonly body: PhysicsBody | null = null;
  private rod: Mesh | null = null;
  private rodMax = 0;
  private _currentLength: number;
  private accentMaterial;

  constructor(
    scene: Scene,
    assets: AssetManager,
    config: ClawPartConfig,
    physicsMaterial: PhysicsMaterial | null,
    jointIndex: number,
  ) {
    this.scene = scene;
    this.assets = assets;
    this.config = config;
    this.pivot = new TransformNode(`part_${config.id}`, scene);
    this._currentLength = partCurrentLength(config);
    this.accentMaterial = assets.neon("#4dd7ff");

    this.joint = null;
    if (config.axis !== "fixed") {
      this.joint = new Joint(
        config.id,
        config.axis,
        this.pivot,
        config.minAngle,
        config.maxAngle,
        config.speed,
        config.angle,
        jointIndex,
      );
    }

    if (config.type !== "gripper") {
      this.buildVisual();
      this.body = this.buildPhysics(physicsMaterial);
      // Creating the physics body may have replaced the euler rotation with a
      // quaternion; re-apply the initial joint angle afterwards.
      this.joint?.setAngle(this.joint.angle);
    }
    this.pivot.metadata = { partId: config.id };
  }

  get currentLength(): number {
    return this._currentLength;
  }

  get typeLabel(): string {
    return partTypeLabel(this.config);
  }

  private addMesh(mesh: Mesh): Mesh {
    mesh.parent = this.pivot;
    mesh.isPickable = true;
    mesh.metadata = { partId: this.config.id };
    mesh.receiveShadows = true;
    this.meshes.push(mesh);
    return mesh;
  }

  private buildVisual(): void {
    const bodyMat = this.assets.material("claw_body", "#33415a", { metallic: true });
    const darkMat = this.assets.material("claw_dark", "#161d2b", { metallic: true });
    const accent = this.accentMaterial;

    if (this.config.type === "turret") {
      const plate = this.addMesh(
        MeshBuilder.CreateCylinder("turret_plate", { diameter: 0.6, height: 0.12, tessellation: 28 }, this.scene),
      );
      plate.position.y = -0.06;
      plate.material = bodyMat;

      const rotor = this.addMesh(
        MeshBuilder.CreateCylinder("turret_rotor", { diameter: 0.42, height: 0.2, tessellation: 24 }, this.scene),
      );
      rotor.position.y = 0.06;
      rotor.material = darkMat;

      const cap = this.addMesh(
        MeshBuilder.CreateCylinder("turret_cap", { diameter: 0.2, height: 0.1, tessellation: 20 }, this.scene),
      );
      cap.position.y = 0.18;
      cap.material = bodyMat;

      const ring = this.addMesh(
        MeshBuilder.CreateTorus("turret_ring", { diameter: 0.46, thickness: 0.025, tessellation: 32 }, this.scene),
      );
      ring.position.y = 0.12;
      ring.material = accent;
      ring.isPickable = true;

      for (let i = 0; i < 4; i++) {
        const marker = this.addMesh(
          MeshBuilder.CreateBox("turret_mark", { width: 0.1, height: 0.012, depth: 0.02 }, this.scene),
        );
        marker.position.set(Math.cos((i / 4) * Math.PI * 2) * 0.2, 0.0, Math.sin((i / 4) * Math.PI * 2) * 0.2);
        marker.rotation.y = (i / 4) * Math.PI * 2;
        marker.material = accent;
      }
    } else if (this.config.type === "joint") {
      const hinge = this.addMesh(
        MeshBuilder.CreateCylinder(
          "joint_hinge",
          { diameter: 0.2, height: 0.22, tessellation: 20 },
          this.scene,
        ),
      );
      hinge.rotation.z = Math.PI / 2;
      hinge.material = bodyMat;

      const axle = this.addMesh(
        MeshBuilder.CreateCylinder("joint_axle", { diameter: 0.07, height: 0.27, tessellation: 12 }, this.scene),
      );
      axle.rotation.z = Math.PI / 2;
      axle.material = accent;

      const disc = this.addMesh(
        MeshBuilder.CreateTorus("joint_disc", { diameter: 0.19, thickness: 0.018, tessellation: 24 }, this.scene),
      );
      disc.rotation.z = Math.PI / 2;
      disc.material = darkMat;
    } else if (this.config.type === "telescopic") {
      const baseLength = this.config.length;
      const maxLength = Math.max(baseLength + 0.05, this.config.maxLength);

      const sleeve = this.addMesh(
        MeshBuilder.CreateCylinder(
          "tele_sleeve",
          { diameter: 0.145, height: baseLength, tessellation: 16 },
          this.scene,
        ),
      );
      sleeve.position.y = baseLength / 2;
      sleeve.material = bodyMat;

      const rodMesh = this.addMesh(
        MeshBuilder.CreateCylinder(
          "tele_rod",
          { diameter: 0.09, height: maxLength, tessellation: 14 },
          this.scene,
        ),
      );
      rodMesh.position.y = maxLength / 2;
      rodMesh.material = darkMat;
      this.rod = rodMesh;
      this.rodMax = maxLength;

      const collar = this.addMesh(
        MeshBuilder.CreateTorus(
          "tele_collar",
          { diameter: 0.16, thickness: 0.022, tessellation: 22 },
          this.scene,
        ),
      );
      collar.position.y = baseLength;
      collar.material = accent;

      const stripe = this.addMesh(
        MeshBuilder.CreateBox("tele_stripe", { width: 0.025, height: baseLength * 0.65, depth: 0.015 }, this.scene),
      );
      stripe.position.set(0.074, baseLength * 0.48, 0);
      stripe.material = accent;

      this.applyExtension(this.config.extension);
    } else {
      // Straight segment
      const length = Math.max(0.2, this.config.length);
      const beam = this.addMesh(
        MeshBuilder.CreateBox("segment_beam", { width: 0.095, height: length * 0.94, depth: 0.095 }, this.scene),
      );
      beam.position.y = length / 2;
      beam.material = bodyMat;

      const cable = this.addMesh(
        MeshBuilder.CreateBox("segment_cable", { width: 0.02, height: length * 0.78, depth: 0.02 }, this.scene),
      );
      cable.position.set(0.06, length / 2, 0);
      cable.material = darkMat;

      const stripe = this.addMesh(
        MeshBuilder.CreateBox("segment_stripe", { width: 0.012, height: length * 0.5, depth: 0.012 }, this.scene),
      );
      stripe.position.set(-0.055, length / 2, 0);
      stripe.material = accent;

      const knuckle = this.addMesh(
        MeshBuilder.CreateCylinder(
          "segment_knuckle",
          { diameter: 0.18, height: 0.2, tessellation: 18 },
          this.scene,
        ),
      );
      knuckle.rotation.z = Math.PI / 2;
      knuckle.material = darkMat;

      const ring = this.addMesh(
        MeshBuilder.CreateTorus(
          "segment_ring",
          { diameter: 0.17, thickness: 0.018, tessellation: 20 },
          this.scene,
        ),
      );
      ring.rotation.z = Math.PI / 2;
      ring.material = accent;

      const endCap = this.addMesh(
        MeshBuilder.CreateSphere("segment_end", { diameter: 0.15, segments: 12 }, this.scene),
      );
      endCap.position.y = length;
      endCap.material = darkMat;
    }
  }

  private buildPhysics(material: PhysicsMaterial | null): PhysicsBody | null {
    const scene = this.scene;
    const body = new PhysicsBody(this.pivot, PhysicsMotionType.ANIMATED, false, scene);
    let shape: PhysicsShape;
    if (this.config.type === "segment" || this.config.type === "telescopic") {
      const length = Math.max(0.2, this._currentLength);
      shape = new PhysicsShapeCapsule(
        new Vector3(0, 0.03, 0),
        new Vector3(0, length, 0),
        0.075,
        scene,
      );
    } else if (this.config.type === "turret") {
      shape = new PhysicsShapeCylinder(
        new Vector3(0, -0.08, 0),
        new Vector3(0, 0.17, 0),
        0.26,
        scene,
      );
    } else {
      shape = new PhysicsShapeSphere(Vector3.Zero(), 0.13, scene);
    }
    if (material) shape.material = material;
    body.shape = shape;
    body.setMassProperties({ mass: Math.max(0.1, this.config.mass) });
    body.setPrestepType(PhysicsPrestepType.ACTION);
    // The node drives the body; never copy the simulated transform back.
    body.disableSync = true;
    body.disablePreStep = false;
    body.setCollisionCallbackEnabled(false);
    // PhysicsBody creates a rotation quaternion if the node had none. Clear it
    // so the euler joint rotation remains the source of truth.
    this.pivot.rotationQuaternion = null;
    return body;
  }

  applyExtension(extension: number): void {
    if (this.config.type !== "telescopic") return;
    const clamped = clamp(extension, 0, Math.max(0, this.config.maxLength - this.config.length));
    this._currentLength = this.config.length + clamped;
    if (this.rod) {
      const ratio = this._currentLength / Math.max(0.01, this.rodMax);
      this.rod.scaling.y = ratio;
      this.rod.position.y = this._currentLength / 2;
    }
  }

  setSelected(selected: boolean): void {
    for (const mesh of this.meshes) {
      mesh.renderOverlay = selected;
      mesh.overlayColor = new Color3(0.32, 0.87, 1);
      mesh.overlayAlpha = 0.32;
    }
  }

  /** Glow used by the tutorial for hinted parts. */
  setHinted(hinted: boolean): void {
    for (const mesh of this.meshes) {
      mesh.renderOutline = hinted;
      mesh.outlineColor = new Color3(1, 0.82, 0.4);
      mesh.outlineWidth = 0.012;
    }
  }

  dispose(): void {
    this.body?.dispose();
    this.pivot.dispose(false, false);
  }
}

/** Default jaw opening for standard grippers. */
export const DEFAULT_JAW_ANGLE = rad(18);
