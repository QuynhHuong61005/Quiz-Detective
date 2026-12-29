import type { DetectiveCaseData, MapRoomDef } from './types';

/**
 * Single source of truth for the 6-room crime scene layout (1800 x 1200)
 * shared by both collision physics and the 3D wall/doorway builder so players
 * never get stuck on invisible mismatches.
 */
export const MAP_WIDTH = 1800;
export const MAP_HEIGHT = 1200;

export const ROOM_SPECS = [
  { id: 'r1', x: 40, y: 40, w: 540, h: 520 },
  { id: 'r2', x: 630, y: 40, w: 540, h: 520 },
  { id: 'r3', x: 1220, y: 40, w: 540, h: 520 },
  { id: 'r4', x: 40, y: 630, w: 540, h: 520 },
  { id: 'r5', x: 630, y: 630, w: 540, h: 520 },
  { id: 'r6', x: 1220, y: 630, w: 540, h: 520 },
] as const;

export const DOOR_HALF = 58; // 116px wide archway opening — generous for D-pad control
export const WALL_THICK = 14;
export const PLAYER_RADIUS = 20;

export interface WallRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Compute exact blocking wall segments around the 6 rooms, leaving clean
 * open archways between adjacent rooms (horizontal + vertical).
 */
function computeWallRects(caseData: DetectiveCaseData): WallRect[] {
  const rooms: MapRoomDef[] = caseData.rooms || [];
  if (rooms.length === 0) return [];
  const halfT = WALL_THICK / 2;
  const walls: WallRect[] = [];

  for (const r of rooms) {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const isTopRow = r.y < (caseData.mapHeight || MAP_HEIGHT) / 2 - 100;
    const isLeftCol = r.x < 200;
    const isRightCol = r.x + r.w > (caseData.mapWidth || MAP_WIDTH) - 200;

    // Top edge
    if (isTopRow) {
      walls.push({ x1: r.x - halfT, y1: r.y - halfT, x2: r.x + r.w + halfT, y2: r.y + halfT });
    } else {
      // Door connects to top row
      walls.push({ x1: r.x - halfT, y1: r.y - halfT, x2: cx - DOOR_HALF, y2: r.y + halfT });
      walls.push({ x1: cx + DOOR_HALF, y1: r.y - halfT, x2: r.x + r.w + halfT, y2: r.y + halfT });
    }

    // Bottom edge
    if (isTopRow) {
      // Door connects to bottom row
      walls.push({ x1: r.x - halfT, y1: r.y + r.h - halfT, x2: cx - DOOR_HALF, y2: r.y + r.h + halfT });
      walls.push({ x1: cx + DOOR_HALF, y1: r.y + r.h - halfT, x2: r.x + r.w + halfT, y2: r.y + r.h + halfT });
    } else {
      walls.push({ x1: r.x - halfT, y1: r.y + r.h - halfT, x2: r.x + r.w + halfT, y2: r.y + r.h + halfT });
    }

    // Left edge
    if (isLeftCol) {
      walls.push({ x1: r.x - halfT, y1: r.y - halfT, x2: r.x + halfT, y2: r.y + r.h + halfT });
    } else {
      walls.push({ x1: r.x - halfT, y1: r.y - halfT, x2: r.x + halfT, y2: cy - DOOR_HALF });
      walls.push({ x1: r.x - halfT, y1: cy + DOOR_HALF, x2: r.x + halfT, y2: r.y + r.h + halfT });
    }

    // Right edge
    if (isRightCol) {
      walls.push({ x1: r.x + r.w - halfT, y1: r.y - halfT, x2: r.x + r.w + halfT, y2: r.y + r.h + halfT });
    } else {
      walls.push({ x1: r.x + r.w - halfT, y1: r.y - halfT, x2: r.x + r.w + halfT, y2: cy - DOOR_HALF });
      walls.push({ x1: r.x + r.w - halfT, y1: cy + DOOR_HALF, x2: r.x + r.w + halfT, y2: r.y + r.h + halfT });
    }
  }

  return fillWallGaps(walls, rooms);
}

/**
 * Neighbouring rooms are drawn with a gap between them. Without filling it, a player
 * standing in a doorway could slip sideways into the void between two walls.
 * Every inner wall is stretched to the middle of its gap so both halves meet.
 */
