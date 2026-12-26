import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  AnchorId,
  CardOrientation,
  FinishId,
  ImageFitMode,
  MetalId,
} from "../config/hackathonConfig";
import { parseCssColorRgb, rgbTupleToRgba } from "../utils/canvasHelpers";

export interface LanyardCanvasProps {
  frontImage: string;
  backImage: string;
  strapImage?: string;
  imageFit?: ImageFitMode;
  cardColor?: string;
  orientation?: CardOrientation;
  finish?: FinishId;
  cornerRadius?: number;
  size?: number;
  anchor?: AnchorId;
  strapLength?: number;
  strapColor?: string;
  strapWidth?: number;
  metal?: MetalId;
  gravity?: number;
  damping?: number;
  elasticity?: number;
  breeze?: number;
  interactive?: boolean;
  intro?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

interface CardDimensions {
  width: number;
  height: number;
  radius: number;
  slot: { width: number; height: number; y: number };
  ringY: number;
  hangY: number;
}

interface FinishPreset {
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  foil: number;
  anisotropy: number;
}

interface PhysicsBody {
  position: THREE.Vector3;
  previous: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  previousQuaternion: THREE.Quaternion;
  angular: THREE.Vector3;
  mass: number;
  inverseInertia: THREE.Vector3;
  hang: THREE.Vector3;
}

interface GrabState {
  local: THREE.Vector3;
  rotation: THREE.Quaternion;
  reach: number;
  from: THREE.Vector3;
  target: THREE.Vector3;
}

interface PhysicsState {
  nodes: THREE.Vector3[];
  previous: THREE.Vector3[];
  velocities: THREE.Vector3[];
  lengths: Float64Array;
  impulses: Float64Array;
  rest: number;
  anchor: THREE.Vector3;
  body: PhysicsBody;
  grab: GrabState | null;
  turn: number;
  twist: number;
  twistRaw: number;
  calm: number;
}

const CARD_SIZES: Record<CardOrientation, [number, number]> = {
  portrait: [1.6, 2.25],
  landscape: [2.25, 1.6],
};

const ANCHOR_X: Record<AnchorId, number> = {
  left: 0.27,
  center: 0.5,
  right: 0.73,
};

const FINISH_PRESETS: Record<FinishId, FinishPreset> = {
  default: {
    roughness: 0.62,
    metalness: 0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.35,
    foil: 0,
    anisotropy: 0,
  },
  glossy: {
    roughness: 0.42,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    foil: 0,
    anisotropy: 0,
  },
  matte: {
    roughness: 0.85,
    metalness: 0,
    clearcoat: 0,
    clearcoatRoughness: 0.6,
    foil: 0,
    anisotropy: 0,
  },
  holographic: {
    roughness: 0.3,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    foil: 1,
    anisotropy: 0,
  },
  metallic: {
    roughness: 0.36,
    metalness: 0.75,
    clearcoat: 0.5,
    clearcoatRoughness: 0.18,
    foil: 0,
    anisotropy: 0.7,
  },
};

const METAL_PRESETS: Record<MetalId, { color: string; roughness: number }> = {
  silver: { color: "#d9dce2", roughness: 0.16 },
  gold: { color: "#e4b965", roughness: 0.2 },
  graphite: { color: "#4d4f55", roughness: 0.28 },
};

const STRAP_U_PROFILE = [0, 0.07, 0.93, 1];
const STRAP_CROSS_ANGLES = [-0.95, -0.28, 0.28, 0.95];
const STRAP_SEGMENTS = 72;
const FIXED_SUBSTEP = 1 / 960;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function seededRand(seedVal: number): () => number {
  let s = seedVal >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

function addRoundedRectToPath(
  path: THREE.Path,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  const k = 0.4477 * rad;
  path.moveTo(x + rad, y);
  path.lineTo(x + w - rad, y);
  path.bezierCurveTo(x + w - k, y, x + w, y + k, x + w, y + rad);
  path.lineTo(x + w, y + h - rad);
  path.bezierCurveTo(x + w, y + h - k, x + w - k, y + h, x + w - rad, y + h);
  path.lineTo(x + rad, y + h);
  path.bezierCurveTo(x + k, y + h, x, y + h - k, x, y + h - rad);
  path.lineTo(x, y + rad);
  path.bezierCurveTo(x, y + k, x + k, y, x + rad, y);
}

function computeCardDimensions(
  orientation: CardOrientation,
  cornerRadius: number,
): CardDimensions {
  const [width, height] = CARD_SIZES[orientation] || CARD_SIZES.portrait;
  const radius = lerp(0.03, 0.2 * Math.min(width, height), clamp(cornerRadius, 0, 1));
  const ringY = height / 2 - 0.055;
  return {
    width,
    height,
    radius,
    slot: { width: 0.34, height: 0.07, y: height / 2 - 0.13 },
    ringY,
    hangY: ringY + 0.095,
  };
}

function createClaspGeometry(strapSpan: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const w = 1.16 * strapSpan;
  addRoundedRectToPath(shape, -w / 2 + 0.014, -0.061, w - 0.028, 0.122, 0.024);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 6,
    curveSegments: 10,
  });
  geom.translate(0, 0, -0.01);
  return geom;
}

function loadTexImage(
  cache: Map<string, Promise<HTMLImageElement | null>>,
  src: string,
): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  const hit = cache.get(src);
  if (hit) return hit;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  cache.set(src, p);
  return p;
}

function paintCardSurface(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | null,
  bgColor: [number, number, number],
  fit: ImageFitMode,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = rgbTupleToRgba(bgColor);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!img) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const scale =
    fit === "contain"
      ? Math.min(canvas.width / img.width, canvas.height / img.height)
      : Math.max(canvas.width / img.width, canvas.height / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
}

const SCRATCH = {
  a: new THREE.Vector3(),
  b: new THREE.Vector3(),
  c: new THREE.Vector3(),
  d: new THREE.Vector3(),
  e: new THREE.Vector3(),
  f: new THREE.Vector3(),
  g: new THREE.Vector3(),
  pin: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  r: new THREE.Quaternion(),
};

function applyInverseInertia(
  body: PhysicsBody,
  worldVec: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  SCRATCH.r.copy(body.quaternion).invert();
  out.copy(worldVec).applyQuaternion(SCRATCH.r);
  out.set(
    out.x * body.inverseInertia.x,
    out.y * body.inverseInertia.y,
    out.z * body.inverseInertia.z,
  );
  return out.applyQuaternion(body.quaternion);
}

function integrateQuaternion(q: THREE.Quaternion, delta: THREE.Vector3): void {
  const { x, y, z, w } = q;
  q.x += 0.5 * (delta.x * w + delta.y * z - delta.z * y);
  q.y += 0.5 * (delta.y * w + delta.z * x - delta.x * z);
  q.z += 0.5 * (delta.z * w + delta.x * y - delta.y * x);
  q.w += 0.5 * (-delta.x * x - delta.y * y - delta.z * z);
  q.normalize();
}

