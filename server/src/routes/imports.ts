import { Router } from 'express';
import multer from 'multer';
import {
  buildSampleTemplateBuffer,
  parsePdfBuffer,
  parseSpreadsheetBuffer,
  parseTextQuestions,
  parseWordBuffer,
  toGoogleSheetsCsvUrl,
} from '../services/parsers';
import {
  extractQuestionsFromImage,
  generateQuestionsFromLesson,
  MissingApiKeyError,
} from '../services/geminiService';
import { validateQuestions } from '../../../shared/validation';
import { config } from '../config';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 }, // 12MB
});

router.get('/ai-status', (_req, res) => {
  res.json({
    serverKeyConfigured: Boolean(config.geminiApiKey.trim()),
  });
});

// Download sample Excel/CSV template
router.get('/template', (req, res) => {
  const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
  const buf = buildSampleTemplateBuffer(format);
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mau-cau-hoi-phong-tham-tu.csv"');
  } else {
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="mau-cau-hoi-phong-tham-tu.xlsx"');
  }
  res.send(buf);
});

// 1. Parse pasted text
router.post('/text', (req, res) => {
  const rawText = String(req.body?.text ?? '');
  const source = req.body?.source === 'OCR_IMAGE' ? 'OCR_IMAGE' : 'TEXT_PASTE';
  if (!rawText.trim()) {
    res.status(400).json({ error: 'Vui lòng dán nội dung câu hỏi.' });
    return;
  }
  const questions = parseTextQuestions(rawText, source);
  const issues = validateQuestions(questions);
  res.json({ questions, issues });
});

// 2. Parse Excel / CSV upload
router.post('/spreadsheet', upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Vui lòng chọn file Excel (.xlsx/.xls) hoặc CSV.' });
    return;
  }
  try {
    const questions = parseSpreadsheetBuffer(req.file.buffer, 'SPREADSHEET');
    const issues = validateQuestions(questions);
    res.json({ questions, issues });
  } catch (err: any) {
    res.status(400).json({ error: `Không thể đọc file bảng tính: ${err?.message || 'Lỗi định dạng'}` });
  }
});

// 3. Import from public Google Sheets URL
router.post('/gsheet', async (req, res) => {
  const csvUrl = toGoogleSheetsCsvUrl(String(req.body?.url ?? ''));
  if (!csvUrl) {
    res.status(400).json({
      error: 'Đường dẫn Google Sheets không hợp lệ. Vui lòng dán link dạng https://docs.google.com/spreadsheets/d/...',
    });
    return;
  }
  try {
    const resp = await fetch(csvUrl);
    if (!resp.ok) {
      res.status(400).json({
        error: 'Không thể tải Google Sheets. Hãy đảm bảo trang tính đã bật quyền "Bất kỳ ai có đường liên kết đều có thể xem".',
      });
      return;
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    const questions = parseSpreadsheetBuffer(buf, 'GOOGLE_SHEETS');
    const issues = validateQuestions(questions);
    res.json({ questions, issues });
  } catch (err: any) {
    res.status(502).json({ error: `Lỗi kết nối tới Google Sheets: ${err?.message || 'Timeout'}` });
  }
});

// 4. Parse Word (.docx)
router.post('/word', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Vui lòng chọn file Word (.docx).' });
    return;
  }
  try {
    const { text, questions } = await parseWordBuffer(req.file.buffer);
    const issues = validateQuestions(questions);
    res.json({ rawText: text, questions, issues });
  } catch (err: any) {
    res.status(400).json({ error: `Không thể đọc file Word (.docx): ${err?.message || 'Lỗi định dạng'}` });
  }
});

// 5. Parse PDF
router.post('/pdf', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Vui lòng chọn file PDF.' });
    return;
  }
  try {
    const { text, questions } = await parsePdfBuffer(req.file.buffer);
    const issues = validateQuestions(questions);
    res.json({ rawText: text, questions, issues });
  } catch (err: any) {
    res.status(400).json({ error: `Không thể đọc file PDF: ${err?.message || 'Lỗi định dạng'}` });
  }
});

// 6. OCR Image via Gemini Vision (with clean fallback signal to Tesseract.js)
router.post('/ocr', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Vui lòng chọn hoặc chụp ảnh đề thi.' });
    return;
  }
  const customApiKey = String(req.body?.customApiKey ?? '');
  try {
    const result = await extractQuestionsFromImage({
      imageBase64: req.file.buffer.toString('base64'),
      mimeType: req.file.mimetype || 'image/jpeg',
      customApiKey,
    });
    const issues = validateQuestions(result.questions);
    res.json({ ...result, issues, engine: 'gemini' });
  } catch (err: any) {
    if (err instanceof MissingApiKeyError || err?.code === 'MISSING_API_KEY') {
      res.status(422).json({
        code: 'MISSING_API_KEY',
        fallback: 'tesseract',
        error: 'Chưa có GEMINI_API_KEY. Đang chuyển sang nhận diện offline bằng Tesseract.js trên trình duyệt.',
      });
      return;
    }
    res.status(500).json({
      code: 'OCR_FAILED',
      fallback: 'tesseract',
      error: `Gemini OCR gặp lỗi: ${err?.message || 'Không xác định'}. Bạn có thể thử Tesseract.js offline.`,
    });
  }
});

// 7. AI Generate from lesson notes via Gemini
router.post('/ai-generate', async (req, res) => {
  const lessonText = String(req.body?.lessonText ?? '').trim();
  const questionCount = Number(req.body?.questionCount || 8);
  const difficulty = (req.body?.difficulty || 'MEDIUM') as 'EASY' | 'MEDIUM' | 'HARD';
  const subject = String(req.body?.subject || 'Tổng hợp');
  const allowedTypes = Array.isArray(req.body?.allowedTypes) ? req.body.allowedTypes : [];
  const customApiKey = String(req.body?.customApiKey ?? '');

  if (lessonText.length < 20) {
    res.status(400).json({ error: 'Vui lòng dán nội dung giáo án/bài học dài hơn 20 ký tự.' });
    return;
  }
  try {
    const questions = await generateQuestionsFromLesson({
      lessonText,
      questionCount,
      difficulty,
      subject,
      allowedTypes,
      customApiKey,
    });
    const issues = validateQuestions(questions);
    res.json({ questions, issues });
  } catch (err: any) {
    if (err instanceof MissingApiKeyError || err?.code === 'MISSING_API_KEY') {
      res.status(422).json({
        code: 'MISSING_API_KEY',
        error: 'Máy chủ chưa cấu hình GEMINI_API_KEY. Bạn có thể dán Gemini API key cá nhân miễn phí (từ Google AI Studio) vào ô bên trên để tạo câu hỏi ngay.',
      });
      return;
    }
    res.status(500).json({
      error: `Không thể tạo câu hỏi từ AI: ${err?.message || 'Vui lòng kiểm tra API key và thử lại.'}`,
    });
  }
});

export default router;
