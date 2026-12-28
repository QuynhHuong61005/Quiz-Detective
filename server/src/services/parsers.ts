import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { createRequire } from 'node:module';
import type { QuestionData, QuestionOption, QuestionSource, QuestionType } from '../../../shared/types';

const nodeRequire = typeof require === 'function' ? require : createRequire(__filename);

function makeId(prefix = 'q'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Split inline multiple-choice options (e.g. "A. 1   B. 2   C. 3   D. 4" or "Prompt? A. 1 B. 2")
 * onto separate lines so Vietnamese Word/PDF exams parse cleanly as SINGLE_CHOICE.
 */
function splitInlineOptions(rawText: string): string {
  const lines = rawText
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const out: string[] = [];
  for (const rawLine of lines) {
    let line = rawLine.replace(/\t+/g, '  ').trim();
    if (!line) {
      out.push('');
      continue;
    }

    // Do not split answer-key lines like "Đáp án: A, B, C" or "1.A 2.B 3.C"
    if (/^(?:Đáp án|Dap an|Đ\/A|DA|Answer|Key|Ans|Giải thích|Giai thich|Hướng dẫn|Explanation|Gợi ý|Goi y|Hint)\s*[:\-]/i.test(line)) {
      out.push(line);
      continue;
    }

    // Detect if line contains at least 2 option markers (e.g., A. ... B. ... or (A) ... (B) ...)
    // OR starts with a question/text followed by tabs/spaces and A. ... B. ...
    const markerCount = (line.match(/(?:^|[\s(])\*?[A-Fa-f]\s*[.):]/g) ?? []).length;
    if (markerCount >= 2 && /(?:^|[\s;])\*?[Aa]\s*[.)]\s+\S/.test(line) && /\s\*?[Bb]\s*[.)]\s+\S/.test(line)) {
      // Split before A./B./C./D./E./F. (with optional leading *) when preceded by whitespace or punctuation
      line = line.replace(/\s+(?=\*?\(?[A-Fa-f]\s*[.):]\s+\S)/g, '\n');
      for (const part of line.split('\n')) {
        const p = part.trim();
        if (p) out.push(p);
      }
      continue;
    }

    // Handle 2 options on one line like "C. foo   D. bar" or "a) foo  b) bar"
    if (/(?:^|[\s;])\*?\(?[A-Fa-f]\s*[.)]\s+\S/.test(line) && /\s{2,}\*?\(?[A-Fa-f]\s*[.)]\s+\S/.test(line)) {
      line = line.replace(/\s{2,}(?=\*?\(?[A-Fa-f]\s*[.)]\s+\S)/g, '\n');
      for (const part of line.split('\n')) {
        const p = part.trim();
        if (p) out.push(p);
      }
      continue;
    }

    out.push(line);
  }
  return out.join('\n');
}

/**
 * Extract trailing answer key table if present (e.g. "BẢNG ĐÁP ÁN\n1.A 2.C 3.B" or "1-A 2-C").
 */
function extractTrailingAnswerKey(text: string): { body: string; keyMap: Map<number, string> } {
  const keyMap = new Map<number, string>();
  const keyHeaderMatch = text.match(/\n\s*(?:BẢNG\s+ĐÁP\s+ÁN|BANG\s+DAP\s+AN|ĐÁP\s+ÁN\s+THAM\s+KHẢO|ĐÁP\s+ÁN|DAP\s+AN|ANSWER\s+KEY)\s*[:\-]?\s*\n([\s\S]+)$/i);
  if (!keyHeaderMatch || keyHeaderMatch.index === undefined) {
    return { body: text, keyMap };
  }
  const keySection = keyHeaderMatch[1];
  const pairRegex = /\b(?:Câu\s*)?(\d{1,3})\s*[:.\-\s]\s*([A-Fa-f](?:\s*[,;/]\s*[A-Fa-f])*)\b/gi;
  let m: RegExpExecArray | null;
  let matchCount = 0;
  while ((m = pairRegex.exec(keySection)) !== null) {
    keyMap.set(Number(m[1]), m[2].toUpperCase());
    matchCount++;
  }
  if (matchCount >= 2) {
    return { body: text.slice(0, keyHeaderMatch.index).trim(), keyMap };
  }
  return { body: text, keyMap: new Map() };
}

