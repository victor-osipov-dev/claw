import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/core/Culling/ray";
import type { CameraDefinition } from "../levels/LevelConfig";
import type { GameSettings } from "../core/Settings";
import { clamp } from "../core/Utils";

export type CameraMode = "menu" | "workshop" | "game";

interface CameraPose {
  alpha: number;
  beta: number;
  radius: number;
  target: Vector3;
}

export class SceneManager {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  readonly stage: TransformNode;
  readonly base: TransformNode;

  private defaultPose: CameraPose;
  private mode: CameraMode = "menu";
  private autoOrbit = true;
  private lastQualityCheck = 0;
  private hardwareScale = 1;
  private baseHardwareScale = 1;
  private settings: GameSettings;
  private resizeHandler: () => void;

  constructor(canvas: HTMLCanvasElement, settings: GameSettings) {
    this.settings = settings;
    this.engine = new Engine(
      canvas,
      true,
      {
        preserveDrawingBuffer: false,
        stencil: true,
        antialias: true,
        powerPreference: "high-performance",
        failIfMajorPerformanceCaveat: false,
      },
      true,
    );

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.025, 0.04, 0.075, 1);
    this.scene.ambientColor = new Color3(0.15, 0.2, 0.3);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.012;
    this.scene.fogColor = new Color3(0.04, 0.06, 0.1);
    this.scene.imageProcessingConfiguration.toneMappingEnabled = true;
    this.scene.imageProcessingConfiguration.exposure = 1.12;
    this.scene.imageProcessingConfiguration.contrast = 1.08;

    this.camera = new ArcRotateCamera(
      "mainCamera",
      Math.PI / 2,
      1.16,
      7.8,
      new Vector3(0, 1.35, 1.6),
      this.scene,
    );
    this.camera.minZ = 0.08;
    this.camera.maxZ = 100;
    this.camera.fov = 0.82;
    this.camera.attachControl(canvas, true);
    this.camera.panningSensibility = 0;
    this.camera.wheelPrecision = 24;
    this.camera.pinchPrecision = 60;
    this.camera.angularSensibilityX = 900;
    this.camera.angularSensibilityY = 900;
    this.camera.inertia = 0.72;
    this.camera.lowerRadiusLimit = 4.2;
    this.camera.upperRadiusLimit = 13;
    this.camera.lowerBetaLimit = 0.55;
    this.camera.upperBetaLimit = 1.48;

    this.defaultPose = {
      alpha: this.camera.alpha,
      beta: this.camera.beta,
      radius: this.camera.radius,
      target: this.camera.target.clone(),
    };

    const hemi = new HemisphericLight("hemi", new Vector3(0.1, 1, 0.15), this.scene);
    hemi.intensity = 0.62;
    hemi.diffuse = new Color3(0.55, 0.7, 0.95);
    hemi.groundColor = new Color3(0.08, 0.1, 0.16);

    const key = new DirectionalLight("key", new Vector3(-0.45, -1, 0.55), this.scene);
    key.position = new Vector3(4, 9, 7);
    key.intensity = 1.55;
    key.diffuse = new Color3(1, 0.96, 0.9);

    const rim = new DirectionalLight("rim", new Vector3(0.6, -0.4, -0.8), this.scene);
    rim.position = new Vector3(-5, 4, -4);
    rim.intensity = 0.7;
    rim.diffuse = new Color3(0.35, 0.65, 1);

    this.stage = new TransformNode("stageRoot", this.scene);
    this.base = new TransformNode("baseRoot", this.scene);

    this.resizeHandler = () => this.engine.resize();
    window.addEventListener("resize", this.resizeHandler);
    window.addEventListener("orientationchange", this.resizeHandler);

