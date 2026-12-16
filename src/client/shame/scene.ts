/**
 * Wall of Shame arcade scene. Everything is drawn in code on one 320x180 canvas that the page scales
 * up with smoothing off. The player is built from separate parts (legs, torso, head, two arms, can, key)
 * posed by a timeline, so every scene has its own clear silhouette.
 *
 * Timeline (seconds): 0 defeat · 3 the can · 5 puncture · 6.5 shotgun · 11.5 crush · 13 shame (holds).
 */
export const W = 320;
export const H = 180;
export const T = { defeat: 0, can: 3, puncture: 5, stab: 5.65, shotgun: 6.5, crack: 7.4, crush: 11.5, smash: 12, release: 12.25, gameOver: 12.5, shame: 13 } as const;
/** Time used for the still image (reduced motion): the settled shame scene. */
export const STILL_AT = 15;

export type SoundCue = 'sad' | 'hiss' | 'crack' | 'gulp' | 'crunch' | 'gameover';
const GULPS = [7.8, 8.4, 9.0, 9.6, 10.2, 10.8];
export const CUES: { at: number; cue: SoundCue }[] = [
  { at: 0.15, cue: 'sad' }, { at: T.stab, cue: 'hiss' }, { at: T.crack, cue: 'crack' },
  ...GULPS.map((at) => ({ at, cue: 'gulp' as const })), { at: T.smash, cue: 'crunch' }, { at: T.gameOver, cue: 'gameover' },
];

export interface ShameData { week: number; teamName: string; managerName: string; points: number }

/* ---------------- palette ---------------- */
const C = {
  navy: '#0a0a1f', navy2: '#141438', navy3: '#1e1e52', pink: '#ff2e88', pinkD: '#b3125c', cyan: '#29e7ff', cyanD: '#1594ad',
  yellow: '#ffe23d', green: '#3dff6e', red: '#ff3b3b', white: '#f4f4ff', grey: '#8a8ab0', greyD: '#4a4a6e', out: '#05050f',
  skin: '#e8a274', skinD: '#b9744d', silver: '#c9d2e0', beer: '#ffd34d',
};
const PAL: Record<string, string> = {
  K: C.out, P: C.pink, p: C.pinkD, C: C.cyan, c: C.cyanD, S: C.skin, s: C.skinD, W: C.white, G: C.grey,
  Y: C.yellow, N: C.green, A: C.silver, B: C.cyan, R: C.red, g: C.greyD,
};
const FONT = '"Press Start 2P", monospace';

