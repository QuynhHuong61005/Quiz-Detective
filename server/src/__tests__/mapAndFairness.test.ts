import { describe, it, expect } from 'vitest';
import { SEED_CASES } from '../../../prisma/seedData/cases';
import { buildAccusationEvidenceOptions, toPlayerCaseData } from '../../../shared/detectiveEngine';
import { resolveMapMovement } from '../../../shared/mapCollision';
import type { DetectiveCaseData } from '../../../shared/types';

const cases: DetectiveCaseData[] = SEED_CASES.map((c) => ({ id: c.slug, ...c }));
const STEP = 10;

function reachable(c: DetectiveCaseData): Array<[number, number]> {
  const start = c.spawnPoint!;
  const seen = new Set([`${start.x},${start.y}`]);
  const out: Array<[number, number]> = [[start.x, start.y]];
  for (let i = 0; i < out.length; i++) {
    const [x, y] = out[i];
    for (const [dx, dy] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
      const n = resolveMapMovement(c, x, y, x + dx, y + dy);
      const k = `${n.x},${n.y}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push([n.x, n.y]);
      }
    }
  }
  return out;
}

describe('Furniture collision', () => {
  it.each(cases.map((c) => [c.slug, c] as const))('%s: every target can still be reached', (_slug, c) => {
    const spots = reachable(c);
    const near = (x: number, y: number) => Math.min(...spots.map(([a, b]) => Math.hypot(a - x, b - y)));
    const targets = [
      ...c.hotspots!.map((h) => ({ n: h.id, x: h.x, y: h.y })),
      ...c.keySpots!.map((k) => ({ n: k.id, x: k.x, y: k.y })),
      ...c.suspects.filter((s) => s.mapPos).map((s) => ({ n: s.id, x: s.mapPos!.x, y: s.mapPos!.y })),
      { n: 'desk', x: c.accusationDesk!.x, y: c.accusationDesk!.y },
    ];
    const blocked = targets.filter((t) => near(t.x, t.y) > 80).map((t) => t.n);
    expect(blocked).toEqual([]);
  });

  it('blocks walking through a desk and never enters the void between rooms', () => {
    const villa = cases[0];
    // Desk in the study: x 245-420, y 95-161
    expect(resolveMapMovement(villa, 330, 190, 330, 150).y).toBe(190);
    for (const c of cases) {
      const inVoid = reachable(c).filter(([x, y]) => y > 575 && y < 615 && ![310, 900, 1490].some((d) => Math.abs(d - x) < 60));
      expect(inVoid).toEqual([]);
    }
  });
});

describe('No spoilers for players', () => {
  it('offers the same evidence list whoever the culprit is', () => {
    for (const c of cases) {
      const lists = c.suspects.map((s) => JSON.stringify(buildAccusationEvidenceOptions(c, s.id)));
      expect(new Set(lists).size).toBe(1);
    }
  });

  it('strips lie/truth/contradiction fields from player case data', () => {
    for (const c of cases) {
      const json = JSON.stringify(toPlayerCaseData(c));
      expect(json).not.toMatch(/truthStatement|lieStatement|contradiction/);
    }
  });
});
