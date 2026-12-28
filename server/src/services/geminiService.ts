import { GoogleGenAI } from '@google/genai';
import { config } from '../config';
import type { QuestionData, QuestionSource, QuestionType } from '../../../shared/types';

function makeId(prefix = 'ai'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export class MissingApiKeyError extends Error {
  code = 'MISSING_API_KEY';
  constructor(message = 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.') {
    super(message);
  }
}

function getEffectiveKey(customKey?: string): string {
  const k = (customKey || '').trim() || config.geminiApiKey.trim();
  if (!k) throw new MissingApiKeyError();
  return k;
}

function safeParseJsonArray(rawText: string): any[] {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.questions)) return parsed.questions;
    return [];
  } catch {
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start >= 0 && end > start) {
      const sliced = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(sliced)) return sliced;
    }
    return [];
  }
}

function normalizeAiQuestion(raw: any, source: QuestionSource): QuestionData | null {
  const prompt = String(raw?.prompt ?? '').trim();
  if (!prompt) return null;

  const allowedTypes: QuestionType[] = [
    'SINGLE_CHOICE',
    'MULTI_CHOICE',
    'TRUE_FALSE',
    'SHORT_ANSWER',
    'ORDERING',
  ];
  const type: QuestionType = allowedTypes.includes(raw?.type)
    ? raw.type
    : 'SINGLE_CHOICE';

  let options: Array<{ id: string; text: string }> = [];
  if (type === 'TRUE_FALSE') {
    options = [
      { id: 'true', text: 'Đúng' },
      { id: 'false', text: 'Sai' },
    ];
  } else if (type !== 'SHORT_ANSWER' && Array.isArray(raw?.options)) {
    options = raw.options
      .map((opt: any, i: number) => {
        if (typeof opt === 'string') {
          return { id: `opt_${i}`, text: opt.trim() };
        }
        return {
          id: String(opt?.id || `opt_${i}`).trim(),
          text: String(opt?.text ?? '').trim(),
        };
      })
      .filter((o: any) => o.text.length > 0);
  }

  let correctAnswer: string | string[] = '';
  if (type === 'TRUE_FALSE') {
    const v = String(raw?.correctAnswer ?? '').toLowerCase();
    correctAnswer = v === 'true' || v === 'đúng' || v === 'dung' ? 'true' : 'false';
  } else if (type === 'SHORT_ANSWER') {
    correctAnswer = Array.isArray(raw?.correctAnswer)
      ? raw.correctAnswer.map((s: any) => String(s).trim()).filter(Boolean)
      : String(raw?.correctAnswer ?? '')
          .split(/[\/|;]/)
          .map((s) => s.trim())
          .filter(Boolean);
  } else if (type === 'MULTI_CHOICE' || type === 'ORDERING') {
    const arr = Array.isArray(raw?.correctAnswer) ? raw.correctAnswer : [];
    correctAnswer = arr.map((v: any) => {
      const s = String(v).trim();
      if (options.some((o) => o.id === s)) return s;
      const idx = Number(s);
      if (Number.isInteger(idx) && options[idx]) return options[idx].id;
      const matched = options.find((o) => o.text.toLowerCase() === s.toLowerCase());
      return matched ? matched.id : s;
    });
  } else {
    const s = String(raw?.correctAnswer ?? '').trim();
    if (options.some((o) => o.id === s)) correctAnswer = s;
    else {
      const matched = options.find((o) => o.text.toLowerCase() === s.toLowerCase());
      correctAnswer = matched ? matched.id : options[0]?.id ?? '';
    }
  }

  return {
    id: makeId(source === 'OCR_IMAGE' ? 'ocr' : 'ai'),
    type,
    prompt,
    options,
    correctAnswer,
    ignoreDiacritics: true,
    explanation: String(raw?.explanation ?? '').trim(),
    hintText: String(raw?.hintText ?? '').trim(),
    isCalculation: Boolean(raw?.isCalculation),
    source,
    aiReviewed: false, // Teacher MUST review AI/OCR questions before saving/playing
  };
}

