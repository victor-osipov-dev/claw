import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import type { AssetManager } from "../core/AssetManager";
import type { LevelConfig, ZoneDefinition } from "./LevelConfig";
import { CLAW_MACHINE_GEOMETRY } from "./locations/clawMachine";
import { Toy } from "./Toy";
import { rad } from "../core/Utils";

export interface ZoneRuntime {
  def: ZoneDefinition;
  center: Vector3;
  halfX: number;
  halfZ: number;
  topY: number;
}

export interface LevelWorld {
  level: LevelConfig;
  root: TransformNode;
  mountPosition: Vector3;
  zones: ZoneRuntime[];
  toys: Toy[];
  lights: PointLight[];
  dispose(): void;
}

export class LevelLoader {
  static load(scene: Scene, assets: AssetManager, level: LevelConfig): LevelWorld {
    const root = new TransformNode(`level_${level.id}`, scene);
    const lights: PointLight[] = [];

    const dark = assets.material("cab_dark", "#121a2a", { specular: false });
    const panel = assets.material("cab_panel", "#1a2438", { specular: false });
    const metal = assets.metal("#56657c");
    const floorMat = assets.material("bin_floor", "#223049", { specular: false });
    const neonCyan = assets.neon("#4dd7ff");
    const neonPink = assets.neon("#ff4f9a");
    const neonAmber = assets.neon("#ffd166");
    const glass = assets.glass();

    const staticBox = (
      name: string,
      size: [number, number, number],
      position: [number, number, number],
      material = dark,
      visible = true,
      parent: TransformNode = root,
    ): Mesh => {
      const mesh = MeshBuilder.CreateBox(
        name,
        { width: size[0], height: size[1], depth: size[2] },
        scene,
      );
      mesh.parent = parent;
      mesh.position.copyFromFloats(...position);
      mesh.material = material;
      mesh.isPickable = true;
      mesh.isVisible = visible;
      const agg = new PhysicsAggregate(mesh, PhysicsShapeType.BOX, { mass: 0 }, scene);
      (mesh as Mesh & { _aggregate?: PhysicsAggregate })._aggregate = agg;
      return mesh;
    };

    const decoBox = (
      name: string,
      size: [number, number, number],
      position: [number, number, number],
      material = panel,
      parent: TransformNode = root,
    ): Mesh => {
      const mesh = MeshBuilder.CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
      mesh.parent = parent;
      mesh.position.copyFromFloats(...position);
      mesh.material = material;
      mesh.isPickable = false;
      return mesh;
    };

    const geo = CLAW_MACHINE_GEOMETRY;

    // Outside floor / arcade hall
    const hallFloor = MeshBuilder.CreateBox(
      "hall_floor",
      { width: 34, height: 0.3, depth: 30 },
      scene,
    );
    hallFloor.parent = root;
    hallFloor.position.set(0, -0.78, 2);
    hallFloor.material = assets.material("hall_floor", "#080c14", { specular: false });
    hallFloor.isPickable = false;

    for (let i = 0; i < 7; i++) {
      const strip = MeshBuilder.CreateBox(
        `hall_line_${i}`,
        { width: 34, height: 0.012, depth: 0.02 },
        scene,
      );
      strip.parent = root;
      strip.position.set(0, -0.62, -6 + i * 3.2);
      strip.material = assets.neon(i % 2 === 0 ? "#1a7fa0" : "#7a1f4c");
      strip.isPickable = false;
    }

    const backdrop = MeshBuilder.CreateBox("hall_backdrop", { width: 30, height: 11, depth: 0.4 }, scene);
    backdrop.parent = root;
    backdrop.position.set(0, 4, -7.5);
    backdrop.material = assets.material("hall_backdrop", "#070b13", { specular: false });
    backdrop.isPickable = false;

    for (let i = 0; i < 6; i++) {
      const x = -11 + i * 4.4;
      decoBox(`bg_machine_${i}`, [2.6, 3.6, 1.2], [x, 1.4, -6.7], assets.material("bg_machine", "#0e1626", { specular: false }));
      decoBox(`bg_screen_${i}`, [1.8, 1.1, 0.04], [x, 2.25, -6.05], assets.material("bg_screen", i % 2 === 0 ? "#12384a" : "#3a1230", { emissive: 0.35 }));
      decoBox(`bg_glow_${i}`, [2.6, 0.05, 0.04], [x, 0.55, -6.05], i % 2 === 0 ? neonCyan : neonPink);
    }

    // Cabinet base
    decoBox("cabinet_plinth", [5.3, 0.42, 3.35], [0, -0.5, 1.72], dark);
    decoBox("cabinet_plinth_glow", [5.32, 0.035, 3.37], [0, -0.72, 1.72], neonCyan);
    for (const [x, z] of [
      [-2.3, 0.4],
      [2.3, 0.4],
      [-2.3, 3.0],
      [2.3, 3.0],
    ] as Array<[number, number]>) {
      decoBox("foot", [0.25, 0.3, 0.25], [x, -0.82, z], metal);
    }

    // Inner pit floor and walls
    staticBox("pit_floor", [4.95, 0.26, 2.7], [0, -0.1, 1.74], floorMat);
    staticBox("back_wall", [5.1, 3.6, 0.12], [0, 1.85, geo.backZ - 0.06], panel);
    staticBox("left_wall", [0.12, 3.6, 2.85], [geo.sideX, 1.85, 1.74], panel);
    staticBox("right_wall", [0.12, 3.6, 2.85], [-geo.sideX, 1.85, 1.74], panel);
    staticBox("front_glass", [5.02, 3.36, 0.05], [0, 1.8, geo.frontZ], glass);
    staticBox("top_beam", [5.1, 0.14, 2.9], [0, 3.66, 1.74], panel);

    // Floor grid accents
    for (let i = 0; i < 7; i++) {
      const strip = MeshBuilder.CreateBox(`floor_line_z_${i}`, { width: 4.65, height: 0.01, depth: 0.018 }, scene);
      strip.parent = root;
      strip.position.set(0, 0.01, 0.65 + i * 0.36);
      strip.material = assets.neon(i % 2 === 0 ? "#153b4e" : "#3a1728");
      strip.isPickable = false;
    }

    // Cabinet frame accents
    decoBox("frame_left", [0.12, 3.7, 0.12], [-2.51, 1.8, geo.frontZ], metal);
    decoBox("frame_right", [0.12, 3.7, 0.12], [2.51, 1.8, geo.frontZ], metal);
    decoBox("frame_top", [5.2, 0.12, 0.12], [0, 3.62, geo.frontZ], metal);
    decoBox("frame_bottom", [5.2, 0.18, 0.14], [0, 0.1, geo.frontZ + 0.02], metal);
    decoBox("neon_left", [0.05, 3.2, 0.05], [-2.43, 1.8, geo.frontZ + 0.08], neonCyan);
    decoBox("neon_right", [0.05, 3.2, 0.05], [2.43, 1.8, geo.frontZ + 0.08], neonPink);

    // Top marquee
    decoBox("marquee", [5.2, 0.52, 0.3], [0, 3.95, geo.frontZ + 0.02], dark);
    decoBox("marquee_glow", [5.24, 0.04, 0.32], [0, 3.68, geo.frontZ + 0.03], neonPink);
    const sign = MeshBuilder.CreatePlane("marquee_sign", { width: 3.6, height: 0.38 }, scene);
    sign.parent = root;
    sign.position.set(0, 3.98, geo.frontZ + 0.18);
    sign.rotation.y = Math.PI;
    const signMat = assets.label("CLAW EVOLUTION", "#eafcff", "#0b1a2a", 1024, 128);
    signMat.backFaceCulling = false;
    sign.material = signMat;
    sign.isPickable = false;

    // Gantry / mount
    decoBox("gantry", [5.0, 0.12, 0.24], [0, 3.3, geo.backZ + 0.2], metal);
    decoBox("mount_bracket", [0.42, 0.28, 0.42], [geo.mount[0], geo.mount[1] + 0.16, geo.mount[2]], metal);
    decoBox("mount_glow", [0.46, 0.035, 0.46], [geo.mount[0], geo.mount[1] + 0.03, geo.mount[2]], neonAmber);
    const mountRing = MeshBuilder.CreateTorus(
      "mount_ring",
      { diameter: 0.7, thickness: 0.025, tessellation: 24 },
      scene,
    );
    mountRing.parent = root;
    mountRing.position.set(geo.mount[0], geo.mount[1] + 0.01, geo.mount[2]);
    mountRing.material = neonAmber;
    mountRing.rotation.x = Math.PI / 2;
    mountRing.isPickable = false;

    // Lights inside cabinet
    const lightL = new PointLight("light_cyan", new Vector3(-2.0, 2.4, 2.75), scene);
    lightL.diffuse = assets.material("light_cyan_ref", "#4dd7ff").diffuseColor;
    lightL.intensity = 0.55;
    lightL.range = 8;
    lights.push(lightL);
    const lightR = new PointLight("light_pink", new Vector3(2.0, 2.3, 2.7), scene);
    lightR.diffuse = assets.material("light_pink_ref", "#ff4f9a").diffuseColor;
    lightR.intensity = 0.5;
    lightR.range = 8;
    lights.push(lightR);
    const prizeLight = new PointLight("light_prize", new Vector3(0, 2.9, 1.9), scene);
    prizeLight.diffuse = assets.material("light_prize_ref", "#cfe8ff").diffuseColor;
    prizeLight.intensity = 0.6;
    prizeLight.range = 6;
    lights.push(prizeLight);

    // Bins
    const zones: ZoneRuntime[] = [];
    for (const zone of level.zones) {
      const center = new Vector3(...zone.position);
      const halfX = zone.size[0] / 2;
      const halfZ = zone.size[1] / 2;
      const wallT = 0.055;
      const wallMat = assets.material(`zone_wall_${zone.id}`, zone.color, { emissive: 0.22 });
      const wallTop = assets.material(`zone_top_${zone.id}`, zone.color, { emissive: 0.9 });

      const wallY = center.y + zone.wallHeight / 2;
      const frontZ = center.z + halfZ + wallT / 2;
      const backZ = center.z - halfZ - wallT / 2;
      const leftX = center.x - halfX - wallT / 2;
      const rightX = center.x + halfX + wallT / 2;

      staticBox(`${zone.id}_back`, [zone.size[0] + wallT * 2, zone.wallHeight, wallT], [center.x, wallY, backZ], wallMat);
      staticBox(`${zone.id}_front`, [zone.size[0] + wallT * 2, zone.wallHeight, wallT], [center.x, wallY, frontZ], wallMat);
      staticBox(`${zone.id}_left`, [wallT, zone.wallHeight, zone.size[1]], [leftX, wallY, center.z], wallMat);
      staticBox(`${zone.id}_right`, [wallT, zone.wallHeight, zone.size[1]], [rightX, wallY, center.z], wallMat);
      decoBox(`${zone.id}_trim_back`, [zone.size[0] + wallT * 2.4, 0.02, wallT * 1.6], [center.x, center.y + zone.wallHeight + 0.01, backZ], wallTop);
      decoBox(`${zone.id}_trim_front`, [zone.size[0] + wallT * 2.4, 0.02, wallT * 1.6], [center.x, center.y + zone.wallHeight + 0.01, frontZ], wallTop);

      // Inner marker plate
      const plate = MeshBuilder.CreatePlane(`${zone.id}_label`, { width: 0.5, height: 0.16 }, scene);
      plate.parent = root;
      plate.position.set(center.x, center.y + 0.14, frontZ + wallT / 2 + 0.005);
      plate.rotation.y = Math.PI;
      const labelMat = assets.label(zone.marker ?? zone.label, zone.color, "#08111e", 512, 160);
      labelMat.backFaceCulling = false;
      plate.material = labelMat;
      plate.isPickable = false;

      // A small arrow on the floor pointing into the bin.
      const arrow = MeshBuilder.CreatePlane(`${zone.id}_arrow`, { width: 0.3, height: 0.3 }, scene);
      arrow.parent = root;
      arrow.position.set(center.x, center.y + 0.012, center.z + halfZ + 0.36);
      arrow.rotation.x = Math.PI / 2;
      const arrowMat = assets.material(`zone_arrow_${zone.id}`, zone.color, { emissive: 0.8 });
      arrowMat.backFaceCulling = false;
      arrow.material = arrowMat;
      arrow.isPickable = false;

      zones.push({
        def: zone,
        center,
        halfX,
        halfZ,
        topY: center.y + zone.wallHeight,
      });
    }

    // Toys
    const toys = level.toys.map((def) => new Toy(scene, assets, def));

    return {
      level,
      root,
      mountPosition: new Vector3(...geo.mount),
      zones,
      toys,
      lights,
      dispose(): void {
        for (const toy of toys) toy.dispose();
        for (const light of lights) light.dispose();
        root.dispose(false, false);
      },
    };
  }
}

export const zoneContains = (zone: ZoneRuntime, point: Vector3, margin = 0.02): boolean => {
  const insideX = Math.abs(point.x - zone.center.x) <= Math.max(0.02, zone.halfX - margin);
  const insideZ = Math.abs(point.z - zone.center.z) <= Math.max(0.02, zone.halfZ - margin);
  const insideY = point.y <= zone.topY + 0.6 && point.y >= zone.center.y - 0.2;
  return insideX && insideZ && insideY;
};

export const zoneAccuracy = (zone: ZoneRuntime, point: Vector3): number => {
  const dx = point.x - zone.center.x;
  const dz = point.z - zone.center.z;
  const radius = Math.max(zone.halfX, zone.halfZ);
  const dist = Math.sqrt(dx * dx + dz * dz);
  return Math.max(0, Math.min(1, 1 - dist / Math.max(0.08, radius)));
};

/** Kept for future locations that need custom turntable angles. */
export const turntableAngle = (index: number): number => rad(index * 15);
