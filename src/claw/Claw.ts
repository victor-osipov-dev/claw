import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { PhysicsMaterial } from "@babylonjs/core/Physics/v2/physicsMaterial";
import { ClawPart } from "./ClawPart";
import { Gripper } from "./Gripper";
import { JointController, type ControlChannel } from "./JointController";
import type { ClawConfig } from "./ClawConfig";
import type { AssetManager } from "../core/AssetManager";
import type { ChannelMove } from "./JointController";

export interface ClawOptions {
  position: Vector3;
  physicsEnabled: boolean;
  getPhysicsMaterial?: () => PhysicsMaterial | null;
}

export class Claw {
  readonly root: TransformNode;
  readonly parts: ClawPart[] = [];
  readonly controller = new JointController();
  gripper: Gripper | null = null;
  readonly config: ClawConfig;
  onChannelMoved: ((move: ChannelMove) => void) | null = null;
  onSelectedPartChanged: ((partId: string | null) => void) | null = null;
  private selectedPartId: string | null = null;
  private readonly scene: Scene;
  private readonly assets: AssetManager;

  constructor(scene: Scene, assets: AssetManager, config: ClawConfig, options: ClawOptions) {
    this.scene = scene;
    this.assets = assets;
    this.config = config;
    this.root = new TransformNode(`claw_${config.id}`, scene);
    this.root.position.copyFrom(options.position);
    this.root.metadata = { clawRoot: true };

    const physicsMaterial = options.physicsEnabled ? options.getPhysicsMaterial?.() ?? null : null;
    let jointIndex = 0;
    let parent: TransformNode = this.root;

    for (let i = 0; i < config.parts.length; i++) {
      const partConfig = config.parts[i];
      const part = new ClawPart(
        scene,
        assets,
        partConfig,
        physicsMaterial,
        partConfig.axis !== "fixed" ? jointIndex++ : 0,
      );
      part.pivot.parent = parent;
      if (i > 0) {
        const previous = this.parts[i - 1];
        part.pivot.position.y = previous.currentLength;
      }
      this.parts.push(part);
      // For a telescope the extension is the primary control (R/F), so it is
      // registered before the hinge joint that also belongs to this part.
      if (partConfig.type === "telescopic") this.controller.registerTelescope(part);
      this.controller.registerJoint(part);

      if (partConfig.type === "gripper") {
        // Gripper is created once; parts after it are not allowed by validation.
        this.gripper = new Gripper(
          scene,
          assets,
          part.pivot,
          partConfig,
          physicsMaterial,
        );
      }
      parent = part.pivot;
    }

    this.controller.onMoved = (move) => this.onChannelMoved?.(move);
    this.update(0);
    this.selectPart(config.parts[0]?.id ?? null);
  }

  get channels(): ControlChannel[] {
    return this.controller.channels;
  }

  get selectedPart(): string | null {
    return this.selectedPartId;
  }

  get partCount(): number {
    return this.parts.length;
  }

  getChannel(channelId: string): ControlChannel | undefined {
    return this.controller.getChannel(channelId);
  }

  setChannelInput(channelId: string, direction: number): void {
    this.controller.setInput(channelId, direction);
  }

  clearInputs(): void {
    this.controller.clearInputs();
  }

  setChannelValue(channelId: string, value: number): void {
    this.controller.setChannelValue(channelId, value);
  }

  setGripPressed(pressed: boolean): void {
    this.gripper?.setGripPressed(pressed);
  }

  get gripStrength(): number {
    return this.gripper?.gripStrength ?? 0;
  }

  get gripClosure(): number {
    return this.gripper?.closureAmount ?? 0;
  }

  get jawGap(): number {
    return this.gripper?.jawGap ?? 0;
  }

  update(dt: number): void {
    this.controller.update(dt);
    for (let i = 0; i < this.parts.length - 1; i++) {
      this.parts[i + 1].pivot.position.y = this.parts[i].currentLength;
    }
    // Kinematic physics bodies read absolute transforms during the physics
    // pre-step, which happens before rendering. Update the chain explicitly.
    this.root.computeWorldMatrix(true);
    for (const part of this.parts) {
      part.pivot.computeWorldMatrix(true);
    }
    if (this.gripper) {
      this.gripper.update(dt, 1.7);
      this.gripper.fingerLeft.computeWorldMatrix(true);
      this.gripper.fingerRight.computeWorldMatrix(true);
      this.gripper.anchor.computeWorldMatrix(true);
    }
  }

  getAnchorPosition(): Vector3 {
    return this.gripper?.anchor.getAbsolutePosition().clone() ?? this.parts[this.parts.length - 1]?.pivot.getAbsolutePosition().clone() ?? this.root.getAbsolutePosition().clone();
  }

  getAnchorNode(): TransformNode | null {
    return this.gripper?.anchor ?? null;
  }

  getContactPoints(): Vector3[] {
    return this.gripper?.getContactPoints().map((point) => point.position) ?? [];
  }

  selectPart(partId: string | null): void {
    this.selectedPartId = partId;
    for (const part of this.parts) {
      part.setSelected(part.config.id === partId);
    }
    if (this.gripper) {
      const gripperPart = this.parts.find((part) => part.config.type === "gripper");
      this.gripper.setSelected(partId !== null && gripperPart?.config.id === partId);
    }
    this.onSelectedPartChanged?.(partId);
  }

  hintPart(partId: string | null): void {
    for (const part of this.parts) {
      part.setHinted(part.config.id === partId);
    }
    if (this.gripper) {
      const gripperPart = this.parts.find((part) => part.config.type === "gripper");
      this.gripper.setHinted(partId !== null && gripperPart?.config.id === partId);
    }
  }

  hintChannel(channelId: string | null): void {
    if (!channelId) {
      this.hintPart(null);
      return;
    }
    const channel = this.controller.getChannel(channelId);
    this.hintPart(channel?.partId ?? null);
  }

  getPartById(partId: string): ClawPart | undefined {
    return this.parts.find((part) => part.config.id === partId);
  }

  getMeshesForSelection(): Array<import("@babylonjs/core/Meshes/mesh").Mesh> {
    const meshes = this.parts.flatMap((part) => part.meshes);
    if (this.gripper) meshes.push(...this.gripper.meshes);
    return meshes;
  }

  getTotalLength(): number {
    return this.parts.reduce((sum, part) => sum + part.currentLength, 0);
  }

  dispose(): void {
    this.gripper?.dispose();
    for (const part of this.parts) part.dispose();
    this.root.dispose(false, false);
  }
}
