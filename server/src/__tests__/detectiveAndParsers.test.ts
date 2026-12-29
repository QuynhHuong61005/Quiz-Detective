import { describe, it, expect } from 'vitest';
import { SEED_CASES } from '../../../prisma/seedData/cases';
import {
  buildAccusationEvidenceOptions,
  generateCaseClues,
  getConsistentSuspects,
  getSuspectStatementsForMatch,
} from '../../../shared/detectiveEngine';
import { validateQuestions, findKatexSyntaxIssues } from '../../../shared/validation';
import { parseTextQuestions, buildSampleTemplateBuffer, parseSpreadsheetBuffer, parseSpreadsheetRows } from '../services/parsers';
import { containsProfanity } from '../../../shared/profanity';
import { getRoomAtPosition, resolveMapMovement } from '../../../shared/mapCollision';

describe('Detective Engine (Cluedo Deduction + Contradiction)', () => {
  it('narrowly identifies EVERY single culprit across all 4 murder cases and injects lie + contradiction evidence', () => {
    for (const rawCase of SEED_CASES) {
      const caseData = { id: rawCase.slug, ...rawCase };
      expect(caseData.rooms?.length).toBe(6);
      expect(caseData.hotspots?.length).toBeGreaterThanOrEqual(12);
      expect(caseData.keySpots?.length).toBeGreaterThanOrEqual(6);
      for (const suspect of caseData.suspects) {
        const clues = generateCaseClues(caseData, suspect.id, 12);
        expect(clues.length).toBeGreaterThanOrEqual(3);
        expect(clues.some((c) => c.kind === 'CONTRADICTION')).toBe(true);
        const remaining = getConsistentSuspects(caseData, clues);
        expect(remaining.map((s) => s.id)).toEqual([suspect.id]);

        const statements = getSuspectStatementsForMatch(caseData, suspect.id);
        expect(statements[suspect.id]).toBe(suspect.lieStatement);

        const evOpts = buildAccusationEvidenceOptions(caseData, suspect.id);
        expect(evOpts).toHaveLength(caseData.suspects.length);
        expect(evOpts.some((o) => o.id === `ev_${suspect.id}`)).toBe(true);
      }
    }
  });
});

describe('Parsers & Validation', () => {
  it('parses pasted Vietnamese text questions (single, multi, short answer)', () => {
    const raw = `
Câu 1: Thủ đô của Việt Nam là gì?
*A. Hà Nội
B. Huế
C. Đà Nẵng
D. Cần Thơ

Câu 2: Chọn tất cả số chẵn:
*A. 2
B. 3
*C. 4
D. 5

Câu 3: Công thức hóa học của nước là?
Đáp án: H2O
    `;
    const qs = parseTextQuestions(raw);
    expect(qs).toHaveLength(3);
    expect(qs[0].type).toBe('SINGLE_CHOICE');
    expect(qs[0].correctAnswer).toBe('opt_a');
    expect(qs[1].type).toBe('MULTI_CHOICE');
    expect(qs[1].correctAnswer).toEqual(['opt_a', 'opt_c']);
    expect(qs[2].type).toBe('SHORT_ANSWER');
    expect(qs[2].correctAnswer).toEqual(['H2O']);
  });

  it('round-trips sample xlsx template buffer cleanly', () => {
    const buf = buildSampleTemplateBuffer('xlsx');
    const qs = parseSpreadsheetBuffer(buf);
    expect(qs.length).toBe(5);
    expect(qs.map((q) => q.type)).toEqual([
      'SINGLE_CHOICE',
      'MULTI_CHOICE',
      'TRUE_FALSE',
      'SHORT_ANSWER',
      'ORDERING',
    ]);
    const issues = validateQuestions(qs);
    expect(issues.filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('catches duplicate questions and invalid KaTeX formulas', () => {
    expect(findKatexSyntaxIssues('Tính $x^2 + 1')).toHaveLength(1);
    expect(findKatexSyntaxIssues('Tính $\\frac{1}{2$')).toHaveLength(1);
    expect(findKatexSyntaxIssues('Tính $\\frac{1}{2} + x^2$')).toHaveLength(0);

    const issues = validateQuestions([
      {
        id: '1',
        type: 'SINGLE_CHOICE',
        prompt: 'Câu hỏi bị lặp',
        options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }],
        correctAnswer: 'a',
      },
      {
        id: '2',
        type: 'SINGLE_CHOICE',
        prompt: 'Câu hỏi bị lặp',
        options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }],
        correctAnswer: '',
      },
    ]);
    expect(issues.some((i) => i.code === 'DUPLICATE_QUESTION')).toBe(true);
    expect(issues.some((i) => i.code === 'MISSING_CORRECT')).toBe(true);
  });

  it('flags profane display names', () => {
    expect(containsProfanity('Học sinh ngoan')).toBe(false);
    expect(containsProfanity('dm 123')).toBe(true);
    expect(containsProfanity('fuck you')).toBe(true);
  });

  it('parses inline MCQ options (4 on 1 line, 2 per line), blank lines, numbered headers, and trailing answer key', () => {
    const raw = `
1. Hành tinh nào gần Mặt Trời nhất?

A. Sao Kim   B. Sao Thủy   C. Sao Hỏa   D. Trái Đất

2. Thủ đô của Nhật Bản là thành phố nào?
(A) Osaka   (B) Kyoto
(C) Tokyo   (D) Nagoya

BẢNG ĐÁP ÁN
1.B 2.C
    `;
    const qs = parseTextQuestions(raw);
    expect(qs).toHaveLength(2);
    expect(qs[0].type).toBe('SINGLE_CHOICE');
    expect(qs[0].options).toHaveLength(4);
    expect(qs[0].correctAnswer).toBe('opt_b');
    expect(qs[1].type).toBe('SINGLE_CHOICE');
    expect(qs[1].options).toHaveLength(4);
    expect(qs[1].correctAnswer).toBe('opt_c');
  });

  it('parses spreadsheet rows with Vietnamese header aliases like "Phương án A"', () => {
    const qs = parseSpreadsheetRows([
      {
        'Nội dung câu hỏi': '2 + 2 bằng mấy?',
        'Phương án A': '3',
        'Phương án B': '4',
        'Phương án C': '5',
        'Phương án D': '6',
        'Đ/A': 'B',
      },
    ]);
    expect(qs).toHaveLength(1);
    expect(qs[0].type).toBe('SINGLE_CHOICE');
    expect(qs[0].options).toHaveLength(4);
    expect(qs[0].correctAnswer).toBe('opt_b');
  });
});

describe('Map Wall Collision & Doorways (1800x1200)', () => {
  it('blocks walking through solid walls and lets players pass through open archways', () => {
    const caseData = { id: 'villa', ...SEED_CASES[0] };
    expect(caseData.mapWidth).toBe(1800);
    expect(caseData.mapHeight).toBe(1200);
    expect(caseData.keySpots).toHaveLength(12);

    // Center of r5 (900, 890) -> top wall of r5 is y=630, door opening is around x=900
    expect(getRoomAtPosition(caseData, 900, 890)).toBe('r5');

    // Trying to walk straight through SOLID wall segment (x=700, y=660 -> y=580) must be blocked!
    const blocked = resolveMapMovement(caseData, 700, 660, 700, 580);
    expect(blocked.y).toBeGreaterThanOrEqual(650);

    // Walking straight through OPEN doorway between r5 and r2 (x=900, y=660 -> y=580) must succeed!
    const passed = resolveMapMovement(caseData, 900, 660, 900, 580);
    expect(passed.y).toBe(580);
  });
});