/* ---------------- sprites (pixel maps, facing right) ---------------- */
const HEAD = [
  '....KKKKKKK.....',
  '..KKPPPPPPPKK...',
  '.KPPPPPPPPPPPK..',
  'KPPCCCPPPPPPPPK.',
  'KPPPPPCCCPPPPPK.',
  'KPPPPPPPPCCKKKKK',
  'KPPPPPPPPPKSSSSK',
  'KPPWWPPPPKSSSSGK',
  'KPPWWPPPPKSSSSGK',
  'KPPPPPPPPKSSSSGK',
  'KPPPPPPPPKSSSSGK',
  '.KPPPPPPPKSSSSGK',
  '.KPPPPPPPPKKKKKK',
  '..KKPPPPPK......',
  '....KKKKK.......',
];
/** Neck pivot inside the head sprite. */
const HEAD_PIVOT = { x: 6, y: 14 };
const MOUTH = { x: 13, y: 10 };
const FOREHEAD = { x: 11, y: 5 };
type Face = 'sad' | 'look' | 'chug' | 'squint' | 'shame';
const FACES: Record<Face, [number, number, string][]> = {
  // [x, y, palette key] drawn over the face opening
  sad: [[11, 6, 'K'], [12, 7, 'K'], [12, 8, 'K'], [12, 10, 'K'], [13, 10, 'K'], [13, 11, 'K'], [11, 11, 'K'], [12, 9, 'B']],
  look: [[11, 7, 'K'], [12, 7, 'K'], [12, 9, 'K'], [12, 11, 'K'], [13, 11, 'K']],
  chug: [[11, 8, 'K'], [12, 8, 'K'], [12, 10, 'K'], [13, 10, 'K'], [12, 11, 'K'], [13, 11, 'R']],
  squint: [[11, 7, 'K'], [12, 8, 'K'], [11, 9, 'K'], [12, 10, 'W'], [13, 10, 'W'], [12, 11, 'K'], [13, 11, 'K']],
  shame: [[11, 7, 'K'], [12, 8, 'K'], [12, 9, 'K'], [11, 11, 'K'], [12, 10, 'K'], [13, 11, 'K'], [12, 10, 'B'], [11, 10, 'B']],
};
const TORSO = [
  '...KKKKKKKKKKK....',
  '.KKPPPPPPPPPPPKK..',
  'KPPPPPPPPPPPPPPPK.',
  'KPPPPPPPPPPPPPPPK.',
  'KKCCCCCCCCCCCCCKK.',
  '.KCCCCCCCCCCCCCK..',
  '.KCCCCCYYYYCCCCK..',
  '.KCCCCCYCCYCCCCK..',
  '.KCCCCCYCCYCCCCK..',
  '.KCCCCCYYYYCCCCK..',
  '.KCCCCCCCCCCCCCK..',
  '.KCCCCCCCCCCCCCK..',
  '.KPPPPPPPPPPPPPK..',
  '.KCCCCCCCCCCCCCK..',
  '..KCCCCCCCCCCCK...',
  '..KKKKKKKKKKKKK...',
  '..KWWWWWWWWWWWK...',
  '..KWWWWWWWWWWWK...',
];
const TORSO_PIVOT = { x: 8, y: 17 };
const CAN = [
  '..KK..',
  '.KAAK.',
  'KAAAAK',
  'KNNNNK',
  'KNNNNK',
  'KWWWWK',
  'KYYYYK',
  'KNNNNK',
  'KNNNNK',
  'KAAAAK',
  '.KKKK.',
];
const CAN_OPEN = ['.KAK..', ...CAN.slice(1)];
const CAN_PIVOT = { x: 3, y: 6 };
const CAN_HOLE = { x: 1, y: 8 };
const CAN_CRUSHED = [
  '.KKKKKKK.',
  'KAKAAKAAK',
  'KNWNYNNWK',
  'KNNYNWNNK',
  '.KKKKKKK.',
];
const CRUSHED_PIVOT = { x: 4, y: 2 };
const CLOUD = [
  '........KKKK...........',
  '......KKWWGGKK..KKK....',
  '..KKK.KWGGGGGGKKGGGK...',
  '.KGGGKKGGGGGGGGGGGGGKK.',
  'KGWGGGGGGGGGGGGGGGGGGGK',
  'KGGGGGGGGGGGGGGGGGGGGGK',
  'KgggggggggggggggggggggK',
  '.KKKKKKKKKKKKKKKKKKKKK.',
];
const CLOUD_PIVOT = { x: 11, y: 7 };
const KEY = [
  'YYY.....',
  'YKYYYYYY',
  'YYY..Y.Y',
];
const KEY_PIVOT = { x: 1, y: 1 };

type Sprite = HTMLCanvasElement;
function sprite(map: string[], extra: [number, number, string][] = []): Sprite {
  const c = document.createElement('canvas');
  c.width = Math.max(...map.map((r) => r.length));
  c.height = map.length;
  const g = c.getContext('2d')!;
  map.forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(x, y, 1, 1); } }));
  for (const [x, y, k] of extra) { g.fillStyle = PAL[k]; g.fillRect(x, y, 1, 1); }
  return c;
}

/* ---------------- math helpers ---------------- */
interface P { x: number; y: number }
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const clamp01 = (p: number) => Math.max(0, Math.min(1, p));
const rot = (v: P, a: number): P => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
const lerpP = (a: P, b: P, p: number): P => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) });

