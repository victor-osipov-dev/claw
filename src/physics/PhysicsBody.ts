import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";

export interface StaticBoxOptions {
  name: string;
  position: Vector3;
  size: Vector3;
  rotationY?: number;
  material?: StandardMaterial;
  visible?: boolean;
  parent?: TransformNode;
}

/** Helper for environment collision meshes. */
export class PhysicsBody {
  readonly mesh;
  readonly aggregate: PhysicsAggregate | null;

  constructor(scene: Scene, options: StaticBoxOptions) {
    this.mesh = MeshBuilder.CreateBox(
      options.name,
      { width: options.size.x, height: options.size.y, depth: options.size.z },
      scene,
    );
    this.mesh.position.copyFrom(options.position);
    this.mesh.rotation.y = options.rotationY ?? 0;
    if (options.parent) this.mesh.parent = options.parent;
    if (options.material) this.mesh.material = options.material;
    this.mesh.isVisible = options.visible ?? true;
    this.mesh.isPickable = false;
    this.mesh.receiveShadows = true;

    this.aggregate = new PhysicsAggregate(this.mesh, PhysicsShapeType.BOX, { mass: 0 }, scene);
  }

  dispose(): void {
    this.aggregate?.dispose();
    this.mesh.dispose();
  }
}