/**
 * Parse pasted Vietnamese/English question text into structured QuestionData[].
 * Supports:
 * - Multiple choice: "Câu 1: ... \n A. ... \n B. ... \n *C. ... \n D. ... \n Đáp án: C"
 * - Inline options: "Câu 1: ... \n A. ...   B. ...   C. ...   D. ..."
 * - Numbered headers: "1. ... \n A. ... \n B. ..." (even with blank lines between prompt & options)
 * - Trailing answer key table: "ĐÁP ÁN\n 1.A 2.C 3.B"
 * - Multi choice: "Đáp án: A, C" or multiple starred options
 * - True/False: "Đúng/Sai" or "Đáp án: Đúng/Sai"
 * - Short answer: "Đáp án: Hà Nội / Ha Noi"
 * - Ordering: lines starting with "1.", "2." or "Thứ tự: 1, 2, 3"
 */
export function parseTextQuestions(rawText: string, source: QuestionSource = 'TEXT_PASTE'): QuestionData[] {
  const initialText = String(rawText ?? '').replace(/\r\n/g, '\n').trim();
  if (!initialText) return [];

  const { body: textWithoutKey, keyMap } = extractTrailingAnswerKey(initialText);
  const text = splitInlineOptions(textWithoutKey).trim();
  if (!text) return [];

  // Split by question header ("Câu 1:", "Bài 1:", "Question 1:", "Q1:")
  // OR numbered headers ("1. ...", "2) ...") when followed by option lines A./B.
  let blocks: string[];
  const hasExplicitCau = /(?:^|\n)\s*(?:Câu|Bài|Question|Q)\s*\d+\s*[:.)\-]/i.test(text);
  const hasNumberedMcq =
    /(?:^|\n)\s*\d+\s*[.)]\s+\S/.test(text) &&
    /(?:^|\n)\s*\*?\(?[Aa]\s*[.)]\s+\S/.test(text) &&
    /(?:^|\n)\s*\*?\(?[Bb]\s*[.)]\s+\S/.test(text);

  if (hasExplicitCau) {
    blocks = text
      .split(/\n(?=\s*(?:Câu|Bài|Question|Q)\s*\d+\s*[:.)\-])/i)
      .map((b) => b.trim())
      .filter(Boolean);
  } else if (hasNumberedMcq) {
    // Split on numbered line ONLY when it does not look like an ordering option right after an empty option list
    const rawLines = text.split('\n');
    blocks = [];
    let current: string[] = [];
    let seenOptInCurrent = false;
    for (const ln of rawLines) {
      const trimmed = ln.trim();
      const isNewNum = /^\d{1,3}\s*[.)]\s+\S/.test(trimmed);
      if (isNewNum && current.length > 0 && (seenOptInCurrent || /^1\s*[.)]/.test(trimmed) === false)) {
        // Start a new block when a new numbered question appears
        blocks.push(current.join('\n').trim());
        current = [trimmed];
        seenOptInCurrent = false;
      } else {
        if (trimmed) current.push(trimmed);
        if (/^(?:[•\-–]\s*)?\*?\(?[A-Fa-f]\s*[.):\-]\s+\S/.test(trimmed)) {
          seenOptInCurrent = true;
        }
      }
    }
    if (current.length > 0) blocks.push(current.join('\n').trim());
    blocks = blocks.filter(Boolean);
  } else {
    blocks = text
      .split(/\n\s*\n+/)
      .map((b) => b.trim())
      .filter(Boolean);
  }

  const results: QuestionData[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    // Extract question number if present for trailing answer key lookup
    const qNumMatch = lines[0].match(/^(?:Câu|Bài|Question|Q)?\s*(\d{1,3})\s*[:.)\-]/i);
    const qNum = qNumMatch ? Number(qNumMatch[1]) : bIdx + 1;

    // Extract prompt line(s)
    const promptLines: string[] = [];
    const optionLines: Array<{ label: string; text: string; starred: boolean }> = [];
    let answerLine: string | null = null;
    let explanation = '';
    let hintText = '';

    for (const rawLine of lines) {
      const line = rawLine.trim();

      // Answer line
      const ansMatch = line.match(/^(?:Đáp án|Dap an|Đ\/A|DA|Answer|Key|Ans)\s*[:\-]\s*(.+)$/i);
      if (ansMatch) {
        answerLine = ansMatch[1].trim();
        continue;
      }

      // Explanation line
      const expMatch = line.match(/^(?:Giải thích|Giai thich|Hướng dẫn|Explanation|Note)\s*[:\-]\s*(.+)$/i);
      if (expMatch) {
        explanation = expMatch[1].trim();
        continue;
      }

      // Hint line
      const hintMatch = line.match(/^(?:Gợi ý|Goi y|Hint)\s*[:\-]\s*(.+)$/i);
      if (hintMatch) {
        hintText = hintMatch[1].trim();
        continue;
      }

      // Option line: A. / B) / (C) / *D. / • a. / a:
      const optMatch = line.match(/^(?:[•\-–]\s*)?(\*?)\s*\(?([A-Fa-f])\)?\s*[.):\-]\s*(.+)$/);
      if (optMatch && (promptLines.length > 0 || optionLines.length > 0)) {
        const starred =
          optMatch[1] === '*' ||
          optMatch[3].trim().endsWith('*') ||
          optMatch[3].trim().startsWith('*');
        const cleaned = optMatch[3].trim().replace(/^\*+|\*+$/g, '').trim();
        optionLines.push({
          label: optMatch[2].toUpperCase(),
          text: cleaned,
          starred,
        });
        continue;
      }

      // Ordering option line: 1. / 2. when prompt already started
      const ordMatch = line.match(/^(\d+)\s*[.)]\s*(.+)$/);
      if (ordMatch && promptLines.length > 0 && optionLines.every((o) => /^\d+$/.test(o.label))) {
        optionLines.push({
          label: ordMatch[1],
          text: ordMatch[2].trim(),
          starred: false,
        });
        continue;
      }

      // Continuation of last option if line doesn't start a new header
      if (optionLines.length > 0 && !/^(?:Câu|Bài|Question|Q)\s*\d+/i.test(line)) {
        optionLines[optionLines.length - 1].text += ` ${line}`;
      } else {
        promptLines.push(line);
      }
    }

    if (promptLines.length === 0) continue;

    // Clean leading "Câu 1:" from prompt
    const prompt = promptLines
      .join(' ')
      .replace(/^(?:Câu|Bài|Question|Q)\s*\d+\s*[:.)\-]?\s*/i, '')
      .replace(/^\d+\s*[.)]\s*/, '')
      .trim();

    if (!prompt) continue;

    // Apply trailing answer key if block has no inline answer and no starred options
    if (!answerLine && !optionLines.some((o) => o.starred) && keyMap.has(qNum)) {
      answerLine = keyMap.get(qNum)!;
    }

    // Determine type & build options/correctAnswer
    if (optionLines.length >= 2 && optionLines.every((o) => /^[A-F]$/.test(o.label))) {
      const options: QuestionOption[] = optionLines.map((o) => ({
        id: `opt_${o.label.toLowerCase()}`,
        text: o.text,
      }));

      let correctIds: string[] = optionLines
        .filter((o) => o.starred)
        .map((o) => `opt_${o.label.toLowerCase()}`);

      if (correctIds.length === 0 && answerLine) {
        const letters = answerLine
          .toUpperCase()
          .match(/\b[A-F]\b/g);
        if (letters) {
          correctIds = Array.from(new Set(letters)).map((l) => `opt_${l.toLowerCase()}`);
        }
      }

      const isMulti = correctIds.length > 1 || /chọn tất cả|nhiều đáp án/i.test(prompt);
      const isTF =
        options.length === 2 &&
        options.every((o) => /^(đúng|dung|true|sai|false)$/i.test(o.text.trim()));

      let type: QuestionType = 'SINGLE_CHOICE';
      let correctAnswer: string | string[] = correctIds[0] ?? '';

      if (isTF) {
        type = 'TRUE_FALSE';
        const trueOpt = options.find((o) => /^(đúng|dung|true)$/i.test(o.text.trim()));
        const falseOpt = options.find((o) => /^(sai|false)$/i.test(o.text.trim()));
        if (answerLine) {
          const al = answerLine.toLowerCase();
          if (/(đúng|dung|true)/i.test(al)) correctAnswer = trueOpt?.id ?? options[0].id;
          else if (/(sai|false)/i.test(al)) correctAnswer = falseOpt?.id ?? options[1].id;
        }
      } else if (isMulti) {
        type = 'MULTI_CHOICE';
        correctAnswer = correctIds;
      }

      results.push({
        id: makeId(),
        type,
        prompt,
        options,
        correctAnswer,
        ignoreDiacritics: true,
        explanation,
        hintText,
        source,
        aiReviewed: source !== 'OCR_IMAGE' && source !== 'AI_GENERATED',
      });
    } else if (optionLines.length >= 2 && optionLines.every((o) => /^\d+$/.test(o.label))) {
      const options: QuestionOption[] = optionLines.map((o, idx) => ({
        id: `ord_${idx + 1}`,
        text: o.text,
      }));
      let orderIds = options.map((o) => o.id);
      if (answerLine) {
        const nums = answerLine.match(/\d+/g);
        if (nums && nums.length === options.length) {
          const mapped = nums
            .map((n) => `ord_${Number(n)}`)
            .filter((id) => options.some((o) => o.id === id));
          if (mapped.length === options.length) {
            orderIds = mapped;
          }
        }
      }
      results.push({
        id: makeId(),
        type: 'ORDERING',
        prompt,
        options,
        correctAnswer: orderIds,
        explanation,
        hintText,
        source,
        aiReviewed: source !== 'OCR_IMAGE' && source !== 'AI_GENERATED',
      });
    } else if (answerLine && /^(đúng|dung|true|sai|false)$/i.test(answerLine.trim())) {
      const isTrue = /^(đúng|dung|true)$/i.test(answerLine.trim());
      results.push({
        id: makeId(),
        type: 'TRUE_FALSE',
        prompt,
        options: [
          { id: 'true', text: 'Đúng' },
          { id: 'false', text: 'Sai' },
        ],
        correctAnswer: isTrue ? 'true' : 'false',
        explanation,
        hintText,
        source,
        aiReviewed: source !== 'OCR_IMAGE' && source !== 'AI_GENERATED',
      });
    } else {
      // Short answer question
      const accepted = answerLine
        ? answerLine
            .split(/[\/|;]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      results.push({
        id: makeId(),
        type: 'SHORT_ANSWER',
        prompt,
        options: [],
        correctAnswer: accepted,
        ignoreDiacritics: true,
        explanation,
        hintText,
        source,
        aiReviewed: source !== 'OCR_IMAGE' && source !== 'AI_GENERATED',
      });
    }
  }

  return results;
}

