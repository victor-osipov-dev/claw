import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";

export interface MaterialOptions {
  emissive?: number;
  alpha?: number;
  specular?: boolean;
  metallic?: boolean;
  backFaceCulling?: boolean;
}

/** Shared materials and small asset helpers. Keeps draw resources reusable. */
export class AssetManager {
  private readonly cache = new Map<string, StandardMaterial>();

  constructor(private readonly scene: Scene) {}

  material(name: string, color: string, options: MaterialOptions = {}): StandardMaterial {
    const key = `${name}|${color}|${options.emissive ?? 0}|${options.alpha ?? 1}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const mat = new StandardMaterial(`mat_${key}`, this.scene);
    const base = Color3.FromHexString(color);
    mat.diffuseColor = base;
    mat.ambientColor = base.scale(0.25);
    mat.specularColor = options.metallic
      ? new Color3(0.55, 0.62, 0.72)
      : options.specular === false
        ? Color3.Black()
        : new Color3(0.22, 0.26, 0.32);
    mat.specularPower = options.metallic ? 64 : 24;
    if (options.emissive) {
      mat.emissiveColor = base.scale(options.emissive);
    }
    if (options.alpha !== undefined && options.alpha < 1) {
      mat.alpha = options.alpha;
      mat.needDepthPrePass = true;
    }
    if (options.backFaceCulling === false) mat.backFaceCulling = false;
    this.cache.set(key, mat);
    return mat;
  }

  glass(): StandardMaterial {
    const cached = this.cache.get("glass");
    if (cached) return cached;
    const mat = new StandardMaterial("mat_glass", this.scene);
    mat.diffuseColor = new Color3(0.36, 0.64, 0.8);
    mat.emissiveColor = new Color3(0.04, 0.12, 0.17);
    mat.specularColor = new Color3(0.9, 0.95, 1);
    mat.specularPower = 128;
    mat.alpha = 0.11;
    mat.backFaceCulling = false;
    mat.needDepthPrePass = true;
    this.cache.set("glass", mat);
    return mat;
  }

  dark(): StandardMaterial {
    return this.material("dark", "#0d1422", { specular: false });
  }

  metal(color = "#39465c"): StandardMaterial {
    return this.material("metal", color, { metallic: true });
  }

  neon(color: string): StandardMaterial {
    return this.material("neon", color, { emissive: 1.1, specular: false });
  }

  label(text: string, color = "#dffaff", background = "#08111e", width = 512, height = 128): StandardMaterial {
    const key = `label|${text}|${color}|${background}|${width}x${height}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const texture = new DynamicTexture(`tex_${key}`, { width, height }, this.scene, false);
    texture.hasAlpha = true;
    const ctx = texture.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.font = `700 ${Math.floor(height * 0.48)}px Segoe UI, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(text, width / 2, height * 0.52);
    texture.update();

    const mat = new StandardMaterial(`mat_${key}`, this.scene);
    mat.diffuseTexture = texture;
    mat.emissiveTexture = texture;
    mat.emissiveColor = new Color3(0.55, 0.65, 0.8);
    mat.specularColor = Color3.Black();
    mat.diffuseColor = new Color3(0.7, 0.8, 0.95);
    mat.disableLighting = false;
    mat.backFaceCulling = true;
    this.cache.set(key, mat);
    return mat;
  }

  dispose(): void {
    for (const mat of this.cache.values()) {
      mat.diffuseTexture?.dispose();
      mat.dispose();
    }
    this.cache.clear();
  }
}
