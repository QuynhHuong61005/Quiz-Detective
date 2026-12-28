import type {
  AccusationEvidenceOption,
  ClueItem,
  DetectiveCaseData,
  Suspect,
} from './types';

const SOURCE_TAGS: Array<'Vật chứng' | 'Camera' | 'Pháp y' | 'Nhân chứng'> = [
  'Camera',
  'Vật chứng',
  'Pháp y',
  'Nhân chứng',
];

/**
 * Select a random culprit for a new game session (optionally avoiding the previous culprit).
 */
export function pickRandomCulprit(
  caseData: DetectiveCaseData,
  avoidSuspectId?: string | null,
): Suspect {
  const pool =
    avoidSuspectId && caseData.suspects.length > 1
      ? caseData.suspects.filter((s) => s.id !== avoidSuspectId)
      : caseData.suspects;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx];
}

/**
 * Build initial statements shown in Act 1 & Detective Notebook.
 * Innocent suspects tell the truth; the culprit gives a lie statement!
 */
export function getSuspectStatementsForMatch(
  caseData: DetectiveCaseData,
  culpritId: string,
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const s of caseData.suspects) {
    if (s.id === culpritId) {
      map[s.id] = s.lieStatement || s.alibi;
    } else {
      map[s.id] = s.truthStatement || s.alibi;
    }
  }
  return map;
}

/**
 * Build the evidence options for Step 2 of the Accusation Desk.
 * One option per suspect: offering only a subset would give the answer away, because a
 * suspect missing from the list could not be the culprit. Order depends on the case only,
 * never on the culprit, so it carries no hint and survives reconnects.
 */