function fillWallGaps(walls: WallRect[], rooms: MapRoomDef[]): WallRect[] {
  const mids = (starts: number[], ends: number[]) =>
    Array.from(new Set(ends)).flatMap((e) => {
      const next = Array.from(new Set(starts)).filter((v) => v > e && v - e < 120).sort((a, b) => a - b)[0];
      return next === undefined ? [] : [{ from: e, to: next, mid: (e + next) / 2 }];
    });
  const gapX = mids(rooms.map((r) => r.x), rooms.map((r) => r.x + r.w));
  const gapY = mids(rooms.map((r) => r.y), rooms.map((r) => r.y + r.h));
  const near = (a: number, b: number) => Math.abs(a - b) <= WALL_THICK;

  return walls.map((w) => {
    const out = { ...w };
    for (const g of gapX) {
      if (near(out.x2, g.from)) out.x2 = g.mid;
      if (near(out.x1, g.to)) out.x1 = g.mid;
    }
    for (const g of gapY) {
      if (near(out.y2, g.from)) out.y2 = g.mid;
      if (near(out.y1, g.to)) out.y1 = g.mid;
    }
    return out;
  });
}

const wallCache = new WeakMap<object, WallRect[]>();
const propCache = new WeakMap<object, WallRect[]>();

export function buildMapWallRects(caseData: DetectiveCaseData): WallRect[] {
  const key = caseData.rooms || caseData;
  let rects = wallCache.get(key);
  if (!rects) {
    rects = computeWallRects(caseData);
    wallCache.set(key, rects);
  }
  return rects;
}

/** Furniture you have to walk around. Rugs, tape, outlines, stages and wall decor stay walkable. */
export const SOLID_PROP_KINDS: ReadonlySet<string> = new Set([
  'desk', 'table', 'lab_bench', 'shelf', 'crate', 'sofa', 'bed', 'seat', 'clock', 'plant', 'lamp', 'curtain',
]);

/** Feet may overlap furniture edges slightly, so tight corners never feel sticky. */
const PROP_RADIUS = 13;

export function buildMapPropRects(caseData: DetectiveCaseData): WallRect[] {
  const key = caseData.rooms || caseData;
  let rects = propCache.get(key);
  if (!rects) {
    rects = (caseData.rooms || []).flatMap((r) =>
      (r.props || [])
        .filter((p) => SOLID_PROP_KINDS.has(p.kind))
        .map((p) => ({ x1: p.x, y1: p.y, x2: p.x + p.w, y2: p.y + p.h })),
    );
    propCache.set(key, rects);
  }
  return rects;
}

function hitsAnyWall(walls: WallRect[], x: number, y: number, radius: number): boolean {
  for (const w of walls) {
    if (
      x + radius > w.x1 &&
      x - radius < w.x2 &&
      y + radius > w.y1 &&
      y - radius < w.y2
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Resolve movement from (curX, curY) to (nextX, nextY) with smooth sliding along
 * walls and furniture. Shared by client and server so both always agree.
 */
export function resolveMapMovement(
  caseData: DetectiveCaseData,
  curX: number,
  curY: number,
  nextX: number,
  nextY: number,
): { x: number; y: number } {
  const maxW = caseData.mapWidth || MAP_WIDTH;
  const maxH = caseData.mapHeight || MAP_HEIGHT;
  if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) return { x: curX, y: curY };
  const cx = Math.max(58, Math.min(maxW - 58, nextX));
  const cy = Math.max(58, Math.min(maxH - 58, nextY));

  const walls = buildMapWallRects(caseData);
  const props = buildMapPropRects(caseData);
  if (walls.length === 0) return { x: cx, y: cy };

  // Someone already inside furniture (older session) may walk out of it
  const insideProp = hitsAnyWall(props, curX, curY, PROP_RADIUS);
  const free = (x: number, y: number) =>
    !hitsAnyWall(walls, x, y, PLAYER_RADIUS) && (insideProp || !hitsAnyWall(props, x, y, PROP_RADIUS));

  if (free(cx, cy)) return { x: cx, y: cy };
  if (free(cx, curY)) return { x: cx, y: curY };
  if (free(curX, cy)) return { x: curX, y: cy };
  return { x: curX, y: curY };
}

/**
 * Return the roomId that contains (x, y), or the nearest roomId if standing inside a doorway.
 */
export function getRoomAtPosition(caseData: DetectiveCaseData, x: number, y: number): string | null {
  const rooms = caseData.rooms || [];
  if (rooms.length === 0) return null;
  for (const r of rooms) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      return r.id;
    }
  }
  // If inside doorway gap between two rooms, pick the nearest room center
  let nearest = rooms[0].id;
  let minD = Infinity;
  for (const r of rooms) {
    const d = Math.hypot(r.x + r.w / 2 - x, r.y + r.h / 2 - y);
    if (d < minD) {
      minD = d;
      nearest = r.id;
    }
  }
  return nearest;
}
