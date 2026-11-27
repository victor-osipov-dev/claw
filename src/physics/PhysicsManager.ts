import HavokPhysics from "@babylonjs/havok";
import havokWasmUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import "@babylonjs/core/Physics/physicsEngineComponent";

export class PhysicsManager {
  static plugin: HavokPlugin | null = null;
  static ready = false;

  static async initialize(scene: Scene): Promise<HavokPlugin> {
    if (PhysicsManager.plugin) return PhysicsManager.plugin;

    const havok = await HavokPhysics({
      locateFile: () => havokWasmUrl,
    });
    const plugin = new HavokPlugin(true, havok);
    scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
    // Fixed 60 Hz simulation with catch-up sub-steps, so game logic and
    // physics stay deterministic even when a frame takes longer.
    scene.getPhysicsEngine()?.setTimeStep(1 / 60);
    scene.getPhysicsEngine()?.setSubTimeStep(1000 / 60);
    plugin.setVelocityLimits(28, 18);

    PhysicsManager.plugin = plugin;
    PhysicsManager.ready = true;
    return plugin;
  }

  static isReady(): boolean {
    return PhysicsManager.ready;
  }

  static isWebGPUAvailable(): boolean {
    return typeof navigator !== "undefined" && "gpu" in navigator;
  }
}
