import type { QuestionData, QuestionValidationIssue } from './types';

function normalizeForDuplicateCheck(text: string): string {
  return String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?;:"'""'']/g, '');
}

/**
 * Lightweight KaTeX syntax checker (works without DOM, catches unmatched $, unclosed braces,
 * common broken commands). Returns error messages if any.
 */
export function findKatexSyntaxIssues(text: string): string[] {
  if (!text || (!text.includes('$') && !text.includes('\\(') && !text.includes('\\['))) {
    return [];
  }
  const issues: string[] = [];

  // Check display math $$...$$ balance (ignore escaped \$)
  const sanitized = text.replace(/\\\$/g, '');
  const displayMatches = sanitized.match(/\$\$/g) ?? [];
  if (displayMatches.length % 2 !== 0) {
    issues.push('Thiếu cặp dấu "$$" đóng/mở công thức.');
    return issues;
  }

  // Strip $$...$$ blocks before counting single $
  const withoutDisplay = sanitized.replace(/\$\$[\s\S]*?\$\$/g, (block) => {
    const inner = block.slice(2, -2);
    checkBraces(inner, issues);
    return '';
  });

  const singleDollarCount = (withoutDisplay.match(/\$/g) ?? []).length;
  if (singleDollarCount % 2 !== 0) {
    issues.push('Thiếu dấu "$" đóng/mở công thức inline.');
    return issues;
  }

  const inlineRegex = /\$([^$]+)\$/g;
  let m: RegExpExecArray | null;
  while ((m = inlineRegex.exec(withoutDisplay)) !== null) {
    checkBraces(m[1], issues);
  }

  return Array.from(new Set(issues));
}

function checkBraces(expr: string, issues: string[]) {
  if (!expr.trim()) {
    issues.push('Có công thức LaTeX rỗng.');
    return;
  }
  let depth = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '\\') {
      i += 1;
      continue;
    }
    if (expr[i] === '{') depth++;
    else if (expr[i] === '}') depth--;
    if (depth < 0) {
      issues.push(`Dấu ngoặc "}" thừa trong công thức: "${expr.slice(0, 32)}"`);
      return;
    }
  }
  if (depth !== 0) {
    issues.push(`Thiếu dấu ngoặc "}" đóng công thức: "${expr.slice(0, 32)}"`);
  }
  if (/\\(frac|sqrt|sum|int)\s*$/.test(expr.trim())) {
    issues.push(`Lệnh LaTeX chưa hoàn chỉnh trong công thức: "${expr.slice(0, 32)}"`);
  }
}

