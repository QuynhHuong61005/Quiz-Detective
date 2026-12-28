import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  DETECTIVE_AVATARS,
  type DetectiveCaseData,
  type ExplorationHotspotState,
  type ExplorationPeerPos,
  type MapKeySpotDef,
} from '@shared/types';
import { buildMapWallRects, getRoomAtPosition, MAP_HEIGHT, MAP_WIDTH } from '@shared/mapCollision';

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
  readOnlyHost?: boolean;
  onWebGLUnsupported?: () => void;
}

const SCALE = 1 / 20; // 1800x1200 -> 90x60 3D world units

function makeProceduralTexture(kind: 'wood' | 'tile' | 'rug' | 'tape' | 'wallpaper', baseColor = '#C8B598'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (kind === 'wood') {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, y, 256, 30);
      ctx.strokeStyle = 'rgba(60,35,15,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = (y / 32) % 2 === 0 ? 64 : 160;
      ctx.beginPath();
      ctx.moveTo(offset, y);
      ctx.lineTo(offset, y + 32);
      ctx.stroke();
    }
    // Subtle wood grain
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = 'rgba(55,32,12,0.06)';
      ctx.fillRect((i * 47) % 256, (i * 23) % 256, 28, 2);
    }
  } else if (kind === 'tile') {
    for (let y = 0; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 32) {
        ctx.fillStyle = (x / 32 + y / 32) % 2 === 0 ? baseColor : 'rgba(255,255,255,0.45)';
        ctx.fillRect(x, y, 32, 32);
        ctx.strokeStyle = 'rgba(30,41,59,0.16)';
        ctx.strokeRect(x, y, 32, 32);
      }
    }
  } else if (kind === 'rug') {
    ctx.fillStyle = '#7F1D1D';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, 200, 200);
    ctx.fillStyle = 'rgba(245,158,11,0.22)';
    ctx.beginPath();
    ctx.moveTo(128, 52);
    ctx.lineTo(200, 128);
    ctx.lineTo(128, 204);
    ctx.lineTo(56, 128);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'tape') {
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#111827';
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 22, 0);
      ctx.lineTo(x + 4, 64);
      ctx.lineTo(x - 18, 64);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 24) {
      ctx.fillStyle = 'rgba(0,0,0,0.045)';
      ctx.fillRect(x, 0, 8, 256);
    }
    ctx.fillStyle = '#4A3321';
    ctx.fillRect(0, 224, 256, 32);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeTextSprite(
  text: string,
  opts: { bg?: string; fg?: string; border?: string; fontSize?: number; width?: number; height?: number } = {},
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const cw = opts.width || 256;
  const ch = opts.height || 64;
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    roundRect(ctx, 4, 4, cw - 8, ch - 8, 16);
    ctx.fill();
  }
  if (opts.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 4;
    roundRect(ctx, 4, 4, cw - 8, ch - 8, 16);
    ctx.stroke();
  }

  ctx.fillStyle = opts.fg || '#FFFDF8';
  ctx.font = `800 ${opts.fontSize || 28}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cw / 2, ch / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(cw / 42, ch / 42, 1);
  return sprite;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function buildDetectiveMesh(coatHex: string, hatHex: string, accentHex: string, isPlayer = false): THREE.Group {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(isPlayer ? 1.05 : 0.78, isPlayer ? 1.32 : 0.98, 28),
    new THREE.MeshBasicMaterial({
      color: isPlayer ? '#F59E0B' : accentHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isPlayer ? 0.95 : 0.55,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  g.add(ring);

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.78, 1.65, 16),
    new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.62 }),
  );
  body.position.y = 0.9;
  body.castShadow = true;
  g.add(body);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.43, 0.1, 8, 16),
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.38 }),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.7;
  g.add(collar);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 18, 14),
    new THREE.MeshStandardMaterial({ color: '#F3C9A8', roughness: 0.58 }),
  );
  head.position.y = 2.15;
  head.castShadow = true;
  g.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.065, 8, 8);
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#0F172A' });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.16, 2.18, 0.44);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.16, 2.18, 0.44);
  g.add(eyeL, eyeR);

  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.76, 0.09, 20),
    new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.7 }),
  );
  brim.position.y = 2.52;
  brim.castShadow = true;
  const crown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.48, 0.46, 16),
    new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.7 }),
  );
  crown.position.y = 2.76;
  crown.castShadow = true;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.485, 0.49, 0.1, 16),
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4 }),
  );
  band.position.y = 2.58;
  g.add(brim, crown, band);

  return g;
}

/** Subtle disguised search spot (dusty crate/parcel) — NO floating golden key! */
function buildHiddenSearchMesh(): THREE.Group {
  const g = new THREE.Group();
  const parcel = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.7, 0.95),
    new THREE.MeshStandardMaterial({ color: '#855E42', roughness: 0.88 }),
  );
  parcel.position.y = 0.35;
  parcel.castShadow = true;
  const strap = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.14, 1.0),
    new THREE.MeshStandardMaterial({ color: '#5C4033', roughness: 0.8 }),
  );
  strap.position.y = 0.56;
  const glint = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.MeshBasicMaterial({ color: '#FDE68A', transparent: true, opacity: 0.75 }),
  );
  glint.position.y = 1.05;
  g.add(parcel, strap, glint);
  g.userData.glint = glint;
  return g;
}

export function CrimeScene3D({
  caseData,
  hotspots,
  visibleKeySpots,
  peers,
  playerPosRef,
  myAvatarId,
  myName,
  eligibleToAccuse,
  cameraYaw,
  readOnlyHost = false,
  onWebGLUnsupported,
}: CrimeScene3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dynamicDataRef = useRef({
    hotspots,
    visibleKeySpots,
    peers,
    eligibleToAccuse,
    cameraYaw,
    myAvatarId,
    myName,
  });

  useEffect(() => {
    dynamicDataRef.current = {
      hotspots,
      visibleKeySpots,
      peers,
      eligibleToAccuse,
      cameraYaw,
      myAvatarId,
      myName,
    };
  }, [hotspots, visibleKeySpots, peers, eligibleToAccuse, cameraYaw, myAvatarId, myName]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const mapW = caseData.mapWidth || MAP_WIDTH;
    const mapH = caseData.mapHeight || MAP_HEIGHT;
    const to3DX = (x: number) => (x - mapW / 2) * SCALE;
    const to3DZ = (y: number) => (y - mapH / 2) * SCALE;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      onWebGLUnsupported?.();
      return;
    }

    const width = container.clientWidth || 960;
    const height = Math.round(width * 0.62);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E1525');
    scene.fog = new THREE.Fog('#0E1525', readOnlyHost ? 85 : 32, readOnlyHost ? 175 : 68);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 260);
    camera.position.set(0, 56, 46);
    camera.lookAt(0, 0, 0);

    // Lighting: moody noir on student device (with flashlight), bright diorama on host!
    const hemi = new THREE.HemisphereLight(
      readOnlyHost ? '#FFF8E7' : '#94A3B8',
      '#1E293B',
      readOnlyHost ? 1.2 : 0.42,
    );
    scene.add(hemi);

    const moon = new THREE.DirectionalLight(readOnlyHost ? '#FFEED4' : '#CBD5E1', readOnlyHost ? 1.15 : 0.42);
    moon.position.set(32, 58, 34);
    moon.castShadow = true;
    moon.shadow.mapSize.width = 1024;
    moon.shadow.mapSize.height = 1024;
    moon.shadow.camera.left = -52;
    moon.shadow.camera.right = 52;
    moon.shadow.camera.top = 38;
    moon.shadow.camera.bottom = -38;
    scene.add(moon);

    // Player warm flashlight (illuminates current room & nearby corners)
    const flashlight = new THREE.PointLight('#FFE29A', readOnlyHost ? 0 : 38, 28, 1.4);
    flashlight.position.set(0, 6.5, 0);
    if (!readOnlyHost) scene.add(flashlight);

    // Outer floor slab
    const outerSlab = new THREE.Mesh(
      new THREE.BoxGeometry(mapW * SCALE + 2.5, 1.4, mapH * SCALE + 2.5),
      new THREE.MeshStandardMaterial({ color: '#4B3C2E', roughness: 0.95 }),
    );
    outerSlab.position.y = -0.72;
    outerSlab.receiveShadow = true;
    scene.add(outerSlab);

    const tapeTex = makeProceduralTexture('tape');
    tapeTex.repeat.set(3, 1);

    // Build exact physical walls from shared collision module (guaranteed 1:1 match!)
    const wallRects = buildMapWallRects(caseData);
    const wallTex = makeProceduralTexture('wallpaper', '#DDD3BE');
    wallTex.repeat.set(2, 1);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });
    const wallHeight = 3.2;

    for (const w of wallRects) {
      const wx = to3DX((w.x1 + w.x2) / 2);
      const wz = to3DZ((w.y1 + w.y2) / 2);
      const ww = (w.x2 - w.x1) * SCALE;
      const wd = (w.y2 - w.y1) * SCALE;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(ww, wallHeight, wd), wallMat);
      mesh.position.set(wx, wallHeight / 2, wz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }

    // Room floors, fog-of-war shrouds, labels & rich props
    const roomShrouds = new Map<string, THREE.MeshBasicMaterial>();

    for (let rIdx = 0; rIdx < (caseData.rooms || []).length; rIdx++) {
      const room = caseData.rooms![rIdx];
      const rx = to3DX(room.x + room.w / 2);
      const rz = to3DZ(room.y + room.h / 2);
      const rw = room.w * SCALE;
      const rd = room.h * SCALE;

      const floorTex = makeProceduralTexture(rIdx === 3 || rIdx === 5 ? 'tile' : 'wood', room.floorColor);
      floorTex.repeat.set(2.5, 2.5);
      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(rw, 0.14, rd),
        new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82 }),
      );
      floor.position.set(rx, 0.02, rz);
      floor.receiveShadow = true;
      scene.add(floor);

      // Room darkness shroud for Fog-of-War (student only)
      if (!readOnlyHost) {
        const shroudMat = new THREE.MeshBasicMaterial({
          color: '#0B1120',
          transparent: true,
          opacity: 0.84,
          depthWrite: false,
        });
        const shroud = new THREE.Mesh(new THREE.PlaneGeometry(rw + 0.6, rd + 0.6), shroudMat);
        shroud.rotation.x = -Math.PI / 2;
        shroud.position.set(rx, 4.4, rz);
        scene.add(shroud);
        roomShrouds.set(room.id, shroudMat);
      }

      // Room label plaque
      const roomLabel = makeTextSprite(room.name, {
        bg: room.isCrimeScene ? 'rgba(185,28,28,0.92)' : 'rgba(27,42,74,0.88)',
        fg: '#FFFDF8',
        border: room.isCrimeScene ? '#F59E0B' : '#94A3B8',
        fontSize: 22,
        width: 360,
        height: 52,
      });
      roomLabel.position.set(rx, 4.85, rz - rd / 2 + 1.8);
      scene.add(roomLabel);

      if (room.isCrimeScene) {
        const spot = new THREE.PointLight('#F59E0B', 26, 26, 1.5);
        spot.position.set(rx, 7.2, rz);
        scene.add(spot);
      }

      // Rich 3D furniture & props
      for (const prop of room.props || []) {
        const px = to3DX(prop.x + prop.w / 2);
        const pz = to3DZ(prop.y + prop.h / 2);
        const pw = prop.w * SCALE;
        const pd = prop.h * SCALE;

        if (prop.kind === 'rug') {
          const rug = new THREE.Mesh(
            new THREE.PlaneGeometry(pw, pd),
            new THREE.MeshStandardMaterial({ map: makeProceduralTexture('rug'), roughness: 0.95 }),
          );
          rug.rotation.x = -Math.PI / 2;
          rug.position.set(px, 0.11, pz);
          rug.receiveShadow = true;
          scene.add(rug);
        } else if (prop.kind === 'tape') {
          const postMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.55 });
          const railMat = new THREE.MeshBasicMaterial({ map: tapeTex });
          const corners: Array<[number, number]> = [
            [px - pw / 2, pz - pd / 2],
            [px + pw / 2, pz - pd / 2],
            [px + pw / 2, pz + pd / 2],
            [px - pw / 2, pz + pd / 2],
          ];
          corners.forEach(([cx, cz], i) => {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.55, 10), postMat);
            post.position.set(cx, 0.78, cz);
            scene.add(post);
            const [nx, nz] = corners[(i + 1) % 4];
            const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(nx - cx, nz - cz), 0.2, 0.08), railMat);
            rail.position.set((cx + nx) / 2, 1.25, (cz + nz) / 2);
            rail.rotation.y = -Math.atan2(nz - cz, nx - cx);
            scene.add(rail);
          });
        } else if (prop.kind === 'body_outline') {
          const cMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
          const headRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.5, 22), cMat);
          headRing.rotation.x = -Math.PI / 2;
          headRing.position.set(px, 0.14, pz - 1.0);
          const torso = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 1.4), cMat);
          torso.position.set(px, 0.14, pz - 0.1);
          const arms = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.04, 0.2), cMat);
          arms.position.set(px, 0.14, pz - 0.35);
          const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 1.25), cMat);
          legL.position.set(px - 0.38, 0.14, pz + 1.1);
          legL.rotation.y = 0.28;
          const legR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 1.25), cMat);
          legR.position.set(px + 0.38, 0.14, pz + 1.1);
          legR.rotation.y = -0.28;
          scene.add(headRing, torso, arms, legL, legR);
        } else if (prop.kind === 'desk' || prop.kind === 'table' || prop.kind === 'lab_bench') {
          const top = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 0.26, pd),
            new THREE.MeshStandardMaterial({
              color: prop.kind === 'lab_bench' ? '#CBD5E1' : '#7C4A22',
              roughness: 0.6,
            }),
          );
          top.position.set(px, 1.38, pz);
          top.castShadow = true;
          top.receiveShadow = true;
          scene.add(top);
          const legMat = new THREE.MeshStandardMaterial({ color: '#3F2410' });
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.34, 0.22), legMat);
              leg.position.set(px + sx * (pw / 2 - 0.26), 0.67, pz + sz * (pd / 2 - 0.26));
              scene.add(leg);
            }
          }
          const deco = new THREE.Mesh(
            new THREE.ConeGeometry(0.32, 0.56, 10),
            new THREE.MeshStandardMaterial({
              color: prop.kind === 'lab_bench' ? '#2DD4BF' : '#FBBF24',
              emissive: prop.kind === 'lab_bench' ? '#0F766E' : '#B45309',
              emissiveIntensity: 0.65,
            }),
          );
          deco.position.set(px + pw * 0.25, 1.78, pz);
          scene.add(deco);
        } else if (prop.kind === 'shelf') {
          const shelf = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 3.1, pd),
            new THREE.MeshStandardMaterial({ color: '#4E311B', roughness: 0.8 }),
          );
          shelf.position.set(px, 1.55, pz);
          shelf.castShadow = true;
          scene.add(shelf);
          const bookColors = ['#B91C1C', '#1D4ED8', '#047857', '#D97706'];
          for (let b = 0; b < 3; b++) {
            const stripe = new THREE.Mesh(
              new THREE.BoxGeometry(pw + 0.08, 0.4, pd * 0.84),
              new THREE.MeshStandardMaterial({ color: bookColors[b % bookColors.length] }),
            );
            stripe.position.set(px, 0.72 + b * 0.86, pz);
            scene.add(stripe);
          }
        } else if (prop.kind === 'plant') {
          const pot = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.4, 0.75, 12),
            new THREE.MeshStandardMaterial({ color: '#9A3412', roughness: 0.85 }),
          );
          pot.position.set(px, 0.4, pz);
          const leaves = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.85, 0),
            new THREE.MeshStandardMaterial({ color: '#15803D', roughness: 0.75 }),
          );
          leaves.position.set(px, 1.38, pz);
          leaves.castShadow = true;
          scene.add(pot, leaves);
        } else if (prop.kind === 'lamp') {
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.28, 2.3, 10),
            new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.6 }),
          );
          pole.position.set(px, 1.15, pz);
          const shade = new THREE.Mesh(
            new THREE.ConeGeometry(0.62, 0.6, 12),
            new THREE.MeshStandardMaterial({ color: '#FEF3C7', emissive: '#F59E0B', emissiveIntensity: 0.9 }),
          );
          shade.position.set(px, 2.55, pz);
          scene.add(pole, shade);
        } else if (prop.kind === 'clock') {
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 3.3, pd),
            new THREE.MeshStandardMaterial({ color: '#451A03', roughness: 0.7 }),
          );
          body.position.set(px, 1.65, pz);
          const face = new THREE.Mesh(
            new THREE.CircleGeometry(0.48, 16),
            new THREE.MeshBasicMaterial({ color: '#FFFDF8' }),
          );
          face.position.set(px, 2.45, pz + pd / 2 + 0.04);
          scene.add(body, face);
        } else if (prop.kind === 'painting') {
          const frame = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 1.4, 0.2),
            new THREE.MeshStandardMaterial({ color: '#B45309', metalness: 0.55 }),
          );
          frame.position.set(px, 2.1, pz + 0.22);
          const art = new THREE.Mesh(
            new THREE.PlaneGeometry(pw - 0.35, 1.05),
            new THREE.MeshBasicMaterial({ color: '#1E3A8A' }),
          );
          art.position.set(px, 2.1, pz + 0.35);
          scene.add(frame, art);
        } else if (prop.kind === 'window') {
          const pane = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 1.6, 0.25),
            new THREE.MeshBasicMaterial({ color: '#93C5FD', transparent: true, opacity: 0.8 }),
          );
          pane.position.set(px, 1.85, pz);
          scene.add(pane);
        } else if (prop.kind === 'stage') {
          const stage = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 0.9, pd),
            new THREE.MeshStandardMaterial({ color: '#7F1D1D', roughness: 0.75 }),
          );
          stage.position.set(px, 0.45, pz);
          stage.receiveShadow = true;
          scene.add(stage);
        } else if (prop.kind === 'curtain') {
          const curtain = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 3.6, pd),
            new THREE.MeshStandardMaterial({ color: '#991B1B', roughness: 0.9 }),
          );
          curtain.position.set(px, 1.8, pz);
          curtain.castShadow = true;
          scene.add(curtain);
        } else if (prop.kind === 'sofa' || prop.kind === 'bed' || prop.kind === 'seat') {
          const base = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 1.0, pd),
            new THREE.MeshStandardMaterial({ color: prop.kind === 'bed' ? '#E2E8F0' : '#334155', roughness: 0.8 }),
          );
          base.position.set(px, 0.5, pz);
          base.castShadow = true;
          scene.add(base);
        } else {
          const crate = new THREE.Mesh(
            new THREE.BoxGeometry(pw, 1.45, pd),
            new THREE.MeshStandardMaterial({ color: '#785A3D', roughness: 0.85 }),
          );
          crate.position.set(px, 0.72, pz);
          crate.castShadow = true;
          scene.add(crate);
        }
      }
    }

    // Accusation Desk Beacon
    const deskBeamMat = new THREE.MeshBasicMaterial({ color: '#B91C1C', transparent: true, opacity: 0.28 });
    if (caseData.accusationDesk) {
      const dg = new THREE.Group();
      dg.position.set(to3DX(caseData.accusationDesk.x), 0.1, to3DZ(caseData.accusationDesk.y));
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(1.4, 1.75, 0.5, 24),
        new THREE.MeshStandardMaterial({ color: '#B91C1C', emissive: '#7F1D1D', emissiveIntensity: 0.45 }),
      );
      ped.position.y = 0.25;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, 7.2, 24, 1, true), deskBeamMat);
      beam.position.y = 3.6;
      const badge = makeTextSprite('⚖ BÀN KẾT LUẬN', {
        bg: 'rgba(185,28,28,0.92)',
        fg: '#FFFDF8',
        border: '#F59E0B',
        fontSize: 22,
        width: 280,
        height: 48,
      });
      badge.position.y = 4.6;
      dg.add(ped, beam, badge);
      scene.add(dg);
    }

    // Suspect NPCs (hidden when outside current room on student screens!)
    const npcEntries: Array<{ roomId?: string; mesh: THREE.Group }> = [];
    for (const s of caseData.suspects) {
      if (!s.mapPos) continue;
      const npc = buildDetectiveMesh(s.color || '#1B2A4A', '#1F2937', '#FEF3C7', false);
      npc.position.set(to3DX(s.mapPos.x), 0.08, to3DZ(s.mapPos.y));
      const tag = makeTextSprite(s.name.split(' ').slice(-2).join(' '), {
        bg: 'rgba(27,42,74,0.88)',
        fg: '#FEF3C7',
        fontSize: 22,
        width: 220,
        height: 44,
      });
      tag.position.y = 3.85;
      npc.add(tag);
      scene.add(npc);
      npcEntries.push({ roomId: s.mapPos.roomId, mesh: npc });
    }

    // Player Mesh
    const myAv = DETECTIVE_AVATARS.find((a) => a.id === myAvatarId) || DETECTIVE_AVATARS[0];
    const playerMesh = buildDetectiveMesh(myAv.coatColor, myAv.hatColor, myAv.accentColor, true);
    const playerTag = makeTextSprite(myName || 'Bạn', {
      bg: '#F59E0B',
      fg: '#1B2A4A',
      border: '#1B2A4A',
      fontSize: 24,
      width: 220,
      height: 46,
    });
    playerTag.position.y = 4.1;
    playerMesh.add(playerTag);
    if (!readOnlyHost) {
      playerMesh.position.set(to3DX(playerPosRef.current.x), 0.08, to3DZ(playerPosRef.current.y));
      scene.add(playerMesh);
    }

    const peerMeshes = new Map<string, { group: THREE.Group; tx: number; tz: number; rawX: number; rawY: number }>();
    const hotspotMeshes = new Map<string, { group: THREE.Group; core: THREE.Mesh; statusKey: string; roomId: string }>();
    const searchMeshes = new Map<string, { group: THREE.Group; roomId: string; x: number; y: number }>();

    const camLookTarget = new THREE.Vector3(0, 0, 0);
    const prevPlayerPos = { x: playerPosRef.current.x, y: playerPosRef.current.y };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = Math.round(w * 0.62);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      const t = clock.getElapsedTime();
      const now = Date.now();
      const d = dynamicDataRef.current;

      const curRoomId = readOnlyHost
        ? null
        : getRoomAtPosition(caseData, playerPosRef.current.x, playerPosRef.current.y);

      // Update Fog-of-War shrouds smoothly!
      if (!readOnlyHost) {
        for (const [rId, mat] of roomShrouds.entries()) {
          const targetOpacity = rId === curRoomId ? 0 : 0.84;
          mat.opacity += (targetOpacity - mat.opacity) * 0.14;
        }
        for (const entry of npcEntries) {
          entry.mesh.visible = !entry.roomId || entry.roomId === curRoomId;
        }
      }

      deskBeamMat.opacity = d.eligibleToAccuse ? 0.36 + 0.15 * Math.sin(t * 5) : 0.12;

      // Update player & flashlight
      if (!readOnlyHost) {
        const px = playerPosRef.current.x;
        const py = playerPosRef.current.y;
        const dx = px - prevPlayerPos.x;
        const dy = py - prevPlayerPos.y;
        const moving = Math.hypot(dx, dy) > 0.2;
        playerMesh.position.x = to3DX(px);
        playerMesh.position.z = to3DZ(py);
        playerMesh.position.y = moving ? 0.08 + Math.abs(Math.sin(t * 14)) * 0.25 : 0.08;
        if (moving) playerMesh.rotation.y = Math.atan2(dx, dy);
        flashlight.position.set(playerMesh.position.x, 6.8, playerMesh.position.z);
        prevPlayerPos.x = px;
        prevPlayerPos.y = py;
      }

      // Sync peers (hide peers in other dark rooms on student screen!)
      const activePeerIds = new Set(d.peers.map((p) => p.id));
      for (const [id, item] of peerMeshes.entries()) {
        if (!activePeerIds.has(id)) {
          scene.remove(item.group);
          peerMeshes.delete(id);
        }
      }
      for (const p of d.peers) {
        let item = peerMeshes.get(p.id);
        if (!item) {
          const av = DETECTIVE_AVATARS.find((a) => a.id === p.avatarId) || DETECTIVE_AVATARS[1];
          const grp = buildDetectiveMesh(av.coatColor, av.hatColor, av.accentColor, false);
          const tag = makeTextSprite(p.displayName.slice(0, 12), {
            bg: 'rgba(15,23,42,0.85)',
            fg: '#FFFDF8',
            fontSize: 21,
            width: 220,
            height: 42,
          });
          tag.position.y = 3.8;
          grp.add(tag);
          grp.position.set(to3DX(p.x), 0.08, to3DZ(p.y));
          scene.add(grp);
          item = { group: grp, tx: to3DX(p.x), tz: to3DZ(p.y), rawX: p.x, rawY: p.y };
          peerMeshes.set(p.id, item);
        }
        item.tx = to3DX(p.x);
        item.tz = to3DZ(p.y);
        item.rawX = p.x;
        item.rawY = p.y;
        const mx = item.tx - item.group.position.x;
        const mz = item.tz - item.group.position.z;
        if (Math.hypot(mx, mz) > 0.04) item.group.rotation.y = Math.atan2(mx, mz);
        item.group.position.x += mx * 0.22;
        item.group.position.z += mz * 0.22;
        if (!readOnlyHost) {
          item.group.visible = getRoomAtPosition(caseData, p.x, p.y) === curRoomId;
        }
      }

      // Sync evidence hotspots (only visible inside current room on student screens!)
      const activeHsIds = new Set(d.hotspots.map((h) => h.hotspotId));
      for (const [id, item] of hotspotMeshes.entries()) {
        if (!activeHsIds.has(id)) {
          scene.remove(item.group);
          hotspotMeshes.delete(id);
        }
      }
      for (const hs of d.hotspots) {
        const sec = hs.lockedUntilMs ? Math.max(0, Math.ceil((hs.lockedUntilMs - now) / 1000)) : 0;
        const isLocked = hs.status === 'LOCKED' && sec > 0;
        const statusKey = hs.status === 'SOLVED' ? 'SOLVED' : isLocked ? `LOCKED_${sec}` : 'AVAIL';

        let item = hotspotMeshes.get(hs.hotspotId);
        if (!item || item.statusKey !== statusKey) {
          if (item) scene.remove(item.group);
          const grp = new THREE.Group();
          grp.position.set(to3DX(hs.x), 0.1, to3DZ(hs.y));
          const core = new THREE.Mesh(
            hs.status === 'SOLVED'
              ? new THREE.CylinderGeometry(0.62, 0.62, 0.22, 18)
              : isLocked
                ? new THREE.BoxGeometry(1.0, 1.1, 1.0)
                : new THREE.OctahedronGeometry(0.7, 0),
            new THREE.MeshStandardMaterial({
              color: hs.status === 'SOLVED' ? '#94A3B8' : isLocked ? '#DC2626' : '#14B8A6',
              emissive: hs.status === 'SOLVED' ? '#334155' : isLocked ? '#991B1B' : '#0F766E',
              emissiveIntensity: hs.status === 'SOLVED' ? 0.1 : 0.65,
              roughness: 0.25,
              metalness: 0.35,
            }),
          );
          core.position.y = hs.status === 'SOLVED' ? 0.2 : 1.25;
          core.castShadow = true;
          grp.add(core);
          const badge = makeTextSprite(
            hs.status === 'SOLVED' ? '✓' : isLocked ? `🔒 ${sec}s` : `${hs.questionNumber}`,
            {
              bg: hs.status === 'SOLVED' ? '#64748B' : isLocked ? '#B91C1C' : '#0F766E',
              fg: '#FFFFFF',
              fontSize: isLocked ? 22 : 28,
              width: isLocked ? 140 : 72,
              height: 48,
            },
          );
          badge.position.y = hs.status === 'SOLVED' ? 1.05 : 2.5;
          grp.add(badge);
          scene.add(grp);
          item = { group: grp, core, statusKey, roomId: hs.roomId };
          hotspotMeshes.set(hs.hotspotId, item);
        }
        item.group.visible = readOnlyHost || item.roomId === curRoomId;
        if (hs.status !== 'SOLVED') {
          item.core.rotation.y = t * 1.8 + hs.questionNumber;
          item.core.position.y = 1.2 + Math.sin(t * 3 + hs.questionNumber) * 0.2;
        }
      }

      // Sync disguised searchable hiding spots (NO floating golden keys on student screen!)
      const activeSearchIds = new Set(d.visibleKeySpots.map((k) => k.id));
      for (const [id, item] of searchMeshes.entries()) {
        if (!activeSearchIds.has(id)) {
          scene.remove(item.group);
          searchMeshes.delete(id);
        }
      }
      for (const ks of d.visibleKeySpots) {
        let item = searchMeshes.get(ks.id);
        if (!item) {
          const grp = buildHiddenSearchMesh();
          grp.position.set(to3DX(ks.x), 0.08, to3DZ(ks.y));
          scene.add(grp);
          item = { group: grp, roomId: ks.roomId, x: ks.x, y: ks.y };
          searchMeshes.set(ks.id, item);
        }
        item.group.visible = readOnlyHost || item.roomId === curRoomId;
        const glint = item.group.userData.glint as THREE.Mesh;
        if (glint) {
          const dist = Math.hypot(ks.x - playerPosRef.current.x, ks.y - playerPosRef.current.y);
          // Only show subtle sparkle when player walks close inside the same room!
          glint.visible = readOnlyHost || (item.roomId === curRoomId && dist < 175);
          glint.rotation.y = t * 3;
          glint.position.y = 1.0 + Math.sin(t * 4 + ks.x) * 0.14;
        }
      }

      // Camera: tight rotatable close-follow on student screen vs full diorama on Host
      const desiredPos = new THREE.Vector3();
      const desiredLook = new THREE.Vector3();
      if (readOnlyHost) {
        desiredPos.set(0, 62, 52);
        desiredLook.set(0, 0, 1);
      } else {
        const px = playerMesh.position.x;
        const pz = playerMesh.position.z;
        const dist = 17.5;
        desiredPos.set(
          px + Math.sin(d.cameraYaw) * dist,
          15.5,
          pz + Math.cos(d.cameraYaw) * dist,
        );
        desiredLook.set(px, 1.1, pz);
      }
      camera.position.lerp(desiredPos, 0.1);
      camLookTarget.lerp(desiredLook, 0.12);
      camera.lookAt(camLookTarget);

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, [caseData.id, readOnlyHost]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-2xl bg-[#0E1525] select-none"
      style={{ minHeight: 360 }}
    />
  );
}