    this.applyQuality();
    this.engine.runRenderLoop(() => {
      this.updateAdaptiveQuality();
      this.scene.render();
    });
    this.scene.onBeforeRenderObservable.add(() => {
      const dt = this.engine.getDeltaTime() / 1000;
      if (this.mode === "menu" && this.autoOrbit) {
        this.camera.alpha += dt * 0.09;
      }
    });
    this.camera.lowerAlphaLimit = null;
    this.camera.upperAlphaLimit = null;
  }

  get canvas(): HTMLCanvasElement {
    return this.engine.getRenderingCanvas() as HTMLCanvasElement;
  }

  setSettings(settings: GameSettings): void {
    this.settings = settings;
    this.applyQuality();
    this.camera.wheelPrecision = 26 / Math.max(0.35, settings.cameraSensitivity);
    this.camera.pinchPrecision = 64 / Math.max(0.35, settings.cameraSensitivity);
  }

  applyQuality(): void {
    const quality = this.settings.quality;
    if (quality === "high") {
      this.baseHardwareScale = 0.9;
    } else if (quality === "low") {
      this.baseHardwareScale = 1.45;
    } else {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.baseHardwareScale = dpr > 1.5 ? 1 / 1.35 : 1;
    }
    this.hardwareScale = this.baseHardwareScale;
    this.engine.setHardwareScalingLevel(this.hardwareScale);
    this.engine.resize();
  }

  private updateAdaptiveQuality(): void {
    if (!this.settings.adaptiveResolution || this.settings.quality !== "auto") return;
    const now = performance.now();
    if (now - this.lastQualityCheck < 2200) return;
    this.lastQualityCheck = now;
    const fps = this.engine.getFps();
    if (fps < 42) {
      this.hardwareScale = Math.min(1.7, this.hardwareScale + 0.08);
      this.engine.setHardwareScalingLevel(this.hardwareScale);
    } else if (fps > 58) {
      this.hardwareScale = Math.max(this.baseHardwareScale, this.hardwareScale - 0.04);
      this.engine.setHardwareScalingLevel(this.hardwareScale);
    }
  }

  setCameraMode(mode: CameraMode, definition?: CameraDefinition): void {
    this.mode = mode;
    this.camera.detachControl();
    this.autoOrbit = mode === "menu";

    if (definition) {
      this.camera.alpha = definition.alpha;
      this.camera.beta = definition.beta;
      this.camera.radius = definition.radius;
      this.camera.target.copyFromFloats(...definition.target);
      this.camera.lowerRadiusLimit = definition.minRadius ?? 4.5;
      this.camera.upperRadiusLimit = definition.maxRadius ?? 12;
      const alphaRange = definition.alphaRange ?? 0.4;
      this.camera.lowerAlphaLimit = definition.alpha - alphaRange;
      this.camera.upperAlphaLimit = definition.alpha + alphaRange;
      const betaRange = definition.betaRange ?? 0.3;
      this.camera.lowerBetaLimit = Math.max(0.45, definition.beta - betaRange);
      this.camera.upperBetaLimit = Math.min(1.52, definition.beta + betaRange);
      this.defaultPose = {
        alpha: definition.alpha,
        beta: definition.beta,
        radius: definition.radius,
        target: new Vector3(...definition.target),
      };
    } else if (mode === "workshop") {
      this.camera.alpha = Math.PI / 2 + 0.5;
      this.camera.beta = 1.05;
      this.camera.radius = 8.4;
      this.camera.target.copyFromFloats(0, 1.5, 1.2);
      this.camera.lowerRadiusLimit = 3.4;
      this.camera.upperRadiusLimit = 15;
      this.camera.lowerAlphaLimit = Math.PI / 2 - 0.85;
      this.camera.upperAlphaLimit = Math.PI / 2 + 1.35;
      this.camera.lowerBetaLimit = 0.35;
      this.camera.upperBetaLimit = 1.48;
      this.defaultPose = {
        alpha: Math.PI / 2 + 0.5,
        beta: 1.05,
        radius: 8.4,
        target: new Vector3(0, 1.5, 1.2),
      };
    } else if (mode === "menu") {
      this.camera.alpha = Math.PI / 2 - 0.5;
      this.camera.beta = 1.12;
      this.camera.radius = 8.8;
      this.camera.target.copyFromFloats(0, 1.55, 1.45);
      this.camera.lowerRadiusLimit = 4.5;
      this.camera.upperRadiusLimit = 13;
      this.camera.lowerAlphaLimit = null as unknown as number;
      this.camera.upperAlphaLimit = null as unknown as number;
      this.camera.lowerBetaLimit = 0.55;
      this.camera.upperBetaLimit = 1.45;
      this.defaultPose = {
        alpha: Math.PI / 2 - 0.5,
        beta: 1.12,
        radius: 8.8,
        target: new Vector3(0, 1.55, 1.45),
      };
    }

    if (definition || mode !== "menu") {
      this.camera.attachControl(this.canvas, true);
    }
    this.camera.inertia = 0.6;
    this.camera.wheelPrecision = 26 / Math.max(0.35, this.settings.cameraSensitivity);
  }

  setDefaultRadius(radius: number): void {
    this.defaultPose.radius = radius;
  }

  resetCamera(): void {
    this.camera.alpha = this.defaultPose.alpha;
    this.camera.beta = this.defaultPose.beta;
    this.camera.radius = this.defaultPose.radius;
    this.camera.target.copyFrom(this.defaultPose.target);
  }

  setZoomLimits(min: number, max: number): void {
    this.camera.lowerRadiusLimit = min;
    this.camera.upperRadiusLimit = max;
  }

  getFps(): number {
    return this.engine.getFps();
  }

  clampCamera(): void {
    this.camera.beta = clamp(this.camera.beta, 0.4, 1.5);
  }

  dispose(): void {
    window.removeEventListener("resize", this.resizeHandler);
    window.removeEventListener("orientationchange", this.resizeHandler);
    this.scene.dispose();
    this.engine.dispose();
  }
}
