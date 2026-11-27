import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { SceneManager } from "../core/SceneManager";
import type { AssetManager } from "../core/AssetManager";
import { Claw } from "../claw/Claw";
import type { ClawConfig } from "../claw/ClawConfig";

/** 3D preview used by the workshop. Physics is disabled here. */
export class WorkshopPreview {
  private readonly root: TransformNode;
  private claw: Claw | null = null;
  private config: ClawConfig | null = null;
  private observer: Observer<PointerInfo> | null = null;
  private selectedPartId: string | null = null;
  onSelectPart: ((partId: string | null) => void) | null = null;

  constructor(
    private readonly sceneManager: SceneManager,
    private readonly assets: AssetManager,
  ) {
    const scene = sceneManager.scene;
    this.root = new TransformNode("workshop_root", scene);

    const dark = assets.material("ws_dark", "#0a101c", { specular: false });
    const panel = assets.material("ws_panel", "#141d2e", { specular: false });
    const metal = assets.metal("#4b5b72");
    const cyan = assets.neon("#4dd7ff");
    const pink = assets.neon("#ff4f9a");

    const platform = MeshBuilder.CreateCylinder(
      "ws_platform",
      { diameter: 4.8, height: 0.18, tessellation: 64 },
      scene,
    );
    platform.parent = this.root;
    platform.position.y = -0.1;
    platform.material = panel;
    platform.isPickable = false;

    const ring = MeshBuilder.CreateTorus(
      "ws_ring",
      { diameter: 4.85, thickness: 0.025, tessellation: 64 },
      scene,
    );
    ring.parent = this.root;
    ring.position.y = 0.02;
    ring.material = cyan;
    ring.isPickable = false;

    const innerRing = MeshBuilder.CreateTorus(
      "ws_ring_inner",
      { diameter: 3.2, thickness: 0.012, tessellation: 64 },
      scene,
    );
    innerRing.parent = this.root;
    innerRing.position.y = 0.005;
    innerRing.material = assets.neon("#1b5266");
    innerRing.isPickable = false;

    const grid = MeshBuilder.CreateGround("ws_grid", { width: 10, height: 10 }, scene);
    grid.parent = this.root;
    grid.position.y = -0.2;
    grid.material = dark;
    grid.isPickable = false;

    const pylon = MeshBuilder.CreateBox("ws_pylon", { width: 0.26, height: 3.4, depth: 0.26 }, scene);
    pylon.parent = this.root;
    pylon.position.set(0, 1.4, -0.45);
    pylon.material = metal;
    pylon.isPickable = false;

    const beam = MeshBuilder.CreateBox("ws_beam", { width: 1.6, height: 0.18, depth: 0.3 }, scene);
    beam.parent = this.root;
    beam.position.set(0, 3.1, 0.0);
    beam.material = metal;
    beam.isPickable = false;

    const beamGlow = MeshBuilder.CreateBox("ws_beam_glow", { width: 1.62, height: 0.025, depth: 0.32 }, scene);
    beamGlow.parent = this.root;
    beamGlow.position.set(0, 3.0, 0.0);
    beamGlow.material = pink;
    beamGlow.isPickable = false;

    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const tick = MeshBuilder.CreateBox("ws_tick", { width: 0.32, height: 0.008, depth: 0.02 }, scene);
      tick.parent = this.root;
      tick.position.set(Math.cos(angle) * 2.3, 0.012, Math.sin(angle) * 2.3);
      tick.rotation.y = -angle;
      tick.material = i % 2 === 0 ? cyan : assets.neon("#1d5a70");
      tick.isPickable = false;
    }

    const backPanel = MeshBuilder.CreateBox("ws_back", { width: 7, height: 2.8, depth: 0.1 }, scene);
    backPanel.parent = this.root;
    backPanel.position.set(0, 1.2, -3.2);
    backPanel.material = dark;
    backPanel.isPickable = false;

    for (let i = 0; i < 5; i++) {
      const line = MeshBuilder.CreateBox("ws_back_line", { width: 6.4, height: 0.012, depth: 0.02 }, scene);
      line.parent = this.root;
      line.position.set(0, 0.2 + i * 0.55, -3.14);
      line.material = assets.neon(i % 2 === 0 ? "#123446" : "#361426");
      line.isPickable = false;
    }

    this.observer = scene.onPointerObservable.add((info: PointerInfo) => {
      if (info.type !== PointerEventTypes.POINTERDOWN) return;
      const pick = scene.pick(scene.pointerX, scene.pointerY, (mesh) => Boolean(mesh.metadata?.partId));
      const partId = (pick?.pickedMesh?.metadata as { partId?: string } | undefined)?.partId ?? null;
      if (partId) {
        this.selectedPartId = partId;
        this.claw?.selectPart(partId);
        this.onSelectPart?.(partId);
      }
    });

    sceneManager.camera.target.copyFromFloats(0, 1.55, 0.8);
  }

  setConfig(config: ClawConfig, selectedPartId: string | null = this.selectedPartId): void {
    this.config = config;
    this.claw?.dispose();
    this.claw = new Claw(this.sceneManager.scene, this.assets, config, {
      position: new Vector3(0, 3.0, 0.0),
      physicsEnabled: false,
    });
    this.selectedPartId = selectedPartId && config.parts.some((part) => part.id === selectedPartId)
      ? selectedPartId
      : config.parts[0]?.id ?? null;
    this.claw.selectPart(this.selectedPartId);
    this.claw.onSelectedPartChanged = (partId) => {
      this.selectedPartId = partId;
    };
  }

  getClaw(): Claw | null {
    return this.claw;
  }

  getSelectedPartId(): string | null {
    return this.selectedPartId;
  }

  selectPart(partId: string | null): void {
    this.selectedPartId = partId;
    this.claw?.selectPart(partId);
  }

  setChannelValue(channelId: string, value: number): void {
    this.claw?.setChannelValue(channelId, value);
  }

  getChannel(channelId: string): import("../claw/JointController").ControlChannel | undefined {
    return this.claw?.channels.find((channel) => channel.id === channelId);
  }

  resetCamera(): void {
    this.sceneManager.resetCamera();
  }

  dispose(): void {
    if (this.observer) this.sceneManager.scene.onPointerObservable.remove(this.observer);
    this.observer = null;
    this.claw?.dispose();
    this.claw = null;
    this.root.dispose(false, false);
  }
}
