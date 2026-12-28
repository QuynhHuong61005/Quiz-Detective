import * as THREE from 'three';

/**
 * Procedural materials: every surface is painted once as colour + height, and the height
 * becomes a normal map so light catches the grooves. No image downloads needed.
 */
export type SurfaceKind =
  | 'parquet' | 'planks' | 'tile' | 'concrete' | 'wood' | 'fabric' | 'leather' | 'rug' | 'wall' | 'wallLab' | 'metal';

interface Surface {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const SIZE = 512;

function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise lattice */
function makeNoise(seed: number, cells: number, cellsY = cells) {
  const rnd = mulberry(seed);
  const g = new Float32Array(cells * cellsY).map(() => rnd());
  const s = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    const x = (((u % 1) + 1) % 1) * cells;
    const y = (((v % 1) + 1) % 1) * cellsY;
    const x0 = Math.floor(x) % cells;
    const y0 = Math.floor(y) % cellsY;
    const x1 = (x0 + 1) % cells;
    const y1 = (y0 + 1) % cellsY;
    const fx = s(x - Math.floor(x));
    const fy = s(y - Math.floor(y));
    const a = g[y0 * cells + x0] * (1 - fx) + g[y0 * cells + x1] * fx;
    const b = g[y1 * cells + x0] * (1 - fx) + g[y1 * cells + x1] * fx;
    return a * (1 - fy) + b * fy;
  };
}

const n8 = makeNoise(11, 8);
const n32 = makeNoise(23, 32);
const n128 = makeNoise(37, 128);
const streak = makeNoise(53, 6, 128); // long fibres along u, seamless
const fbm = (u: number, v: number) => n8(u, v) * 0.55 + n32(u, v) * 0.3 + n128(u, v) * 0.15;
const cellRand = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Returns [shade multiplier, height 0..1, roughness 0..1, optional hue override] */
type Sample = [number, number, number, [number, number, number]?];
type Painter = (u: number, v: number) => Sample;

const woodGrain = (u: number, v: number, id: number) => {
  const warp = n8(u + id * 0.37, v * 0.5 + id * 0.71) * 0.9;
  const rings = 0.5 + 0.5 * Math.sin((v * 22 + warp * 5 + id * 9) * Math.PI);
  const fibre = n128(u * 0.12 + id * 0.13, v * 3);
  return rings * 0.45 + fibre * 0.55;
};