/**
 * Parse Excel (.xlsx/.xls) or CSV buffer into QuestionData[].
 */
export function parseSpreadsheetBuffer(
  buffer: Buffer,
  source: QuestionSource = 'SPREADSHEET',
): QuestionData[] {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[sheetName], {
    defval: '',
  });
  return parseSpreadsheetRows(rows, source);
}

export function parseSpreadsheetRows(
  rows: Record<string, any>[],
  source: QuestionSource = 'SPREADSHEET',
): QuestionData[] {
  const results: QuestionData[] = [];

  for (const rawRow of rows) {
    // Lowercase & normalize key lookup helper (strip trailing ".", ":", extra spaces)
    const row: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      const cleanKey = k.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.:]+$/, '');
      row[cleanKey] = String(v ?? '').trim();
    }

    const pick = (...keys: string[]) => {
      for (const k of keys) {
        if (row[k] !== undefined && row[k] !== '') return row[k];
      }
      return '';
    };

    const prompt = pick(
      'câu hỏi',
      'cau hoi',
      'nội dung câu hỏi',
      'noi dung cau hoi',
      'đề bài',
      'de bai',
      'question',
      'prompt',
      'nội dung',
      'noi dung',
    );
    if (!prompt) continue;

    const rawType = pick('loại', 'loai', 'type', 'dạng', 'dang', 'dạng câu hỏi', 'loại câu hỏi').toUpperCase();
    const optA = pick('a', 'đáp án a', 'dap an a', 'phương án a', 'phuong an a', 'lựa chọn a', 'lua chon a', 'option a', 'optiona', 'choice a', 'đáp án 1', 'option 1');
    const optB = pick('b', 'đáp án b', 'dap an b', 'phương án b', 'phuong an b', 'lựa chọn b', 'lua chon b', 'option b', 'optionb', 'choice b', 'đáp án 2', 'option 2');
    const optC = pick('c', 'đáp án c', 'dap an c', 'phương án c', 'phuong an c', 'lựa chọn c', 'lua chon c', 'option c', 'optionc', 'choice c', 'đáp án 3', 'option 3');
    const optD = pick('d', 'đáp án d', 'dap an d', 'phương án d', 'phuong an d', 'lựa chọn d', 'lua chon d', 'option d', 'optiond', 'choice d', 'đáp án 4', 'option 4');
    const optE = pick('e', 'đáp án e', 'dap an e', 'phương án e', 'phuong an e', 'lựa chọn e', 'lua chon e', 'option e', 'optione', 'choice e', 'đáp án 5', 'option 5');
    const ansRaw = pick('đáp án đúng', 'dap an dung', 'đáp án', 'dap an', 'đ/a', 'da', 'kết quả', 'ket qua', 'correct', 'correct answer', 'answer', 'key');
    const explanation = pick('giải thích', 'giai thich', 'hướng dẫn', 'explanation', 'note');
    const hintText = pick('gợi ý', 'goi y', 'hint');
    const timeRaw = Number(pick('thời gian', 'thoi gian', 'time', 'timesec'));
    const isCalcRaw = pick('tính toán', 'tinh toan', 'calculation', 'math');

    let type: QuestionType = 'SINGLE_CHOICE';
    if (/MULTI|NHIỀU|NHIEU/.test(rawType)) type = 'MULTI_CHOICE';
    else if (/TRUE|FALSE|ĐÚNG|SAI|TF/.test(rawType)) type = 'TRUE_FALSE';
    else if (/SHORT|TỰ LUẬN|TU LUAN|NGẮN|NGAN/.test(rawType)) type = 'SHORT_ANSWER';
    else if (/ORDER|SẮP XẾP|SAP XEP|THỨ TỰ|THU TU/.test(rawType)) type = 'ORDERING';

    const rawOpts = [
      { key: 'A', text: optA },
      { key: 'B', text: optB },
      { key: 'C', text: optC },
      { key: 'D', text: optD },
      { key: 'E', text: optE },
    ].filter((o) => o.text.length > 0);

    // Infer type if missing
    if (!rawType) {
      if (rawOpts.length === 0) {
        if (/^(đúng|dung|true|sai|false)$/i.test(ansRaw)) type = 'TRUE_FALSE';
        else type = 'SHORT_ANSWER';
      } else if (ansRaw.includes(',') || ansRaw.includes(';')) {
        type = 'MULTI_CHOICE';
      }
    }

    let options: QuestionOption[] = [];
    let correctAnswer: string | string[] = '';

    if (type === 'TRUE_FALSE') {
      options = [
        { id: 'true', text: 'Đúng' },
        { id: 'false', text: 'Sai' },
      ];
      correctAnswer = /^(đúng|dung|true|t|1|yes)$/i.test(ansRaw) ? 'true' : 'false';
    } else if (type === 'SHORT_ANSWER') {
      options = [];
      correctAnswer = ansRaw
        ? ansRaw
            .split(/[\/|;]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    } else if (type === 'ORDERING') {
      if (rawOpts.length > 0) {
        options = rawOpts.map((o, i) => ({ id: `ord_${i + 1}`, text: o.text }));
      } else if (ansRaw) {
        const items = ansRaw.split(/[|>→]/).map((s) => s.trim()).filter(Boolean);
        options = items.map((text, i) => ({ id: `ord_${i + 1}`, text }));
      }
      if (ansRaw && /[A-E]/i.test(ansRaw) && rawOpts.length > 0) {
        const letters = ansRaw.toUpperCase().match(/[A-E]/g) ?? [];
        const map = new Map<string, string>();
        rawOpts.forEach((o, i) => map.set(o.key, `ord_${i + 1}`));
        const ordered = letters.map((l) => map.get(l)).filter(Boolean) as string[];
        correctAnswer = ordered.length === options.length ? ordered : options.map((o) => o.id);
      } else {
        correctAnswer = options.map((o) => o.id);
      }
    } else {
      options = rawOpts.map((o) => ({ id: `opt_${o.key.toLowerCase()}`, text: o.text }));
      const letters = ansRaw.toUpperCase().match(/\b[A-E]\b/g) ?? [];
      if (type === 'MULTI_CHOICE') {
        correctAnswer = Array.from(new Set(letters)).map((l) => `opt_${l.toLowerCase()}`);
      } else {
        if (letters.length > 0 && letters[0]) {
          correctAnswer = `opt_${letters[0].toLowerCase()}`;
        } else {
          // Match by exact option text
          const matched = options.find((o) => o.text.toLowerCase() === ansRaw.toLowerCase());
          correctAnswer = matched ? matched.id : '';
        }
      }
    }

    results.push({
      id: makeId(),
      type,
      prompt,
      options,
      correctAnswer,
      ignoreDiacritics: true,
      explanation,
      hintText,
      timeLimitSec: Number.isFinite(timeRaw) && timeRaw >= 5 ? timeRaw : null,
      isCalculation: /^(1|true|yes|có|co|x)$/i.test(isCalcRaw),
      source,
      aiReviewed: true,
    });
  }

  return results;
}