function effectiveMassAt(
  body: PhysicsBody,
  arm: THREE.Vector3,
  dir: THREE.Vector3,
): number {
  const torque = SCRATCH.c.crossVectors(arm, dir);
  return 1 / body.mass + torque.dot(applyInverseInertia(body, torque, SCRATCH.d));
}

function applyImpulseAt(
  body: PhysicsBody,
  arm: THREE.Vector3,
  impulse: THREE.Vector3,
): void {
  body.position.addScaledVector(impulse, 1 / body.mass);
  integrateQuaternion(
    body.quaternion,
    applyInverseInertia(body, SCRATCH.e.crossVectors(arm, impulse), SCRATCH.f),
  );
}

function solveRopeConstraint(
  sim: PhysicsState,
  segIdx: number,
  dt: number,
  params: {
    hold: number;
    stiffness: number;
    spring: number;
    bandDamping: number;
  },
): void {
  const { nodes, body } = sim;
  const pA = nodes[segIdx];
  const invMassA = 20 * (segIdx !== 0 ? 1 : 0);
  const toBody = segIdx === 3;
  const arm = SCRATCH.g;
  let pB = nodes[segIdx + 1];
  if (toBody) {
    arm.copy(body.hang).applyQuaternion(body.quaternion);
    pB = SCRATCH.b.copy(body.position).add(arm);
  }
  const diff = SCRATCH.a.subVectors(pB, pA);
  const dist = diff.length();
  const stretch = dist - sim.rest;
  if (stretch <= 0 || dist < 1e-9) return;
  const dir = diff.divideScalar(dist);
  const invMassB = toBody ? effectiveMassAt(body, arm, dir) : 20;
  const rate = (dist - sim.lengths[segIdx]) / dt;
  const impulse =
    (params.hold * Math.tanh((params.stiffness * stretch) / params.hold) +
      params.spring * stretch +
      params.bandDamping * Math.max(0, rate)) *
      dt *
      dt -
    sim.impulses[segIdx];
  if (impulse <= 0) return;
  const clamped = Math.min(stretch / (invMassA + invMassB), impulse);
  sim.impulses[segIdx] += clamped;
  if (invMassA) pA.addScaledVector(dir, clamped * invMassA);
  if (toBody) {
    applyImpulseAt(body, arm, dir.multiplyScalar(-clamped));
  } else {
    pB.addScaledVector(dir, -clamped * invMassB);
  }
}

function solveGrabPin(
  body: PhysicsBody,
  grab: GrabState,
  targetWorld: THREE.Vector3,
): void {
  const worldArm = SCRATCH.g.copy(grab.local).applyQuaternion(body.quaternion);
  const err = SCRATCH.a.copy(targetWorld).sub(body.position).sub(worldArm);
  const len = err.length();
  if (len < 1e-9) return;
  const dir = err.divideScalar(len);
  const imp = len / effectiveMassAt(body, worldArm, dir);
  applyImpulseAt(body, worldArm, dir.multiplyScalar(imp));
}

function resetSimulation(
  sim: PhysicsState,
  dims: CardDimensions,
  dropIntro: boolean,
): void {
  const { nodes, previous, velocities, body, anchor } = sim;
  nodes[0].copy(anchor);
  for (let i = 1; i <= 4; i++) {
    nodes[i].copy(nodes[i - 1]);
    if (dropIntro) nodes[i].x += sim.rest;
    else nodes[i].y -= sim.rest;
  }
  body.quaternion.identity();
  if (dropIntro) {
    body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  }
  body.hang.set(0, dims.hangY, 0);
  const worldHang = SCRATCH.a.copy(body.hang).applyQuaternion(body.quaternion);
  body.position.copy(nodes[4]).sub(worldHang);
  body.previous.copy(body.position);
  body.previousQuaternion.copy(body.quaternion);
  body.velocity.set(0, 0, 0);
  body.angular.set(0, 0, 0);
  for (let i = 0; i <= 4; i++) {
    previous[i].copy(nodes[i]);
    velocities[i].set(0, 0, 0);
  }
  sim.lengths.fill(sim.rest);
  sim.turn = 0;
  sim.twist = 0;
  sim.twistRaw = 0;
  sim.calm = 0;
}

