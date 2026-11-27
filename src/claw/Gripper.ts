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
  PhysicsShapeBox,
  PhysicsShapeCapsule,
} from "@babylonjs/core/Physics/v2/physicsShape";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { PhysicsMaterial } from "@babylonjs/core/Physics/v2/physicsMaterial";
import type { ClawPartConfig } from "./ClawConfig";
import type { AssetManager } from "../core/AssetManager";
import { clamp, lerp } from "../core/Utils";

export interface GripperContact {
  position: Vector3;
  /** 0 = finger tip, 1 = finger base, 2 = palm */
  kind: number;
}

/**
 * Two-finger gripper. The finger transforms are driven kinematically, while
 * held objects stay dynamic and are connected by GrabSystem forces.
 */
export class Gripper {
  readonly pivot: TransformNode;
  readonly anchor: TransformNode;
  fingerLeft!: TransformNode;
  fingerRight!: TransformNode;
  readonly tipLeft: TransformNode;
  readonly tipRight: TransformNode;
  readonly meshes: Mesh[] = [];
  readonly gripStrength: number;
  readonly jawWidth: number;

  private readonly scene: Scene;
  private readonly assets: AssetManager;
  private readonly bodies: PhysicsBody[] = [];
  private closure = 0;
  private targetClosure = 0;
  private warningGiven = false;
  onClosureChanged: ((closure: number) => void) | null = null;

  constructor(
    scene: Scene,
    assets: AssetManager,
    parent: TransformNode,
    config: ClawPartConfig,
    physicsMaterial: PhysicsMaterial | null,
  ) {
    this.scene = scene;
    this.assets = assets;
    this.gripStrength = config.gripStrength;
    this.jawWidth = config.jawWidth;

    this.pivot = new TransformNode(`gripper_${config.id}`, scene);
    this.pivot.parent = parent;
    this.pivot.metadata = { partId: config.id };

    this.buildVisual();
    this.buildPhysics(physicsMaterial);

    this.anchor = new TransformNode(`grip_anchor_${config.id}`, scene);
    this.anchor.parent = this.pivot;
    this.anchor.position.y = 0.24;

    this.tipLeft = new TransformNode(`tip_left_${config.id}`, scene);
    this.tipLeft.parent = this.fingerLeft;
    this.tipLeft.position.y = 0.29;
    this.tipRight = new TransformNode(`tip_right_${config.id}`, scene);
    this.tipRight.parent = this.fingerRight;
    this.tipRight.position.y = 0.29;

    this.applyClosure(0);
    this.clearSelection();
  }

  private addMesh(mesh: Mesh): Mesh {
    mesh.parent = this.pivot;
    mesh.isPickable = true;
    mesh.metadata = { partId: this.pivot.metadata?.partId };
    this.meshes.push(mesh);
    return mesh;
  }

  private buildVisual(): void {
    const bodyMat = this.assets.material("gripper_body", "#3c4b64", { metallic: true });
    const darkMat = this.assets.material("gripper_dark", "#1a2233", { metallic: true });
    const padMat = this.assets.material("gripper_pad", "#ff9a3d", { emissive: 0.18 });
    const accent = this.assets.neon("#4dd7ff");

    const wrist = this.addMesh(
      MeshBuilder.CreateCylinder("grip_wrist", { diameter: 0.2, height: 0.14, tessellation: 18 }, this.scene),
    );
    wrist.position.y = 0.01;
    wrist.material = bodyMat;

    const wristRing = this.addMesh(
      MeshBuilder.CreateTorus("grip_wrist_ring", { diameter: 0.21, thickness: 0.018, tessellation: 22 }, this.scene),
    );
    wristRing.position.y = 0.02;
    wristRing.material = accent;

    const palm = this.addMesh(
      MeshBuilder.CreateBox("grip_palm", { width: 0.34, height: 0.1, depth: 0.22 }, this.scene),
    );
    palm.position.y = 0.1;
    palm.material = bodyMat;

    const palmPlate = this.addMesh(
      MeshBuilder.CreateBox("grip_palm_plate", { width: 0.28, height: 0.03, depth: 0.17 }, this.scene),
    );
    palmPlate.position.y = 0.055;
    palmPlate.material = darkMat;

    const leftBase = new TransformNode("grip_finger_left", this.scene);
    leftBase.parent = this.pivot;
    leftBase.position.set(-this.jawWidth, 0.1, 0);
    this.fingerLeft = leftBase;

    const rightBase = new TransformNode("grip_finger_right", this.scene);
    rightBase.parent = this.pivot;
    rightBase.position.set(this.jawWidth, 0.1, 0);
    this.fingerRight = rightBase;

    for (const [side, node] of [
      [-1, leftBase],
      [1, rightBase],
    ] as Array<[number, TransformNode]>) {
      const finger = MeshBuilder.CreateBox(
        `grip_finger_mesh_${side}`,
        { width: 0.06, height: 0.28, depth: 0.08 },
        this.scene,
      );
      finger.parent = node;
      finger.position.y = 0.14;
      finger.material = bodyMat;
      finger.metadata = { partId: this.pivot.metadata?.partId };
      finger.isPickable = true;
      this.meshes.push(finger);

      const pad = MeshBuilder.CreateBox(
        `grip_pad_${side}`,
        { width: 0.02, height: 0.18, depth: 0.06 },
        this.scene,
      );
      pad.parent = node;
      pad.position.set(side * 0.038, 0.16, 0);
      pad.material = padMat;
      pad.metadata = { partId: this.pivot.metadata?.partId };
      pad.isPickable = true;
      this.meshes.push(pad);
    }
  }