/**
 * Generate a downloadable sample .xlsx or .csv buffer in Vietnamese.
 */
export function buildSampleTemplateBuffer(format: 'xlsx' | 'csv'): Buffer {
  const sampleRows = [
    {
      'Loại': 'SINGLE_CHOICE',
      'Câu hỏi': 'Thủ đô của Việt Nam là thành phố nào?',
      'A': 'Hà Nội',
      'B': 'Đà Nẵng',
      'C': 'Huế',
      'D': 'Cần Thơ',
      'Đáp án đúng': 'A',
      'Giải thích': 'Hà Nội là thủ đô nước Cộng hòa XHCN Việt Nam.',
      'Gợi ý': '',
      'Thời gian': 30,
      'Tính toán': 'Không',
    },
    {
      'Loại': 'MULTI_CHOICE',
      'Câu hỏi': 'Chọn tất cả các số nguyên tố:',
      'A': '2',
      'B': '9',
      'C': '13',
      'D': '17',
      'Đáp án đúng': 'A, C, D',
      'Giải thích': '9 chia hết cho 3 nên là hợp số.',
      'Gợi ý': '',
      'Thời gian': 35,
      'Tính toán': 'Có',
    },
    {
      'Loại': 'TRUE_FALSE',
      'Câu hỏi': 'Tổng ba góc trong một tam giác bằng $180^\\circ$.',
      'A': 'Đúng',
      'B': 'Sai',
      'C': '',
      'D': '',
      'Đáp án đúng': 'Đúng',
      'Giải thích': 'Định lý cơ bản của hình học phẳng.',
      'Gợi ý': '',
      'Thời gian': 25,
      'Tính toán': 'Không',
    },
    {
      'Loại': 'SHORT_ANSWER',
      'Câu hỏi': 'Công thức hóa học của nước tinh khiết là gì?',
      'A': '',
      'B': '',
      'C': '',
      'D': '',
      'Đáp án đúng': 'H2O',
      'Giải thích': 'Gồm 2 nguyên tử Hydro và 1 nguyên tử Oxy.',
      'Gợi ý': '3 ký tự',
      'Thời gian': 30,
      'Tính toán': 'Không',
    },
    {
      'Loại': 'ORDERING',
      'Câu hỏi': 'Sắp xếp các mốc lịch sử từ sớm đến muộn:',
      'A': 'Chiến thắng Bạch Đằng (938)',
      'B': 'Dời đô về Thăng Long (1010)',
      'C': 'Chiến thắng Điện Biên Phủ (1954)',
      'D': '',
      'Đáp án đúng': 'A, B, C',
      'Giải thích': 'Thứ tự thời gian: 938 → 1010 → 1954.',
      'Gợi ý': '',
      'Thời gian': 40,
      'Tính toán': 'Không',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'CauHoiMau');

  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return Buffer.from('\uFEFF' + csv, 'utf8'); // UTF-8 BOM for Excel Vietnamese support
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/**
 * Convert a public Google Sheets URL into a CSV export URL.
 */
export function toGoogleSheetsCsvUrl(url: string): string | null {
  const trimmed = String(url ?? '').trim();
  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9\-_]+)/);
  if (!idMatch) return null;
  const sheetId = idMatch[1];
  const gidMatch = trimmed.match(/[#&?]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : '0';
  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}

export async function parseWordBuffer(buffer: Buffer): Promise<{ text: string; questions: QuestionData[] }> {
  // Use convertToHtml so we preserve bold/underline correct-answer marks and <ol><li> auto-numbered lists
  const htmlResult = await mammoth.convertToHtml({ buffer });
  const html = htmlResult.value || '';

  const converted = html
    // Convert ordered lists (usually A/B/C/D options in Word) while preserving bold/underlined answer markers
    .replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner: string) => {
      let idx = 0;
      return inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_lm, itemHtml: string) => {
        const plain = stripTags(itemHtml);
        if (!plain) return '';
        const letter = String.fromCharCode(65 + idx++);
        const isMarked =
          /^(?:\s*<(?:strong|b|u)>[^<]*<\/(?:strong|b|u)>\s*)$/.test(itemHtml.trim()) ||
          /<(?:strong|b|u)>\s*[A-Fa-f]\s*[.)]/.test(itemHtml) ||
          /<u>[\s\S]{1,}<\/u>/i.test(itemHtml);
        const hasLabel = /^(?:\*?)\(?[A-Fa-f]\)?\s*[.):]/.test(plain);
        const star = isMarked ? '*' : '';
        return `\n${hasLabel ? `${star}${plain}` : `${star}${letter}. ${plain}`}\n`;
      });
    })
    // Preserve bold/underline on standalone option lines like <p><strong>A. Hà Nội</strong></p> or <p><u>A.</u> Hà Nội</p>
    .replace(/<(?:p|div|li)[^>]*>([\s\S]*?)<\/(?:p|div|li)>/gi, (_m, inner: string) => {
      const plain = stripTags(inner);
      if (!plain) return '\n';
      const optLead = plain.match(/^(?:[•\-–]\s*)?\(?([A-Fa-f])\)?\s*[.):]\s*(.+)$/);
      if (optLead) {
        const marked =
          /<(?:strong|b|u)>\s*\(?[A-Fa-f]\)?\s*[.):]/i.test(inner) ||
          /<u>[\s\S]+?<\/u>/i.test(inner) ||
          /^\s*<(?:strong|b)>[\s\S]+?<\/(?:strong|b)>\s*$/i.test(inner.trim());
        return `\n${marked ? '*' : ''}${plain}\n`;
      }
      return `\n${plain}\n`;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const text = decodeHtmlEntities(converted)
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Fallback to raw text if HTML conversion produced nothing
  if (!text) {
    const raw = await mammoth.extractRawText({ buffer });
    const rawText = raw.value || '';
    return { text: rawText, questions: parseTextQuestions(rawText, 'WORD') };
  }

  return { text, questions: parseTextQuestions(text, 'WORD') };
}

export async function parsePdfBuffer(buffer: Buffer): Promise<{ text: string; questions: QuestionData[] }> {
  // Import internal implementation directly to avoid pdf-parse v1 index debug test file lookup
  const pdfParse = nodeRequire('pdf-parse/lib/pdf-parse.js');
  const data = await pdfParse(buffer);
  const text = data?.text || '';
  return { text, questions: parseTextQuestions(text, 'PDF') };
}