/** Piecewise eased track: [[time, value], ...]. Holds the first/last value outside the range. */
function track(kf: [number, number][], t: number): number {
  if (t <= kf[0][0]) return kf[0][1];
  for (let i = 0; i < kf.length - 1; i++) {
    const [t0, v0] = kf[i], [t1, v1] = kf[i + 1];
    if (t < t1) return lerp(v0, v1, ease(clamp01((t - t0) / (t1 - t0))));
  }
  return kf[kf.length - 1][1];
}
/** Same for anchors that resolve to points on the current body. */
function trackP<K extends string>(kf: [number, K][], t: number, resolve: (k: K) => P): P {
  if (t <= kf[0][0]) return resolve(kf[0][1]);
  for (let i = 0; i < kf.length - 1; i++) {
    const [t0, k0] = kf[i], [t1, k1] = kf[i + 1];
    if (t < t1) return lerpP(resolve(k0), resolve(k1), ease(clamp01((t - t0) / (t1 - t0))));
  }
  return resolve(kf[kf.length - 1][1]);
}
/** Deterministic pseudo-random in [0,1) for particle i. */
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/* ---------------- pose timeline ---------------- */
const HIP = { x: 70, y: 143 };
const FLOOR = 162;
const L1 = 10, L2 = 10;

const SLUMP: [number, number][] = [[0, 0.1], [0.7, -0.35], [1.7, 0.75], [3, 0.7], [3.6, 0.55], [6.5, 0.55], [7.1, -0.1], [11.5, -0.1], [11.9, 0.05], [13, 0.3], [14.2, 1.35]];
const HEAD_ANG: [number, number][] = [[0, 0.12], [0.7, -0.15], [1.7, 0.32], [3, 0.3], [3.6, 0.55], [5, 0.55], [5.4, 0.42], [6.5, 0.42], [7.1, -0.75], [11.5, -0.75], [11.8, -0.08], [12, 0.12], [12.3, -0.02], [13, 0.2], [14.2, 0.62]];
const CAN_ANG: [number, number][] = [[0, 0.15], [3, 0.15], [3.6, 0], [6.5, 0], [7.1, 0.75], [11.5, 0.75], [11.85, 0], [13, 0]];
type FrontA = 'hip' | 'chest' | 'mouth' | 'above' | 'forehead';
const FRONT: [number, FrontA][] = [[0, 'hip'], [3, 'hip'], [3.6, 'chest'], [6.5, 'chest'], [7.1, 'mouth'], [11.5, 'mouth'], [11.85, 'above'], [12, 'forehead'], [12.25, 'forehead'], [12.9, 'hip']];
type BackA = 'hip' | 'pocket' | 'keyReady' | 'keyIn' | 'canTop';
const BACK: [number, BackA][] = [[0, 'hip'], [5, 'hip'], [5.15, 'pocket'], [5.45, 'keyReady'], [5.65, 'keyIn'], [6.1, 'keyIn'], [6.5, 'hip'], [7.1, 'canTop'], [7.5, 'canTop'], [8, 'hip']];

export type SceneName = 'defeat' | 'can' | 'puncture' | 'shotgun' | 'crush' | 'shame';
export function sceneAt(t: number): SceneName {
  return t < T.can ? 'defeat' : t < T.puncture ? 'can' : t < T.shotgun ? 'puncture' : t < T.crush ? 'shotgun' : t < T.shame ? 'crush' : 'shame';
}

function face(t: number): Face {
  if (t < T.can) return 'sad';
  if (t < T.crack) return 'look';
  if (t < T.crush) return 'chug';
  if (t < T.shame) return 'squint';
  return 'shame';
}

/** Two-bone IK: elbow position for a shoulder and hand target, preferring a low, forward elbow. */
function elbow(s: P, h: P): { e: P; h: P } {
  let dx = h.x - s.x, dy = h.y - s.y;
  let d = Math.hypot(dx, dy) || 0.001;
  const max = L1 + L2 - 0.01;
  if (d > max) { h = { x: s.x + (dx / d) * max, y: s.y + (dy / d) * max }; dx = h.x - s.x; dy = h.y - s.y; d = max; }
  const a = Math.atan2(dy, dx);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const e1 = { x: s.x + L1 * Math.cos(a + b), y: s.y + L1 * Math.sin(a + b) };
  const e2 = { x: s.x + L1 * Math.cos(a - b), y: s.y + L1 * Math.sin(a - b) };
  const score = (e: P) => e.y + 0.6 * e.x;
  return { e: score(e1) >= score(e2) ? e1 : e2, h };
}