export function validateQuestions(questions: QuestionData[]): QuestionValidationIssue[] {
  const issues: QuestionValidationIssue[] = [];
  const seenPrompts = new Map<string, number>();

  questions.forEach((q, index) => {
    const promptTrim = String(q.prompt ?? '').trim();
    if (!promptTrim) {
      issues.push({
        index,
        questionId: q.id,
        severity: 'error',
        code: 'EMPTY_PROMPT',
        message: `Câu ${index + 1}: Thiếu nội dung câu hỏi.`,
      });
    } else {
      const norm = normalizeForDuplicateCheck(promptTrim);
      if (seenPrompts.has(norm)) {
        issues.push({
          index,
          questionId: q.id,
          severity: 'warning',
          code: 'DUPLICATE_QUESTION',
          message: `Câu ${index + 1}: Trùng nội dung với câu ${seenPrompts.get(norm)! + 1}.`,
        });
      } else {
        seenPrompts.set(norm, index);
      }

      for (const msg of findKatexSyntaxIssues(promptTrim)) {
        issues.push({
          index,
          questionId: q.id,
          severity: 'error',
          code: 'INVALID_KATEX',
          message: `Câu ${index + 1} (đề bài): ${msg}`,
        });
      }
    }

    // Validate options & KaTeX inside options
    if (q.type !== 'SHORT_ANSWER') {
      const minOpts = q.type === 'TRUE_FALSE' ? 2 : 2;
      const validOpts = (q.options ?? []).filter((o) => String(o.text ?? '').trim().length > 0);
      if (validOpts.length < minOpts) {
        issues.push({
          index,
          questionId: q.id,
          severity: 'error',
          code: 'FEW_OPTIONS',
          message: `Câu ${index + 1}: Cần ít nhất ${minOpts} đáp án có nội dung.`,
        });
      }

      const seenOpts = new Set<string>();
      for (const opt of validOpts) {
        const optNorm = normalizeForDuplicateCheck(opt.text);
        if (seenOpts.has(optNorm)) {
          issues.push({
            index,
            questionId: q.id,
            severity: 'warning',
            code: 'DUPLICATE_OPTION',
            message: `Câu ${index + 1}: Có hai đáp án trùng nhau ("${opt.text.slice(0, 30)}").`,
          });
        }
        seenOpts.add(optNorm);

        for (const msg of findKatexSyntaxIssues(opt.text)) {
          issues.push({
            index,
            questionId: q.id,
            severity: 'error',
            code: 'INVALID_KATEX',
            message: `Câu ${index + 1} (đáp án "${opt.text.slice(0, 20)}"): ${msg}`,
          });
        }
      }
    }

    // Validate correct answer
    const optionIds = new Set((q.options ?? []).map((o) => o.id));
    if (q.type === 'SINGLE_CHOICE' || q.type === 'TRUE_FALSE') {
      if (!q.correctAnswer || Array.isArray(q.correctAnswer) || !optionIds.has(String(q.correctAnswer))) {
        issues.push({
          index,
          questionId: q.id,
          severity: 'error',
          code: 'MISSING_CORRECT',
          message: `Câu ${index + 1}: Chưa chọn đáp án đúng hợp lệ.`,
        });
      }
    } else if (q.type === 'MULTI_CHOICE') {
      const arr = Array.isArray(q.correctAnswer) ? q.correctAnswer : [];
      const valid = arr.filter((id) => optionIds.has(String(id)));
      if (valid.length === 0) {
        issues.push({
          index,
          questionId: q.id,
          severity: 'error',
          code: 'MISSING_CORRECT',
          message: `Câu ${index + 1}: Chưa chọn ít nhất 1 đáp án đúng.`,
        });
      }
    } else if (q.type === 'SHORT_ANSWER') {
      const arr = Array.isArray(q.correctAnswer) ? q.correctAnswer : [q.correctAnswer];
      const valid = arr.map((s) => String(s ?? '').trim()).filter(Boolean);
      if (valid.length === 0) {
        issues.push({
          index,
          questionId: q.id,
          severity: 'error',
          code: 'MISSING_CORRECT',
          message: `Câu ${index + 1}: Chưa nhập đáp án đúng cho câu tự luận ngắn.`,
        });
      }
    } else if (q.type === 'ORDERING') {
      const arr = Array.isArray(q.correctAnswer) ? q.correctAnswer : [];
      const valid = arr.filter((id) => optionIds.has(String(id)));
      if (valid.length < 2 || valid.length !== optionIds.size) {
        issues.push({
          index,
          questionId: q.id,
          severity: 'error',
          code: 'MISSING_CORRECT',
          message: `Câu ${index + 1}: Thứ tự đúng phải chứa đủ tất cả các mục.`,
        });
      }
    }

    if ((q.source === 'AI_GENERATED' || q.source === 'OCR_IMAGE') && !q.aiReviewed) {
      issues.push({
        index,
        questionId: q.id,
        severity: 'warning',
        code: 'AI_UNREVIEWED',
        message: `Câu ${index + 1}: Câu hỏi từ ${q.source === 'AI_GENERATED' ? 'AI' : 'OCR'} cần giáo viên xác nhận duyệt.`,
      });
    }
  });

  return issues;
}