const PAINT: Record<SurfaceKind, Painter> = {
  parquet: (u, v) => {
    // Basket weave of 4-slat blocks
    const n = 4;
    const bx = Math.floor(u * n);
    const by = Math.floor(v * n);
    const lu = u * n - bx;
    const lv = v * n - by;
    const flip = (bx + by) % 2 === 0;
    const along = flip ? lu : lv;
    const across = flip ? lv : lu;
    const slat = Math.floor(across * 4);
    const e = Math.min(across * 4 - slat, 1 - (across * 4 - slat)) / 4;
    const e2 = Math.min(along, 1 - along);
    const gap = Math.min(1, Math.min(e, e2) / 0.012);
    const id = bx * 17 + by * 5 + slat;
    const gr = woodGrain(along * 0.5, across * 0.4 + slat * 0.21, id);
    const tone = 0.78 + cellRand(id, 3) * 0.32;
    return [(tone + (gr - 0.5) * 0.24) * (0.45 + 0.55 * gap), 0.35 + 0.6 * gap + gr * 0.05, 0.42 + gr * 0.2 + (1 - gap) * 0.3];
  },
  planks: (u, v) => {
    const rows = 6;
    const row = Math.floor(v * rows);
    const lv = v * rows - row;
    const off = cellRand(row, 1);
    const pu = u * 2 + off;
    const plank = Math.floor(pu);
    const lu = pu - plank;
    const id = row * 7 + (plank % 2) * 3;
    const gap = Math.min(1, Math.min(Math.min(lv, 1 - lv) / 0.035, Math.min(lu, 1 - lu) / 0.008));
    const gr = woodGrain(u, lv * 0.5 + row * 0.3, id);
    const tone = 0.74 + cellRand(id, 9) * 0.36;
    return [(tone + (gr - 0.5) * 0.3) * (0.35 + 0.65 * gap), 0.25 + 0.65 * gap + gr * 0.1, 0.5 + gr * 0.22 + (1 - gap) * 0.25];
  },
  tile: (u, v) => {
    const n = 4;
    const tx = Math.floor(u * n);
    const ty = Math.floor(v * n);
    const e = Math.min(u * n - tx, 1 - (u * n - tx), v * n - ty, 1 - (v * n - ty));
    const face = Math.min(1, Math.max(0, (e - 0.012) / 0.022));
    const vein = Math.pow(1 - Math.abs(fbm(u + tx * 0.31, v + ty * 0.17) - 0.5) * 2, 14);
    const tone = 0.9 + cellRand(tx, ty) * 0.12 - vein * 0.22;
    return [tone * face + 0.42 * (1 - face), face, 0.34 + (1 - face) * 0.55 + n32(u, v) * 0.12];
  },
  concrete: (u, v) => {
    const f = fbm(u, v);
    const pit = n128(u, v) > 0.88 ? 0.12 : 0;
    const stain = Math.max(0, n8(u + 0.4, v + 0.2) - 0.6) * 0.5;
    return [0.72 + f * 0.36 - pit - stain, 0.5 + f * 0.3 - pit * 2, 0.8 - stain * 0.6];
  },
  wood: (u, v) => {
    const rings = 0.5 + 0.5 * Math.sin((v * 16 + n8(u, v) * 2.6) * Math.PI);
    const gr = rings * 0.4 + streak(u, v) * 0.6;
    return [0.76 + gr * 0.36, 0.5 + gr * 0.2, 0.36 + gr * 0.22];
  },
  fabric: (u, v) => {
    const a = Math.sin(u * Math.PI * 128);
    const b = Math.sin(v * Math.PI * 128);
    const w = (Math.floor(u * 64) + Math.floor(v * 64)) % 2 ? a * a : b * b;
    return [0.78 + w * 0.18 + fbm(u, v) * 0.14, 0.3 + w * 0.6, 0.95];
  },
  leather: (u, v) => {
    const c = Math.abs(n32(u, v) - 0.5) * 2;
    const d = Math.abs(n128(u, v) - 0.5) * 2;
    return [0.78 + c * 0.2 + fbm(u, v) * 0.1, 0.35 + c * 0.35 + d * 0.3, 0.48 + (1 - c) * 0.2];
  },
  metal: (u, v) => {
    const b = n128(u * 0.05, v);
    return [0.86 + b * 0.2, 0.5 + b * 0.08, 0.3 + b * 0.25];
  },
  // Persian style, painted for a 3:2 rug: thin guard stripes, floral border, dense muted field
  rug: (u, v) => {
    const A = 1.5;
    const x = u * A;
    const d = Math.min(x, A - x, v, 1 - v);
    const wear = 0.74 + n8(u, v) * 0.2 + n128(u, v) * 0.24;
    const RED: [number, number, number] = [92, 30, 30];
    const DEEP: [number, number, number] = [70, 23, 26];
    const NAVY: [number, number, number] = [30, 38, 54];
    const GOLD: [number, number, number] = [140, 110, 68];
    const CREAM: [number, number, number] = [164, 146, 116];
    const flower = (px: number, py: number, n: number, r0: number) => {
      const gx = (((px * n) % 1) + 1) % 1 - 0.5;
      const gy = (((py * n) % 1) + 1) % 1 - 0.5;
      const r = Math.hypot(gx, gy) / (r0 * (1 + 0.32 * Math.cos(Math.atan2(gy, gx) * 6)));
      return r;
    };
    let c = RED;
    if (d < 0.012) c = CREAM;
    else if (d < 0.02) c = DEEP;
    else if (d < 0.03) c = GOLD;
    else if (d < 0.115) {
      const f = flower(x + 0.02, v + 0.02, 14, 0.3);
      c = f < 0.35 ? CREAM : f < 0.8 ? RED : f < 1 ? GOLD : NAVY;
    } else if (d < 0.124) c = GOLD;
    else if (d < 0.132) c = DEEP;
    else {
      const dx = Math.abs(x - A / 2) / 0.46;
      const dy = Math.abs(v - 0.5) / 0.3;
      const m = Math.hypot(dx, dy) + 0.06 * Math.cos(Math.atan2(dy, dx) * 8);
      const corner = Math.hypot((A / 2 - Math.abs(x - A / 2) - 0.13) / 0.26, (0.5 - Math.abs(v - 0.5) - 0.13) / 0.2);
      const f = flower(x, v, 22, 0.26);
      const f2 = flower(x + 0.0227, v + 0.0227, 22, 0.13);
      if (m < 0.18) c = CREAM;
      else if (m < 0.22) c = GOLD;
      else if (m < 0.72) c = f < 0.4 ? CREAM : f < 0.95 ? GOLD : NAVY;
      else if (m < 0.77) c = GOLD;
      else if (corner < 1) c = f < 0.4 ? CREAM : f < 0.95 ? RED : NAVY;
      else if (corner < 1.06) c = GOLD;
      else c = f < 0.4 ? GOLD : f < 0.95 ? NAVY : f2 < 0.9 ? GOLD : m % 0.34 < 0.17 ? RED : DEEP;
    }
    return [wear, 0.45 + n128(u, v) * 0.35, 1, c];
  },
  // v runs 0 (floor) .. 1 (ceiling): skirting, panelling, dado rail, damask paper, crown
  wall: (u, v) => {
    const W: [number, number, number] = [74, 48, 32];
    const gr = woodGrain(u * 0.8, v, 5) * 0.3 + 0.82;
    if (v < 0.07) return [gr, v > 0.055 ? 0.55 : 0.95, 0.45, W];
    if (v < 0.38) {
      const p = (u * 3) % 1;
      const e = Math.min(p, 1 - p, (v - 0.07) / 0.31 * 1.2, (0.38 - v) / 0.31 * 1.2);
      const h = e < 0.12 ? 0.85 : e < 0.17 ? 0.85 - (e - 0.12) * 9 : e < 0.22 ? 0.4 + (e - 0.17) * 5 : 0.65;
      return [gr * (e > 0.12 && e < 0.2 ? 0.7 : 1), h, 0.46, W];
    }
    if (v < 0.42) return [gr * 1.1, 1, 0.4, W];
    if (v > 0.95) return [1.02, 0.95 - Math.abs(v - 0.975) * 10, 0.7, [205, 194, 172]];
    const gx = ((u * 6 + (Math.floor(v * 9) % 2) * 0.5) % 1) - 0.5;
    const gy = ((v * 9) % 1) - 0.5;
    const a = Math.atan2(gy, gx);
    const r = Math.hypot(gx * 1.25, gy);
    const motif = r < 0.27 + 0.09 * Math.cos(a * 4) && r > 0.1 + 0.05 * Math.cos(a * 4);
    return [(motif ? 1.16 : 0.96) + fbm(u, v) * 0.08 - (0.5 - Math.min(0.5, v)) * 0.2, motif ? 0.62 : 0.5, motif ? 0.5 : 0.85];
  },
  wallLab: (u, v) => {
    if (v < 0.06) return [0.4, 0.9, 0.5];
    const p = (u * 2) % 1;
    const seam = Math.min(p, 1 - p) < 0.008 || Math.abs(v - 0.55) < 0.006;
    const band = v > 0.4 && v < 0.44;
    return [seam ? 0.55 : 0.96 + fbm(u, v) * 0.06, seam ? 0.1 : 0.7, 0.42, band ? [58, 112, 122] : undefined];
  },
};

