import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  DETECTIVE_AVATARS,
  type DetectiveCaseData,
  type ExplorationHotspotState,
  type ExplorationPeerPos,
  type MapKeySpotDef,
  type MapRoomDef,
} from '@shared/types';
import { buildMapWallRects, getRoomAtPosition, MAP_HEIGHT, MAP_WIDTH, SOLID_PROP_KINDS } from '@shared/mapCollision';
import { buildCharacter, type CharacterRig } from './scene3d/characters';
import {
  boxGeo,
  buildEvidence,
  buildProp,
  buildSearchSpot,
  STAGE_HEIGHT,
  TOP_HEIGHT,
  type BuiltProp,
  type PropDef,
} from './scene3d/props';
import { disposeMaterials, disposeSurfaces, plain, surfaceMaterial, type SurfaceKind } from './scene3d/textures';

export type GraphicsQuality = 'low' | 'medium' | 'high';

interface CrimeScene3DProps {
  caseData: DetectiveCaseData;
  hotspots: ExplorationHotspotState[];
  visibleKeySpots: MapKeySpotDef[];
  peers: ExplorationPeerPos[];
  playerPosRef: React.MutableRefObject<{ x: number; y: number }>;
  myAvatarId: string;
  myName: string;
  eligibleToAccuse: boolean;
  cameraYaw: number;
  closeUp?: boolean;
  quality: GraphicsQuality;
  /** Fill the parent instead of keeping a fixed shape (full-screen play) */
  fill?: boolean;
  readOnlyHost?: boolean;
  onYawDrag?: (delta: number) => void;
  /** Frame rate stayed too low for this quality level */
  onTooSlow?: () => void;
  onWebGLUnsupported?: () => void;
}

const SCALE = 1 / 20; // 1800x1200 -> 90x60 world units
const WALL_H = 4.6;
const POOL = 5; // room lamps lit at once; a constant count avoids shader recompiles

interface Theme {
  floors: SurfaceKind[];
  floorColors: string[];
  wall: SurfaceKind;
  wallColors: string[];
}

const THEMES: Record<string, Theme> = {
  'biet-thu-dem-mua': {
    floors: ['parquet', 'planks', 'parquet', 'concrete', 'tile', 'tile'],
    floorColors: ['#8a5a34', '#7a5232', '#75482c', '#7d7a74', '#b9ae9a', '#a3aaa6'],
    wall: 'wall',
    wallColors: ['#4d6153', '#7c3f3c', '#8b7446', '#7c746a', '#5a6478', '#8c8c78'],
  },
  'chuyen-tau-nua-dem': {
    floors: ['planks', 'parquet', 'planks', 'planks', 'parquet', 'planks'],
    floorColors: ['#6f5a44', '#87512f', '#6b4128', '#77604a', '#8a5a34', '#6c4a33'],
    wall: 'wall',
    wallColors: ['#6a6f63', '#6f2f38', '#2f5148', '#7d6c4d', '#48597a', '#6b5a78'],
  },
  'phong-thi-nghiem-khoa-kin': {
    floors: ['concrete', 'tile', 'tile', 'tile', 'tile', 'planks'],
    floorColors: ['#8c8a86', '#7f8a96', '#c0c8c9', '#a9c0bd', '#b7bab8', '#8d6c4c'],
    wall: 'wallLab',
    wallColors: ['#b9b7ad', '#8f9cab', '#c9d2d3', '#b3cbc8', '#c4c6c2', '#cbbfa8'],
  },
  'hau-truong-nha-hat-lon': {
    floors: ['planks', 'planks', 'concrete', 'parquet', 'parquet', 'concrete'],
    floorColors: ['#4d3526', '#6b452a', '#6f6b66', '#875835', '#7d4a2b', '#63666c'],
    wall: 'wall',
    wallColors: ['#5b2a30', '#6d2a2a', '#6f6a60', '#8a5f70', '#6f3a34', '#4a566b'],
  },
};

function makeLabel(text: string, bg: string, fg = '#FFFDF8', worldH = 0.62) {
  const c = document.createElement('canvas');
  let ctx = c.getContext('2d')!;
  const font = '700 34px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.font = font;
  c.width = Math.ceil(ctx.measureText(text).width) + 40;
  c.height = 58;
  ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(1, 1, c.width - 2, c.height - 2, 14);
  ctx.fill();
  ctx.font = font;
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2 + 2);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  s.scale.set((c.width / c.height) * worldH, worldH, 1);
  return s;
}

