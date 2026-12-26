import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Screen, setScreenTheme } from './screens';
import { current, type Theme } from './theme';
import { ThermalGlitchShader } from './fx';
import type { ScreenMode } from './content';
import type { Program } from './screens';
import { skyLight } from './sky';

/**
 * The pocket trading terminal. GSAP drives `pose` from scroll; the render loop
 * eases towards it and layers pointer tilt, a slow float and a drag spring on top.
 *
 * The shell is see-through: a glass tray and a glass front with a circuit board between them. The parts
 * sit in five layers, so `explode` (0..1) can pull the device apart along its depth and close it again.
 */
export interface Pose {
  px: number; // horizontal position as a fraction of viewport width, 0 = centre
  py: number; // vertical position as a fraction of viewport height, 0 = centre
  s: number;
  rx: number;
  ry: number;
  rz: number;
}

const W = 2.7;
const H = 3.9;
const FRONT = 0.28; // z of the body's front face
const MODES: ScreenMode[] = ['arb', 'kya', 'shopilot', 'marg', 'notyet'];

/* ---------- geometry helpers ---------- */
function roundedRect(w: number, h: number, r: number): THREE.Shape;
function roundedRect(w: number, h: number, r: number, path: THREE.Path): THREE.Path;
function roundedRect(w: number, h: number, r: number, path: THREE.Path = new THREE.Shape()) {
  const x = -w / 2;
  const y = -h / 2;
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x + w, y + h - r);
  path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  path.lineTo(x + r, y + h);
  path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + r);
  path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}

function offsetPath(w: number, h: number, r: number, dy: number) {
  const p = roundedRect(w, h, r, new THREE.Path());
  // shift the hole up to where the screen sits
  const pts = p.getPoints(24).map((v) => new THREE.Vector2(v.x, v.y + dy));
  return new THREE.Path(pts);
}

function extrude(shape: THREE.Shape, depth: number, bevel: number, segs = 6) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: segs,
    curveSegments: 32,
  });
  g.computeVertexNormals();
  return g;
}

