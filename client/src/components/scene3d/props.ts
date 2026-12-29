import * as THREE from 'three';
import type { MapHotspotDef, MapRoomDef } from '@shared/types';
import { pictureTexture, plain, surfaceMaterial } from './textures';

export type PropDef = NonNullable<MapRoomDef['props']>[number];

export interface BuiltProp {
  group: THREE.Group;
  /** Lamp heads, in prop space, for the light pool */
  light?: { x: number; y: number; z: number; color: string; power: number };
  tick?: (t: number) => void;
}

const WALNUT = '#5b3a22';
const OAK = '#8a6238';
const DARK = '#2c1b10';

/** Box with UVs in world units, so grain never stretches */
export function boxGeo(w: number, h: number, d: number, tile = 4) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = dims[Math.floor(i / 4)];
    uv.setXY(i, (uv.getX(i) * a) / tile, (uv.getY(i) * b) / tile);
  }
  return g;
}

/** Soft-edged cushion */
function cushionGeo(w: number, h: number, d: number, r = 0.14) {
  const rr = Math.min(r, w / 2.1, d / 2.1, h / 2.1);
  const s = new THREE.Shape();
  const x = w / 2 - rr;
  const y = d / 2 - rr;
  s.absarc(x, y, rr, 0, Math.PI / 2);
  s.absarc(-x, y, rr, Math.PI / 2, Math.PI);
  s.absarc(-x, -y, rr, Math.PI, Math.PI * 1.5);
  s.absarc(x, -y, rr, Math.PI * 1.5, Math.PI * 2);
  const bevel = rr * 0.7;
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.01, h - bevel * 2), bevelEnabled: true, bevelSize: bevel * 0.6, bevelThickness: bevel, bevelOffset: -bevel * 0.6, bevelSegments: 3, curveSegments: 5,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel - h / 2, 0);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
  return g;
}

function adder(group: THREE.Group) {
  return (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
}

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

function books(add: ReturnType<typeof adder>, w: number, d: number, y: number, h: number, rnd: () => number) {
  const colors = ['#5e1b1b', '#1d2f4f', '#23402f', '#6b4a1e', '#3b2a44', '#7a6a50', '#20242c', '#7d3b22'];
  // One instanced mesh per shelf keeps draw calls low
  const slots: Array<[number, number, number, string]> = [];
  let x = -w / 2 + 0.06;
  while (x < w / 2 - 0.16) {
    const bw = 0.07 + rnd() * 0.09;
    if (rnd() > 0.1) slots.push([x + bw / 2, bw, h * (0.62 + rnd() * 0.3), colors[Math.floor(rnd() * colors.length)]]);
    x += bw + 0.008;
  }
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), plain('#ffffff', 0.7), slots.length);
  const m = new THREE.Matrix4();
  slots.forEach(([bx, bw, bh, c], i) => {
    m.makeScale(bw, bh, d * (0.68 + rnd() * 0.12));
    m.setPosition(bx, bh / 2, 0);
    inst.setMatrixAt(i, m);
    inst.setColorAt(i, new THREE.Color(c));
  });
  inst.receiveShadow = true;
  const holder = add(new THREE.BufferGeometry(), plain('#ffffff', 0.7), 0, y, 0.04, false);
  holder.add(inst);
}

function deskLamp(add: ReturnType<typeof adder>, x: number, y: number, z: number) {
  const brass = plain('#b08a3c', 0.28, 0.95);
  add(new THREE.CylinderGeometry(0.17, 0.2, 0.05, 20), brass, x, y + 0.025, z);
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.46, 8), brass, x, y + 0.27, z);
  const shade = add(
    new THREE.CylinderGeometry(0.12, 0.12, 0.52, 20, 1, false, 0, Math.PI),
    plain('#0f4a35', 0.2, 0, { emissive: '#1c8a5c', emissiveIntensity: 0.55, side: THREE.DoubleSide }),
    x, y + 0.5, z, false,
  );
  shade.rotation.set(0, Math.PI / 2, Math.PI / 2);
}

function turnedLeg(add: ReturnType<typeof adder>, h: number, x: number, z: number, mat: THREE.Material) {
  const p: Array<[number, number]> = [[0.05, 0], [0.075, 0.04], [0.05, 0.12], [0.07, 0.45], [0.1, 0.62], [0.06, 0.7], [0.1, 0.76], [0.1, 1]];
  add(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y * h)), 12), mat, x, 0, z);
}

function paper(add: ReturnType<typeof adder>, x: number, y: number, z: number, rot: number) {
  const m = add(new THREE.BoxGeometry(0.34, 0.008, 0.46), plain('#e9e2cf', 0.9), x, y + 0.006, z, false);
  m.rotation.y = rot;
}