export async function generateQuestionsFromLesson(params: {
  lessonText: string;
  questionCount: number;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  subject: string;
  allowedTypes: QuestionType[];
  customApiKey?: string;
}): Promise<QuestionData[]> {
  const apiKey = getEffectiveKey(params.customApiKey);
  const ai = new GoogleGenAI({ apiKey });

  const typesList = params.allowedTypes.length > 0
    ? params.allowedTypes.join(', ')
    : 'SINGLE_CHOICE, MULTI_CHOICE, TRUE_FALSE, SHORT_ANSWER, ORDERING';

  const prompt = `Bạn là giáo viên giỏi chuyên biên soạn câu hỏi ôn tập bằng tiếng Việt cho trò chơi học tập "Phòng Thám Tử".
Hãy dựa vào nội dung giáo án/bài học bên dưới để tạo đúng ${Math.min(25, Math.max(3, params.questionCount))} câu hỏi.
- Môn học: ${params.subject}
- Độ khó: ${params.difficulty}
- Các dạng câu hỏi được phép dùng: ${typesList}
- Nếu có công thức Toán/Lý/Hóa, dùng cú pháp KaTeX inline $...$.
- CHỈ trả về JSON array hợp lệ (không kèm văn bản giải thích ngoài JSON).

Cấu trúc mỗi phần tử trong JSON array:
{
  "type": "SINGLE_CHOICE" | "MULTI_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "ORDERING",
  "prompt": "Nội dung câu hỏi tiếng Việt",
  "options": [{"id": "opt_0", "text": "..."}, {"id": "opt_1", "text": "..."}], // TRUE_FALSE dùng id "true"/"false"; SHORT_ANSWER để []
  "correctAnswer": "opt_0" | ["opt_0", "opt_2"] | "true" | ["đáp án chấp nhận"],
  "explanation": "Giải thích ngắn gọn giúp học sinh hiểu bài",
  "hintText": "Gợi ý ngắn nếu là SHORT_ANSWER",
  "isCalculation": false
}

NỘI DUNG BÀI HỌC:
${params.lessonText.slice(0, 12000)}`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: prompt,
  });

  const rawText = response.text || '';
  const items = safeParseJsonArray(rawText);
  return items
    .map((item) => normalizeAiQuestion(item, 'AI_GENERATED'))
    .filter((q): q is QuestionData => q !== null);
}

export async function extractQuestionsFromImage(params: {
  imageBase64: string;
  mimeType: string;
  customApiKey?: string;
}): Promise<{ text: string; questions: QuestionData[] }> {
  const apiKey = getEffectiveKey(params.customApiKey);
  const ai = new GoogleGenAI({ apiKey });

  const prompt = `Hãy đọc chính xác toàn bộ câu hỏi trong ảnh đề thi/bài tập tiếng Việt này (giữ nguyên công thức toán dưới dạng KaTeX inline $...$).
Trả về duy nhất JSON array gồm các câu hỏi theo cấu trúc:
{
  "type": "SINGLE_CHOICE" | "MULTI_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "ORDERING",
  "prompt": "Nội dung câu hỏi",
  "options": [{"id": "opt_0", "text": "..."}, ...],
  "correctAnswer": "opt_0" hoặc ["opt_0","opt_1"] hoặc ["đáp án"] (nếu ảnh không ghi đáp án thì suy luận đáp án đúng nhất hoặc để ""),
  "explanation": "Giải thích ngắn nếu cần",
  "isCalculation": false
}
Chỉ trả về JSON array hợp lệ, không thêm lời dẫn.`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      {
        inlineData: {
          mimeType: params.mimeType || 'image/jpeg',
          data: params.imageBase64,
        },
      },
      prompt,
    ],
  });

  const rawText = response.text || '';
  const items = safeParseJsonArray(rawText);
  const questions = items
    .map((item) => normalizeAiQuestion(item, 'OCR_IMAGE'))
    .filter((q): q is QuestionData => q !== null);

  return { text: rawText, questions };
}