export const LanyardCanvas: React.FC<LanyardCanvasProps> = (props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef<Required<Omit<LanyardCanvasProps, "className" | "style">>>({
    frontImage: props.frontImage,
    backImage: props.backImage,
    strapImage: props.strapImage ?? "",
    imageFit: props.imageFit === "contain" ? "contain" : "cover",
    cardColor: props.cardColor ?? "#ffffff",
    orientation: props.orientation === "landscape" ? "landscape" : "portrait",
    finish: props.finish ?? "glossy",
    cornerRadius: props.cornerRadius ?? 0.3,
    size: props.size ?? 0.6,
    anchor: props.anchor ?? "center",
    strapLength: props.strapLength ?? 0.5,
    strapColor: props.strapColor ?? "#111111",
    strapWidth: props.strapWidth ?? 0.65,
    metal: props.metal ?? "silver",
    gravity: props.gravity ?? 1,
    damping: props.damping ?? 0.5,
    elasticity: props.elasticity ?? 0.5,
    breeze: props.breeze ?? 0.5,
    interactive: props.interactive ?? true,
    intro: props.intro ?? true,
  });
  const syncSceneRef = useRef<(() => void) | null>(null);

  propsRef.current = {
    frontImage: props.frontImage,
    backImage: props.backImage,
    strapImage: props.strapImage ?? "",
    imageFit: props.imageFit === "contain" ? "contain" : "cover",
    cardColor: props.cardColor ?? "#ffffff",
    orientation: props.orientation === "landscape" ? "landscape" : "portrait",
    finish: props.finish ?? "glossy",
    cornerRadius: props.cornerRadius ?? 0.3,
    size: props.size ?? 0.6,
    anchor: props.anchor ?? "center",
    strapLength: props.strapLength ?? 0.5,
    strapColor: props.strapColor ?? "#111111",
    strapWidth: props.strapWidth ?? 0.65,
    metal: props.metal ?? "silver",
    gravity: props.gravity ?? 1,
    damping: props.damping ?? 0.5,
    elasticity: props.elasticity ?? 0.5,
    breeze: props.breeze ?? 0.5,
    interactive: props.interactive ?? true,
    intro: props.intro ?? true,
  };

  useEffect(() => {
    syncSceneRef.current?.();
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;

    const canvasEl = renderer.domElement;
    canvasEl.className = "lanyard-canvas";
    canvasEl.setAttribute("aria-hidden", "true");
    container.appendChild(canvasEl);

    const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    const scene = new THREE.Scene();

    // Synthetic studio environment map
    const envTarget = (() => {
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0.035, 0.035, 0.04);
      const planeGeom = new THREE.PlaneGeometry(1, 1);
      const mats: THREE.MeshBasicMaterial[] = [];
      const addLightPanel = (
        intensity: number,
        pos: [number, number, number],
        scale: [number, number],
        rotZ = 0,
      ) => {
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(intensity, intensity, intensity),
          side: THREE.DoubleSide,
        });
        mats.push(mat);
        const m = new THREE.Mesh(planeGeom, mat);
        m.position.set(...pos);
        m.scale.set(scale[0], scale[1], 1);
        m.lookAt(0, 0, 0);
        m.rotateZ(rotZ);
        envScene.add(m);
      };
      addLightPanel(2.6, [0, 4.5, 8], [9, 4]);
      addLightPanel(6, [-5.5, 0.5, 7], [0.9, 14]);
      addLightPanel(4, [5, -0.5, 8], [0.6, 14]);
      addLightPanel(3.5, [0, -1, 9], [24, 0.35], Math.PI / 3);
      addLightPanel(2.5, [1, 2.5, 9], [24, 0.2], Math.PI / 3);
      addLightPanel(1.4, [0, 6, -6], [12, 4]);
      addLightPanel(0.5, [0, -7, 1], [16, 6]);
      addLightPanel(0.9, [8, 0, -2], [4, 10]);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const rt = pmrem.fromScene(envScene, 0.035);
      pmrem.dispose();
      planeGeom.dispose();
      mats.forEach((m) => m.dispose());
      return rt;
    })();
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(-2.5, 4, 6);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.35);
    fillLight.position.set(3, -1, 4);
    scene.add(keyLight, fillLight);

    const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
    const loadedImgs: {
      front: HTMLImageElement | null;
      back: HTMLImageElement | null;
      strap: HTMLImageElement | null;
    } = { front: null, back: null, strap: null };

    const frontCanvas = document.createElement("canvas");
    const backCanvas = document.createElement("canvas");
    const strapCanvas = document.createElement("canvas");

    const makeCanvasTex = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      return t;
    };
    const frontTex = makeCanvasTex(frontCanvas);
    const backTex = makeCanvasTex(backCanvas);
    const strapTex = makeCanvasTex(strapCanvas);
    strapTex.wrapS = THREE.ClampToEdgeWrapping;
    strapTex.wrapT = THREE.RepeatWrapping;

    // Micro-grain normal map for card stock
    const cardNormalMap = (() => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      if (!ctx) return new THREE.CanvasTexture(c);
      const rand = seededRand(7);
      const noise = Float32Array.from({ length: 16384 }, () => rand());
      const sample = (x: number, y: number) => {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            sum += noise[((y + dy + 128) % 128) * 128 + ((x + dx + 128) % 128)];
          }
        }
        return (sum / 9) * 1.6;
      };
      const img = ctx.createImageData(128, 128);
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          const dx = sample((x + 127) % 128, y) - sample((x + 1) % 128, y);
          const dy = sample(x, (y + 127) % 128) - sample(x, (y + 1) % 128);
          const len = Math.hypot(dx, dy, 1);
          const off = (y * 128 + x) * 4;
          img.data[off] = ((dx / len) * 0.5 + 0.5) * 255;
          img.data[off + 1] = ((dy / len) * 0.5 + 0.5) * 255;
          img.data[off + 2] = ((1 / len) * 0.5 + 0.5) * 255;
          img.data[off + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(5, 7);
      return t;
    })();

    // Woven fabric normal map for lanyard strap
    const strapNormalMap = (() => {
      const rand = seededRand(19);
      const noise = Float32Array.from({ length: 16384 }, () => rand());
      const arch = (v: number) => Math.sqrt(Math.max(0, 1 - 4 * v * v));
      const heightAt = (x: number, y: number) => {
        const ix = ((x % 128) + 128) % 128;
        const iy = ((y % 128) + 128) % 128;
        const gx = (ix / 128) * 8;
        const gy = (iy / 128) * 8;
        const cx = Math.floor(gx);
        const cy = Math.floor(gy);
        const fx = gx - cx - 0.5;
        const fy = gy - cy - 0.5;
        const even = (cx + cy) % 2 === 0;
        const u = arch(fx) * (0.55 + 0.45 * Math.cos(fy * Math.PI * (even ? 1 : 0.6)));
        const v = arch(fy) * (0.55 + 0.45 * Math.cos(fx * Math.PI * (even ? 0.6 : 1)));
        return (even ? Math.max(u, 0.7 * v) : Math.max(v, 0.7 * u)) + 0.08 * noise[128 * iy + ix];
      };
      const bytes = new Uint8Array(65536);
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          const dx = (heightAt(x - 1, y) - heightAt(x + 1, y)) * 1.6;
          const dy = (heightAt(x, y - 1) - heightAt(x, y + 1)) * 1.6;
          const len = Math.hypot(dx, dy, 1);
          const off = (y * 128 + x) * 4;
          bytes[off] = ((dx / len) * 0.5 + 0.5) * 255;
          bytes[off + 1] = ((dy / len) * 0.5 + 0.5) * 255;
          bytes[off + 2] = ((1 / len) * 0.5 + 0.5) * 255;
          bytes[off + 3] = 255;
        }
      }
      const tex = new THREE.DataTexture(bytes, 128, 128);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
      return tex;
    })();

    const foilUniforms = {
      foilStrength: { value: 0 },
      foilAspect: { value: 1.4 },
      foilKey: { value: new THREE.Vector3() },
      foilFill: { value: new THREE.Vector3() },
      foilTop: { value: new THREE.Vector3() },
    };

    const patchHologramShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, foilUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec2 vFoilUv;