function paintingArt(seed: number) {
  return pictureTexture(256, 160, (c) => {
    const r = seeded(seed);
    const sky = c.createLinearGradient(0, 0, 0, 110);
    sky.addColorStop(0, '#2b3547');
    sky.addColorStop(0.6, '#8a6f55');
    sky.addColorStop(1, '#d0a368');
    c.fillStyle = sky;
    c.fillRect(0, 0, 256, 160);
    for (let l = 0; l < 4; l++) {
      c.fillStyle = ['#59605c', '#3f4a42', '#2c372c', '#1a2118'][l];
      c.beginPath();
      c.moveTo(0, 160);
      const base = 78 + l * 18;
      const a = r() * 6;
      for (let x = 0; x <= 256; x += 6) c.lineTo(x, base + Math.sin(x / (34 - l * 5) + a) * (13 - l * 2) + r() * 3);
      c.lineTo(256, 160);
      c.fill();
    }
    for (let i = 0; i < 900; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(255,230,180,.05)' : 'rgba(0,0,0,.07)';
      c.fillRect(r() * 256, r() * 160, 5 + r() * 9, 1.4);
    }
  });
}

const clockFace = () =>
  pictureTexture(256, 256, (c) => {
    c.fillStyle = '#efe6cf';
    c.fillRect(0, 0, 256, 256);
    c.translate(128, 128);
    c.fillStyle = c.strokeStyle = '#1c140d';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(0, 0, 118, 0, 7);
    c.stroke();
    c.font = '700 26px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      c.fillText(n, Math.cos(a) * 92, Math.sin(a) * 92);
    });
    const hand = (turn: number, len: number, w: number) => {
      const a = turn * Math.PI * 2 - Math.PI / 2;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      c.stroke();
    };
    hand((9 + 18 / 60) / 12, 52, 9); // stopped at 21:18
    hand(18 / 60, 80, 6);
    c.lineWidth = 1.2;
    c.strokeStyle = 'rgba(40,40,40,.75)'; // cracked glass
    for (let i = 0; i < 9; i++) {
      c.beginPath();
      c.moveTo(38, 30);
      let a = i * 0.7;
      let x = 38;
      let y = 30;
      for (let k = 0; k < 4; k++) {
        a += Math.sin(i * 7 + k * 3) * 0.4;
        x += Math.cos(a) * 26;
        y += Math.sin(a) * 26;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });

function nightWindow() {
  const t = pictureTexture(256, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#22344f');
    g.addColorStop(1, '#5b7695');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    const r = seeded(77);
    for (let i = 0; i < 130; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const l = 14 + r() * 40;
      c.strokeStyle = `rgba(215,232,255,${0.12 + r() * 0.3})`;
      c.lineWidth = 1 + r() * 1.4;
      for (const oy of [0, -256]) {
        c.beginPath();
        c.moveTo(x, y + oy);
        c.lineTo(x - l * 0.14, y + l + oy);
        c.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Height of the furniture top, so evidence can rest on it */
export const TOP_HEIGHT: Partial<Record<PropDef['kind'], number>> = {
  desk: 1.4, table: 1.3, lab_bench: 1.5, sofa: 0.82, seat: 0.82, bed: 0.95, crate: 1.35, stage: 0.6,
};
export const STAGE_HEIGHT = 0.6;

/** Builds in local space: w across, d deep, front facing +z */
export function buildProp(prop: PropDef, w: number, d: number, seed: number, wallH: number): BuiltProp {
  const group = new THREE.Group();
  const add = adder(group);
  const rnd = seeded(seed + 11);
  const walnut = surfaceMaterial('wood', WALNUT);
  const dark = surfaceMaterial('wood', DARK);
  const brass = plain('#b08a3c', 0.28, 0.95);
  const label = (prop.label || '').toLowerCase();

  switch (prop.kind) {
    case 'rug': {
      const m = add(new THREE.BoxGeometry(w, 0.05, d), surfaceMaterial('rug', '#681619'), 0, 0.03, 0, false);
      m.receiveShadow = true;
      break;
    }
    case 'desk': {
      const H = TOP_HEIGHT.desk!;
      if (label.includes('tủ điện') || label.includes('công tắc')) {
        const steel = surfaceMaterial('metal', '#6c757d', { metalness: 0.7 });
        add(boxGeo(w, H, d), steel, 0, H / 2, 0);
        const n = Math.max(2, Math.round(w / 2));
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + (w / n) * (i + 0.5);
          add(new THREE.BoxGeometry(w / n - 0.12, H - 0.2, 0.05), plain('#525a61', 0.45, 0.7), x, H / 2, d / 2 + 0.02);
          add(new THREE.BoxGeometry(0.06, 0.3, 0.08), plain('#16181b', 0.4), x + w / n / 2 - 0.25, H / 2, d / 2 + 0.07);
          for (let k = 0; k < 4; k++) {
            const on = rnd() > 0.35;
            add(new THREE.SphereGeometry(0.05, 10, 8), plain(on ? '#3dd16b' : '#d13d3d', 0.3, 0, { emissive: on ? '#1fae4c' : '#b32020', emissiveIntensity: 1.8 }), x - 0.36 + k * 0.24, H + 0.03, 0, false);
          }
        }
        break;
      }
      const stone = label.includes('bếp');
      const topMat = stone ? surfaceMaterial('concrete', '#8f918f', { roughness: 0.4 }) : walnut;
      add(boxGeo(w, 0.12, d), topMat, 0, H - 0.06, 0);
      add(boxGeo(w - 0.12, 0.06, d - 0.12), dark, 0, H - 0.15, 0);
      const pedW = Math.min(1.9, w * 0.26);
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - pedW / 2 - 0.12);
        add(boxGeo(pedW, H - 0.26, d - 0.3), walnut, x, (H - 0.26) / 2 + 0.08, 0);
        for (let k = 0; k < 3; k++) {
          const y = 0.32 + k * 0.36;
          add(boxGeo(pedW - 0.16, 0.3, 0.05), surfaceMaterial('wood', '#6a4529'), x, y, d / 2 - 0.13);
          add(new THREE.SphereGeometry(0.04, 10, 8), brass, x, y, d / 2 - 0.08);
        }
      }
      add(boxGeo(w - pedW * 2 - 0.3, 0.7, 0.07), walnut, 0, H - 0.55, -d / 2 + 0.3);
      if (stone) {
        add(new THREE.CylinderGeometry(0.3, 0.27, 0.32, 24), plain('#b9bdc1', 0.25, 0.9), -w * 0.2, H + 0.16, 0);
        add(new THREE.CylinderGeometry(0.22, 0.2, 0.2, 24), plain('#8d3b22', 0.4), w * 0.05, H + 0.1, 0.1);
      } else {
        // Leather writing pad, papers, books, banker's lamp
        add(new THREE.BoxGeometry(Math.min(2, w * 0.3), 0.015, d * 0.5), surfaceMaterial('leather', '#243a2d'), 0, H + 0.008, 0.1, false);
        paper(add, -0.2, H + 0.01, 0.15, 0.2);
        paper(add, 0.25, H + 0.014, 0.1, -0.35);
        for (let k = 0; k < 3; k++) {
          const b = add(new THREE.BoxGeometry(0.62, 0.1, 0.44), plain(['#5e1b1b', '#1d2f4f', '#6b4a1e'][k], 0.7), -w * 0.3, H + 0.05 + k * 0.1, 0);
          b.rotation.y = k * 0.22 - 0.2;
        }
        deskLamp(add, w * 0.3, H, -d * 0.08);
        return { group, light: { x: w * 0.3, y: H + 0.9, z: 0.3, color: '#ffd79a', power: 9 } };
      }
      break;
    }
    case 'table': {
      const H = TOP_HEIGHT.table!;
      add(boxGeo(w, 0.1, d), surfaceMaterial('wood', OAK), 0, H - 0.05, 0);
      add(boxGeo(w - 0.3, 0.16, d - 0.3), walnut, 0, H - 0.18, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) turnedLeg(add, H - 0.12, sx * (w / 2 - 0.25), sz * (d / 2 - 0.25), walnut);
      if (w > 8) {
        // Dining table: runner, plates, glasses, candelabra
        add(new THREE.BoxGeometry(w * 0.92, 0.012, d * 0.3), surfaceMaterial('fabric', '#6d1f24'), 0, H + 0.008, 0, false);
        const china = plain('#ece9e1', 0.18);
        const glass = plain('#cfe0e6', 0.05, 0, { transparent: true, opacity: 0.4 });
        for (let i = 0; i < 4; i++) {
          for (const s of [-1, 1]) {
            const x = -w * 0.36 + i * w * 0.24;
            add(new THREE.CylinderGeometry(0.33, 0.22, 0.04, 28), china, x, H + 0.03, s * d * 0.32, false);
            add(new THREE.CylinderGeometry(0.075, 0.05, 0.26, 14), glass, x + 0.5, H + 0.14, s * d * 0.25, false);
          }
        }
        for (const x of [-w * 0.12, w * 0.12]) {
          add(new THREE.CylinderGeometry(0.03, 0.12, 0.4, 14), brass, x, H + 0.2, 0);
          add(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 12), plain('#f0e6cd', 0.6), x, H + 0.53, 0);
          add(new THREE.SphereGeometry(0.045, 10, 8), plain('#ffcf7a', 1, 0, { emissive: '#ffb347', emissiveIntensity: 5 }), x, H + 0.72, 0, false).scale.y = 1.7;
        }
        return { group, light: { x: 0, y: H + 1.2, z: 0, color: '#ffbe73', power: 11 } };
      }
      add(new THREE.CylinderGeometry(0.17, 0.12, 0.18, 20), plain('#ece9e1', 0.18), w * 0.18, H + 0.1, 0.1);
      add(new THREE.CylinderGeometry(0.26, 0.26, 0.025, 24), plain('#ece9e1', 0.18), w * 0.18, H + 0.015, 0.1);
      paper(add, -w * 0.18, H, 0, 0.3);
      break;
    }
    case 'lab_bench': {
      const H = TOP_HEIGHT.lab_bench!;
      const white = plain('#d9dee0', 0.35);
      add(boxGeo(w, 0.1, d), plain('#23292d', 0.22), 0, H - 0.05, 0);
      add(boxGeo(w - 0.14, H - 0.24, d - 0.3), white, 0, (H - 0.24) / 2 + 0.12, 0);
      const n = Math.max(3, Math.round(w / 2));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w / n) * (i + 0.5);
        add(new THREE.BoxGeometry(w / n - 0.12, H - 0.42, 0.05), plain('#eef1f1', 0.3), x, H / 2, d / 2 - 0.13);
        add(new THREE.BoxGeometry(0.4, 0.035, 0.05), plain('#9aa3a8', 0.2, 0.9), x, H - 0.35, d / 2 - 0.08);
      }
      ['#3ec9b0', '#e0a63a', '#c5535a', '#5a86d6'].forEach((c, i) => {
        const x = -w * 0.36 + i * w * 0.15;
        const flask = new THREE.LatheGeometry([[0, 0], [0.22, 0], [0.23, 0.05], [0.07, 0.32], [0.07, 0.48], [0.09, 0.5]].map(([a, b]) => new THREE.Vector2(a, b)), 24);
        add(flask, plain('#e6f4f6', 0.04, 0, { transparent: true, opacity: 0.32, side: THREE.DoubleSide }), x, H, 0, false);
        add(new THREE.CylinderGeometry(0.15, 0.2, 0.16, 20), plain(c, 0.2, 0, { emissive: c, emissiveIntensity: 0.35, transparent: true, opacity: 0.85 }), x, H + 0.09, 0, false);
      });
      // Microscope
      const mx = w * 0.3;
      const body = plain('#e4e6e6', 0.3);
      add(new THREE.BoxGeometry(0.42, 0.07, 0.5), plain('#2a2e31', 0.4), mx, H + 0.035, 0);
      add(new THREE.BoxGeometry(0.12, 0.6, 0.14), body, mx, H + 0.35, -0.16);
      const tube = add(new THREE.CylinderGeometry(0.065, 0.065, 0.5, 16), plain('#2a2e31', 0.4), mx, H + 0.6, 0);
      tube.rotation.x = -0.35;
      return { group, light: { x: 0, y: H + 1.6, z: 0.4, color: '#d8f2ff', power: 9 } };
    }
    case 'shelf': {
      const H = 3.7;
      if (label.includes('máy chủ')) {
        const n = Math.max(2, Math.round(w / 2.4));
        const leds: THREE.Mesh[] = [];
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + (w / n) * (i + 0.5);
          add(boxGeo(w / n - 0.08, H, d), plain('#15181c', 0.45, 0.6), x, H / 2, 0);
          for (let k = 0; k < 9; k++) {
            const y = 0.35 + k * 0.36;
            add(new THREE.BoxGeometry(w / n - 0.3, 0.29, 0.04), plain('#262b31', 0.4, 0.7), x, y, d / 2 + 0.01, false);
            const c = rnd() > 0.25 ? '#36e27b' : '#38a7ff';
            const led = add(new THREE.BoxGeometry(0.05, 0.05, 0.03), plain(c, 0.4, 0, { emissive: c, emissiveIntensity: 3 }), x + w / n / 2 - 0.3 - rnd() * 0.5, y, d / 2 + 0.04, false);
            leds.push(led);
          }
        }
        return {
          group,
          light: { x: 0, y: 2.4, z: d / 2 + 1.4, color: '#66b9ff', power: 10 },
          tick: (t) => leds.forEach((l, i) => (l.visible = Math.sin(t * (1.4 + (i % 5) * 0.5) + i * 1.7) > -0.72)),
        };
      }
      add(boxGeo(w, H, 0.06), dark, 0, H / 2, -d / 2 + 0.03);
      for (const s of [-1, 1]) add(boxGeo(0.12, H, d), walnut, s * (w / 2 - 0.06), H / 2, 0);
      add(boxGeo(w + 0.14, 0.14, d + 0.1), walnut, 0, H, 0);
      const rows = 4;
      const bays = Math.max(1, Math.round(w / 4));
      for (let b = 1; b < bays; b++) add(boxGeo(0.08, H, d - 0.08), walnut, -w / 2 + (w / bays) * b, H / 2, 0);
      for (let r = 0; r <= rows; r++) {
        const y = 0.12 + (r * (H - 0.25)) / rows;
        add(boxGeo(w - 0.2, 0.08, d - 0.06), walnut, 0, y, 0);
        if (r < rows) books(add, w - 0.4, d, y + 0.04, (H - 0.25) / rows - 0.12, rnd);
      }
      break;
    }
    case 'sofa':
    case 'seat': {
      const leather = surfaceMaterial('leather', prop.kind === 'sofa' ? '#4a2a1c' : '#23382f');
      const arm = 0.42;
      add(cushionGeo(w - 0.1, 0.36, d - 0.1), leather, 0, 0.34, 0);
      const n = Math.max(2, Math.round((w - arm * 2) / 2.4));
      const cw = (w - arm * 2) / n;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + arm + cw * (i + 0.5);
        add(cushionGeo(cw - 0.04, 0.32, d - 0.75, 0.16), leather, x, 0.66, 0.26);
        const back = add(cushionGeo(cw - 0.05, 0.36, 0.95, 0.16), leather, x, 1.15, -d / 2 + 0.52);
        back.rotation.x = Math.PI / 2 - 0.16;
      }
      add(cushionGeo(w - 0.06, 1.35, 0.32), leather, 0, 0.82, -d / 2 + 0.18);
      for (const s of [-1, 1]) {
        add(cushionGeo(arm, 0.82, d - 0.08), leather, s * (w / 2 - arm / 2), 0.55, 0);
        const roll = add(new THREE.CylinderGeometry(0.23, 0.23, d - 0.08, 20), leather, s * (w / 2 - arm / 2), 0.98, 0);
        roll.rotation.x = Math.PI / 2;
        for (const z of [-1, 1]) add(new THREE.CylinderGeometry(0.07, 0.05, 0.18, 10), dark, s * (w / 2 - 0.25), 0.09, z * (d / 2 - 0.25));
      }
      const pillow = add(cushionGeo(0.95, 0.26, 0.95, 0.12), surfaceMaterial('fabric', '#9a7434'), -w / 2 + 1.05, 1.06, 0.02);
      pillow.rotation.set(1.05, 0.25, 0.12);
      break;
    }
    case 'bed': {
      add(boxGeo(w, 0.42, d), walnut, 0, 0.36, 0);
      add(cushionGeo(w - 0.2, 0.4, d - 0.2), surfaceMaterial('fabric', '#d9d4c8'), 0, 0.73, 0);
      add(cushionGeo(w * 0.68, 0.14, d - 0.06), surfaceMaterial('fabric', '#3c4a63'), w * 0.14, 0.93, 0);
      const pil = add(cushionGeo(w * 0.17, 0.26, d * 0.62, 0.12), surfaceMaterial('fabric', '#eeeae0'), -w / 2 + w * 0.13, 1.02, 0);
      pil.rotation.z = 0.12;
      add(boxGeo(0.14, 1.75, d + 0.1), walnut, -w / 2, 0.88, 0);
      break;
    }
    case 'crate': {
      const H = Math.min(TOP_HEIGHT.crate!, 0.6 + Math.min(w, d) * 0.3);
      const slat = surfaceMaterial('planks', '#80603c');
      add(boxGeo(w - 0.16, H - 0.06, d - 0.16, 3), slat, 0, H / 2, 0);
      const beam = surfaceMaterial('wood', '#6b4b2b');
      for (const y of [0.08, H - 0.08]) {
        for (const s of [-1, 1]) {
          add(boxGeo(w, 0.16, 0.1), beam, 0, y, s * (d / 2 - 0.05));
          add(boxGeo(0.1, 0.16, d), beam, s * (w / 2 - 0.05), y, 0);
        }
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(boxGeo(0.16, H, 0.16), beam, sx * (w / 2 - 0.08), H / 2, sz * (d / 2 - 0.08));
      const br = add(boxGeo(Math.hypot(w, H) * 0.88, 0.14, 0.07), beam, 0, H / 2, d / 2 - 0.05);
      br.rotation.z = Math.atan2(H - 0.3, w - 0.3);
      break;
    }
    case 'lamp': {
      add(new THREE.CylinderGeometry(0.34, 0.38, 0.08, 24), brass, 0, 0.04, 0);
      add(new THREE.CylinderGeometry(0.035, 0.045, 2.5, 12), brass, 0, 1.3, 0);
      add(
        new THREE.CylinderGeometry(0.36, 0.62, 0.7, 28, 1, true),
        plain('#e8d2a4', 0.9, 0, { emissive: '#ffbe6b', emissiveIntensity: 0.9, side: THREE.DoubleSide }),
        0, 2.75, 0, false,
      );
      add(new THREE.SphereGeometry(0.12, 14, 10), plain('#fff3d6', 1, 0, { emissive: '#ffdda0', emissiveIntensity: 5 }), 0, 2.68, 0, false);
      return { group, light: { x: 0, y: 2.9, z: 0, color: '#ffc27a', power: 26 } };
    }
    case 'plant': {
      add(new THREE.LatheGeometry([[0, 0], [0.38, 0], [0.5, 0.62], [0.56, 0.66], [0.56, 0.76], [0.47, 0.76], [0.45, 0.66], [0, 0.64]].map(([a, b]) => new THREE.Vector2(a, b)), 24), plain('#93583a', 0.75), 0, 0, 0);
      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, 0);
      leafShape.bezierCurveTo(0.2, 0.3, 0.2, 0.8, 0, 1.25);
      leafShape.bezierCurveTo(-0.2, 0.8, -0.2, 0.3, 0, 0);
      const leafGeo = new THREE.ShapeGeometry(leafShape, 8);
      const pos = leafGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        pos.setZ(i, -y * y * 0.42 + Math.abs(pos.getX(i)) * 0.5);
      }
      leafGeo.computeVertexNormals();
      const inst = new THREE.InstancedMesh(leafGeo, plain('#ffffff', 0.5, 0, { side: THREE.DoubleSide }), 34);
      const o = new THREE.Object3D();
      for (let i = 0; i < 34; i++) {
        const k = i / 34;
        o.position.set(0, 0.66 + k * 0.75, 0);
        o.rotation.set(0, i * 2.399, 0);
        o.rotateX(-1.0 + k * 0.85);
        o.scale.setScalar(0.75 + rnd() * 0.5);
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
        inst.setColorAt(i, new THREE.Color().setHSL(0.3 + rnd() * 0.05, 0.42, 0.17 + rnd() * 0.13));
      }
      inst.castShadow = inst.receiveShadow = true;
      group.add(inst);
      break;
    }
    case 'clock': {
      const H = 3.9;
      add(boxGeo(w, 0.75, d), walnut, 0, 0.375, 0);
      add(boxGeo(w * 0.74, 2.1, d * 0.8), walnut, 0, 1.8, 0);
      add(boxGeo(w, 1.0, d), walnut, 0, 3.25, 0);
      add(boxGeo(w + 0.18, 0.14, d + 0.14), dark, 0, H - 0.1, 0);
      const face = add(new THREE.CircleGeometry(Math.min(w, 1) * 0.42, 36), new THREE.MeshStandardMaterial({ map: clockFace(), roughness: 0.25 }), 0, 3.25, d / 2 + 0.02, false);
      const ring = add(new THREE.TorusGeometry(Math.min(w, 1) * 0.43, 0.035, 10, 36), brass, 0, 3.25, d / 2 + 0.02);
      ring.renderOrder = face.renderOrder;
      add(new THREE.BoxGeometry(w * 0.5, 1.7, 0.02), plain('#0c0a09', 0.08, 0.2), 0, 1.8, d * 0.4 + 0.012, false);
      add(new THREE.CylinderGeometry(0.018, 0.018, 1.0, 8), brass, 0.05, 1.95, d * 0.4 + 0.05);
      const bob = add(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 24), brass, 0.09, 1.42, d * 0.4 + 0.05);
      bob.rotation.x = Math.PI / 2;
      break;
    }
    case 'painting': {
      const h = Math.min(1.9, w * 0.42);
      const y = wallH * 0.66;
      const gold = plain('#a07a32', 0.35, 0.85);
      add(boxGeo(w, h, 0.1), dark, 0, y, 0);
      for (const s of [-1, 1]) {
        add(new THREE.BoxGeometry(w + 0.1, 0.16, 0.2), gold, 0, y + s * (h / 2), 0.04);
        add(new THREE.BoxGeometry(0.16, h + 0.16, 0.2), gold, s * (w / 2), y, 0.04);
      }
      add(new THREE.PlaneGeometry(w - 0.14, h - 0.14), new THREE.MeshStandardMaterial({ map: paintingArt(seed + 3), roughness: 0.5 }), 0, y, 0.07, false);
      break;
    }
    case 'window': {
      const h = wallH * 0.52;
      const y = wallH * 0.58;
      const tex = nightWindow();
      const bays = Math.max(2, Math.round(w / 3.4));
      tex.repeat.set(bays, 1);
      add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: '#0a0f16', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.75, roughness: 0.08 }), 0, y, 0.02, false);
      const frame = surfaceMaterial('wood', '#d8cdb8');
      add(boxGeo(w + 0.36, 0.2, 0.3), frame, 0, y - h / 2, 0.1);
      add(boxGeo(w + 0.36, 0.2, 0.22), frame, 0, y + h / 2, 0.06);
      for (let i = 0; i <= bays; i++) add(boxGeo(i % bays === 0 ? 0.2 : 0.1, h, 0.16), frame, -w / 2 + (w / bays) * i, y, 0.05);
      add(boxGeo(w, 0.07, 0.1), frame, 0, y + h * 0.12, 0.04);
      return {
        group,
        light: { x: 0, y, z: 2.2, color: '#7fa6d8', power: 16 },
        tick: (t) => { tex.offset.y = (t * 0.55) % 1; },
      };
    }
    case 'curtain': {
      const mk = (len: number) => {
        const g = new THREE.PlaneGeometry(len, wallH * 0.94, Math.round(len * 7), 6);
        const p = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          p.setZ(i, Math.sin(x * 4.2) * 0.2 + Math.sin(x * 9.1) * 0.06);
        }
        const uv = g.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len * 0.5, uv.getY(i) * 2.4);
        g.computeVertexNormals();
        return g;
      };
      add(mk(w), surfaceMaterial('fabric', '#7a1620', { side: THREE.DoubleSide }), 0, wallH * 0.48, 0);
      const rod = add(new THREE.CylinderGeometry(0.06, 0.06, w + 0.3, 12), brass, 0, wallH * 0.95, 0);
      rod.rotation.z = Math.PI / 2;
      break;
    }
    case 'stage': {
      add(boxGeo(w, STAGE_HEIGHT, d, 6), surfaceMaterial('planks', '#6b452a'), 0, STAGE_HEIGHT / 2, 0);
      add(boxGeo(w + 0.1, 0.12, 0.12), brass, 0, STAGE_HEIGHT - 0.06, d / 2);
      const n = Math.max(3, Math.round(w / 2.6));
      for (let i = 0; i < n; i++) {
        add(new THREE.SphereGeometry(0.1, 12, 8), plain('#ffe2ad', 1, 0, { emissive: '#ffc873', emissiveIntensity: 3 }), -w / 2 + (w / n) * (i + 0.5), STAGE_HEIGHT + 0.04, d / 2 - 0.22, false);
      }
      return { group, light: { x: 0, y: 4, z: 1, color: '#ffd59a', power: 34 } };
    }
    case 'tape': {
      const tapeTex = pictureTexture(512, 48, (c) => {
        c.fillStyle = '#e8b90f';
        c.fillRect(0, 0, 512, 48);
        c.fillStyle = '#15130c';
        for (let x = -40; x < 560; x += 256) {
          for (const k of [0, 26]) {
            c.beginPath();
            c.moveTo(x + k + 14, 0);
            c.lineTo(x + k + 28, 0);
            c.lineTo(x + k + 14, 48);
            c.lineTo(x + k, 48);
            c.fill();
          }
        }
        c.font = '800 25px "Be Vietnam Pro", Arial, sans-serif';
        c.textBaseline = 'middle';
        c.textAlign = 'center';
        c.fillText('CẤM VÀO', 145, 26);
        c.fillText('CẤM VÀO', 401, 26);
      });
      tapeTex.wrapS = THREE.RepeatWrapping;
      const tapeMat = new THREE.MeshStandardMaterial({ map: tapeTex, roughness: 0.45 });
      const post = plain('#1b1d20', 0.35, 0.6);
      const corners: Array<[number, number]> = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
      corners.forEach(([cx, cz], i) => {
        add(new THREE.CylinderGeometry(0.045, 0.045, 1.5, 10), post, cx, 0.75, cz);
        add(new THREE.CylinderGeometry(0.24, 0.28, 0.07, 20), post, cx, 0.035, cz);
        const [nx, nz] = corners[(i + 1) % 4];
        const len = Math.hypot(nx - cx, nz - cz);
        // Slight sag between posts
        const g = new THREE.PlaneGeometry(len, 0.22, 16, 1);
        const p = g.attributes.position as THREE.BufferAttribute;
        const uv = g.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < p.count; k++) {
          const u = p.getX(k) / len;
          p.setY(k, p.getY(k) - (0.25 - u * u) * 0.75);
          uv.setX(k, uv.getX(k) * (len / 4.6));
        }
        // One ribbon per side, so the lettering never reads backwards
        const yaw = -Math.atan2(nz - cz, nx - cx);
        for (const turn of [0, Math.PI]) {
          const m = add(g, tapeMat, (cx + nx) / 2, 1.38, (cz + nz) / 2);
          m.rotation.y = yaw + turn;
        }
      });
      break;
    }
    case 'body_outline': {
      // Chalk outline only
      const tex = pictureTexture(384, 384, (c) => {
        c.translate(192, 192);
        c.lineJoin = c.lineCap = 'round';
        const path = () => {
          c.beginPath();
          c.arc(0, -128, 30, 0.75 * Math.PI, 0.25 * Math.PI);
          const pts = [[40, -92], [98, -128], [112, -112], [58, -52], [44, 4], [66, 88], [72, 160], [44, 164], [26, 92], [2, 34], [-24, 92], [-70, 138], [-90, 118], [-52, 62], [-42, 0], [-52, -48], [-112, -20], [-122, -40], [-46, -92], [-21, -106]];
          pts.forEach(([x, y]) => c.lineTo(x, y));
          c.closePath();
        };
        for (let i = 0; i < 7; i++) {
          c.save();
          c.translate(Math.sin(i * 5) * 2.2, Math.cos(i * 3) * 2.2);
          path();
          c.setLineDash([3 + i, 1.5, 8, 2]);
          c.strokeStyle = 'rgba(246,244,236,.42)';
          c.lineWidth = 5;
          c.stroke();
          c.restore();
        }
      });
      const s = Math.max(w, d) * 1.05;
      const m = add(new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0.075, 0, false);
      m.rotation.x = -Math.PI / 2;
      break;
    }
  }
  return { group };
}

