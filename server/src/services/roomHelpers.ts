import {
  buildAccusationEvidenceOptions,
  generateCaseClues,
  getSuspectStatementsForMatch,
} from '../../../shared/detectiveEngine';
import {
  buildMapPropRects,
  buildMapWallRects,
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYER_RADIUS,
  type WallRect,
} from '../../../shared/mapCollision';
import type {
  AccusationEvidenceOption,
  ClueItem,
  DetectiveCaseData,
  MapHotspotDef,
  QuestionData,
} from '../../../shared/types';

export interface CulpritScenario {
  culpritId: string;
  suspectStatements: Record<string, string>;
  evidenceOptions: AccusationEvidenceOption[];
  cluesPool: ClueItem[];
}

const HOTSPOT_ICONS: MapHotspotDef['icon'][] = [
  'evidence',
  'camera',
  'forensic',
  'document',
  'witness',
  'object',
];

function fnv1aHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function hitsRect(rects: WallRect[], x: number, y: number, pad: number): boolean {
  for (const r of rects) {
    if (x + pad > r.x1 && x - pad < r.x2 && y + pad > r.y1 && y - pad < r.y2) {
      return true;
    }
  }
  return false;
}

/**
 * Place all questions on the 2D/3D crime scene map without overlapping hotspots.
 * - First N questions reuse the case's hand-placed base hotspots.
 * - Additional questions (e.g. up to 40+) are distributed evenly across all rooms
 *   using a greedy max-min distance selection on valid walkable floor coordinates
 *   that avoid walls, furniture, the accusation desk, spawn point, and existing spots.
 */
export function buildNonOverlappingHotspots(
  caseData: DetectiveCaseData,
  questions: QuestionData[],
): Array<{ hotspot: MapHotspotDef; questionId: string; questionNumber: number }> {
  const baseHotspots = caseData.hotspots || [];
  if (baseHotspots.length === 0 || questions.length === 0) return [];

  const assignments: Array<{ hotspot: MapHotspotDef; questionId: string; questionNumber: number }> = [];
  const placed: Array<{ x: number; y: number; roomId: string }> = [];

  const firstCount = Math.min(questions.length, baseHotspots.length);
  for (let i = 0; i < firstCount; i++) {
    const base = baseHotspots[i];
    assignments.push({
      hotspot: base,
      questionId: questions[i].id,
      questionNumber: i + 1,
    });
    placed.push({ x: base.x, y: base.y, roomId: base.roomId });
  }

  if (questions.length <= baseHotspots.length) {
    return assignments;
  }

  const rooms = caseData.rooms || [];
  const mapW = caseData.mapWidth || MAP_WIDTH;
  const mapH = caseData.mapHeight || MAP_HEIGHT;
  const walls = buildMapWallRects(caseData);
  const props = buildMapPropRects(caseData);

  const avoidPoints: Array<{ x: number; y: number; minDist: number }> = [];
  if (caseData.accusationDesk) {
    avoidPoints.push({ x: caseData.accusationDesk.x, y: caseData.accusationDesk.y, minDist: 75 });
  }
  if (caseData.spawnPoint) {
    avoidPoints.push({ x: caseData.spawnPoint.x, y: caseData.spawnPoint.y, minDist: 65 });
  }
  for (const s of caseData.suspects || []) {
    if (s.mapPos) avoidPoints.push({ x: s.mapPos.x, y: s.mapPos.y, minDist: 45 });
  }

  // Precompute walkable grid candidates per room
  const roomCandidates = new Map<string, Array<{ x: number; y: number }>>();
  for (const r of rooms) {
    const margin = 44;
    const step = 28;
    const pts: Array<{ x: number; y: number }> = [];
    for (let y = r.y + margin; y <= r.y + r.h - margin; y += step) {
      for (let x = r.x + margin; x <= r.x + r.w - margin; x += step) {
        if (x < 58 || x > mapW - 58 || y < 58 || y > mapH - 58) continue;
        if (hitsRect(walls, x, y, PLAYER_RADIUS + 8)) continue;
        if (hitsRect(props, x, y, 16)) continue;
        if (avoidPoints.some((ap) => Math.hypot(ap.x - x, ap.y - y) < ap.minDist)) continue;
        pts.push({ x: Math.round(x), y: Math.round(y) });
      }
    }
    // Fallback if a tiny room had strict prop overlap
    if (pts.length === 0) {
      for (let y = r.y + 36; y <= r.y + r.h - 36; y += 32) {
        for (let x = r.x + 36; x <= r.x + r.w - 36; x += 32) {
          if (!hitsRect(walls, x, y, PLAYER_RADIUS + 4)) {
            pts.push({ x: Math.round(x), y: Math.round(y) });
          }
        }
      }
    }
    roomCandidates.set(r.id, pts);
  }

  const roomCounts = new Map<string, number>();
  for (const r of rooms) roomCounts.set(r.id, 0);
  for (const p of placed) {
    roomCounts.set(p.roomId, (roomCounts.get(p.roomId) || 0) + 1);
  }

  for (let i = baseHotspots.length; i < questions.length; i++) {
    const q = questions[i];
    const base = baseHotspots[i % baseHotspots.length];
    const lap = Math.floor(i / baseHotspots.length);

    if (rooms.length === 0) {
      // Fallback when case has no rooms defined
      const angle = (i * 2.399963) % (Math.PI * 2);
      const radius = 56 + lap * 28;
      const fx = Math.round(Math.max(60, Math.min(mapW - 60, base.x + Math.cos(angle) * radius)));
      const fy = Math.round(Math.max(60, Math.min(mapH - 60, base.y + Math.sin(angle) * radius)));
      const hotspot: MapHotspotDef = {
        id: `${base.id}_w${lap}_${i}`,
        label: `${base.label} #${i + 1}`,
        roomId: base.roomId,
        x: fx,
        y: fy,
        icon: HOTSPOT_ICONS[i % HOTSPOT_ICONS.length],
      };
      assignments.push({ hotspot, questionId: q.id, questionNumber: i + 1 });
      placed.push({ x: fx, y: fy, roomId: base.roomId });
      continue;
    }

    // Pick the room with the fewest hotspots so all 6 rooms stay balanced
    const sortedRooms = [...rooms].sort((a, b) => {
      const ca = roomCounts.get(a.id) || 0;
      const cb = roomCounts.get(b.id) || 0;
      return ca - cb;
    });

    let bestRoom = sortedRooms[0];
    let bestPoint: { x: number; y: number } | null = null;
    let bestMinDist = -1;

    // Try least-populated room first; if cramped (< 52px), check next room too
    for (const candidateRoom of sortedRooms.slice(0, 2)) {
      const candidates = roomCandidates.get(candidateRoom.id) || [];
      for (const pt of candidates) {
        let minD = Infinity;
        for (const p of placed) {
          const d = Math.hypot(p.x - pt.x, p.y - pt.y);
          if (d < minD) minD = d;
        }
        if (minD > bestMinDist) {
          bestMinDist = minD;
          bestPoint = pt;
          bestRoom = candidateRoom;
        }
      }
      if (bestMinDist >= 56) break;
    }

    const finalPt = bestPoint ?? {
      x: Math.round(bestRoom.x + bestRoom.w / 2),
      y: Math.round(bestRoom.y + bestRoom.h / 2),
    };

    const hotspot: MapHotspotDef = {
      id: `hs_gen_${bestRoom.id}_${i + 1}`,
      label: `${bestRoom.name} • Chứng cứ #${i + 1}`,
      roomId: bestRoom.id,
      x: finalPt.x,
      y: finalPt.y,
      icon: HOTSPOT_ICONS[i % HOTSPOT_ICONS.length],
    };

    assignments.push({ hotspot, questionId: q.id, questionNumber: i + 1 });
    placed.push({ x: finalPt.x, y: finalPt.y, roomId: bestRoom.id });
    roomCounts.set(bestRoom.id, (roomCounts.get(bestRoom.id) || 0) + 1);
  }

  return assignments;
}

