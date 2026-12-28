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
export function buildMapWallRects(caseData: DetectiveCaseData): WallRect[] {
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

  return walls;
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
 * Resolve movement from (curX, curY) to (nextX, nextY) with smooth wall sliding.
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
  const cx = Math.max(58, Math.min(maxW - 58, nextX));
  const cy = Math.max(58, Math.min(maxH - 58, nextY));

  const walls = buildMapWallRects(caseData);
  if (walls.length === 0) return { x: cx, y: cy };

  // Full move ok?
  if (!hitsAnyWall(walls, cx, cy, PLAYER_RADIUS)) {
    return { x: cx, y: cy };
  }

  // Slide along X only
  if (!hitsAnyWall(walls, cx, curY, PLAYER_RADIUS)) {
    return { x: cx, y: curY };
  }

  // Slide along Y only
  if (!hitsAnyWall(walls, curX, cy, PLAYER_RADIUS)) {
    return { x: curX, y: cy };
  }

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