/** Forensic marker tent + the object it marks */
export function buildEvidence(icon: MapHotspotDef['icon'], num: number, state: 'AVAIL' | 'LOCKED' | 'SOLVED') {
  const g = new THREE.Group();
  const add = adder(g);
  const tent = new THREE.Group();
  const bg = state === 'SOLVED' ? '#8c9196' : state === 'LOCKED' ? '#c32a2a' : '#f0bd12';
  const tex = pictureTexture(128, 128, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = state === 'AVAIL' ? '#14120c' : '#ffffff';
    c.font = `800 ${num > 9 ? 78 : 92}px "Be Vietnam Pro", Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(state === 'SOLVED' ? '✓' : String(num), 64, 70);
  });
  const tm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: state === 'SOLVED' ? 0.04 : 0.14 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.72), tm);
    p.position.set(0, 0.34, s * 0.13);
    p.rotation.set(s * -0.36, s < 0 ? Math.PI : 0, 0);
    if (s < 0) p.rotation.x = -0.36;
    p.castShadow = true;
    tent.add(p);
  }
  tent.position.set(-0.5, 0, 0.1);
  g.add(tent);

  const metal = plain('#aab0b5', 0.25, 0.9);
  const black = plain('#17191c', 0.35, 0.3);
  const cream = plain('#e9e2cf', 0.85);
  if (icon === 'document' || icon === 'witness') {
    for (let i = 0; i < 3; i++) {
      const p = add(new THREE.BoxGeometry(0.62, 0.012, 0.82), i === 1 ? plain('#d8c79a', 0.85) : cream, 0.25 + i * 0.04, 0.02 + i * 0.015, 0.05 - i * 0.03);
      p.rotation.y = 0.25 - i * 0.28;
    }
    if (icon === 'witness') add(new THREE.BoxGeometry(0.5, 0.09, 0.7), surfaceMaterial('leather', '#4a1f1a'), 0.28, 0.09, 0.02).rotation.y = -0.2;
  } else if (icon === 'camera') {
    add(new THREE.BoxGeometry(0.62, 0.4, 0.3), black, 0.28, 0.2, 0);
    const lens = add(new THREE.CylinderGeometry(0.14, 0.15, 0.24, 24), black, 0.28, 0.2, 0.25);
    lens.rotation.x = Math.PI / 2;
    const gl = add(new THREE.CircleGeometry(0.11, 24), plain('#25405e', 0.05, 0.6), 0.28, 0.2, 0.375);
    gl.castShadow = false;
    add(new THREE.BoxGeometry(0.2, 0.09, 0.2), metal, 0.28, 0.44, 0);
  } else if (icon === 'forensic') {
    const vial = plain('#dcecef', 0.05, 0, { transparent: true, opacity: 0.4 });
    ['#7c2230', '#2f6f7a'].forEach((c, i) => {
      add(new THREE.CylinderGeometry(0.075, 0.075, 0.46, 18), vial, 0.14 + i * 0.24, 0.23, 0);
      add(new THREE.CylinderGeometry(0.062, 0.062, 0.24, 18), plain(c, 0.25), 0.14 + i * 0.24, 0.13, 0);
      add(new THREE.CylinderGeometry(0.085, 0.085, 0.09, 18), black, 0.14 + i * 0.24, 0.5, 0);
    });
  } else if (icon === 'object') {
    add(new THREE.CylinderGeometry(0.25, 0.2, 0.5, 22, 1, true), plain('#5c6469', 0.4, 0.7, { side: THREE.DoubleSide }), 0.3, 0.25, 0);
    const ball = add(new THREE.IcosahedronGeometry(0.16, 1), cream, 0.3, 0.5, 0.03);
    ball.rotation.set(1, 2, 0);
  } else {
    // Bagged evidence with a magnifier beside it
    const bag = add(new THREE.BoxGeometry(0.55, 0.05, 0.66), plain('#dfe6e8', 0.12, 0, { transparent: true, opacity: 0.45 }), 0.2, 0.035, 0);
    bag.rotation.y = 0.2;
    add(new THREE.BoxGeometry(0.55, 0.055, 0.12), plain('#b3261e', 0.6), 0.26, 0.038, -0.28).rotation.y = 0.2;
    add(new THREE.BoxGeometry(0.24, 0.05, 0.13), metal, 0.2, 0.035, 0.05).rotation.y = -0.4;
    const rim = add(new THREE.TorusGeometry(0.17, 0.028, 10, 28), plain('#b08a3c', 0.28, 0.95), 0.62, 0.05, 0.22);
    rim.rotation.x = Math.PI / 2;
    const h = add(new THREE.CylinderGeometry(0.03, 0.035, 0.36, 10), black, 0.8, 0.05, 0.44);
    h.rotation.set(Math.PI / 2, 0, -0.7);
  }
  if (state === 'LOCKED') {
    // Steel case with padlock over the evidence
    add(boxGeo(0.95, 0.62, 0.8), surfaceMaterial('metal', '#5d646b', { metalness: 0.75 }), 0.3, 0.31, 0);
    add(new THREE.BoxGeometry(0.99, 0.07, 0.84), black, 0.3, 0.44, 0);
    add(new THREE.BoxGeometry(0.22, 0.2, 0.09), plain('#c79a35', 0.25, 0.95), 0.3, 0.3, 0.44);
    add(new THREE.TorusGeometry(0.075, 0.022, 8, 18, Math.PI), metal, 0.3, 0.4, 0.44);
  }
  return g;
}

/** Search spot: small wooden chest that blends into the room */
export function buildSearchSpot() {
  const g = new THREE.Group();
  const add = adder(g);
  const wood = surfaceMaterial('wood', '#5f4227');
  const iron = plain('#3a3d41', 0.45, 0.85);
  add(boxGeo(1.15, 0.52, 0.74, 2), wood, 0, 0.26, 0);
  const lid = add(new THREE.CylinderGeometry(0.37, 0.37, 1.15, 22, 1, false, 0, Math.PI), wood, 0, 0.52, 0);
  lid.rotation.set(0, 0, Math.PI / 2);
  lid.scale.x = 0.72;
  for (const x of [-0.4, 0.4]) {
    add(new THREE.BoxGeometry(0.09, 0.54, 0.77), iron, x, 0.27, 0);
    const band = add(new THREE.CylinderGeometry(0.385, 0.385, 0.09, 22, 1, false, 0, Math.PI), iron, x, 0.52, 0);
    band.rotation.z = Math.PI / 2;
    band.scale.x = 0.74;
  }
  add(new THREE.BoxGeometry(0.17, 0.19, 0.06), plain('#b08a3c', 0.3, 0.95), 0, 0.47, 0.39);
  return g;
}