function textTexture(lines: { text: string; color: string; font: string; y: number }[], w = 256, h = 96) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  lines.forEach((l) => {
    x.fillStyle = l.color;
    x.font = l.font;
    x.fillText(l.text, w / 2, l.y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const label = (text: string, color: string, size = 40) =>
  textTexture([{ text, color, font: `700 ${size * 2}px "JetBrains Mono", monospace`, y: 100 }], 512, 192);

/* ---------- materials ---------- */
// Glass is lit from behind by whatever opaque parts it covers (three.js renders those first and bends them).
// Glass can't see other glass or the page's own HTML, so a copy of the sky is slipped behind it (skyBehindGlass).
const glass = (o: THREE.MeshPhysicalMaterialParameters) =>
  new THREE.MeshPhysicalMaterial({
    transmission: 1,
    roughness: 0.08,
    metalness: 0,
    ior: 1.35,
    thickness: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    ...o,
  });

const M = {
  shell: glass({ roughness: 0.1, thickness: 0.22, ior: 1.22, envMapIntensity: 0.7, iridescence: 0.35, iridescenceIOR: 1.3, iridescenceThicknessMinimum: 120, iridescenceThicknessMaximum: 420 }),
  key: glass({ roughness: 0.42, thickness: 0.2, ior: 1.45 }),
  key2: glass({ roughness: 0.42, thickness: 0.2, ior: 1.45 }),
  gem1: glass({ ior: 1.5, thickness: 0.6, dispersion: 4 }),
  gem2: glass({ ior: 1.5, thickness: 0.6, dispersion: 4 }),
  chrome: new THREE.MeshStandardMaterial({ color: '#f3f3ee', roughness: 0.07, metalness: 1, envMapIntensity: 1.3 }),
  gold: new THREE.MeshStandardMaterial({ color: '#ffd48a', roughness: 0.22, metalness: 1, envMapIntensity: 1.2 }),
  lime: new THREE.MeshPhysicalMaterial({ color: '#d4ff3a', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
  pink: new THREE.MeshPhysicalMaterial({ color: '#ff8a9e', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
  dark: new THREE.MeshPhysicalMaterial({ color: '#0b0d1c', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
  board: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0.1, emissive: '#ffffff', emissiveIntensity: 0.55 }),
  film: new THREE.MeshPhysicalMaterial({
    color: '#000000', // only its reflections show, so a passing light can't grey out the screen
    specularIntensity: 0.5,
    roughness: 0.0,
    metalness: 0,
    transparent: true,
    opacity: 0.06,
    envMapIntensity: 0.35,
    // thin-film sheen: the screen picks up a faint oil-slick rainbow from the studio lights
    iridescence: 1,
    iridescenceIOR: 1.32,
    iridescenceThicknessMinimum: 160, iridescenceThicknessMaximum: 560,
  }),
};
const GLASS = [M.shell, M.key, M.key2, M.gem1, M.gem2];

/**
 * The canvas is transparent, so glass would have nothing to bend. This draws the page's twilight across
 * the frame, but only into the buffer that glass looks through: in the visible pass it writes no colour.
 */
const skyBehindGlass = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    uniforms: { left: { value: 0 }, a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 v; uniform float left; void main() { v = vec2(mix(left, 1.0, uv.x), uv.y); gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `
      varying vec2 v; uniform vec3 a, b, c1, c2;
      void main() {
        vec3 c = mix(b, a, v.y);
        c = mix(c, c2, smoothstep(0.75, 0.0, distance(v, vec2(0.9, 0.05))) * 0.85);
        c = mix(c, c1, smoothstep(0.65, 0.0, distance(v, vec2(0.85, 1.0))) * 0.6);
        // soft diagonal light bands: they slide as a piece turns, which is what reads as glass
        float band = smoothstep(0.55, 1.0, sin((v.x * 1.6 + v.y) * 21.0));
        gl_FragColor = vec4(c + band * 0.32, 0.88);
      }`,
    depthTest: false,
    depthWrite: false,
  }),
);
skyBehindGlass.frustumCulled = false;
skyBehindGlass.renderOrder = -10;

/* ---------- circuit board ---------- */
const BW = 2.42;
const BH = 3.62;
/** Copper traces, in board units: each leaves the processor, bends once at 45 degrees and ends at a pad. */
const TRACES: THREE.Vector2[][] = Array.from({ length: 34 }, (_, i) => {
  const side = i % 2 ? 1 : -1;
  const lane = Math.floor(i / 2);
  const y0 = 0.3 - lane * 0.045;
  const y1 = 1.6 - lane * 0.2;
  const x0 = side * 0.3;
  const x1 = side * (0.62 + ((lane * 7) % 5) * 0.13);
  const bend = Math.min(Math.abs(y1 - y0), Math.abs(x1 - x0) * 0.9);
  const xb = x1 - side * 0.02;
  return [
    new THREE.Vector2(x0, y0),
    new THREE.Vector2(xb - side * bend, y0),
    new THREE.Vector2(xb, y0 + Math.sign(y1 - y0) * bend),
    new THREE.Vector2(xb, y1),
  ];
});
const LENGTHS = new Map(
  TRACES.map((path) => {
    const lens = path.slice(1).map((p, i) => p.distanceTo(path[i]));
    return [path, { lens, total: lens.reduce((a, b) => a + b, 0) }];
  }),
);
const pointOn = (path: THREE.Vector2[], t: number, out: THREE.Vector2) => {
  const { lens, total } = LENGTHS.get(path)!;
  let d = t * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]) return out.lerpVectors(path[i], path[i + 1], lens[i] ? d / lens[i] : 0);
    d -= lens[i];
  }
  return out.copy(path[path.length - 1]);
};

function boardTextures(t: Theme) {
  const S = 420; // px per unit
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = BW * S;
    c.height = BH * S;
    const x = c.getContext('2d')!;
    x.translate(c.width / 2, c.height / 2);
    x.scale(S, -S);
    x.lineCap = x.lineJoin = 'round';
    return [c, x] as const;
  };
  const [cMap, m] = mk();
  const [cGlow, g] = mk();
  const base = new THREE.Color(t.accent2).lerp(new THREE.Color(t.accent), 0.35).multiplyScalar(0.24);
  m.fillStyle = `#${base.getHexString()}`;
  m.fillRect(-BW, -BH, BW * 2, BH * 2);
  g.fillStyle = '#000';
  g.fillRect(-BW, -BH, BW * 2, BH * 2);
  for (const [i, path] of TRACES.entries()) {
    const col = i % 5 === 0 ? t.accent2 : t.accent;
    for (const x of [m, g]) {
      x.strokeStyle = x.fillStyle = col;
      x.lineWidth = 0.016;
      x.beginPath();
      path.forEach((p, k) => (k ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)));
      x.stroke();
      const e = path[path.length - 1];
      x.beginPath();
      x.arc(e.x, e.y, 0.034, 0, Math.PI * 2);
      x.fill();
    }
    m.fillStyle = '#ffe2a8';
    m.beginPath();
    m.arc(path[3].x, path[3].y, 0.016, 0, Math.PI * 2);
    m.fill();
  }
  // a row of gold contacts along the bottom edge
  m.fillStyle = '#ffd48a';
  for (let i = 0; i < 22; i++) m.fillRect(-1.05 + i * 0.097, -1.78, 0.055, 0.14);
  return [cMap, cGlow].map((c) => {
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  });
}

const MAT = new THREE.Matrix4();
const P2 = new THREE.Vector2();

type KeyAction = 'buy' | 'sell' | 'next';

interface Satellite {
  obj: THREE.Object3D;
  base: THREE.Vector3;
  phase: number;
  spin: THREE.Vector3;
  face: boolean; // carries a label, so it sways instead of tumbling
  depth: number;
}

const BUDGET = 3e6; // most pixels to draw per frame; lowered on slow machines
const SCREEN_CORNERS = [[-1.18, -0.826], [1.18, -0.826], [1.18, 0.826], [-1.18, 0.826]] as const;

export class Terminal {
  readonly pose: Pose = { px: 0.27, py: 0, s: 1, rx: 0.12, ry: -0.5, rz: 0.06 };
  private isVisible = true;
  get visible() { return this.isVisible; }
  set visible(on: boolean) {
    this.isVisible = on;
    if (!on) document.documentElement.classList.remove('over-device', 'over-key');
  }
  onModeChange: (m: Program) => void = () => {};
  /** BUY on the contact screen */
  onSayHi: () => void = () => {};

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private fx: ShaderPass;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private group = new THREE.Group(); // follows the scroll pose
  private device = new THREE.Group(); // gets tilt + drag rotation
  private sats = new THREE.Group();
  private satellites: Satellite[] = [];
  private screen = new Screen();
  private screenTex: THREE.CanvasTexture;
  /** 0 = assembled, 1 = pulled apart into its layers */
  explode = 0;
  intro = 0; // same, for the entrance: kept apart so it can't fight the scroll
  private burst = 0; // eased explode
  private layers: { g: THREE.Group; z: number }[] = [];
  private packets!: THREE.InstancedMesh; // light running along the board's traces
  private flow = 0;
  private plain = false; // refraction given up on a slow machine
  private pulse = 0; // a key press sends a surge through the board
  private book: { mesh: THREE.InstancedMesh; side: number }[] = [];
  private led!: THREE.Mesh;
  private ledOn = new THREE.Color('#d4ff3a');
  private ledOff = new THREE.Color('#3d4a12');
  private themed: ((t: Theme) => void)[] = []; // redraws anything that carries an accent colour
  private rim!: THREE.PointLight;
  private warm!: THREE.PointLight;
  private frame = 0;
  private lastY = 0;
  private sway = 0; // lean from scrolling
  private touch = matchMedia('(pointer: coarse)').matches;
  private budget = BUDGET;
  private steps = 0; // quality steps given up so far
  private settled = false;
  private box = { x: 0, w: 1 }; // the vertical slice of the window the canvas covers
  private dtAvg = 1 / 60;
  private dtCount = 0;
  private meteor = new THREE.PointLight('#ffffff', 0, 16, 1.6); // follows the shooting star
  private meteorPos = new THREE.Vector3();
  private pmrem!: THREE.PMREMGenerator;
  private envTex: THREE.Texture | null = null;
  private screenMesh!: THREE.Mesh;
  private speed = 0; // smoothed cursor speed, 0..1
  private lastMove = { x: 0, y: 0, t: 0 };
  private corner = new THREE.Vector3();
  private keys: THREE.Mesh[] = [];
  private hitTargets: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2(-10, -10);
  private pointer = { x: 0, y: 0, cx: -1, cy: -1, has: false };
  private tilt = { x: 0, y: 0 };
  private cur: Pose = { ...this.pose };
  private reduced: boolean;

  private hover = false;
  private moved = false; // pointer moved since the last frame
  private hoverKey: THREE.Mesh | null = null;
  private thermal = 0;
  private glitch = 0;
  private nextIdleGlitch = performance.now() + 4000;

  private drag = { on: false, moved: 0, lx: 0, ly: 0, lt: 0, x: 0, y: 0, vx: 0, vy: 0 };

  constructor(canvas: HTMLCanvasElement, reduced: boolean) {
    this.reduced = reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    // Neutral keeps brand colours (lime, pink, the screen) true instead of greying them like ACES
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.transmissionResolutionScale = this.touch ? 0.35 : 0.5; // what glass sees is blurred anyway

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environmentIntensity = 1;

    this.camera.position.set(0, 0, 13);

    this.screenTex = new THREE.CanvasTexture(this.screen.canvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    // sharpest sampling the GPU offers, so the screen holds up at an angle
    this.screenTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.screenTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.screenTex.magFilter = THREE.LinearFilter;

    this.buildDevice();
    this.buildBook();
    this.buildSatellites();
    this.group.add(this.device, this.sats);
    this.scene.add(this.group, skyBehindGlass);
    skyBehindGlass.onBeforeRender = (r) => {
      const seen = r.getRenderTarget();
      skyBehindGlass.material.colorWrite = seen !== this.composer.renderTarget1 && seen !== this.composer.renderTarget2;
    };

    this.rim = new THREE.PointLight('#d4ff3a', 40, 22);
    this.rim.position.set(-4.5, 3, -2.5);
    this.warm = new THREE.PointLight('#ff8a9e', 30, 22);
    this.warm.position.set(5, -2.5, 3);
    const key = new THREE.DirectionalLight('#ffffff', 1.2);
    key.position.set(2, 5, 7);
    this.scene.add(this.rim, this.warm, key, this.meteor);

    // post-processing: render → thermal/glitch → tone map + sRGB.
    // The render target is multisampled: without it the composer drops the canvas's
    // antialiasing and every edge stair-steps.
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    const rp = new RenderPass(this.scene, this.camera);
    rp.clearAlpha = 0;
    this.fx = new ShaderPass(ThermalGlitchShader);
    this.composer.addPass(rp);
    this.composer.addPass(this.fx);
    this.composer.addPass(new OutputPass());

    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('themechange', (e) => this.applyTheme((e as CustomEvent<Theme>).detail));
    this.resize();
    this.applyTheme(current);
  }

  /**
   * Studio lighting baked into an environment map: a room in the sky's colour, a few bright softboxes and
   * two strips in the theme accents, so glass and chrome reflect the page they float over.
   */
  private buildEnv(t: Theme) {
    const env = new THREE.Scene();
    env.background = new THREE.Color(t.mid).multiplyScalar(t.light ? 0.9 : 1.2);
    const add = (w: number, h: number, x: number, y: number, z: number, color: string, k: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }),
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    add(9, 5, 0, 7, 2, '#ffffff', 2.4); // top softbox
    add(1.2, 9, -7, 1, 3, '#ffffff', 3.4); // tall key strip, left
    add(1, 9, 7, 0, -1, '#ffffff', 2); // fill strip, right
    add(9, 1.2, 0, -3, 8, '#ffffff', 1); // low front bounce
    add(12, 5, 0, -7, 1, t.accent2, 1.3); // the horizon glow, from below
    add(5, 7, 7, 3, 5, t.accent, 0.9); // sky glow, front right
    add(1.2, 9, -5, 0, -7, t.accent, 2.6); // accent kicker
    add(1.2, 9, 5, 0, -7, t.accent2, 2.2); // second accent kicker
    this.envTex?.dispose();
    this.envTex = this.pmrem.fromScene(env, 0.015).texture;
    this.scene.environment = this.envTex;
    env.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }

  applyTheme(t: Theme) {
    M.lime.color.set(t.accent);
    M.pink.color.set(t.accent2);
    // a faint self-glow keeps accent parts their true colour under the dark studio light
    M.shell.color.set('#ffffff').lerp(new THREE.Color(t.accent), 0.12);
    const tint = (m: THREE.MeshPhysicalMaterial, c: string, dist: number) => {
      m.attenuationColor.set(c);
      m.attenuationDistance = dist;
    };
    tint(M.shell, t.accent, 1.4);
    tint(M.key, '#ffffff', 1);
    tint(M.key2, t.accent2, 0.3);
    M.key.emissive.set('#ffffff').multiplyScalar(0.42);
    M.key2.emissive.set(t.accent2).multiplyScalar(0.2);
    M.gem1.emissive.set(t.accent).multiplyScalar(0.2);
    M.gem2.emissive.set(t.accent2).multiplyScalar(0.08);
    tint(M.gem1, t.accent, 0.8);
    tint(M.gem2, t.accent2, 0.8);
    if (this.plain) this.plainGlass(); // the tint lives in `color` there
    const sky = skyBehindGlass.material.uniforms;
    sky.a.value.set(t.bg);
    sky.b.value.set(t.mid);
    sky.c1.value.set(t.accent);
    sky.c2.value.set(t.accent2);
    M.board.map?.dispose();
    M.board.emissiveMap?.dispose();
    [M.board.map, M.board.emissiveMap] = boardTextures(t);
    M.board.needsUpdate = true;
    (this.packets.material as THREE.MeshBasicMaterial).color.set(t.accent).lerp(new THREE.Color('#ffffff'), 0.55);
    M.lime.emissive.set(t.accent).multiplyScalar(0.22);
    M.pink.emissive.set(t.accent2).multiplyScalar(0.18);
    this.rim.color.set(t.accent);
    this.warm.color.set(t.accent2);
    this.ledOn.set(t.accent);
    this.ledOff.set(t.accent).multiplyScalar(0.22);
    setScreenTheme(t.accent, t.accent2, `#${new THREE.Color(t.light ? '#1c2b86' : t.bg).multiplyScalar(0.2).getHexString()}`);
    this.buildEnv(t);
    this.themed.forEach((f) => f(t));
  }

  /** a text label whose colours depend on the theme; redrawn on theme change */
  private themedLabel(mat: THREE.MeshBasicMaterial, draw: (t: Theme) => THREE.CanvasTexture) {
    const f = (t: Theme) => {
      mat.map?.dispose();
      mat.map = draw(t);
      mat.needsUpdate = true;
    };
    this.themed.push(f);
    f(current);
  }

  /* ---------------- model ---------------- */
  private layer(z: number) {
    const g = new THREE.Group();
    this.layers.push({ g, z });
    this.device.add(g);
    return g;
  }

  private buildDevice() {
    const back = this.layer(-1.35);
    const board = this.layer(-0.55);
    const front = this.layer(0.3);
    const display = this.layer(1.05);
    const pad = this.layer(1.05);

    // shell: two glass halves with a real chamfer, so edges catch highlights
    const bevel = 0.06;
    const half = extrude(roundedRect(W - bevel * 2, H - bevel * 2, 0.32), 0.16, bevel, 8);
    half.translate(0, 0, bevel);
    const tray = new THREE.Mesh(half, M.shell);
    tray.position.z = -FRONT;
    back.add(tray);
    const lid = new THREE.Mesh(half, M.shell);
    front.add(lid);
    this.hitTargets.push(tray, lid);

    // accent gasket between the halves, visible as a glowing stripe around the edge
    const gasketShape = roundedRect(W + 0.01, H + 0.01, 0.34) as THREE.Shape;
    gasketShape.holes.push(offsetPath(W - 0.14, H - 0.14, 0.28, 0));
    const gasket = new THREE.Mesh(extrude(gasketShape, 0.05, 0), M.lime);
    gasket.position.z = -0.025;
    front.add(gasket);

    this.buildBoard(board);

    // display module: housing, screen, sheen and a chrome bezel ring
    const housing = new THREE.Mesh(new RoundedBoxGeometry(2.46, 1.75, 0.1, 4, 0.05), M.dark);
    housing.position.set(0, 0.86, FRONT - 0.045);
    display.add(housing);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.36, 1.652),
      new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false }),
    );
    screen.position.set(0, 0.86, FRONT + 0.008);
    display.add(screen);
    this.screenMesh = screen;
    this.hitTargets.push(screen);

    const film = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 1.7), M.film);
    film.position.set(0, 0.86, FRONT + 0.02);
    display.add(film);

    const ringShape = roundedRect(2.5, 1.79, 0.13) as THREE.Shape;
    ringShape.holes.push(offsetPath(2.4, 1.69, 0.07, 0));
    const ring = new THREE.Mesh(extrude(ringShape, 0.016, 0.01, 4), M.chrome);
    ring.position.set(0, 0.86, FRONT + 0.01);
    display.add(ring);

    // top strip: LED, speaker slots, screws
    this.led = new THREE.Mesh(new THREE.CircleGeometry(0.04, 32), new THREE.MeshBasicMaterial({ color: '#d4ff3a', toneMapped: false }));
    this.led.position.set(-0.9, 1.84, FRONT + 0.004);
    front.add(this.led);
    const slot = new RoundedBoxGeometry(0.03, 0.12, 0.02, 2, 0.012);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(slot, M.dark);
      s.position.set(0.38 + i * 0.09, 1.84, FRONT);
      front.add(s);
    }
    const screwGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.02, 24);
    screwGeo.rotateX(Math.PI / 2);
    const slotGeo = new THREE.BoxGeometry(0.06, 0.012, 0.01);
    [
      [-1.18, 1.84],
      [1.18, 1.84],
      [-1.18, -1.84],
      [1.18, -1.84],
    ].forEach(([x, y]) => {
      const sc = new THREE.Mesh(screwGeo, M.chrome);
      sc.position.set(x, y, FRONT + 0.005);
      const cut = new THREE.Mesh(slotGeo, M.dark);
      cut.position.z = 0.011;
      cut.rotation.z = Math.random() * Math.PI;
      sc.add(cut);
      front.add(sc);
    });

    // side buttons and a USB-C port
    const sideGeo = new RoundedBoxGeometry(0.08, 0.38, 0.14, 3, 0.035);
    const side1 = new THREE.Mesh(sideGeo, M.chrome);
    side1.position.set(W / 2 + 0.01, 1.05, 0.12);
    const side2 = new THREE.Mesh(sideGeo, M.pink);
    side2.position.set(W / 2 + 0.01, 0.52, 0.12);
    const port = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.08, 0.13, 3, 0.04), M.dark);
    port.position.set(0, -H / 2 + 0.01, -0.14);
    front.add(side1, side2);
    back.add(port);

    // BUY / SELL
    const bigGeo = new RoundedBoxGeometry(1.12, 0.38, 0.13, 6, 0.07);
    const mkKey = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, text: string, color: (t: Theme) => string, action: KeyAction, w: number, h: number, size: number) => {
      const k = new THREE.Mesh(geo, mat);
      k.position.set(x, y, FRONT + 0.075);
      const lm = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
      this.themedLabel(lm, (t) => label(text, color(t), size));
      const l = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lm);
      l.position.z = 0.067;
      k.add(l);
      k.userData = { action, rest: k.position.z, press: 0 };
      pad.add(k);
      this.keys.push(k);
      this.hitTargets.push(k);
    };
    mkKey(bigGeo, M.lime, -0.6, -0.28, 'BUY', () => '#0a0a0a', 'buy', 0.9, 0.34, 44);
    mkKey(bigGeo, M.pink, 0.6, -0.28, 'SELL', () => '#0a0a0a', 'sell', 0.9, 0.34, 44);

    const smallGeo = new RoundedBoxGeometry(0.5, 0.28, 0.11, 6, 0.06);
    const labels = ['7', '8', '9', 'µs', '4', '5', '6', 'EV', '1', '2', '3', 'q'];
    labels.forEach((lab, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      mkKey(smallGeo, col === 3 ? M.key2 : M.key, -0.93 + col * 0.62, -0.78 - row * 0.37, lab, () => '#0a1030', 'next', 0.44, 0.165, 38);
    });

    // engraved model plate
    const brand = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.18),
      new THREE.MeshBasicMaterial({
        map: textTexture([{ text: 'MSR-01  ·  LOW LATENCY', color: '#ffffff', font: '600 26px "JetBrains Mono", monospace', y: 30 }], 512, 60),
        transparent: true,
      }),
    );
    brand.position.set(0, -1.84, FRONT + 0.006);
    front.add(brand);
  }

  /** What you see through the glass: board, processor, memory, battery, coil, and light on the traces. */
  private buildBoard(g: THREE.Group) {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    const face = add(new THREE.PlaneGeometry(BW, BH), M.board, 0, 0, 0.001);
    const rear = add(new THREE.PlaneGeometry(BW, BH), M.board, 0, 0, -0.041);
    rear.rotation.y = Math.PI;
    add(new THREE.BoxGeometry(BW, BH, 0.04), M.gold, 0, 0, -0.02);
    face.renderOrder = -1;

    add(new RoundedBoxGeometry(0.62, 0.62, 0.07, 3, 0.03), M.chrome, 0, 0, 0.04);
    add(new RoundedBoxGeometry(0.44, 0.44, 0.05, 3, 0.02), M.dark, 0, 0, 0.07);
    for (const [x, y] of [[-0.85, 1.2], [0.85, 1.2], [-0.85, 0.8], [0.85, 0.8]]) add(new RoundedBoxGeometry(0.36, 0.26, 0.06, 2, 0.02), M.dark, x, y, 0.035);
    const can = new THREE.CylinderGeometry(0.07, 0.07, 0.13, 24);
    can.rotateX(Math.PI / 2);
    for (let i = 0; i < 5; i++) add(can, i % 2 ? M.pink : M.lime, -0.98, -0.62 - i * 0.24, 0.07);
    const coil = new THREE.TorusGeometry(0.13, 0.05, 14, 36);
    add(coil, M.gold, 0.95, -0.72, 0.06);
    add(coil, M.gold, 0.95, -1.12, 0.06);
    // battery on the rear, so the back is worth turning round for
    add(new RoundedBoxGeometry(1.7, 1.5, 0.12, 5, 0.06), M.pink, 0, -0.75, -0.11);

    this.packets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.024, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), TRACES.length);
    this.packets.frustumCulled = false;
    g.add(this.packets);
  }

  /**
   * An order book as a stage under the device: glass bars, bids on one side and asks on the other, deeper
   * further from the middle, as market depth is. Illustrative, like the screen; the bars just breathe.
   */
  private buildBook() {
    const geo = new RoundedBoxGeometry(0.24, 1, 0.24, 3, 0.04);
    geo.translate(0, 0.5, 0); // grow from the floor
    for (const side of [-1, 1]) {
      const mesh = new THREE.InstancedMesh(geo, side < 0 ? M.gem1 : M.gem2, 21);
      mesh.frustumCulled = false;
      mesh.position.y = -3.15;
      this.sats.add(mesh);
      this.book.push({ mesh, side });
    }
  }

  /** `rise` 0..1 grows the whole book out of the floor */
  private drawBook(ts: number, rise: number) {
    for (const { mesh, side } of this.book) {
      mesh.visible = rise > 0.01;
      if (!mesh.visible) continue;
      for (let i = 0; i < mesh.count; i++) {
        const col = i % 7;
        const row = Math.floor(i / 7);
        const wave = Math.sin(ts * 0.8 + col * 0.9 + row * 1.7 + side) * 0.5 + Math.sin(ts * 0.37 + col * 2.1 - row) * 0.5;
        const h = 0.1 + (col / 6) ** 1.4 * 0.8 * (1 + wave * 0.28) + row * 0.03;
        MAT.makeScale(1, h * rise, 1).setPosition(side * (0.16 + col * 0.29), 0, 0.5 - row * 0.32);
        mesh.setMatrixAt(i, MAT);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------------- company: chips and keycaps floating around it ---------------- */
  private buildSatellites() {
    const chipGeo = new RoundedBoxGeometry(1.15, 0.42, 0.08, 4, 0.06);
    const chips: [string, string, (t: Theme) => string, number, number, number][] = [
      ['BTC-PERP', '+0.42%', () => '#ffffff', -2.45, 1.35, 0.5],
      ['fill prob.', '0.83', () => '#ffffff', 1.5, 1.55, -1.3],
      ['EV', '+1.4 bps', () => '#ffffff', 1.75, -1.6, 0.8],
      ['latency', '6.4 µs', () => '#ffffff', -2.3, -1.35, -0.4],
    ];
    chips.forEach(([k, v, col, x, y, z], n) => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(chipGeo, n % 2 ? M.gem2 : M.gem1);
      const fm = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
      this.themedLabel(fm, (t) =>
        textTexture(
          [
            { text: k, color: 'rgba(255,255,255,0.85)', font: '500 60px "JetBrains Mono", monospace', y: 68 },
            { text: v, color: col(t), font: '700 88px "JetBrains Mono", monospace', y: 164 },
          ],
          640,
          232,
        ),
      );
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.39), fm);
      face.position.z = 0.045;
      g.add(m, face);
      this.addSat(g, x, y, z, true);
    });

    const capGeo = new RoundedBoxGeometry(0.42, 0.42, 0.26, 5, 0.09);
    (
      [
        [M.gem1, -2.75, 0.05, -1.0],
        [M.gem2, 1.95, -0.5, -0.9],
        [M.chrome, 1.95, 0.3, -1.5],
      ] as [THREE.Material, number, number, number][]
    ).forEach(([mat, x, y, z]) => this.addSat(new THREE.Mesh(capGeo, mat), x, y, z));

    // candlesticks: one up, one down
    (
      [
        [M.gem1, 0.62, -1.75, 2.05, -0.2],
        [M.gem2, 0.42, -2.95, -0.75, 0.2],
      ] as [THREE.Material, number, number, number, number][]
    ).forEach(([mat, h, x, y, z]) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new RoundedBoxGeometry(0.24, h, 0.24, 4, 0.05), mat));
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, h * 1.9, 12), M.chrome));
      this.addSat(g, x, y, z);
    });
  }

  private addSat(obj: THREE.Object3D, x: number, y: number, z: number, face = false) {
    obj.position.set(x, y, z);
    obj.rotation.set(Math.random() * 0.6 - 0.3, Math.random() * 0.8 - 0.4, Math.random() * 0.4 - 0.2);
    this.sats.add(obj);
    this.satellites.push({
      obj,
      base: new THREE.Vector3(x, y, z),
      phase: Math.random() * Math.PI * 2,
      spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.35),
      face,
      depth: 0.4 + (z + 1.5) * 0.25,
    });
  }

  /* ---------------- interaction ---------------- */
  private onMove = (e: PointerEvent) => {
    this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    this.pointer.cx = e.clientX;
    this.pointer.cy = e.clientY;
    this.pointer.has = true;
    this.ndc.set(this.slice(e.clientX) * 2 - 1, -this.pointer.y);
    this.moved = true;
    const now = performance.now();
    const dtm = Math.max(now - this.lastMove.t, 1);
    const v = Math.hypot(e.clientX - this.lastMove.x, e.clientY - this.lastMove.y) / dtm; // px per ms
    this.speed = Math.max(this.speed, Math.min(v / 2.5, 1));
    this.lastMove = { x: e.clientX, y: e.clientY, t: now };

    if (this.drag.on) {
      const now = performance.now();
      const dt = Math.max((now - this.drag.lt) / 1000, 1 / 240);
      const dx = e.clientX - this.drag.lx;
      const dy = e.clientY - this.drag.ly;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      // 1:1-ish tracking: 0.008 rad per pixel, velocity kept for the release
      this.drag.y += dx * 0.008;
      this.drag.x += dy * 0.008;
      this.drag.vy = (dx * 0.008) / dt;
      this.drag.vx = (dy * 0.008) / dt;
      this.drag.lx = e.clientX;
      this.drag.ly = e.clientY;
      this.drag.lt = now;
    }
  };

  private onDown = (e: PointerEvent) => {
    if (!this.visible || !this.hover) return;
    this.ndc.set(this.slice(e.clientX) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    if (this.hoverKey) this.pressKey(this.hoverKey);
    if (e.pointerType === 'touch') return; // let touch keep scrolling the page
    e.preventDefault();
    Object.assign(this.drag, { on: true, moved: 0, lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0 });
    document.documentElement.classList.add('is-grabbing');
  };

  private onUp = () => {
    if (!this.drag.on) return;
    this.drag.on = false;
    document.documentElement.classList.remove('is-grabbing');
    // a click on the body (not a key, not a drag) cycles the program
    if (this.drag.moved < 6 && !this.hoverKey) this.nextMode();
  };

  private pressKey(k: THREE.Mesh) {
    k.userData.press = 1;
    this.pulse = 1;
    const now = performance.now();
    const a = k.userData.action as KeyAction;
    if (a === 'buy' && this.screen.current === 'hello') {
      this.screen.flash('HI!', 'opening your mail app', 'lime', now);
      setTimeout(() => this.onSayHi(), 450);
    } else if (a === 'buy') this.screen.flash('BUY', 'demo order · 0.01 BTC', 'lime', now);
    else if (a === 'sell') this.screen.flash('SELL', 'demo order · 0.01 BTC', 'pink', now);
    else this.nextMode();
    this.kick(a === 'next' ? 0.5 : 0.3);
  }

  private nextMode() {
    const i = MODES.indexOf(this.screen.current as ScreenMode); // from 'hello' (-1) this wraps to the first project
    this.setMode(MODES[(i + 1) % MODES.length], false);
    this.onModeChange(this.screen.current);
  }

  private kick(amount: number) {
    if (this.reduced) return;
    this.glitch = Math.max(this.glitch, amount);
  }

  setMode(mode: Program, pressKey = true) {
    if (mode === this.screen.current) return;
    this.screen.setMode(mode, performance.now());
    this.kick(0.7);
    if (pressKey) this.keys[2 + Math.floor(Math.random() * 12)].userData.press = 1;
  }

  /** window x in px -> 0..1 across the canvas */
  private slice = (x: number) => (x - this.box.x) / this.box.w;

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // beside the text the device never leaves the right of the window, so only that slice is drawn:
    // every full-screen pass gets cheaper by the same share. Stacked above the text, it needs the width.
    const x = w <= 820 || w <= h ? 0 : Math.round(Math.max(0, w * 0.75 - h * 0.58));
    this.box = { x, w: w - x };
    const pr = Math.max(0.75, Math.min(window.devicePixelRatio, 2, Math.sqrt(this.budget / (this.box.w * h))));
    const canvas = this.renderer.domElement;
    canvas.style.left = `${x}px`;
    canvas.style.width = `${this.box.w}px`;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.box.w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(this.box.w, h);
    this.fx.uniforms.uRes.value.set(this.box.w, h);
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, x, 0, this.box.w, h);
    skyBehindGlass.material.uniforms.left.value = x / w;
  }

  private updateHover() {
    if (!this.pointer.has || !this.visible) {
      this.hover = false;
      this.hoverKey = null;
      return;
    }
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.hitTargets, false)[0];
    const was = this.hover;
    this.hover = !!hit;
    this.hoverKey = hit && this.keys.includes(hit.object as THREE.Mesh) ? (hit.object as THREE.Mesh) : null;
    if (this.hover && !was) this.kick(0.35);
    const root = document.documentElement.classList;
    root.toggle('over-device', this.hover);
    root.toggle('over-key', !!this.hoverKey);
  }

  /** Tinted see-through plastic instead of refraction, which costs a second render pass. */
  private plainGlass() {
    this.plain = true;
    for (const m of GLASS) {
      m.color.copy(m.attenuationColor);
      Object.assign(m, { transmission: 0, dispersion: 0, transparent: true, opacity: m === M.shell ? 0.3 : 0.62, needsUpdate: true });
    }
  }

  /* ---------------- frame ---------------- */
  render(time: number, dt: number) {
    if (!this.visible) return;

    // ease towards the scroll pose (frame-rate independent)
    const k = 1 - Math.exp(-dt * 11);
    const c = this.cur;
    const p = this.pose;
    if (!this.frame) Object.assign(c, { px: p.px, py: p.py, s: p.s, rx: p.rx, ry: p.ry, rz: p.rz }); // start there, don't slide in from a default
    c.px += (p.px - c.px) * k;
    c.py += (p.py - c.py) * k;
    c.s += (p.s - c.s) * k;
    c.rx += (p.rx - c.rx) * k;
    c.ry += (p.ry - c.ry) * k;
    c.rz += (p.rz - c.rz) * k;

    const open = this.reduced ? 0 : Math.max(this.explode, this.intro);
    this.burst = this.frame ? this.burst + (open - this.burst) * k : open;
    const ex = this.burst;
    for (const l of this.layers) l.g.position.z = l.z * ex;

    if (!this.reduced) {
      const kt = 1 - Math.exp(-dt * 4);
      this.tilt.x += (this.pointer.y * 0.16 - this.tilt.x) * kt;
      this.tilt.y += (this.pointer.x * 0.26 - this.tilt.y) * kt;
    }

    // drag spring: critically-damped-ish return with the release velocity handed off
    if (!this.drag.on) {
      const stiff = 120;
      const damp = 2 * 0.78 * Math.sqrt(stiff);
      this.drag.vx += (-stiff * this.drag.x - damp * this.drag.vx) * dt;
      this.drag.vy += (-stiff * this.drag.y - damp * this.drag.vy) * dt;
      this.drag.x += this.drag.vx * dt;
      this.drag.y += this.drag.vy * dt;
    }

    const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z;
    const viewW = viewH * this.camera.aspect;
    const float = this.reduced ? 0 : Math.sin(time * 0.0011) * 0.08;
    this.group.position.set(c.px * viewW, -c.py * viewH + float, 0);
    this.group.scale.setScalar(c.s * (1 - ex * 0.14));
    this.group.rotation.set(c.rx, c.ry, c.rz + (this.reduced ? 0 : Math.sin(time * 0.0007) * 0.02));
    // it leans into the scroll and swings back, so it answers the wheel at once and feels like it has mass
    const y = window.scrollY;
    const lean = this.reduced || !this.frame ? 0 : THREE.MathUtils.clamp((y - this.lastY) / Math.max(dt, 0.001) / 14000, -0.2, 0.2);
    this.sway += (lean - this.sway) * (1 - Math.exp(-dt * 9));
    this.lastY = y;
    // pulled apart, it turns side-on so the layers read
    this.device.rotation.set(this.tilt.x + this.drag.x + ex * 0.12 + this.sway, this.tilt.y + this.drag.y - ex * 0.5, 0);

    // satellites bob and tumble, with a little pointer parallax by depth
    const ts = time * 0.001;
    const spread = THREE.MathUtils.clamp(this.camera.aspect, 0.62, 1); // pull them in on portrait windows
    const stacked = window.innerWidth <= 820 || spread < 1; // the device sits above the text, not beside it
    for (const s of this.satellites) {
      // stacked, the lower pieces would sit on the text, so they sit this one out
      s.obj.visible = !(stacked && s.base.y < -0.6);
      const bob = this.reduced ? 0 : Math.sin(ts * 0.9 + s.phase) * 0.12;
      s.obj.position.set(
        s.base.x * spread + this.tilt.y * s.depth * 1.2,
        s.base.y + bob - this.tilt.x * s.depth,
        s.base.z,
      );
      if (s.face) {
        // turned a little towards the viewer, against the device's own angle
        const sway = this.reduced ? 0 : Math.sin(ts * 0.6 + s.phase);
        s.obj.rotation.set(sway * 0.16, 0.3 + sway * 0.28, Math.sin(s.phase) * 0.14);
      } else if (!this.reduced) {
        s.obj.rotation.x += s.spin.x * dt;
        s.obj.rotation.y += s.spin.y * dt;
        s.obj.rotation.z += s.spin.z * dt * 0.5;
      }
    }

    // in a portrait hero (px 0.03) the floor is where the text is, so the book only rises once the device leaves it
    // (and it stays down in the small phone sign-off, where it would sit behind the text)
    const rise = stacked ? THREE.MathUtils.clamp(Math.abs(c.px - 0.03) / 0.028, 0, 1) * THREE.MathUtils.smoothstep(c.s, 0.5, 0.62) : 1;
    this.drawBook(this.reduced ? 0 : ts, rise);

    // light runs along the traces; a key press sends a surge through
    this.pulse = Math.max(0, this.pulse - dt * 1.4);
    if (!this.reduced) this.flow += dt * (0.22 + this.pulse * 1.6);
    TRACES.forEach((path, i) => {
      pointOn(path, (this.flow * (0.7 + (i % 4) * 0.2) + i * 0.37) % 1, P2);
      this.packets.setMatrixAt(i, MAT.makeTranslation(P2.x, P2.y, 0.015));
    });
    this.packets.instanceMatrix.needsUpdate = true;
    M.board.emissiveIntensity = 0.55 + this.pulse * 1.4;

    // key press springs
    for (const key of this.keys) {
      const u = key.userData;
      u.press = Math.max(0, u.press - dt * 5);
      const target = key === this.hoverKey ? 0.012 : 0;
      key.position.z = u.rest - u.press * 0.05 - target;
    }

    if (this.moved || this.frame % 6 === 0) this.updateHover();
    this.moved = false;

    // thermal lens fades in while hovering; glitch decays; rare idle glitch
    this.thermal += ((this.hover ? 1 : 0) - this.thermal) * (1 - Math.exp(-dt * 8));
    this.glitch = Math.max(0, this.glitch - dt * 2.6);
    if (!this.reduced && time > this.nextIdleGlitch) {
      this.kick(0.28);
      this.nextIdleGlitch = time + 5000 + Math.random() * 5000;
    }
    const u = this.fx.uniforms;
    u.uThermal.value = this.thermal;
    this.speed *= Math.exp(-dt * 3);
    u.uSpeed.value = this.speed;
    // project the screen's corners so the shader can keep the display readable under the lens
    this.screenMesh.updateWorldMatrix(true, false);
    const q = u.uQuad.value as THREE.Vector2[];
    for (let i = 0; i < SCREEN_CORNERS.length; i++) {
      const [x, y] = SCREEN_CORNERS[i];
      this.corner.set(x, y, 0).applyMatrix4(this.screenMesh.matrixWorld).project(this.camera);
      q[i].set(this.corner.x * 0.5 + 0.5, this.corner.y * 0.5 + 0.5);
    }
    u.uGlitch.value = this.glitch;
    u.uTilt.value.set(this.tilt.y + this.drag.y, this.tilt.x + this.drag.x);
    u.uTime.value = ts;
    if (this.pointer.has) u.uMouse.value.set(this.slice(this.pointer.cx), 1 - this.pointer.cy / window.innerHeight);

    // a passing shooting star: put a light where its head is, a little in front of the device,
    // so its glow slides across the glossy body and the glass
    if (skyLight.i > 0.01) {
      const nx = this.slice(skyLight.x) * 2 - 1;
      const ny = -((skyLight.y / window.innerHeight) * 2 - 1);
      this.meteorPos.set(nx, ny, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
      const dist = (this.camera.position.z - 2.2) / -this.meteorPos.z; // reach the plane z = 2.2
      this.meteor.position.copy(this.camera.position).addScaledVector(this.meteorPos, dist);
      this.meteor.color.set(skyLight.color).lerp(new THREE.Color('#ffffff'), 0.45);
      this.meteor.intensity = skyLight.i * 40;
    } else this.meteor.intensity = 0;

    (this.led.material as THREE.MeshBasicMaterial).color.copy(Math.floor(time / 700) % 2 ? this.ledOn : this.ledOff);

    // the screen redraws at 30 fps: half the texture uploads, and nobody reads an order book faster
    this.frame++;
    if (this.frame % 2 === 1) {
      this.screen.draw(time);
      this.screenTex.needsUpdate = true;
    }

    // if frames keep running slow, give things up one at a time: pixels twice, then refraction, then pixels again.
    // If a steady 30 fps doesn't budge after the first two, it's a battery saver's cap: take the pixels back.
    this.dtAvg += (dt - this.dtAvg) * 0.04;
    if (!this.settled && ++this.dtCount > 100 && this.dtAvg > 1 / 48) {
      this.dtCount = 0;
      const step = this.steps++;
      if (step === 2 && Math.abs(this.dtAvg - 1 / 30) < 0.001) {
        this.budget = BUDGET;
        this.settled = true;
      } else if (step === 2) this.plainGlass();
      else this.budget *= 0.6;
      if (step > 3) this.settled = true;
      this.resize();
    }
    this.composer.render(dt);
  }
}
