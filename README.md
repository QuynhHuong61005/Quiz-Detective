# Phòng Thám Tử — Game ôn tập bài học thời gian thực

**Phòng Thám Tử** là ứng dụng web giúp giáo viên tổ chức buổi ôn tập trực tiếp theo phong cách điều tra vụ án (Cluedo). Học sinh quét mã QR vào chơi dưới 1 phút, không cần cài app hay tạo tài khoản. Trả lời đúng câu hỏi sẽ mở manh mối trong **Sổ tay thám tử** để loại trừ nghi phạm và tìm ra thủ phạm.

## Tính năng nổi bật

- **4 vụ án dựng sẵn** (24 nghi phạm minh họa SVG riêng, thủ phạm đổi ngẫu nhiên mỗi ván).
- **5 dạng câu hỏi chuẩn + KaTeX:** Trắc nghiệm 1 đáp án, Chọn nhiều đáp án, Đúng/Sai, Tự luận ngắn (chuẩn hóa hoa/thường & bỏ dấu tiếng Việt), Sắp xếp thứ tự (kéo-thả & bấm số thứ tự).
- **3 chế độ chơi:** Cá nhân trực tiếp, Theo đội linh hoạt (điểm trung bình công bằng, chia sẻ manh mối chung), Tự luyện Solo.
- **Luật chơi công bằng:** 3 lượt sai (hết lượt điểm = 0 nhưng vẫn mở manh mối & ôn bài), Kính lúp thích ứng từng dạng câu, mốc ≥50% câu đúng để buộc tội thủ phạm.
- **7 nguồn nhập câu hỏi:** Gõ trực tiếp (tự lưu nháp), Dán văn bản, Excel/CSV (+ file mẫu), link Google Sheets công khai, Word (`.docx`), PDF, Chụp ảnh đề giấy OCR (**Gemini Vision** + fallback **Tesseract.js** offline), AI soạn câu hỏi từ giáo án (**Gemini API** + BYOK).
- **Kho dự phòng nạp sẵn:** 3 môn (*Tiếng Anh, Toán tư duy, Lịch sử & Đời sống*) với **~150 câu hỏi** đã kiểm chứng.
- **Lớp học & Chống gian lận:** Server chấm điểm & giữ đồng hồ, đảo đáp án từng máy, khóa phòng, duyệt/đổi/mời ra tên phản cảm, báo chuyển tab, tạm dừng/`+15s` cả phòng + **gia hạn riêng `+15s` từng học sinh**, học sinh báo lỗi đề để giáo viên **sửa & chấm lại tức thì**, chỉ công khai Top 5.
- **Hồ sơ học sinh không cần tài khoản:** Mã Thám tử (`TM-XXXX`) lưu cấp bậc (*Tập sự → Đại thám tử*) và huy hiệu qua nhiều ván.

---

## Chạy ở máy local (Development)

### 1. Chuẩn bị biến môi trường
```bash
cp .env.example .env
```

### 2. Khởi chạy PostgreSQL local (bằng Docker Compose)
```bash
docker compose up -d
```

### 3. Cài đặt & nạp dữ liệu mẫu
```bash
npm install
npm --prefix client install
npx prisma db push
npm run db:seed
```

### 4. Chạy dev (backend `:3001` + frontend `:5173`)
```bash
npm run dev
```

Tài khoản giáo viên mẫu sau khi seed:
- **Email:** `giaovien@phongthamtu.vn`
- **Mật khẩu:** `ThamTu123!`

> Bạn cũng có thể bấm **"Mở phòng nhanh (không cần đăng nhập)"** ngay ở trang chủ để trải nghiệm tức thì.

---

## Chuyển sang Supabase PostgreSQL miễn phí

1. Tạo project miễn phí tại [supabase.com](https://supabase.com).
2. Vào **Project Settings → Database → Connection string → Transaction pooler (port 6543)**.
3. Sao chép chuỗi kết nối và dán vào biến `DATABASE_URL` (thêm `?pgbouncer=true&connection_limit=5` ở cuối).
4. Chạy schema và dữ liệu mẫu lên Supabase:
   ```bash
   DATABASE_URL="postgresql://..." npx prisma db push
   DATABASE_URL="postgresql://..." npm run db:seed
   ```

---

## Deploy lên Render (1 Web Service miễn phí)

Repo đã có sẵn file [render.yaml](render.yaml). Chỉ cần:
1. Đẩy code lên GitHub.
2. Vào Render → **New → Blueprint** và chọn repo này.
3. Điền biến môi trường:
   - `DATABASE_URL`: chuỗi kết nối Supabase PostgreSQL (ở bước trên).
   - `GEMINI_API_KEY` *(tùy chọn)*: key miễn phí từ [Google AI Studio](https://aistudio.google.com/apikey) để bật AI soạn đề & Gemini Vision OCR (nếu bỏ trống, OCR tự động dùng Tesseract.js offline trên trình duyệt).
4. Render tự build cả frontend & backend vào chung 1 dịch vụ (không lỗi CORS, nhẹ RAM) và kiểm tra sức khỏe qua `/api/health`.

---

## Lệnh kiểm tra

```bash
npm test       # Chạy unit tests (chấm điểm, Kính lúp, live re-grade, Cluedo, parsers, kaTeX)
npm run build  # Biên dịch Prisma + TypeScript server + Vite client
```
