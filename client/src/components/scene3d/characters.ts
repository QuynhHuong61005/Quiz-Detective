import * as THREE from 'three';
import { clothColor, plain, surfaceMaterial } from './textures';

export interface CharacterRig {
  group: THREE.Group;
  /** speed 0..1, advances the walk cycle or idle breathing */
  update: (dt: number, speed: number) => void;
}

export interface CharacterLook {
  coat: string;
  hat?: string;
  accent: string;
  hair?: string;
  skin?: string;
  feminine?: boolean;
}

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

const lathe = (pts: Array<[number, number]>, seg = 24) =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** Roughly 2.95 units tall, matching doors and furniture */
export function buildCharacter(look: CharacterLook): CharacterRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const coat = surfaceMaterial('fabric', clothColor(look.coat), { side: THREE.DoubleSide });
  const trouser = surfaceMaterial('fabric', look.feminine ? '#2b2730' : '#25272e');
  const shoe = plain('#17110d', 0.3);
  const skin = plain(look.skin || '#d9a37e', 0.55);
  const shirt = plain('#ece6da', 0.8);
  const accent = plain(clothColor(look.accent), 0.6);
  const hair = plain(look.hair || '#231812', 0.65);

  // Legs pivot at the hip
  const legs = [-1, 1].map((side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.17, 1.35, 0);
    hip.add(mesh(new THREE.CapsuleGeometry(0.145, 0.42, 4, 12), trouser, 0, -0.32, 0));
    const knee = new THREE.Group();
    knee.position.y = -0.64;
    knee.add(mesh(new THREE.CapsuleGeometry(0.115, 0.44, 4, 12), trouser, 0, -0.28, 0));
    const foot = mesh(new THREE.SphereGeometry(0.15, 14, 10), shoe, 0, -0.63, 0.09);
    foot.scale.set(0.85, 0.55, 1.65);
    knee.add(foot);
    hip.add(knee);
    body.add(hip);
    return { hip, knee };
  });

  const torso = new THREE.Group();
  torso.position.y = 1.3;
  body.add(torso);

  // Coat: flared skirt, waist, chest and shoulders in one profile, flattened front to back
  const skirt = mesh(lathe([[0.45, -0.62], [0.43, -0.4], [0.34, 0.02], [0.3, 0.16]]), coat);
  skirt.scale.z = 0.74;
  torso.add(skirt);
  const chestW = look.feminine ? 0.35 : 0.4;
  const chest = mesh(
    lathe([[0.3, 0.12], [0.32, 0.28], [chestW, 0.58], [chestW - 0.02, 0.76], [chestW - 0.14, 0.88], [0.12, 0.95], [0, 0.96]]),
    coat,
  );
  chest.scale.z = 0.7;
  torso.add(chest);
  const belt = mesh(new THREE.TorusGeometry(0.31, 0.045, 8, 28), plain('#2a1a10', 0.4), 0, 0.14, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.76, 1.3);
  torso.add(belt, mesh(new THREE.BoxGeometry(0.12, 0.1, 0.04), plain('#c9a24a', 0.25, 0.9), 0, 0.14, 0.245));
  // Shirt front, tie, lapels, buttons
  const vee = mesh(new THREE.ConeGeometry(0.13, 0.34, 3), shirt, 0, 0.73, 0.235);
  vee.rotation.set(Math.PI + 0.24, Math.PI, 0);
  vee.scale.z = 0.3;
  const tie = mesh(new THREE.BoxGeometry(0.06, 0.28, 0.03), accent, 0, 0.75, 0.275);
  tie.rotation.x = -0.24;
  torso.add(vee, tie);
  for (const s of [-1, 1]) {
    const lapel = mesh(new THREE.BoxGeometry(0.11, 0.4, 0.035), coat, s * 0.125, 0.69, 0.25);
    lapel.rotation.set(-0.2, s * 0.3, s * -0.3);
    torso.add(lapel);
    for (const y of [0.02, 0.28, 0.42]) torso.add(mesh(new THREE.SphereGeometry(0.022, 8, 6), shoe, s * 0.075, y, 0.24 + (y > 0.2 ? 0.012 : 0.01)));
  }
  const collar = mesh(new THREE.CylinderGeometry(0.21, 0.17, 0.2, 20, 1, true, 0.55, Math.PI * 2 - 1.1), coat, 0, 0.97, -0.01);
  torso.add(collar);

  // Arms pivot at the shoulder
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (chestW - 0.01), 0.76, 0);
    shoulder.rotation.z = side * 0.09;
    shoulder.add(mesh(new THREE.SphereGeometry(0.116, 14, 12), coat));
    shoulder.add(mesh(new THREE.CapsuleGeometry(0.105, 0.3, 4, 12), coat, 0, -0.22, 0));
    const elbow = new THREE.Group();
    elbow.position.y = -0.42;
    elbow.add(mesh(new THREE.CapsuleGeometry(0.092, 0.28, 4, 12), coat, 0, -0.18, 0));
    const hand = mesh(new THREE.SphereGeometry(0.08, 12, 10), skin, 0, -0.42, 0.01);
    hand.scale.set(0.75, 1.2, 1);
    elbow.add(hand);
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow };
  });

  // Head
  const head = new THREE.Group();
  head.position.y = 1.24;
  torso.add(head);
  torso.add(mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.22, 14), skin, 0, 1.0, 0));
  const skull = mesh(new THREE.SphereGeometry(0.225, 26, 20), skin);
  skull.scale.set(0.88, 1.12, 0.98);
  const jaw = mesh(new THREE.SphereGeometry(0.16, 20, 14), skin, 0, -0.12, 0.045);
  jaw.scale.set(0.9, 0.85, 0.95);
  const nose = mesh(new THREE.ConeGeometry(0.032, 0.095, 8), skin, 0, -0.015, 0.225);
  nose.rotation.x = -0.35;
  const mouth = mesh(new THREE.BoxGeometry(0.085, 0.014, 0.02), plain(look.feminine ? '#9c3b3f' : '#8c5546', 0.5), 0, -0.13, 0.187);
  head.add(skull, jaw, nose, mouth);
  const white = plain('#f4f1ea', 0.25);
  const iris = plain('#2a1c12', 0.15);
  for (const s of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.034, 12, 10), white, s * 0.078, 0.035, 0.187);
    eye.scale.z = 0.6;
    head.add(eye, mesh(new THREE.SphereGeometry(0.018, 10, 8), iris, s * 0.078, 0.035, 0.205));
    const brow = mesh(new THREE.BoxGeometry(0.08, 0.016, 0.02), hair, s * 0.078, 0.092, 0.202);
    brow.rotation.z = s * -0.12;
    const ear = mesh(new THREE.SphereGeometry(0.045, 10, 8), skin, s * 0.198, 0.0, 0);
    ear.scale.set(0.5, 1, 0.8);
    head.add(brow, ear);
  }
  // Hair cap, tilted back to clear the face
  const cap = mesh(new THREE.SphereGeometry(0.238, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 0.03, -0.018);
  cap.scale.set(0.93, 1.1, 1.0);
  cap.rotation.x = -0.32;
  head.add(cap);
  if (look.feminine) {
    const back = mesh(new THREE.CapsuleGeometry(0.17, 0.26, 6, 16), hair, 0, -0.15, -0.115);
    back.scale.set(1.12, 1, 0.62);
    head.add(back);
  }
  if (look.hat) {
    const felt = surfaceMaterial('fabric', clothColor(look.hat), { side: THREE.DoubleSide });
    const brim = mesh(lathe([[0.2, 0.02], [0.3, 0], [0.4, -0.015], [0.425, 0.02], [0.41, 0.03], [0.2, 0.05]], 32), felt);
    const crown = mesh(lathe([[0.235, 0], [0.228, 0.14], [0.205, 0.25], [0.12, 0.275], [0, 0.23]], 28), felt);
    const band = mesh(new THREE.CylinderGeometry(0.237, 0.241, 0.055, 28, 1, true), accent, 0, 0.045, 0);
    const hat = new THREE.Group();
    hat.add(brim, crown, band);
    hat.position.set(0, 0.14, -0.01);
    hat.rotation.x = -0.05;
    hat.scale.set(0.98, 1, 1.08);
    head.add(hat);
  }

  let phase = Math.random() * 6;
  let blend = 0;
  const update = (dt: number, speed: number) => {
    blend += (speed - blend) * Math.min(1, dt * 10);
    phase += dt * (1.6 + blend * 9.5);
    const s = Math.sin(phase);
    const breathe = Math.sin(phase * 0.9) * 0.012 * (1 - blend);
    legs.forEach((l, i) => {
      const p = i ? s : -s;
      l.hip.rotation.x = p * 0.62 * blend;
      l.knee.rotation.x = Math.max(0, i ? Math.cos(phase) : -Math.cos(phase)) * 0.85 * blend;
    });
    arms.forEach((a, i) => {
      const p = i ? -s : s;
      a.shoulder.rotation.x = p * 0.5 * blend;
      a.elbow.rotation.x = -0.16 - 0.4 * blend;
    });
    torso.position.y = 1.3 + breathe;
    torso.rotation.x = 0.07 * blend;
    torso.rotation.y = s * 0.07 * blend;
    head.rotation.y = Math.sin(phase * 0.31) * 0.22 * (1 - blend) - s * 0.05 * blend;
    body.position.y = Math.abs(Math.cos(phase)) * 0.05 * blend;
  };
  update(0, 0);
  return { group, update };
}