/**
 * Deterministic Fisher-Yates permutation of [0..count-1] seeded by roomCode + seedKey.
 * Used so every player (or team) sees a different question at each map hotspot.
 */
export function buildDeterministicPermutation(
  roomCode: string,
  seedKey: string,
  count: number,
): number[] {
  const perm = Array.from({ length: count }, (_, i) => i);
  if (count <= 1) return perm;
  let state = fnv1aHash(`${roomCode}::qmap::${seedKey}`);
  for (let i = count - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  return perm;
}

/**
 * Deterministically pick a culpritId for a given player (INDIVIDUAL) or team (TEAM).
 */
export function pickDeterministicCulpritId(
  caseData: DetectiveCaseData,
  roomCode: string,
  seedKey: string,
): string {
  const suspects = caseData.suspects || [];
  if (suspects.length === 0) return '';
  const h = fnv1aHash(`${roomCode}::culprit::${seedKey}`);
  return suspects[h % suspects.length].id;
}

/**
 * Precompute culprit scenarios once per suspect in a room (typically 4–6 suspects),
 * so 50 players with individualized culprits share immutable scenario data with ~0 RAM overhead.
 */
export function buildCaseScenariosByCulprit(
  caseData: DetectiveCaseData,
  totalQuestions: number,
): Map<string, CulpritScenario> {
  const map = new Map<string, CulpritScenario>();
  for (const s of caseData.suspects || []) {
    map.set(s.id, {
      culpritId: s.id,
      suspectStatements: getSuspectStatementsForMatch(caseData, s.id),
      evidenceOptions: buildAccusationEvidenceOptions(caseData, s.id),
      cluesPool: generateCaseClues(caseData, s.id, totalQuestions),
    });
  }
  return map;
}