const hash = (s: string) => Array.from(s).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
const damp = (cur: number, to: number, rate: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
const turnTo = (cur: number, to: number, rate: number, dt: number) =>
  cur + Math.atan2(Math.sin(to - cur), Math.cos(to - cur)) * (1 - Math.exp(-rate * dt));

export function CrimeScene3D(props: CrimeScene3DProps) {
  const { caseData, playerPosRef, quality, fill = false, readOnlyHost = false } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const live = useRef(props);
  live.current = props;
  const refitRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'high', powerPreference: 'high-performance' });
    } catch {
      live.current.onWebGLUnsupported?.();
      return;
    }

    const mapW = caseData.mapWidth || MAP_WIDTH;
    const mapH = caseData.mapHeight || MAP_HEIGHT;
    const wx = (x: number) => (x - mapW / 2) * SCALE;
    const wz = (y: number) => (y - mapH / 2) * SCALE;
    const theme = THEMES[caseData.slug] || THEMES['biet-thu-dem-mua'];
    const rooms = caseData.rooms || [];
    const shadows = quality !== 'low';
    const size = () => {
      const w = container.clientWidth || 960;
      return { w, h: live.current.fill ? Math.max(200, container.clientHeight) : Math.max(300, Math.round(w * 0.62)) };
    };
    let { w: vw, h: vh } = size();

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.75 : quality === 'medium' ? 1.5 : 1.4));
    renderer.setSize(vw, vh);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = readOnlyHost ? 1.05 : 1.15;
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'pan-y';
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#05070b');
    if (!readOnlyHost) scene.fog = new THREE.Fog('#05070b', 26, 62);
    const labels = new THREE.Scene(); // drawn after post-processing, so text stays crisp

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const env = pmrem.fromScene(envScene, 0.04);
    scene.environment = env.texture;
    scene.environmentIntensity = readOnlyHost ? 0.45 : 0.13;
    envScene.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, vw / vh, 0.5, 220);
    const fitCamera = () => {
      camera.aspect = vw / vh;
      // The teacher map must show all six rooms, so widen the lens on narrower screens
      camera.fov = readOnlyHost
        ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(21)) * Math.max(1, 1.68 / camera.aspect)))
        : 40;
      camera.updateProjectionMatrix();
    };
    fitCamera();

    // ---------- Lights ----------
    scene.add(new THREE.HemisphereLight('#a9bad6', '#2a2018', readOnlyHost ? 0.9 : 0.16));
    const pool: THREE.PointLight[] = [];
    let ceiling: THREE.SpotLight | null = null;
    let torch: THREE.SpotLight | null = null;
    if (readOnlyHost) {
      const sun = new THREE.DirectionalLight('#ffe9cd', 2.6);
      sun.position.set(-26, 52, 30);
      sun.castShadow = shadows;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 42, bottom: -42, near: 5, far: 130 });
      sun.shadow.normalBias = 0.06;
      scene.add(sun);
    } else {
      // Room light: one shadowed lamp above the room the player is in. Walls stop it from spilling.
      ceiling = new THREE.SpotLight('#ffd9a8', 620, 48, 1.02, 0.5, 1.7);
      ceiling.position.set(0, 14, 0);
      ceiling.castShadow = shadows;
      ceiling.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
      ceiling.shadow.camera.near = 4;
      ceiling.shadow.normalBias = 0.05;
      ceiling.shadow.radius = 5;
      scene.add(ceiling, ceiling.target);

      torch = new THREE.SpotLight('#fff0cf', 26, 26, 0.5, 0.75, 0.75);
      torch.castShadow = quality === 'high';
      torch.shadow.mapSize.setScalar(1024);
      torch.shadow.camera.near = 0.6;
      torch.shadow.normalBias = 0.04;
      scene.add(torch, torch.target);

      if (quality !== 'low') {
        for (let i = 0; i < POOL; i++) {
          const l = new THREE.PointLight('#ffc27a', 0, 15, 1.7);
          pool.push(l);
          scene.add(l);
        }
      }
    }

    // ---------- Shell ----------
    const slab = new THREE.Mesh(boxGeo(mapW * SCALE + 3, 1.4, mapH * SCALE + 3), surfaceMaterial('concrete', '#4a4640'));
    slab.position.y = -0.76;
    slab.receiveShadow = true;
    scene.add(slab);

    interface WallMesh { mesh: THREE.Mesh; cx: number; cz: number; alongX: boolean; sink: number }
    const wallMeshes: WallMesh[] = [];
    const capMat = plain('#1c1712', 0.8);
    const casterMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const roomIndexNear = (x: number, y: number) => {
      let best = 0;
      let bd = Infinity;
      rooms.forEach((r, i) => {
        const dx = Math.max(r.x - x, 0, x - r.x - r.w);
        const dy = Math.max(r.y - y, 0, y - r.y - r.h);
        if (dx + dy < bd) {
          bd = dx + dy;
          best = i;
        }
      });
      return best;
    };
    for (const r of buildMapWallRects(caseData)) {
      const ww = (r.x2 - r.x1) * SCALE;
      const wd = (r.y2 - r.y1) * SCALE;
      const alongX = ww > wd;
      const g = new THREE.BoxGeometry(ww, WALL_H, wd);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const faceLen = [wd, wd, 1, 1, ww, ww];
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * faceLen[Math.floor(i / 4)]) / WALL_H);
      const mx = (r.x1 + r.x2) / 2;
      const my = (r.y1 + r.y2) / 2;
      const face = surfaceMaterial(theme.wall, theme.wallColors[roomIndexNear(mx, my) % 6]);
      const mesh = new THREE.Mesh(g, [face, face, capMat, capMat, face, face]);
      mesh.position.set(wx(mx), WALL_H / 2, wz(my));
      mesh.receiveShadow = true;
      scene.add(mesh);
      if (shadows) {
        // Lowering a wall for the camera must not let light through, so shadows use a fixed twin
        const caster = new THREE.Mesh(g, casterMat);
        caster.position.copy(mesh.position);
        caster.castShadow = true;
        scene.add(caster);
      }
      wallMeshes.push({ mesh, cx: wx(mx), cz: wz(my), alongX, sink: 0 });
    }

    // Walkable strips under the archways
    const strip = surfaceMaterial('planks', '#5a3d27');
    for (const a of rooms) {
      for (const b of rooms) {
        const gx = b.x - (a.x + a.w);
        const gy = b.y - (a.y + a.h);
        if (a.y === b.y && gx > 0 && gx < 120) {
          const m = new THREE.Mesh(boxGeo(gx * SCALE + 0.02, 0.12, 5.8), strip);
          m.position.set(wx(a.x + a.w + gx / 2), 0.02, wz(a.y + a.h / 2));
          m.receiveShadow = true;
          scene.add(m);
        }
        if (a.x === b.x && gy > 0 && gy < 120) {
          const m = new THREE.Mesh(boxGeo(5.8, 0.12, gy * SCALE + 0.02), strip);
          m.position.set(wx(a.x + a.w / 2), 0.02, wz(a.y + a.h + gy / 2));
          m.receiveShadow = true;
          scene.add(m);
        }
      }
    }

    // ---------- Rooms ----------
    const ticks: Array<(t: number) => void> = [];
    const lampSpots: Array<{ roomId: string; pos: THREE.Vector3; color: string; power: number }> = [];

    // Soft contact shadows ground furniture and people at every quality level
    const blobTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d')!;
      // Safari has no ctx.filter, which left hard black squares. Draw off-canvas, keep only the soft shadow.
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetX = 200;
      ctx.fillStyle = '#000';
      ctx.fillRect(26 - 200, 26, 76, 76);
      return new THREE.CanvasTexture(c);
    })();
    const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const blob = (w: number, d: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.68, d * 1.68), blobMat);
      m.rotation.x = -Math.PI / 2;
      return m;
    };

    const placeProp = (p: PropDef, room: MapRoomDef, i: number) => {
      const pw = p.w * SCALE;
      const pd = p.h * SCALE;
      const px = p.x + p.w / 2;
      const py = p.y + p.h / 2;
      const flat = p.kind === 'rug' || p.kind === 'tape' || p.kind === 'body_outline' || p.kind === 'stage' || p.kind === 'bed';
      const sideways = !flat && pd > pw * 1.15;
      // Fronts face the middle of the room
      let rot = 0;
      if (sideways) rot = px < room.x + room.w / 2 ? Math.PI / 2 : -Math.PI / 2;
      else if (!flat && py > room.y + room.h * 0.62) rot = Math.PI;
      const built: BuiltProp = sideways ? buildProp(p, pd, pw, hash(room.id) + i, WALL_H) : buildProp(p, pw, pd, hash(room.id) + i, WALL_H);
      built.group.rotation.y = rot;
      built.group.position.set(wx(px), 0.08, wz(py));
      if (p.kind === 'window' || p.kind === 'painting') {
        const top = py < room.y + room.h / 2;
        built.group.position.z = wz(top ? room.y : room.y + room.h) + (top ? 0.4 : -0.4);
      }
      built.group.updateMatrixWorld(true);
      scene.add(built.group);
      if (SOLID_PROP_KINDS.has(p.kind)) {
        const b = blob(pw + 0.25, pd + 0.25);
        b.position.set(wx(px), 0.155, wz(py));
        scene.add(b);
      }
      if (built.tick) ticks.push(built.tick);
      if (built.light) {
        const v = built.group.localToWorld(new THREE.Vector3(built.light.x, built.light.y, built.light.z));
        lampSpots.push({ roomId: room.id, pos: v, color: built.light.color, power: built.light.power });
      }
    };

    const roomLabels: Array<{ id: string; s: THREE.Sprite }> = [];
    rooms.forEach((room, i) => {
      const rw = room.w * SCALE;
      const rd = room.h * SCALE;
      const kind = theme.floors[i % 6];
      const floor = new THREE.Mesh(boxGeo(rw, 0.16, rd, kind === 'tile' ? 6.5 : 5.4), surfaceMaterial(kind, theme.floorColors[i % 6]));
      floor.position.set(wx(room.x + room.w / 2), 0, wz(room.y + room.h / 2));
      floor.receiveShadow = true;
      scene.add(floor);
      (room.props || []).forEach((p, k) => placeProp(p, room, k));

      const l = makeLabel(room.name, room.isCrimeScene ? 'rgba(150,27,27,.92)' : 'rgba(16,22,34,.82)', '#FFFDF8', readOnlyHost ? 1.5 : 0.7);
      l.position.set(wx(room.x + room.w / 2), WALL_H + 0.6, wz(room.y) + 0.4);
      labels.add(l);
      roomLabels.push({ id: room.id, s: l });
    });

    /** Floor or furniture height at a map position */
    const surfaceAt = (x: number, y: number) => {
      let h = 0.08;
      for (const r of rooms) {
        for (const p of r.props || []) {
          const top = TOP_HEIGHT[p.kind];
          if (top && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) h = Math.max(h, top + 0.08);
          else if (p.kind === 'rug' && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) h = Math.max(h, 0.14);
        }
      }
      return h;
    };
    const stages = rooms.flatMap((r) => (r.props || []).filter((p) => p.kind === 'stage'));
    const groundAt = (x: number, y: number) =>
      stages.some((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) ? STAGE_HEIGHT + 0.08 : 0.08;

    // ---------- Accusation desk marker ----------
    const deskGlow = new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    let deskLabel: THREE.Sprite | null = null;
    if (caseData.accusationDesk) {
      const { x, y } = caseData.accusationDesk;
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.62, 64), deskGlow);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(wx(x), 0.17, wz(y) + 0.6);
      scene.add(ring);
      const gavel = new THREE.Group();
      const wood = surfaceMaterial('wood', '#6b3a1d');
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.46, 20), wood);
      head.rotation.z = Math.PI / 2;
      head.position.y = 0.17;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.85, 12), wood);
      stick.rotation.x = Math.PI / 2;
      stick.position.set(0, 0.17, 0.45);
      const block = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.08, 24), wood);
      block.position.set(0.7, 0.04, 0);
      [head, stick, block].forEach((m) => (m.castShadow = true));
      gavel.add(head, stick, block);
      gavel.position.set(wx(x) - 0.9, surfaceAt(x, y), wz(y));
      gavel.rotation.y = 0.5;
      scene.add(gavel);
      deskLabel = makeLabel('⚖ Bàn kết luận', 'rgba(150,27,27,.92)', '#FFFDF8', readOnlyHost ? 1.2 : 0.6);
      deskLabel.position.set(wx(x), 3.1, wz(y));
      labels.add(deskLabel);
    }

    // ---------- People ----------
    const SKIN = ['#e0ac86', '#d59d76', '#c98f68', '#e6b896'];
    const HAIR = ['#1b1410', '#2a1c14', '#3a2a20', '#0f0d0d', '#6d6a68'];
    interface Actor { rig: CharacterRig; tag: THREE.Sprite | null; tagY: number }
    const addActor = (rig: CharacterRig, tag: THREE.Sprite | null, tagY = 3.5): Actor => {
      const shade = blob(1.0, 0.85);
      shade.position.y = 0.085;
      rig.group.add(shade);
      scene.add(rig.group);
      if (tag) labels.add(tag);
      return { rig, tag, tagY };
    };
    const showActor = (a: Actor, on: boolean) => {
      a.rig.group.visible = on;
      if (a.tag) {
        a.tag.visible = on;
        a.tag.position.copy(a.rig.group.position);
        a.tag.position.y += a.tagY;
        const base = (a.tag.userData.scale ??= a.tag.scale.clone()) as THREE.Vector3;
        a.tag.scale.copy(base).multiplyScalar(live.current.closeUp ? 0.55 : 1);
      }
    };
    const dropObject = (o: THREE.Object3D) => {
      o.removeFromParent();
      o.traverse((c) => {
        if (c instanceof THREE.Mesh) c.geometry.dispose();
        if (c instanceof THREE.Sprite) {
          c.material.map?.dispose();
          c.material.dispose();
        }
      });
    };

    const npcs = caseData.suspects.filter((s) => s.mapPos).map((s) => {
      const h = hash(s.id);
      const rig = buildCharacter({
        coat: s.color || '#1B2A4A',
        accent: '#d8c08a',
        hair: /^(bác|cụ)/i.test(s.name) ? '#8b8885' : HAIR[h % HAIR.length],
        skin: SKIN[h % SKIN.length],
        feminine: /^(bà|chị|cô)\b/i.test(s.name) || /^(bà|chị|cô) /i.test(s.name),
      });
      rig.group.position.set(wx(s.mapPos!.x), groundAt(s.mapPos!.x, s.mapPos!.y), wz(s.mapPos!.y));
      const tag = makeLabel(s.name, 'rgba(16,22,34,.82)', '#FDE9B8', readOnlyHost ? 1.05 : 0.55);
      return { ...addActor(rig, tag), roomId: s.mapPos!.roomId, x: s.mapPos!.x, y: s.mapPos!.y };
    });

    const avatarLook = (id: string, fallback: number) => {
      const a = DETECTIVE_AVATARS.find((v) => v.id === id) || DETECTIVE_AVATARS[fallback];
      return { coat: a.coatColor, hat: a.hatColor, accent: a.accentColor, feminine: a.id === 'crimson' };
    };
    let me: Actor | null = null;
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffc163', transparent: true, opacity: 0.5, depthWrite: false });
    if (!readOnlyHost) {
      const rig = buildCharacter(avatarLook(live.current.myAvatarId, 0));
      const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.32, 12), plain('#1d2023', 0.3, 0.8));
      torchBody.rotation.x = Math.PI / 2;
      torchBody.position.set(0.46, 1.42, 0.38);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.8, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.09;
      rig.group.add(ring, torchBody);
      me = addActor(rig, makeLabel(live.current.myName || 'Bạn', '#F59E0B', '#1B2A4A', 0.58), 3.65);
      me.rig.group.position.set(wx(playerPosRef.current.x), 0.08, wz(playerPosRef.current.y));
      me.rig.group.rotation.y = Math.PI;
    }

    const peerMap = new Map<string, Actor>();
    const evidence = new Map<string, { g: THREE.Group; key: string; tag: THREE.Sprite | null; h: number }>();
    const chests = new Map<string, { g: THREE.Group; glint: THREE.Mesh }>();
    const glintMat = new THREE.MeshBasicMaterial({ color: '#ffe6a3', transparent: true, opacity: 0.9, toneMapped: false });
    const glintGeo = new THREE.OctahedronGeometry(0.09, 0);

    // ---------- Post-processing ----------
    let composer: EffectComposer | null = null;
    if (quality === 'high') {
      const rt = new THREE.WebGLRenderTarget(vw, vh, { type: THREE.HalfFloatType, samples: 4 });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(vw / 2, vh / 2), 0.22, 0.5, 1.7));
      composer.addPass(new OutputPass());
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(vw, vh);
    }

    // ---------- Input: drag to orbit ----------
    let dragX: number | null = null;
    const el = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      if (readOnlyHost) return;
      dragX = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    const onDrag = (e: PointerEvent) => {
      if (dragX === null) return;
      live.current.onYawDrag?.((dragX - e.clientX) * 0.007);
      dragX = e.clientX;
    };
    const onUp = () => (dragX = null);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onDrag);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);

    const refit = () => {
      const s = size();
      if (s.w === vw && s.h === vh) return;
      vw = s.w;
      vh = s.h;
      fitCamera();
      renderer.setSize(vw, vh);
      composer?.setSize(vw, vh);
    };
    refitRef.current = refit;
    const observer = new ResizeObserver(refit);
    observer.observe(container);

    // ---------- Loop ----------
    const camPos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const wantPos = new THREE.Vector3();
    const wantLook = new THREE.Vector3();
    const torchAim = new THREE.Vector3();
    let first = true;
    let litRoom: string | null = null;
    let prev = { ...playerPosRef.current };
    let slowFor = 0;
    let warm = 0;
    let last = performance.now();
    let clock = 0;
    let raf = 0;

    const frame = (nowMs: number) => {
      raf = requestAnimationFrame(frame);
      const real = Math.max(0, (nowMs - last) / 1000);
      last = nowMs;
      const dt = Math.min(0.05, real);
      clock += dt;
      const d = live.current;
      const now = Date.now();
      const p = playerPosRef.current;
      const room = readOnlyHost ? null : getRoomAtPosition(caseData, p.x, p.y);

      // Step down if the device cannot keep up (ignore start-up and background-tab stalls)
      warm += real < 0.5 ? real : 0;
      if (warm > 3 && real < 0.5) {
        slowFor = real > 1 / 24 ? slowFor + real : Math.max(0, slowFor - real * 2);
        if (slowFor > 3) {
          slowFor = -1e9;
          d.onTooSlow?.();
        }
      }

      for (const tick of ticks) tick(clock);

      // Player
      let facing = 0;
      if (me) {
        const g = me.rig.group;
        const dx = p.x - prev.x;
        const dy = p.y - prev.y;
        const speed = dt > 0 ? Math.hypot(dx, dy) / dt : 0;
        prev = { ...p };
        g.position.x = wx(p.x);
        g.position.z = wz(p.y);
        g.position.y = damp(g.position.y, groundAt(p.x, p.y), 14, dt);
        if (speed > 25) g.rotation.y = turnTo(g.rotation.y, Math.atan2(dx, dy), 14, dt);
        me.rig.update(dt, Math.min(1, speed / 220));
        facing = g.rotation.y;
        showActor(me, true);
        if (me.tag) me.tag.visible = !d.closeUp;
      }

      // Room lighting follows the player
      if (ceiling && torch && room) {
        const r = rooms.find((q) => q.id === room)!;
        const tx = wx(r.x + r.w / 2);
        const tz = wz(r.y + r.h / 2);
        if (litRoom !== room) {
          litRoom = room;
          ceiling.position.set(tx - 6.5, 14, tz - 5);
          ceiling.target.position.set(tx, 0, tz);
          ceiling.color.set(theme.wall === 'wallLab' ? '#dcebf5' : '#ffd6a2');
          ceiling.intensity = first ? 620 : 60; // eases up like eyes adjusting
          const spots = lampSpots.filter((s) => s.roomId === room);
          pool.forEach((l, i) => {
            const s = spots[i];
            l.intensity = s ? s.power : 0;
            if (s) {
              l.position.copy(s.pos);
              l.color.set(s.color);
            }
          });
          roomLabels.forEach((l) => (l.s.visible = l.id === room));
        }
        ceiling.intensity = damp(ceiling.intensity, 620, 4, dt);
        const g = me!.rig.group.position;
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        torch.position.set(g.x + fx * 0.7 + fz * 0.4, g.y + 1.6, g.z + fz * 0.7 - fx * 0.4);
        torchAim.set(g.x + fx * 9, 0.5, g.z + fz * 9);
        torch.target.position.copy(torchAim);
      }

      // Suspects turn to whoever approaches
      for (const n of npcs) {
        showActor(n, readOnlyHost || n.roomId === room);
        if (!n.rig.group.visible) continue;
        const near = !readOnlyHost && Math.hypot(p.x - n.x, p.y - n.y) < 190;
        n.rig.group.rotation.y = turnTo(n.rig.group.rotation.y, near ? Math.atan2(p.x - n.x, p.y - n.y) : 0, 5, dt);
        n.rig.update(dt, 0);
      }

      // Classmates
      const ids = new Set(d.peers.map((q) => q.id));
      for (const [id, a] of peerMap) {
        if (ids.has(id)) continue;
        dropObject(a.rig.group);
        if (a.tag) dropObject(a.tag);
        peerMap.delete(id);
      }
      for (const q of d.peers) {
        let a = peerMap.get(q.id);
        if (!a) {
          const peerLabel = q.displayName?.trim()
            ? makeLabel(q.displayName.slice(0, 14), 'rgba(16,22,34,.85)', '#fff', readOnlyHost ? 1.1 : 0.5)
            : null;
          a = addActor(buildCharacter(avatarLook(q.avatarId, 1)), peerLabel);
          a.rig.group.position.set(wx(q.x), 0.08, wz(q.y));
          peerMap.set(q.id, a);
        }
        const g = a.rig.group;
        const mx = wx(q.x) - g.position.x;
        const mz = wz(q.y) - g.position.z;
        const dist = Math.hypot(mx, mz);
        if (dist > 0.08) g.rotation.y = turnTo(g.rotation.y, Math.atan2(mx, mz), 12, dt);
        const k = 1 - Math.exp(-11 * dt);
        g.position.x += mx * k;
        g.position.z += mz * k;
        g.position.y = damp(g.position.y, groundAt(q.x, q.y), 14, dt);
        a.rig.update(dt, Math.min(1, dist / 0.9));
        showActor(a, readOnlyHost || getRoomAtPosition(caseData, q.x, q.y) === room);
      }

      // Evidence
      const hsIds = new Set(d.hotspots.map((h) => h.hotspotId));
      for (const [id, e] of evidence) {
        if (hsIds.has(id)) continue;
        dropObject(e.g);
        if (e.tag) dropObject(e.tag);
        evidence.delete(id);
      }
      for (const h of d.hotspots) {
        const sec = h.lockedUntilMs ? Math.max(0, Math.ceil((h.lockedUntilMs - now) / 1000)) : 0;
        const state = h.status === 'SOLVED' ? 'SOLVED' : sec > 0 ? 'LOCKED' : 'AVAIL';
        const key = `${state}:${sec}`;
        let e = evidence.get(h.hotspotId);
        if (!e || !e.key.startsWith(state)) {
          if (e) {
            dropObject(e.g);
            if (e.tag) dropObject(e.tag);
          }
          const g = buildEvidence(h.icon, h.questionNumber, state);
          const y = surfaceAt(h.x, h.y);
          g.position.set(wx(h.x), y, wz(h.y));
          g.scale.setScalar(readOnlyHost ? 2 : 1.15);
          scene.add(g);
          e = { g, key: '', tag: null, h: y };
          evidence.set(h.hotspotId, e);
        }
        if (e.key !== key) {
          e.key = key;
          if (e.tag) dropObject(e.tag);
          e.tag = state === 'LOCKED' ? makeLabel(`🔒 ${sec}s`, 'rgba(170,28,28,.95)', '#fff', 0.5) : null;
          if (e.tag) {
            e.tag.position.set(e.g.position.x, e.h + 1.6, e.g.position.z);
            labels.add(e.tag);
          }
        }
        const on = readOnlyHost || h.roomId === room;
        e.g.visible = on;
        if (e.tag) e.tag.visible = on;
        // Marker numbers always face the camera
        e.g.children[0].rotation.y = d.cameraYaw;
      }

      // Hiding places
      const ksIds = new Set(d.visibleKeySpots.map((k) => k.id));
      for (const [id, c] of chests) {
        if (ksIds.has(id)) continue;
        dropObject(c.g);
        chests.delete(id);
      }
      for (const k of d.visibleKeySpots) {
        let c = chests.get(k.id);
        if (!c) {
          const g = buildSearchSpot();
          const r = rooms.find((q) => q.id === k.roomId);
          g.position.set(wx(k.x), surfaceAt(k.x, k.y), wz(k.y));
          if (r) g.rotation.y = k.x < r.x + r.w / 2 ? 0.5 : -0.5;
          const glint = new THREE.Mesh(glintGeo, glintMat);
          g.add(glint);
          scene.add(g);
          c = { g, glint };
          chests.set(k.id, c);
        }
        c.g.visible = readOnlyHost || k.roomId === room;
        c.glint.visible = !readOnlyHost && Math.hypot(k.x - p.x, k.y - p.y) < 175;
        c.glint.position.y = 1.15 + Math.sin(clock * 3.4 + k.x) * 0.08;
        c.glint.rotation.y = clock * 2.6;
      }

      deskGlow.opacity = d.eligibleToAccuse ? 0.55 + 0.3 * Math.sin(clock * 3.5) : 0.12;
      ringMat.opacity = 0.42;
      if (deskLabel) deskLabel.visible = readOnlyHost || caseData.accusationDesk?.roomId === room;

      // Camera
      if (readOnlyHost) {
        wantPos.set(0, 74, 46);
        wantLook.set(0, 0, 1);
      } else {
        const g = me!.rig.group.position;
        const dist = d.closeUp ? 6.6 : 12.5;
        const high = d.closeUp ? 4.9 : 11;
        wantPos.set(g.x + Math.sin(d.cameraYaw) * dist, g.y + high, g.z + Math.cos(d.cameraYaw) * dist);
        wantLook.set(g.x, g.y + (d.closeUp ? 2.0 : 1.3), g.z);
      }
      const ck = first ? 1 : 1 - Math.exp(-7 * dt);
      camPos.lerp(wantPos, ck);
      look.lerp(wantLook, ck);
      camera.position.copy(camPos);
      camera.lookAt(look);

      // Lower the walls standing between camera and player
      if (!readOnlyHost) {
        const sx = Math.sin(d.cameraYaw);
        const cz = Math.cos(d.cameraYaw);
        for (const w of wallMeshes) {
          // Walls facing the camera on the near side drop; side and far walls stay up
          const toward = w.alongX ? cz : sx;
          const side = w.alongX ? w.cz - look.z : w.cx - look.x;
          const hide = Math.abs(toward) > 0.38 && side * Math.sign(toward) > 0;
          w.sink = first ? (hide ? WALL_H - 0.45 : 0) : damp(w.sink, hide ? WALL_H - 0.45 : 0, 9, dt);
          w.mesh.position.y = WALL_H / 2 - w.sink;
        }
      }
      first = false;

      if (composer) composer.render(dt);
      else renderer.render(scene, camera);
      renderer.autoClear = false;
      const tone = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(null);
      renderer.clearDepth();
      renderer.render(labels, camera);
      renderer.toneMapping = tone;
      renderer.autoClear = true;
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      for (const s of [scene, labels]) {
        s.traverse((o) => {
          if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
            o.geometry.dispose();
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
              (m as THREE.MeshStandardMaterial).map?.dispose();
              m.dispose();
            }
          }
          if (o instanceof THREE.Light) o.dispose();
        });
      }
      disposeMaterials();
      disposeSurfaces();
      env.dispose();
      composer?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [caseData.id, readOnlyHost, quality]);

  // Leaving full screen: the canvas itself holds the box open, so measure again by hand
  useEffect(() => refitRef.current(), [fill]);

  return (
    <div className={`relative select-none ${fill ? 'h-full' : ''}`}>
      <div ref={containerRef} className={`w-full overflow-hidden bg-[#05070b] ${fill ? 'h-full' : 'rounded-2xl'}`} style={{ minHeight: fill ? 0 : 300 }} />
      {!readOnlyHost && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse at 50% 52%, transparent 48%, rgba(3,5,10,.62) 100%)' }}
        />
      )}
    </div>
  );
}