  private buildPhysics(material: PhysicsMaterial | null): void {
    const palmBody = new PhysicsBody(this.pivot, PhysicsMotionType.ANIMATED, false, this.scene);
    const palmShape = new PhysicsShapeBox(
      new Vector3(0, 0.1, 0),
      Quaternion.Identity(),
      new Vector3(0.34, 0.12, 0.22),
      this.scene,
    );
    if (material) palmShape.material = material;
    palmBody.shape = palmShape;
    palmBody.setMassProperties({ mass: 0.8 });
    palmBody.setPrestepType(PhysicsPrestepType.ACTION);
    palmBody.disableSync = true;
    palmBody.disablePreStep = false;
    this.bodies.push(palmBody);

    for (const node of [this.fingerLeft, this.fingerRight]) {
      const body = new PhysicsBody(node, PhysicsMotionType.ANIMATED, false, this.scene);
      const shape = new PhysicsShapeCapsule(
        new Vector3(0, 0.02, 0),
        new Vector3(0, 0.28, 0),
        0.035,
        this.scene,
      );
      if (material) shape.material = material;
      body.shape = shape;
      body.setMassProperties({ mass: 0.12 });
      body.setPrestepType(PhysicsPrestepType.ACTION);
      body.disableSync = true;
      body.disablePreStep = false;
      this.bodies.push(body);
      node.rotationQuaternion = null;
    }
    this.pivot.rotationQuaternion = null;
  }

  get closureAmount(): number {
    return this.closure;
  }

  get isClosed(): boolean {
    return this.closure > 0.94;
  }

  get isClosing(): boolean {
    return this.targetClosure > 0.6 && this.closure < this.targetClosure - 0.02;
  }

  setGripPressed(pressed: boolean): void {
    this.targetClosure = pressed ? 1 : 0;
  }

  setTargetClosure(value: number): void {
    this.targetClosure = clamp(value, 0, 1);
  }

  update(dt: number, speed = 1.65): void {
    const previous = this.closure;
    const maxDelta = speed * dt;
    if (this.closure < this.targetClosure) {
      this.closure = Math.min(this.targetClosure, this.closure + maxDelta);
    } else if (this.closure > this.targetClosure) {
      this.closure = Math.max(this.targetClosure, this.closure - maxDelta);
    }
    if (Math.abs(previous - this.closure) > 0.0005) {
      this.applyClosure(this.closure);
      this.onClosureChanged?.(this.closure);
    }
  }

  private applyClosure(value: number): void {
    const angle = lerp(0.31, -0.38, value);
    this.fingerLeft.rotation.z = angle;
    this.fingerRight.rotation.z = -angle;
  }

  /** Approximate the gap between the fingers in metres. */
  get jawGap(): number {
    const angle = this.fingerLeft.rotation.z;
    const tip = 0.29 * Math.sin(angle);
    return Math.max(0.02, (this.jawWidth + tip) * 2);
  }

  getContactPoints(): GripperContact[] {
    const points: GripperContact[] = [
      { position: this.tipLeft.getAbsolutePosition().clone(), kind: 0 },
      { position: this.tipRight.getAbsolutePosition().clone(), kind: 0 },
      { position: this.anchor.getAbsolutePosition().clone(), kind: 2 },
    ];
    const localMid = new Vector3(0, 0.16, 0);
    const midL = Vector3.TransformCoordinates(localMid, this.fingerLeft.getWorldMatrix());
    const midR = Vector3.TransformCoordinates(localMid, this.fingerRight.getWorldMatrix());
    points.push({ position: midL, kind: 1 });
    points.push({ position: midR, kind: 1 });
    return points;
  }

  setSelected(selected: boolean): void {
    for (const mesh of this.meshes) {
      mesh.renderOverlay = selected;
      mesh.overlayColor = new Color3(0.32, 0.87, 1);
      mesh.overlayAlpha = 0.32;
    }
  }

  clearSelection(): void {
    this.setSelected(false);
  }

  markWarning(): void {
    this.warningGiven = true;
  }

  get hadWarning(): boolean {
    return this.warningGiven;
  }

  setHinted(hinted: boolean): void {
    for (const mesh of this.meshes) {
      mesh.renderOutline = hinted;
      mesh.outlineColor = new Color3(1, 0.82, 0.4);
      mesh.outlineWidth = 0.012;
    }
  }

  dispose(): void {
    for (const body of this.bodies) body.dispose();
    this.pivot.dispose(false, false);
  }
}