export function buildAccusationEvidenceOptions(
  caseData: DetectiveCaseData,
  culpritId: string,
): AccusationEvidenceOption[] {
  if (!caseData.suspects.some((s) => s.id === culpritId)) return [];

  const all: AccusationEvidenceOption[] = caseData.suspects.map((s) => ({
    id: `ev_${s.id}`,
    label: s.contradictionLabel || `Mâu thuẫn lời khai của ${s.name}`,
    description:
      s.contradictionClue ||
      `Bằng chứng hiện trường bác bỏ lời khai về ${s.attributes.location || 'vị trí'}.`,
  }));

  let hash = 0;
  for (const ch of caseData.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  for (let i = all.length - 1; i > 0; i--) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
}

/**
 * Copy of the case that is safe to send to players: without the true/false statement pair
 * and contradiction notes, which would reveal the liar to anyone opening the browser tools.
 */
export function toPlayerCaseData(caseData: DetectiveCaseData): DetectiveCaseData {
  return {
    ...caseData,
    suspects: caseData.suspects.map(
      ({ truthStatement, lieStatement, contradictionLabel, contradictionClue, ...pub }) => pub,
    ),
  };
}

/**
 * Generate a Cluedo-style sequence of clues that:
 * - Includes the key CONTRADICTION clue exposing the culprit's lie early (within first ~50% clues!)
 * - Narrows the suspect pool down to the UNIQUE culprit.
 */
export function generateCaseClues(
  caseData: DetectiveCaseData,
  culpritId: string,
  totalQuestions: number,
): ClueItem[] {
  const culprit = caseData.suspects.find((s) => s.id === culpritId);
  if (!culprit) {
    throw new Error(`Không tìm thấy nghi phạm có mã ${culpritId}`);
  }

  interface CandidateClue {
    attrKey: string;
    attrLabel: string;
    kind: 'POSITIVE' | 'NEGATIVE' | 'CONTRADICTION';
    value: string;
    text: string;
    eliminates: Set<string>;
    sourceTag: 'Vật chứng' | 'Camera' | 'Pháp y' | 'Nhân chứng' | 'Mâu thuẫn';
  }

  const candidates: CandidateClue[] = [];

  for (let aIdx = 0; aIdx < caseData.attributes.length; aIdx++) {
    const attr = caseData.attributes[aIdx];
    const culpritValue = culprit.attributes[attr.key];
    if (!culpritValue) continue;
    const tag = SOURCE_TAGS[aIdx % SOURCE_TAGS.length];

    const posElim = new Set<string>();
    for (const s of caseData.suspects) {
      if (s.id !== culprit.id && s.attributes[attr.key] !== culpritValue) {
        posElim.add(s.id);
      }
    }
    if (posElim.size > 0) {
      candidates.push({
        attrKey: attr.key,
        attrLabel: attr.label,
        kind: 'POSITIVE',
        value: culpritValue,
        text: attr.clueTemplates.positive.replace('{value}', culpritValue),
        eliminates: posElim,
        sourceTag: tag,
      });
    }

    const otherValues = Array.from(
      new Set(
        caseData.suspects
          .map((s) => s.attributes[attr.key])
          .filter((v) => v && v !== culpritValue),
      ),
    );
    for (const wrongVal of otherValues) {
      const negElim = new Set<string>();
      for (const s of caseData.suspects) {
        if (s.id !== culprit.id && s.attributes[attr.key] === wrongVal) {
          negElim.add(s.id);
        }
      }
      if (negElim.size > 0) {
        candidates.push({
          attrKey: attr.key,
          attrLabel: attr.label,
          kind: 'NEGATIVE',
          value: wrongVal,
          text: attr.clueTemplates.negative.replace('{value}', wrongVal),
          eliminates: negElim,
          sourceTag: tag,
        });
      }
    }
  }

  const innocentIds = new Set(caseData.suspects.filter((s) => s.id !== culprit.id).map((s) => s.id));
  const eliminated = new Set<string>();
  const usedKeys = new Set<string>();
  const selected: CandidateClue[] = [];
  const targetThreshold = Math.max(1, Math.ceil(totalQuestions * 0.5));

  while (eliminated.size < innocentIds.size) {
    let best: CandidateClue | null = null;
    let bestScore = -1;

    for (const c of candidates) {
      const sig = `${c.attrKey}:${c.kind}:${c.value}`;
      if (usedKeys.has(sig)) continue;

      let newlyEliminated = 0;
      for (const id of c.eliminates) {
        if (!eliminated.has(id)) newlyEliminated++;
      }
      if (newlyEliminated === 0) continue;

      const sameAttrPenalty = selected.some((s) => s.attrKey === c.attrKey) ? 0.35 : 0;
      const preferPositive =
        targetThreshold <= 3 || selected.length >= 2 ? (c.kind === 'POSITIVE' ? 0.5 : 0) : 0;
      const score = newlyEliminated + preferPositive - sameAttrPenalty;

      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }

    if (!best) break;
    selected.push(best);
    usedKeys.add(`${best.attrKey}:${best.kind}:${best.value}`);
    for (const id of best.eliminates) eliminated.add(id);
  }

  // Insert the culprit's lie-exposing CONTRADICTION clue within the first 50% of unlocked clues!
  if (culprit.contradictionClue) {
    const contraClue: CandidateClue = {
      attrKey: 'contradiction',
      attrLabel: culprit.contradictionLabel || 'Mâu thuẫn lời khai',
      kind: 'CONTRADICTION',
      value: culprit.id,
      text: culprit.contradictionClue,
      eliminates: new Set(),
      sourceTag: 'Mâu thuẫn',
    };
    const insertIdx = Math.min(selected.length, Math.max(1, Math.min(targetThreshold - 1, 2)));
    selected.splice(insertIdx, 0, contraClue);
  }

  const remaining = candidates.filter((c) => !usedKeys.has(`${c.attrKey}:${c.kind}:${c.value}`));
  remaining.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'NEGATIVE' ? -1 : 1;
    return b.eliminates.size - a.eliminates.size;
  });

  const finalList = [...selected];
  for (const extra of remaining) {
    if (finalList.length >= Math.max(totalQuestions, selected.length)) break;
    finalList.push(extra);
  }

  return finalList.map((c, idx) => ({
    id: `clue_${culprit.id}_${idx + 1}`,
    index: idx + 1,
    attrKey: c.attrKey,
    attrLabel: c.attrLabel,
    kind: c.kind,
    value: c.value,
    text: c.text,
    unlockedAtQuestion: idx + 1,
    sourceTag: c.sourceTag,
  }));
}

/**
 * Helper to determine which suspects remain consistent with a set of unlocked clues.
 * Contradiction clues don't restrict by attribute equality directly (they expose a lie!).
 */
export function getConsistentSuspects(
  caseData: DetectiveCaseData,
  clues: ClueItem[],
): Suspect[] {
  return caseData.suspects.filter((suspect) =>
    clues.every((clue) => {
      if (clue.kind === 'CONTRADICTION') return true;
      const val = suspect.attributes[clue.attrKey];
      if (clue.kind === 'POSITIVE') return val === clue.value;
      return val !== clue.value;
    }),
  );
}

export function buildResolutionText(caseData: DetectiveCaseData, culprit: Suspect): string {
  let text = caseData.resolutionTemplate
    .replace('{culprit}', culprit.name)
    .replace('{role}', culprit.role);
  for (const attr of caseData.attributes) {
    const val = culprit.attributes[attr.key] ?? '';
    text = text.replace(`{${attr.key}}`, val);
  }
  return text;
}