varying vec3 vFoilX;
varying vec3 vFoilY;`,
        )
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
vFoilUv = uv;
vFoilX = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
vFoilY = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float foilStrength;
uniform float foilAspect;
uniform vec3 foilKey;
uniform vec3 foilFill;
uniform vec3 foilTop;
varying vec2 vFoilUv;
varying vec3 vFoilX;
varying vec3 vFoilY;

float foilHash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float foilBump(float t, float center, float width) {
  float x = (t - center) / width;
  return max(0.0, 1.0 - x * x);
}
vec3 foilSpectrum(float t) {
  return vec3(
    foilBump(t, 0.82, 0.32) + 0.4 * foilBump(t, 0.02, 0.12),
    foilBump(t, 0.5, 0.26),
    foilBump(t, 0.18, 0.24)
  );
}
vec3 foilGrating(float u, float spacing) {
  vec3 color = vec3(0.0);
  for (int m = 1; m <= 2; m++) {
    float order = float(m);
    float t = (spacing * abs(u) / order - 0.38) / 0.32;
    color += foilSpectrum(t) / order;
  }
  return color;
}
vec3 foilShard(vec2 p) {
  vec2 base = floor(p);
  float best = 9.0;
  float edge = 9.0;
  vec2 id = base;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = base + vec2(float(i), float(j));
      vec2 site = cell + vec2(foilHash(cell), foilHash(cell + 7.31)) * 0.9 + 0.05;
      float d = length(site - p);
      if (d < best) {
        edge = best;
        best = d;
        id = cell;
      } else if (d < edge) {
        edge = d;
      }
    }
  }
  return vec3(foilHash(id + 3.17), foilHash(id + 11.73), edge - best);
}`,
        )
        .replace(
          "#include <opaque_fragment>",
          `if (foilStrength > 0.0) {
  vec3 foilView = normalize(vViewPosition);
  vec3 foilNormal = normalize(normal);
  vec2 foilP = vec2(vFoilUv.x, vFoilUv.y * foilAspect);
  vec3 shard = foilShard(foilP * 26.0);
  vec2 ray = foilP - vec2(-1.6, 2.6 * foilAspect);
  float angle = atan(ray.y, ray.x) + (shard.x - 0.5) * 0.16;
  vec3 grating = normalize(vFoilX * cos(angle) + vFoilY * sin(angle));
  float spacing = 1.7 * (0.95 + shard.y * 0.1);
  vec3 rainbow = foilGrating(dot(foilKey + foilView, grating), spacing);
  rainbow += 0.6 * foilGrating(dot(foilTop + foilView, grating), spacing);
  rainbow *= 0.8 + 0.2 * smoothstep(0.0, 0.04, shard.z);
  rainbow = max(rainbow - 0.35 * min(rainbow.r, min(rainbow.g, rainbow.b)), 0.0);
  vec2 grid = foilP * 64.0;
  vec2 cell = floor(grid);
  vec2 jitter = vec2(foilHash(cell + 1.7), foilHash(cell + 9.2));
  float flake = smoothstep(0.32, 0.06, length(fract(grid) - jitter * 0.6 - 0.2)) * step(0.45, foilHash(cell + 4.4));
  vec3 facet = normalize(foilNormal + (vFoilX * (jitter.x - 0.5) + vFoilY * (jitter.y - 0.5)) * 0.8);
  float glint = pow(max(dot(reflect(-foilKey, facet), foilView), 0.0), 28.0);
  glint += 0.7 * pow(max(dot(reflect(-foilTop, facet), foilView), 0.0), 28.0);
  float fine = 1.0 - smoothstep(0.35, 0.9, max(fwidth(grid.x), fwidth(grid.y)));
  vec3 sparkle = flake * glint * fine * (vec3(0.7) + foilGrating(dot(foilKey + foilView, grating) + jitter.x * 0.4, spacing));
  float ink = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float foil = foilStrength * (0.08 + 0.92 * smoothstep(0.04, 0.7, ink));
  float facing = clamp(dot(foilNormal, foilView), 0.0, 1.0);
  float tint = clamp(dot(rainbow, vec3(0.4)), 0.0, 1.0);
  outgoingLight = outgoingLight * (1.0 - foil * (0.3 + 0.32 * tint)) + (rainbow * 0.62 * (0.4 + 0.6 * facing) + sparkle * 1.6) * foil;
}
#include <opaque_fragment>`,
        );
    };

    const frontMat = new THREE.MeshPhysicalMaterial({
      map: frontTex,
      normalMap: cardNormalMap,
      normalScale: new THREE.Vector2(0.02, 0.02),
    });
    const backMat = new THREE.MeshPhysicalMaterial({
      map: backTex,
      normalMap: cardNormalMap,
      normalScale: new THREE.Vector2(0.02, 0.02),
    });
    frontMat.onBeforeCompile = patchHologramShader;
    backMat.onBeforeCompile = patchHologramShader;

    const cardBodyMat = new THREE.MeshPhysicalMaterial();
    const metalMat = new THREE.MeshStandardMaterial({ metalness: 1 });
    const strapMat = new THREE.MeshPhysicalMaterial({
      map: strapTex,
      normalMap: strapNormalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.68,
      sheen: 1,
      sheenRoughness: 0.42,
      sheenColor: new THREE.Color(0.32, 0.32, 0.34),
      side: THREE.DoubleSide,
    });

    const cardGroup = new THREE.Group();
    const cardBodyMesh = new THREE.Mesh(undefined, cardBodyMat);
    const cardFrontMesh = new THREE.Mesh(undefined, frontMat);
    const cardBackMesh = new THREE.Mesh(undefined, backMat);
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.0135, 18, 72), metalMat);
    ringMesh.rotation.y = Math.PI / 2 - 0.7;
    cardGroup.add(cardBodyMesh, cardFrontMesh, cardBackMesh, ringMesh);
    scene.add(cardGroup);

    // Dynamic strap ribbon mesh
    const strapGeom = (() => {
      const cols = STRAP_U_PROFILE.length;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(STRAP_SEGMENTS * cols * 3), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(STRAP_SEGMENTS * cols * 3), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(STRAP_SEGMENTS * cols * 2), 2));
      const idx: number[] = [];
      for (let r = 0; r < STRAP_SEGMENTS - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const i = r * cols + c;
          idx.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1);
        }
      }
      g.setIndex(idx);
      return g;
    })();
    const strapMesh = new THREE.Mesh(strapGeom, strapMat);
    strapMesh.frustumCulled = false;
    scene.add(strapMesh);

    const hardwareGroup = new THREE.Group();
    const claspMesh = new THREE.Mesh(createClaspGeometry(0.36), metalMat);
    claspMesh.position.y = 0.107;
    const collarMesh = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0105, 14, 40), metalMat);
    hardwareGroup.add(claspMesh, collarMesh);
    scene.add(hardwareGroup);

    const sim: PhysicsState = (() => {
      const makeVecs = () => Array.from({ length: 5 }, () => new THREE.Vector3());
      return {
        nodes: makeVecs(),
        previous: makeVecs(),
        velocities: makeVecs(),
        lengths: new Float64Array(4),
        impulses: new Float64Array(4),
        rest: 1,
        anchor: new THREE.Vector3(),
        body: {
          position: new THREE.Vector3(),
          previous: new THREE.Vector3(),
          velocity: new THREE.Vector3(),
          quaternion: new THREE.Quaternion(),
          previousQuaternion: new THREE.Quaternion(),
          angular: new THREE.Vector3(),
          mass: 1,
          inverseInertia: new THREE.Vector3(1, 1, 1),
          hang: new THREE.Vector3(),
        },
        grab: null,
        turn: 0,
        twist: 0,
        twistRaw: 0,
        calm: 0,
      };
    })();

    const curvePts: THREE.Vector3[] = [];
    const emPt = new THREE.Vector3();
    const epPt = new THREE.Vector3();
    const strapCurve = new THREE.CatmullRomCurve3(curvePts, false, "centripetal");
    const viewport = { width: 1, height: 1 };
    let dims = computeCardDimensions("portrait", 0.3);
    const cacheKeys: Record<string, string | number> = {};
    let strapWorldWidth = 0.36;
    let strapAspect = 2;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let inView = true;
    let mounted = true;
    let initialized = false;
    let hovered = false;
    let tapStart: { x: number; y: number; time: number; point: THREE.Vector3 } | null = null;
    let imgRequestSeq = 0;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

    const refreshFaces = () => {
      const p = propsRef.current;
      const rgb = parseCssColorRgb(p.cardColor, [1, 1, 1]);
      const texH = Math.round((2048 * dims.height) / dims.width);
      if (frontCanvas.width !== 2048 || frontCanvas.height !== texH) {
        frontCanvas.width = 2048;
        frontCanvas.height = texH;
        backCanvas.width = 2048;
        backCanvas.height = texH;
        frontTex.dispose();
        backTex.dispose();
      }
      paintCardSurface(frontCanvas, loadedImgs.front, rgb, p.imageFit);
      paintCardSurface(backCanvas, loadedImgs.back || loadedImgs.front, rgb, p.imageFit);
      frontTex.needsUpdate = true;
      backTex.needsUpdate = true;
      wakeLoop();
    };

    const refreshStrap = () => {
      const p = propsRef.current;
      const rgb = parseCssColorRgb(p.strapColor, [0.07, 0.07, 0.07]);
      const img = loadedImgs.strap;
      const h = img ? Math.max(64, Math.round((img.width / img.height) * 512)) : 1024;
      strapCanvas.width = 512;
      strapCanvas.height = h;
      const ctx = strapCanvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = rgbTupleToRgba(rgb);
        ctx.fillRect(0, 0, 512, h);
        if (img) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.save();
          ctx.translate(512, 0);
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(img, 0, 0, h, 512);
          ctx.restore();
        } else {
          const lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
          const stitchColor: [number, number, number] = lum > 0.5 ? [0, 0, 0] : [1, 1, 1];
          ctx.fillStyle = rgbTupleToRgba(stitchColor, 0.05);
          for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, 512, 1);
          ctx.fillStyle = rgbTupleToRgba(stitchColor, 0.2);
          for (let y = 0; y < h; y += 14) {
            ctx.fillRect(38.4, y, 2, 8);
            ctx.fillRect(471.6, y, 2, 8);
          }
        }
      }
      strapAspect = h / 512;
      strapNormalMap.repeat.set(2, 2 * strapAspect);
      strapTex.dispose();
      strapTex.needsUpdate = true;
      wakeLoop();
    };

    const syncScene = () => {
      const p = propsRef.current;
      const layoutKey = `${p.orientation}|${p.cornerRadius}`;
      if (layoutKey !== cacheKeys.layoutKey) {
        dims = computeCardDimensions(p.orientation, p.cornerRadius);
        const outer = new THREE.Shape();
        addRoundedRectToPath(
          outer,
          -dims.width / 2 + 0.007,
          -dims.height / 2 + 0.007,
          dims.width - 0.014,
          dims.height - 0.014,
          Math.max(dims.radius - 0.007, 0.005),
        );
        const hole = new THREE.Path();
        addRoundedRectToPath(
          hole,
          -dims.slot.width / 2 - 0.007,
          dims.slot.y - dims.slot.height / 2 - 0.007,
          dims.slot.width + 0.014,
          dims.slot.height + 0.014,
          dims.slot.height / 2 + 0.007,
        );
        outer.holes.push(hole);

        const bodyGeom = new THREE.ExtrudeGeometry(outer, {
          depth: 0.018,
          bevelEnabled: true,
          bevelThickness: 0.007,
          bevelSize: 0.007,
          bevelSegments: 5,
          curveSegments: 24,
        });
        bodyGeom.translate(0, 0, -0.009);

        const faceGeom = new THREE.ShapeGeometry(outer, 24);
        const pos = faceGeom.getAttribute("position");
        const uv = faceGeom.getAttribute("uv");
        for (let i = 0; i < pos.count; i++) {
          uv.setXY(
            i,
            (pos.getX(i) + dims.width / 2) / dims.width,
            (pos.getY(i) + dims.height / 2) / dims.height,
          );
        }
        uv.needsUpdate = true;

        cardBodyMesh.geometry?.dispose();
        cardFrontMesh.geometry?.dispose();
        cardBackMesh.geometry?.dispose();
        cardBodyMesh.geometry = bodyGeom;
        cardFrontMesh.geometry = faceGeom;
        cardBackMesh.geometry = faceGeom.clone();
        cardFrontMesh.position.z = 0.0166;
        cardBackMesh.rotation.y = Math.PI;
        cardBackMesh.position.z = -0.0166;
        ringMesh.position.set(0, dims.ringY, 0);
        cacheKeys.framingKey = "";
      }

      const framingKey = `${layoutKey}|${p.size}|${p.anchor}|${p.strapLength}|${viewport.width}|${viewport.height}`;
      if (framingKey !== cacheKeys.framingKey) {
        const aspect = viewport.width / viewport.height;
        let frustumH = dims.height / clamp(p.size, 0.15, 0.9);
        const minW = dims.width / 0.72;
        if (frustumH * aspect < minW) frustumH = minW / aspect;
        const frustumW = frustumH * aspect;

        camera.aspect = aspect;
        camera.position.set(0, 0, frustumH / 2 / Math.tan((24 * Math.PI) / 360));
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();

        foilUniforms.foilKey.value
          .set(-2.5, 4, 6)
          .normalize()
          .transformDirection(camera.matrixWorldInverse);
        foilUniforms.foilFill.value
          .set(3, -1, 4)
          .normalize()
          .transformDirection(camera.matrixWorldInverse);
        foilUniforms.foilTop.value
          .set(0.5, 4.5, 8)
          .normalize()
          .transformDirection(camera.matrixWorldInverse);

        const anchorNorm = ANCHOR_X[p.anchor] ?? 0.5;
        const anchorX = (anchorNorm - 0.5) * frustumW;
        const anchorY = frustumH / 2 + 0.2;
        const targetY =
          frustumH / 2 -
          frustumH * lerp(0.12, 0.42, clamp(p.strapLength, 0, 1)) +
          (dims.hangY - dims.height / 2);

        sim.anchor.set(anchorX, anchorY, 0);
        sim.rest = (anchorY - targetY) / 4;
        sim.body.mass = 1;
        sim.body.inverseInertia.set(
          12 / (dims.height * dims.height + 0.001024),
          12 / (dims.width * dims.width + 0.001024),
          12 / (dims.width * dims.width + dims.height * dims.height),
        );
        sim.body.hang.set(0, dims.hangY, 0);
        sim.nodes[0].copy(sim.anchor);
        sim.previous[0].copy(sim.anchor);

        if (!initialized) {
          resetSimulation(sim, dims, p.intro && !reducedMotion);
          initialized = true;
        } else if (layoutKey !== cacheKeys.layoutKey) {
          resetSimulation(sim, dims, false);
        }
      }

      const imageKey = `${p.frontImage}|${p.backImage}|${p.strapImage}`;
      if (imageKey !== cacheKeys.imageKey) {
        const req = ++imgRequestSeq;
        Promise.all([
          loadTexImage(imgCache, p.frontImage),
          loadTexImage(imgCache, p.backImage),
          loadTexImage(imgCache, p.strapImage),
        ]).then(([fImg, bImg, sImg]) => {
          if (mounted && req === imgRequestSeq) {
            loadedImgs.front = fImg;
            loadedImgs.back = bImg;
            loadedImgs.strap = sImg;
            refreshFaces();
            refreshStrap();
          }
        });
      }

      const faceKey = `${layoutKey}|${p.cardColor}|${p.imageFit}`;
      if (faceKey !== cacheKeys.faceKey) refreshFaces();
      if (p.strapColor !== cacheKeys.strapColor) refreshStrap();

      const fPreset = FINISH_PRESETS[p.finish] || FINISH_PRESETS.default;
      const bodyRgb = parseCssColorRgb(p.cardColor, [1, 1, 1]);
      [frontMat, backMat].forEach((m) => {
        m.roughness = fPreset.roughness;
        m.metalness = fPreset.metalness;
        m.clearcoat = fPreset.clearcoat;
        m.clearcoatRoughness = fPreset.clearcoatRoughness;
        m.anisotropy = fPreset.anisotropy;
      });
      foilUniforms.foilStrength.value = fPreset.foil;
      foilUniforms.foilAspect.value = dims.height / dims.width;

      cardBodyMat.color.setRGB(
        0.92 * bodyRgb[0],
        0.92 * bodyRgb[1],
        0.92 * bodyRgb[2],
        THREE.SRGBColorSpace,
      );
      cardBodyMat.roughness = Math.min(fPreset.roughness, 0.35);
      cardBodyMat.metalness = fPreset.metalness;
      cardBodyMat.clearcoat = 1;
      cardBodyMat.clearcoatRoughness = 0.08;

      const mPreset = METAL_PRESETS[p.metal] || METAL_PRESETS.silver;
      metalMat.color.set(mPreset.color);
      metalMat.roughness = mPreset.roughness;

      strapWorldWidth = 0.36 * clamp(p.strapWidth, 0.4, 2);
      if (strapWorldWidth !== cacheKeys.strapScale) {
        claspMesh.geometry.dispose();
        claspMesh.geometry = createClaspGeometry(strapWorldWidth);
      }
      canvasEl.style.touchAction = p.interactive ? "pan-y" : "auto";

      cacheKeys.layoutKey = layoutKey;
      cacheKeys.framingKey = framingKey;
      cacheKeys.imageKey = imageKey;
      cacheKeys.faceKey = faceKey;
      cacheKeys.strapColor = p.strapColor;
      cacheKeys.strapScale = strapWorldWidth;
      wakeLoop();
    };

    const samplePts = Array.from({ length: STRAP_SEGMENTS }, () => new THREE.Vector3());
    const binormals = Array.from({ length: STRAP_SEGMENTS }, () => new THREE.Vector3());
    const crossCosSin = STRAP_CROSS_ANGLES.map((a) => [Math.cos(a), Math.sin(a)]);
    const tmp = {
      tangent: new THREE.Vector3(),
      toCam: new THREE.Vector3(),
      basis: new THREE.Matrix4(),
      up: new THREE.Vector3(),
      across: new THREE.Vector3(),
      facing: new THREE.Vector3(),
      endAcross: new THREE.Vector3(),
    };

    const renderFrame = () => {
      cardGroup.position.copy(sim.body.position);
      cardGroup.quaternion.copy(sim.body.quaternion);

      const tip = sim.nodes[4];
      let k = 3;
      while (k > 0 && sim.nodes[k].distanceTo(tip) < 0.2596) k--;
      const upVec = tmp.up.subVectors(sim.nodes[k], tip);
      if (upVec.lengthSq() < 1e-8) upVec.set(0, 1, 0).applyQuaternion(sim.body.quaternion);
      upVec.normalize();

      emPt.copy(tip).addScaledVector(upVec, 0.236);
      epPt.copy(tip).addScaledVector(upVec, 0.0885);

      curvePts.length = 0;
      for (let i = 0; i <= k; i++) curvePts.push(sim.nodes[i]);
      curvePts.push(emPt, epPt);
      strapCurve.updateArcLengths();

      for (let i = 0; i < STRAP_SEGMENTS; i++) {
        strapCurve.getPointAt(i / (STRAP_SEGMENTS - 1), samplePts[i]);
      }

      const curveLen = strapCurve.getLength();
      const twistZone = 1 - emPt.distanceTo(epPt) / Math.max(curveLen, 0.001);
      const posAttr = strapGeom.getAttribute("position") as THREE.BufferAttribute;
      const normAttr = strapGeom.getAttribute("normal") as THREE.BufferAttribute;
      const uvAttr = strapGeom.getAttribute("uv") as THREE.BufferAttribute;
      const cols = STRAP_U_PROFILE.length;
      const restLen = 4 * sim.rest;
      const uvSpan = restLen / (strapWorldWidth * strapAspect);
      const stretchedW =
        strapWorldWidth / Math.pow(Math.max(1, curveLen / Math.max(restLen, 0.001)), 0.35);

      const { tangent, toCam, across, facing } = tmp;
      for (let r = 0; r < STRAP_SEGMENTS; r++) {
        tangent.subVectors(
          samplePts[Math.min(STRAP_SEGMENTS - 1, r + 1)],
          samplePts[Math.max(0, r - 1)],
        );
        if (tangent.lengthSq() < 1e-12) tangent.set(0, -1, 0);
        tangent.normalize();
        toCam.subVectors(camera.position, samplePts[r]).normalize();

        const b = binormals[r].crossVectors(toCam, tangent);
        if (b.lengthSq() < 1e-10) {
          b.copy(r > 0 ? binormals[r - 1] : SCRATCH.a.set(1, 0, 0));
        }
        b.normalize();
        if (r > 0 && b.dot(binormals[r - 1]) < 0) b.negate();

        const twistAmt =
          -sim.twist * Math.pow(Math.min(1, r / (STRAP_SEGMENTS - 1) / twistZone), 1.3);
        facing.crossVectors(tangent, b);
        across
          .copy(b)
          .multiplyScalar(Math.cos(twistAmt))
          .addScaledVector(facing, Math.sin(twistAmt));
        facing.crossVectors(tangent, across);

        const center = samplePts[r];
        const vCoord = (1 - r / (STRAP_SEGMENTS - 1)) * uvSpan;
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const uOffset = (STRAP_U_PROFILE[c] - 0.5) * stretchedW;
          const [cs, sn] = crossCosSin[c];
          posAttr.setXYZ(
            idx,
            center.x + across.x * uOffset,
            center.y + across.y * uOffset,
            center.z + across.z * uOffset,
          );
          normAttr.setXYZ(
            idx,
            facing.x * cs + across.x * sn,
            facing.y * cs + across.y * sn,
            facing.z * cs + across.z * sn,
          );
          uvAttr.setXY(idx, STRAP_U_PROFILE[c], vCoord);
        }
      }
      tmp.endAcross.copy(across);
      posAttr.needsUpdate = true;
      normAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;

      across.copy(tmp.endAcross).addScaledVector(upVec, -tmp.endAcross.dot(upVec)).normalize();
      facing.crossVectors(across, upVec).normalize();
      tmp.basis.makeBasis(across, upVec, facing);
      hardwareGroup.quaternion.setFromRotationMatrix(tmp.basis);
      hardwareGroup.position.copy(tip);

      renderer.render(scene, camera);
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!mounted) return;
      const dt = Math.min(1 / 30, Math.max(1 / 240, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const p = propsRef.current;
      const grav = 40 * clamp(p.gravity, 0, 3);
      const baseForce = Math.max(grav, 20);
      const elast = clamp(p.elasticity, 0, 1);
      const damp = clamp(p.damping, 0, 1);

      const dyn = {
        gravity: grav,
        hold: baseForce * lerp(2.2, 5.5, elast),
        stiffness: 40 * baseForce,
        spring: baseForce * lerp(0.1, 0.4, elast) * 4,
        bandDamping: baseForce * lerp(0.3, 0.08, elast) * 4,
        linearDrag: 0.25 * Math.pow(16, damp),
        angularDrag: 0.5 * Math.pow(12, damp),
        air: 0.15,
        broadside: 0.5,
        spinAir: 0.03,
        nodeDrag: 2,
        nodeAir: 0.2,
        twist: 30,
        twistDamping: 3,
        grip: 40,
        gripDamping: 6,
        breeze: reducedMotion ? 0 : clamp(p.breeze, 0, 1),
      };

      const steps = Math.max(1, Math.ceil(dt / FIXED_SUBSTEP - 1e-6));
      const subDt = dt / steps;
      const windX =
        dyn.breeze * (0.7 * Math.sin(0.53 * elapsed) + 0.3 * Math.sin(1.31 * elapsed + 1.7)) * 3;
      const windZ = dyn.breeze * Math.sin(0.37 * elapsed + 0.6) * 2;
      const nodeDecay = Math.exp(-dyn.nodeDrag * subDt);
      const linDecay = Math.exp(-dyn.linearDrag * subDt);
      const angDecay = Math.exp(-dyn.angularDrag * subDt);
      const { nodes, previous, velocities, body } = sim;

      for (let s = 0; s < steps; s++) {
        for (let i = 1; i < 4; i++) {
          const v = velocities[i];
          v.y -= dyn.gravity * subDt;
          v.x += windX * subDt;
          v.z += windZ * subDt;
          previous[i].copy(nodes[i]);
          nodes[i].addScaledVector(v, subDt);
        }
        body.previous.copy(body.position);
        body.previousQuaternion.copy(body.quaternion);

        if (sim.grab) {
          const qErr = SCRATCH.q
            .copy(sim.grab.rotation)
            .multiply(SCRATCH.r.copy(body.quaternion).invert());
          if (qErr.w < 0) qErr.set(-qErr.x, -qErr.y, -qErr.z, -qErr.w);
          const torque = SCRATCH.a.set(qErr.x, qErr.y, qErr.z).multiplyScalar(2 * dyn.grip);
          torque.addScaledVector(body.angular, -dyn.gripDamping);
          body.angular.addScaledVector(applyInverseInertia(body, torque, SCRATCH.b), subDt);
        }

        const upAxis = SCRATCH.a.set(0, 1, 0).applyQuaternion(body.quaternion);
        const refProj = SCRATCH.b.set(
          -upAxis.x * upAxis.z,
          -upAxis.y * upAxis.z,
          1 - upAxis.z * upAxis.z,
        );
        if (refProj.lengthSq() > 0.001) {
          const fwd = SCRATCH.d.set(0, 0, 1).applyQuaternion(body.quaternion);
          const angle = Math.atan2(
            SCRATCH.e.crossVectors(refProj, fwd).dot(upAxis),
            refProj.dot(fwd),
          );
          let delta = angle - sim.twistRaw;
          if (delta > Math.PI) delta -= 2 * Math.PI;
          else if (delta < -Math.PI) delta += 2 * Math.PI;
          sim.twist += delta;
          sim.twistRaw = angle;
        }
        if (!sim.grab) {
          const spin = body.angular.dot(upAxis);
          body.angular.addScaledVector(
            upAxis,
            (dyn.twist * (sim.turn - sim.twist) - dyn.twistDamping * spin) * subDt,
          );
        }

        body.velocity.y -= dyn.gravity * subDt;
        body.velocity.x += 0.35 * windX * subDt;
        body.velocity.z += 0.35 * windZ * subDt;
        body.position.addScaledVector(body.velocity, subDt);
        integrateQuaternion(body.quaternion, SCRATCH.f.copy(body.angular).multiplyScalar(subDt));

        sim.impulses.fill(0);
        if (sim.grab) SCRATCH.pin.lerpVectors(sim.grab.from, sim.grab.target, (s + 1) / steps);

        for (let iter = 0; iter < 2; iter++) {
          for (let seg = 0; seg < 4; seg++) solveRopeConstraint(sim, seg, subDt, dyn);
          if (sim.grab) solveGrabPin(body, sim.grab, SCRATCH.pin);
        }

        for (let i = 1; i < 4; i++) {
          const nv = velocities[i]
            .subVectors(nodes[i], previous[i])
            .divideScalar(subDt)
            .multiplyScalar(nodeDecay);
          nv.multiplyScalar(1 / (1 + dyn.nodeAir * nv.length() * subDt));
        }

        body.velocity.subVectors(body.position, body.previous).divideScalar(subDt);
        const dq = SCRATCH.q.copy(body.previousQuaternion).invert().premultiply(body.quaternion);
        body.angular.set(dq.x, dq.y, dq.z).multiplyScalar((2 / subDt) * (dq.w < 0 ? -1 : 1));

        const normal = SCRATCH.a.set(0, 0, 1).applyQuaternion(body.quaternion);
        const vNorm = body.velocity.dot(normal);
        const vTan = SCRATCH.b.copy(body.velocity).addScaledVector(normal, -vNorm);
        vTan.multiplyScalar(1 / (1 + dyn.air * vTan.length() * subDt));
        body.velocity
          .copy(vTan)
          .addScaledVector(normal, vNorm / (1 + dyn.broadside * Math.abs(vNorm) * subDt))
          .multiplyScalar(linDecay);
        body.angular.multiplyScalar(angDecay / (1 + dyn.spinAir * body.angular.length() * subDt));

        if (body.velocity.lengthSq() > 3600) body.velocity.setLength(60);
        if (body.angular.lengthSq() > 1600) body.angular.setLength(40);
        nodes[4].copy(body.hang).applyQuaternion(body.quaternion).add(body.position);
        for (let seg = 0; seg < 4; seg++) {
          sim.lengths[seg] = nodes[seg].distanceTo(nodes[seg + 1]);
        }
      }

      sim.grab?.from.copy(sim.grab.target);

      let energy = body.velocity.lengthSq() + 0.3 * body.angular.lengthSq();
      for (let i = 1; i < 4; i++) energy += 0.05 * velocities[i].lengthSq();
      sim.calm = energy < 2e-4 ? sim.calm + dt : 0;

      if (!Number.isFinite(body.position.x + body.position.y + body.position.z + body.quaternion.w)) {
        sim.grab = null;
        resetSimulation(sim, dims, false);
      }

      renderFrame();
      const asleep = sim.calm > 1.2 && !sim.grab && dyn.breeze === 0;
      if (inView && !asleep) rafId = requestAnimationFrame(tick);
    };

    const wakeLoop = () => {
      if (!rafId && inView && mounted) {
        sim.calm = 0;
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const updateRay = (clientX: number, clientY: number) => {
      const rect = canvasEl.getBoundingClientRect();
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -2 * ((clientY - rect.top) / rect.height) + 1,
      );
      raycaster.setFromCamera(ndc, camera);
    };
    const hitCard = () => {
      cardGroup.updateMatrixWorld();
      return raycaster.intersectObjects([cardBodyMesh, cardFrontMesh, cardBackMesh], false)[0] || null;
    };
    const setCursor = (c: string) => {
      if (canvasEl.style.cursor !== c) canvasEl.style.cursor = c;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!propsRef.current.interactive || e.button > 0) return;
      updateRay(e.clientX, e.clientY);
      const hit = hitCard();
      if (!hit) return;
      sim.grab = {
        local: hit.point
          .clone()
          .sub(sim.body.position)
          .applyQuaternion(sim.body.quaternion.clone().invert()),
        rotation: sim.body.quaternion.clone(),
        reach: hit.distance,
        from: hit.point.clone(),
        target: hit.point.clone(),
      };
      tapStart = {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        point: hit.point.clone(),
      };
      canvasEl.setPointerCapture?.(e.pointerId);
      setCursor("grabbing");
      e.preventDefault();
      wakeLoop();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!propsRef.current.interactive) return;
      updateRay(e.clientX, e.clientY);
      if (sim.grab) {
        if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > 6) {
          tapStart = null;
        }
        raycaster.ray.at(sim.grab.reach, sim.grab.target);
        wakeLoop();
        return;
      }
      if (e.pointerType !== "touch") {
        hovered = !!hitCard();
        setCursor(hovered ? "grab" : "");
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!sim.grab) return;
      sim.grab = null;
      if (tapStart && e.type === "pointerup" && performance.now() - tapStart.time < 450) {
        const pt = tapStart.point;
        const axis = SCRATCH.a.set(0, 1, 0).applyQuaternion(sim.body.quaternion);
        let dir = sim.turn > 0 ? -1 : 1;
        if (sim.turn === 0) {
          const camDir = SCRATCH.c.subVectors(pt, camera.position).normalize();
          dir = SCRATCH.b.subVectors(pt, sim.body.position).cross(camDir).dot(axis) < 0 ? -1 : 1;
        }
        sim.turn = sim.turn === 0 ? Math.PI * dir : 0;
        sim.body.angular.addScaledVector(axis, 9 * dir);
      }
      tapStart = null;
      canvasEl.releasePointerCapture?.(e.pointerId);
      setCursor(hovered && e.pointerType !== "touch" ? "grab" : "");
      wakeLoop();
    };

    const onTouchStart = (e: TouchEvent) => {
      if (propsRef.current.interactive && e.touches.length === 1) {
        updateRay(e.touches[0].clientX, e.touches[0].clientY);
        if (hitCard()) e.preventDefault();
      }
    };

    canvasEl.addEventListener("pointerdown", onPointerDown);
    canvasEl.addEventListener("pointermove", onPointerMove);
    canvasEl.addEventListener("pointerup", onPointerUp);
    canvasEl.addEventListener("pointercancel", onPointerUp);
    canvasEl.addEventListener("lostpointercapture", onPointerUp);
    canvasEl.addEventListener("touchstart", onTouchStart, { passive: false });

    const onResize = () => {
      viewport.width = Math.max(1, container.clientWidth);
      viewport.height = Math.max(1, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(viewport.width, viewport.height, false);
      syncScene();
      renderFrame();
    };

    const ro = new ResizeObserver(onResize);
    ro.observe(container);
    const io = new IntersectionObserver((entries) => {
      inView = entries[0]?.isIntersecting ?? true;
      if (inView) wakeLoop();
    });
    io.observe(container);
    const onVis = () => {
      if (!document.hidden) wakeLoop();
    };
    document.addEventListener("visibilitychange", onVis);

    syncSceneRef.current = syncScene;
    onResize();

    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
      syncSceneRef.current = null;
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvasEl.removeEventListener("pointerdown", onPointerDown);
      canvasEl.removeEventListener("pointermove", onPointerMove);
      canvasEl.removeEventListener("pointerup", onPointerUp);
      canvasEl.removeEventListener("pointercancel", onPointerUp);
      canvasEl.removeEventListener("lostpointercapture", onPointerUp);
      canvasEl.removeEventListener("touchstart", onTouchStart);
      [
        cardBodyMesh,
        cardFrontMesh,
        cardBackMesh,
        ringMesh,
        claspMesh,
        collarMesh,
        strapMesh,
      ].forEach((m) => m.geometry?.dispose());
      [frontMat, backMat, cardBodyMat, metalMat, strapMat].forEach((m) => m.dispose());
      [frontTex, backTex, strapTex, cardNormalMap, strapNormalMap].forEach((t) =>
        t.dispose(),
      );
      envTarget.dispose();
      renderer.dispose();
      canvasEl.parentNode?.removeChild(canvasEl);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`lanyard ${props.className ?? ""}`.trim()}
      style={props.style}
    />
  );
};