const cache = new Map<string, Surface>();

function canvasTex(c: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Drop cached GPU textures when a scene is torn down */
export function disposeSurfaces() {
  for (const s of cache.values()) {
    s.map.dispose();
    s.normalMap.dispose();
    s.roughnessMap.dispose();
  }
  cache.clear();
}

export function surface(kind: SurfaceKind, color: string): Surface {
  const key = `${kind}:${color}`;
  const hit = cache.get(key);
  if (hit) return hit;

  // Colour varies per tint, but relief only per kind: reuse it where possible
  const sibling = Array.from(cache.entries()).find(([k]) => k.startsWith(`${kind}:`))?.[1];
  const base = new THREE.Color(color);
  const [br, bg, bb] = [base.r, base.g, base.b].map((c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));

  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const ctx = c.getContext('2d')!;
    return { c, ctx, img: ctx.createImageData(SIZE, SIZE) };
  };
  const col = mk();
  const nor = sibling ? null : mk();
  const rou = sibling ? null : mk();
  const height = new Float32Array(SIZE * SIZE);
  const paint = PAINT[kind];

  for (let y = 0; y < SIZE; y++) {
    const v = 1 - (y + 0.5) / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const [shade, h, r, over] = paint((x + 0.5) / SIZE, v);
      col.img.data[i * 4] = (over ? over[0] : br) * shade;
      col.img.data[i * 4 + 1] = (over ? over[1] : bg) * shade;
      col.img.data[i * 4 + 2] = (over ? over[2] : bb) * shade;
      col.img.data[i * 4 + 3] = 255;
      height[i] = h;
      if (rou) {
        rou.img.data[i * 4] = rou.img.data[i * 4 + 1] = rou.img.data[i * 4 + 2] = r * 255;
        rou.img.data[i * 4 + 3] = 255;
      }
    }
  }
  if (nor) {
    const strength = kind === 'rug' ? 1 : 2.4;
    const at = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
        const l = 1 / Math.hypot(dx, dy, 1);
        const i = (y * SIZE + x) * 4;
        nor.img.data[i] = (dx * l * 0.5 + 0.5) * 255;
        nor.img.data[i + 1] = (dy * l * 0.5 + 0.5) * 255;
        nor.img.data[i + 2] = (l * 0.5 + 0.5) * 255;
        nor.img.data[i + 3] = 255;
      }
    }
  }
  const put = (t: ReturnType<typeof mk>, srgb: boolean) => {
    t.ctx.putImageData(t.img, 0, 0);
    return canvasTex(t.c, srgb);
  };
  const out: Surface = {
    map: put(col, true),
    normalMap: nor ? put(nor, false) : sibling!.normalMap,
    roughnessMap: rou ? put(rou, false) : sibling!.roughnessMap,
  };
  cache.set(key, out);
  return out;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function disposeMaterials() {
  for (const m of matCache.values()) m.dispose();
  matCache.clear();
}

/** Shared textured material; geometry UVs carry the real-world scale */
export function surfaceMaterial(kind: SurfaceKind, color: string, extra: THREE.MeshStandardMaterialParameters = {}) {
  const key = `${kind}:${color}:${JSON.stringify(extra)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ ...surface(kind, color), roughness: 1, ...extra });
    matCache.set(key, m);
  }
  return m;
}

/** Shared flat-colour material */
export function plain(color: string, roughness = 0.6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) {
  const key = `plain:${color}:${roughness}:${metalness}:${JSON.stringify(extra)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    matCache.set(key, m);
  }
  return m;
}

/** Real cloth is never as vivid as a UI colour */
export function clothColor(hex: string) {
  const c = new THREE.Color(hex);
  const h = { h: 0, s: 0, l: 0 };
  c.getHSL(h, THREE.SRGBColorSpace);
  c.setHSL(h.h, h.s * 0.58, 0.1 + h.l * 0.62, THREE.SRGBColorSpace);
  return `#${c.getHexString(THREE.SRGBColorSpace)}`;
}

/** Small one-off picture texture (paintings, clock faces, screens, papers) */
export function pictureTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