/* ---------------- text helpers ---------------- */
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  const push = (w: string) => {
    // Break a single word that is wider than the line.
    while (g.measureText(w).width > maxW) {
      let n = w.length;
      while (n > 1 && g.measureText(w.slice(0, n)).width > maxW) n--;
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, n));
      w = w.slice(n);
    }
    return w;
  };
  for (let w of words) {
    const tryLine = cur ? `${cur} ${w}` : w;
    if (g.measureText(tryLine).width <= maxW) { cur = tryLine; continue; }
    if (cur) lines.push(cur);
    cur = '';
    w = push(w);
    cur = w;
  }
  if (cur) lines.push(cur);
  return lines;
}
/** Wrap at the biggest size that fits in maxLines; last resort truncates with an ellipsis. Never overflows. */
export function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number, sizes = [8, 6]): { size: number; lines: string[] } {
  for (const size of sizes) {
    g.font = `${size}px ${FONT}`;
    const lines = wrap(g, text, maxW);
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  g.font = `${size}px ${FONT}`;
  const lines = wrap(g, text, maxW).slice(0, maxLines);
  let last = lines[maxLines - 1] ?? '';
  while (last && g.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
  lines[maxLines - 1] = `${last.trimEnd()}…`;
  return { size, lines };
}

/* ---------------- the scene ---------------- */
export interface SceneOptions {
  /** Draw one still frame of the final scene and never animate (prefers-reduced-motion). */
  still?: boolean;
  /** Freeze at this time (seconds), for screenshots and checks. */
  freezeAt?: number | null;
  onCue?: (cue: SoundCue) => void;
}

export class ShameScene {
  private g: CanvasRenderingContext2D;
  private sprites: Record<string, Sprite>;
  private t = 0;
  private raf = 0;
  private last = 0;
  private running = false;
  private destroyed = false;
  private nameFit: { size: number; lines: string[] } | null = null;
  private mgrFit: { size: number; lines: string[] } | null = null;

  constructor(private canvas: HTMLCanvasElement, private data: ShameData, private opts: SceneOptions = {}) {
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Canvas 2D is not available');
    this.g = g;
    this.sprites = {
      ...Object.fromEntries((Object.keys(FACES) as Face[]).map((f) => [`head-${f}`, sprite(HEAD, FACES[f])])),
      torso: sprite(TORSO), can: sprite(CAN), canHoled: sprite(CAN, [[CAN_HOLE.x, CAN_HOLE.y, 'K']]),
      canOpen: sprite(CAN_OPEN, [[CAN_HOLE.x, CAN_HOLE.y, 'K']]), crushed: sprite(CAN_CRUSHED), key: sprite(KEY), cloud: sprite(CLOUD),
    };
    this.layoutText();
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Start (or restart) from scene 1. */
  play() {
    this.t = 0;
    if (this.opts.still || this.opts.freezeAt != null) { this.stop(); this.draw(this.opts.still ? STILL_AT : this.opts.freezeAt!); return; }
    this.draw(0);
    this.start();
  }
  get time() { return this.t; }

  destroy() {
    this.destroyed = true;
    this.stop();
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private start() {
    if (this.running || this.destroyed || document.visibilityState === 'hidden') return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private stop() { this.running = false; cancelAnimationFrame(this.raf); }
  private onVisibility = () => {
    if (this.opts.still || this.opts.freezeAt != null) return;
    if (document.visibilityState === 'hidden') this.stop(); else this.start();
  };
  private frame = (now: number) => {
    if (!this.running) return;
    // Time-based: same speed on every screen. Cap the step so a stall never skips a scene.
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const prev = this.t;
    this.t += dt;
    for (const c of CUES) if (prev < c.at && this.t >= c.at) this.opts.onCue?.(c.cue);
    this.draw(this.t);
    this.raf = requestAnimationFrame(this.frame);
  };

  private layoutText() {
    const g = this.g;
    this.nameFit = fitText(g, this.data.teamName.toUpperCase(), BOARD.w - 16, 3, [8, 6]);
    // The manager gets a second line only when the team name left room for it above the points.
    const used = this.nameFit.lines.length * (this.nameFit.size + 3);
    this.mgrFit = fitText(g, this.data.managerName.toUpperCase(), BOARD.w - 16, used > 22 ? 1 : 2, [8, 6]);
  }

  /* ---------- body model at time t ---------- */
  private body(t: number) {
    const idle = t > 14.2 ? Math.sin((t - 14.2) * (Math.PI * 2) / 3.2) : 0;
    const slump = track(SLUMP, t) + idle * 0.12;
    let headAng = track(HEAD_ANG, t) + idle * 0.03;
    // Gulps: a little head bob on each swallow.
    for (const gt of GULPS) if (t >= gt && t < gt + 0.3) headAng += Math.sin(((t - gt) / 0.3) * Math.PI) * 0.08;
    const hip = { x: HIP.x, y: HIP.y + Math.max(0, slump) * 1.5 };
    const torsoAng = slump * 0.14;
    const drop = Math.max(0, slump) * 2;
    const fromTorso = (lx: number, ly: number, extraDrop = 0): P => add(hip, add(rot({ x: lx - TORSO_PIVOT.x, y: ly - TORSO_PIVOT.y }, torsoAng), { x: 0, y: extraDrop }));
    const neck = fromTorso(9, 1, drop * 0.8);
    const shF = fromTorso(12, 4, drop);
    const shB = fromTorso(5, 4, drop);
    const headPt = (lx: number, ly: number) => add(neck, rot({ x: lx - HEAD_PIVOT.x, y: ly - HEAD_PIVOT.y }, headAng));
    const mouth = headPt(MOUTH.x + 1, MOUTH.y);
    const forehead = headPt(FOREHEAD.x, FOREHEAD.y);
    const canAng = track(CAN_ANG, t);
    const up = { x: Math.sin(canAng), y: -Math.cos(canAng) };
    const front = (k: FrontA): P => {
      switch (k) {
        case 'hip': return add(shF, { x: 3, y: 17 });
        case 'chest': return add(shF, { x: 11, y: 3 });
        case 'mouth': return add(mouth, { x: up.x * 5.5, y: up.y * 5.5 }); // can bottom (the hole) at the mouth
        case 'above': return add(forehead, { x: 1, y: -9 });
        case 'forehead': return add(forehead, { x: 1, y: -4 });
      }
    };
    const handF = trackP(FRONT, t, front);
    const canCenter = handF;
    const canPt = (lx: number, ly: number) => add(canCenter, rot({ x: lx - CAN_PIVOT.x, y: ly - CAN_PIVOT.y }, canAng));
    const back = (k: BackA): P => {
      switch (k) {
        case 'hip': return add(shB, { x: -2, y: 17 });
        case 'pocket': return add(hip, { x: -4, y: 1 });
        case 'keyReady': return add(canPt(CAN_HOLE.x, CAN_HOLE.y), { x: -12, y: 1 });
        case 'keyIn': return add(canPt(CAN_HOLE.x, CAN_HOLE.y), { x: -7, y: 0 });
        case 'canTop': return add(canPt(3, 0), { x: -1, y: -1 });
      }
    };
    const handB = trackP(BACK, t, back);
    return { slump, headAng, hip, torsoAng, neck, shF, shB, mouth, forehead, canAng, canCenter, canPt, handF, handB };
  }

  /* ---------- drawing ---------- */
  private px(x: number, y: number, w: number, h: number, color: string) {
    this.g.fillStyle = color;
    this.g.fillRect(Math.round(x), Math.round(y), w, h);
  }
  private part(s: Sprite, pivot: P, at: P, ang: number) {
    const g = this.g;
    g.save();
    g.translate(Math.round(at.x), Math.round(at.y));
    if (ang) g.rotate(ang);
    g.drawImage(s, -pivot.x, -pivot.y);
    g.restore();
  }
  /** Chunky pixel line (arms): square brush stamped along the segment. */
  private limb(a: P, b: P, size: number, color: string) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    const h = Math.floor(size / 2);
    for (let i = 0; i <= n; i++) {
      const p = lerpP(a, b, i / n);
      this.px(p.x - h, p.y - h, size, size, color);
    }
  }
  private arm(sh: P, hand: P, sleeve: string, skin: string) {
    const { e, h } = elbow(sh, hand);
    this.limb(sh, e, 6, C.out); this.limb(e, h, 5, C.out);
    this.limb(sh, e, 4, sleeve); this.limb(e, h, 3, skin);
    this.px(h.x - 2, h.y - 2, 4, 4, C.out); this.px(h.x - 1, h.y - 1, 3, 3, skin);
    return h;
  }
  private text(s: string, x: number, y: number, color: string, size = 8, align: CanvasTextAlign = 'left') {
    const g = this.g;
    g.font = `${size}px ${FONT}`;
    g.textAlign = align; g.textBaseline = 'top';
    g.fillStyle = C.out; g.fillText(s, Math.round(x) + 1, Math.round(y) + 1);
    g.fillStyle = color; g.fillText(s, Math.round(x), Math.round(y));
  }

  draw(t: number) {
    const g = this.g;
    // Current scene name on the element (handy for tests and debugging; changes only 6 times per run).
    const scene = sceneAt(t);
    if (this.canvas.dataset.scene !== scene) this.canvas.dataset.scene = scene;
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // Tiny screen shake on the stab and the crush.
    const shake = (t >= T.stab && t < T.stab + 0.3) || (t >= T.smash && t < T.smash + 0.2);
    if (shake) g.translate(Math.round(Math.sin(t * 90) * 1.5), Math.round(Math.cos(t * 70)));
    this.background(t);
    const b = this.body(t);
    // The player and his cloud are drawn at 2x (each art pixel is 2x2 canvas pixels) so the poses read clearly.
    g.save();
    g.translate(PLAYER_OFFSET.x, PLAYER_OFFSET.y);
    g.scale(PLAYER_SCALE, PLAYER_SCALE);
    this.cloud(b.neck.x + 2, b.neck.y - 27, t);
    this.player(t, b);
    g.restore();
    this.overlays(t, b);
    this.board(t);
    this.header(t);
    if (t >= T.shotgun && t < T.crush + 0.3) this.meter(t);
    if (t >= T.shame + 0.2) this.badge(t);
  }

  private background(t: number) {
    const g = this.g;
    g.fillStyle = C.navy; g.fillRect(-4, -4, W + 8, H + 8);
    // Stars (static) and a dim skyline glow
    for (let i = 0; i < 26; i++) this.px(rnd(i) * W, 30 + rnd(i + 50) * 90, 1, 1, i % 3 ? C.greyD : C.navy3);
    // Synthwave floor grid
    g.fillStyle = C.navy2; g.fillRect(-4, FLOOR, W + 8, H - FLOOR + 4);
    this.px(0, FLOOR, W, 1, C.pink);
    g.fillStyle = C.navy3;
    for (const y of [166, 171, 177]) g.fillRect(0, y, W, 1);
    for (let i = -8; i <= 8; i++) {
      const x0 = 160 + i * 22, x1 = 160 + i * 60;
      this.limbThin({ x: x0, y: FLOOR + 1 }, { x: x1, y: H }, C.navy3);
    }
    void t;
  }
  private limbThin(a: P, b: P, color: string) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let i = 0; i <= n; i++) { const p = lerpP(a, b, i / n); this.px(p.x, p.y, 1, 1, color); }
  }

  private cloud(cx: number, cy: number, t: number) {
    // Rain first (behind the cloud), falling to the floor
    for (let i = 0; i < 8; i++) {
      const x = cx - 10 + i * 3 + (i % 2);
      const fall = FLOOR - (cy + 7) - 3;
      const y = cy + 7 + ((t * 75 + rnd(i) * fall) % fall);
      this.px(x, y, 1, 3, C.cyan);
      if (y + 3 >= FLOOR - 2) { this.px(x - 1, FLOOR - 1, 1, 1, C.cyan); this.px(x + 1, FLOOR - 1, 1, 1, C.cyan); }
    }
    const bob = Math.round(Math.sin(t * 1.6) * 0.8);
    this.part(this.sprites.cloud, CLOUD_PIVOT, { x: cx, y: cy + 6 + bob }, 0);
  }

  private player(t: number, b: ReturnType<ShameScene['body']>) {
    const s = this.sprites;
    // Back arm (behind everything else)
    const handB = this.arm(b.shB, b.handB, C.cyanD, C.skinD);
    // Legs: back leg, front leg (knees give a little when slumped)
    const knee = Math.max(0, b.slump) * 1.5;
    const legTop = b.hip.y + 1;
    for (const [dx, shade] of [[-5, true], [0, false]] as const) {
      const x = b.hip.x + dx;
      const pants = shade ? '#c8c8dc' : C.white, sock = shade ? C.pinkD : C.pink;
      this.px(x - 1, legTop, 7, FLOOR - legTop, C.out);
      this.px(x, legTop, 5, 9 - knee, pants);
      this.px(x, legTop + 9 - knee, 5, FLOOR - legTop - 12 + knee, sock);
      this.px(x - 1, FLOOR - 3, 9, 3, C.out);
      this.px(x, FLOOR - 3, 7, 2, '#222244');
    }
    this.part(s.torso, TORSO_PIVOT, b.hip, b.torsoAng);
    this.part(s[`head-${face(t)}`], HEAD_PIVOT, b.neck, b.headAng);
    // Sigh puff during the defeat scene
    if (t > 1.2 && t < 2.6) {
      const p = (t - 1.2) / 1.4;
      for (let i = 0; i < 3; i++) this.px(b.mouth.x + 3 + p * 10 + i * 3, b.mouth.y + 2 - p * 4 + (i % 2), 2, 1, i === 2 && p > 0.6 ? C.greyD : C.grey);
    }
    // Front arm + can
    const canState = t < T.stab ? 'can' : t < T.crack ? 'canHoled' : t < T.smash ? 'canOpen' : 'crushed';
    if (t < T.release) {
      const h = this.arm(b.shF, b.handF, C.cyan, C.skin);
      this.drawCan(canState, h, b.canAng);
      // fingers wrap over the can
      this.px(h.x - 1, h.y - 1, 2, 3, C.skin);
    } else {
      this.arm(b.shF, b.handF, C.cyan, C.skin);
      this.droppedCan(t, b);
    }
    // Key in the back hand during the puncture
    if (t >= 5.1 && t < 6.3) this.part(s.key, KEY_PIVOT, handB, 0);
    // Puncture spray
    if (t >= T.stab && t < T.stab + 0.9) {
      const hole = b.canPt(CAN_HOLE.x, CAN_HOLE.y);
      const dt = t - T.stab;
      for (let i = 0; i < 14; i++) {
        const vx = -10 - rnd(i) * 40, vy = -30 + rnd(i + 9) * 40;
        if (dt > 0.35 + rnd(i + 3) * 0.5) continue;
        this.px(hole.x + vx * dt, hole.y + vy * dt + 60 * dt * dt, 1, 1, i % 3 ? C.beer : C.white);
      }
    }
    // Tab crack sparkle + beer at the mouth while chugging
    if (t >= T.crack && t < T.crack + 0.25) { const top = b.canPt(3, 0); this.px(top.x - 2, top.y - 3, 1, 1, C.white); this.px(top.x + 2, top.y - 3, 1, 1, C.white); this.px(top.x, top.y - 4, 1, 1, C.yellow); }
    if (t >= T.crack + 0.2 && t < T.crush) {
      for (let i = 0; i < 3; i++) {
        const ph = ((t * 1.7 + i / 3) % 1);
        this.px(b.mouth.x + 1 - ph * 2, b.mouth.y + 2 + ph * 14, 1, 1, C.beer);
      }
    }
  }
  /** Text that floats over the player, drawn at normal size in canvas space. */
  private overlays(t: number, b: ReturnType<ShameScene['body']>) {
    if (t < T.crack + 0.2 || t >= T.crush) return;
    const m = toCanvas(b.mouth);
    // "GLUG" pops up on each swallow
    for (const gt of GULPS) if (t >= gt && t < gt + 0.5) this.text('GLUG', m.x - 56, m.y - 30 - (t - gt) * 16, C.yellow, 8);
  }
  private drawCan(state: string, at: P, ang: number) {
    if (state === 'crushed') this.part(this.sprites.crushed, CRUSHED_PIVOT, at, ang);
    else this.part(this.sprites[state], CAN_PIVOT, at, ang);
  }
  /** After the crush: the flat can falls, bounces once and rests. */
  private droppedCan(t: number, b: ReturnType<ShameScene['body']>) {
    const r = this.body(T.release);
    const x0 = r.canCenter.x, y0 = r.canCenter.y;
    const gravity = 420, rest = FLOOR - 3;
    const t1 = Math.sqrt((2 * (rest - y0)) / gravity);
    const v1 = gravity * t1 * 0.38;
    const t2 = (2 * v1) / gravity;
    const dt = t - T.release;
    let y: number, x: number, ang: number;
    if (dt < t1) { y = y0 + 0.5 * gravity * dt * dt; x = x0 + dt * 20; ang = dt * 8; }
    else if (dt < t1 + t2) { const u = dt - t1; y = rest - (v1 * u - 0.5 * gravity * u * u); x = x0 + t1 * 20 + u * 14; ang = t1 * 8 + u * 6; }
    else { y = rest; x = x0 + t1 * 20 + t2 * 14; ang = 0; }
    this.drawCan('crushed', { x, y }, ang > 0 ? Math.round(ang / (Math.PI / 2)) * (Math.PI / 2) : 0);
    void b;
  }

  private header(t: number) {
    const week = `WEEK ${this.data.week} LOSER`;
    this.text(week, W / 2, 5, C.pink, 8, 'center');
    if (t < T.gameOver) {
      const d = Math.max(0, 9 - Math.floor(t / 1.25));
      const shown: number[] = [];
      for (let n = Math.min(9, d + 2); n >= d; n--) shown.push(n);
      const s = `CONTINUE? ${shown.map((n) => `${n}...`).join(' ')}`;
      this.text(s, W / 2, 17, C.cyan, 8, 'center');
    } else {
      this.text('GAME OVER', W / 2, 15, C.yellow, 16, 'center');
    }
  }

  private board(t: number) {
    const { x, y, w, h } = BOARD;
    this.px(x - 2, y - 2, w + 4, h + 4, C.pink);
    this.px(x, y, w, h, C.navy2);
    this.px(x + 2, y + 2, w - 4, h - 4, C.navy);
    this.text('LOW SCORE', x + w / 2, y + 6, C.green, 8, 'center');
    this.px(x + 8, y + 16, w - 16, 1, C.navy3);
    let cy = y + 21;
    const nf = this.nameFit!;
    for (const line of nf.lines) { this.text(line, x + 8, cy, C.yellow, nf.size); cy += nf.size + 3; }
    cy += 3;
    const mf = this.mgrFit!;
    for (const line of mf.lines) { this.text(line, x + 8, cy, C.cyan, mf.size); cy += mf.size + 3; }
    // Points count up to the sad total during the defeat scene
    const p = ease(clamp01((t - 0.3) / 2.3));
    const pts = (this.data.points * p).toFixed(2);
    this.text('PTS', x + 8, y + h - 20, C.pink, 8);
    this.text(pts, x + w - 8, y + h - 24, C.yellow, 16, 'right');
  }

  private meter(t: number) {
    const x = BOARD.x + 4, y = 141, w = 112, h = 10;
    const pct = t < T.crack ? 100 : Math.max(0, 100 - ((t - T.crack) / (11.3 - T.crack)) * 100);
    const color = pct > 60 ? C.green : pct > 30 ? C.yellow : C.red;
    this.text('CHUG METER', x, y, C.white, 8);
    this.px(x, y + 11, w + 4, h + 4, C.white);
    this.px(x + 1, y + 12, w + 2, h + 2, C.out);
    this.px(x + 2, y + 13, Math.round((w * pct) / 100), h, color);
    this.text(`${Math.round(pct)}%`, x + w + 8, y + 12, color, 8);
  }

  private badge(t: number) {
    const x = BOARD.x, y = 142, w = BOARD.w, h = 30;
    // Color swap once per second (well under 2 flashes per second); steady when motion is reduced.
    const on = this.opts.still ? true : Math.floor((t - T.shame) * 2) % 2 === 0;
    const edge = on ? C.yellow : C.pink;
    this.px(x - 2, y - 2, w + 4, h + 4, edge);
    this.px(x, y, w, h, C.out);
    this.text('PUNISHMENT DUE:', x + w / 2, y + 5, C.white, 8, 'center');
    this.text('SHOTGUN A BEER', x + w / 2, y + 17, on ? C.yellow : C.pink, 8, 'center');
  }
}

const BOARD = { x: 150, y: 38, w: 162, h: 96 };
const PLAYER_SCALE = 2;
const PLAYER_OFFSET = { x: -62, y: -FLOOR * (PLAYER_SCALE - 1) };
const toCanvas = (p: P): P => ({ x: p.x * PLAYER_SCALE + PLAYER_OFFSET.x, y: p.y * PLAYER_SCALE + PLAYER_OFFSET.y });
