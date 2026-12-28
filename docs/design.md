# Phòng Thám Tử — Bản thiết kế sản phẩm đã chốt

Ngày chốt: 28/12/2026

## 1. Mục tiêu & Phạm vi
Web game ôn tập thời gian thực **Phòng Thám Tử** (đầy đủ cả 3 giai đoạn), 100% tiếng Việt, tối ưu điện thoại cho học sinh và sắc nét trên máy chiếu cho giáo viên.

- **Phong cách hình ảnh:** *Hồ sơ Thám tử Hiện đại — Sáng ấm & Sinh động* (nền giấy sổ tay kem `#FAF6EE`, xanh navy `#1B2A4A`, vàng hổ phách `#D97706`, dấu đóng đỏ `#B91C1C`), minh họa SVG riêng cho 24 nghi phạm của 4 vụ án.
- **Trợ năng:** Phóng to chữ (3 mức), chế độ Tương phản cao, đọc câu hỏi bằng giọng nói trình duyệt (Web Speech API), icon + ký hiệu + màu sắc, mặc định tắt âm thanh trên máy học sinh.

## 2. Cơ chế Vụ án & Chế độ chơi
- **4 vụ án dựng sẵn (Cluedo-style):** *Mất cổ vật bảo tàng*, *Bí ẩn thư viện*, *Vụ án phòng thí nghiệm*, *Bí ẩn đêm hội trường*. Mỗi vụ 6 nghi phạm với 5 thuộc tính phân biệt rõ ràng. Mỗi ván máy chủ chọn ngẫu nhiên 1 thủ phạm; trả lời đúng mở manh mối loại trừ dần; học sinh tự đánh dấu loại trừ trong **Sổ tay thám tử**.
- **3 chế độ chơi:**
  1. Cá nhân trực tiếp (quét QR / mã phòng < 1 phút).
  2. Theo đội linh hoạt (mỗi bạn 1 máy ghép vào đội hoặc chung 1 máy; manh mối chia sẻ trong đội; điểm đội tính **trung bình** để công bằng khi sĩ số lệch nhau).
  3. Tự luyện Solo (dùng kho dự phòng hoặc bộ đề công khai).

## 3. 5 Dạng câu hỏi & Luật chơi
- **5 dạng câu hỏi:** `SINGLE_CHOICE`, `MULTI_CHOICE`, `TRUE_FALSE`, `SHORT_ANSWER` (nhiều đáp án đúng, chuẩn hóa hoa/thường & khoảng trắng, tùy chọn bỏ dấu tiếng Việt), `ORDERING` (kéo-thả + bấm số thứ tự). Hỗ trợ công thức toán/khoa học KaTeX.
- **Chấm điểm (all-or-nothing):** Đúng +100đ, thưởng tốc độ tối đa +50đ, buộc tội đúng +200đ (khi đúng ≥ 50% số câu hỏi). Bằng điểm xét số câu đúng → tổng thời gian.
- **3 lượt sai:** Hết 3 lượt sai thì điểm câu hỏi sau = 0 và không cộng 200đ buộc tội, nhưng vẫn chơi tiếp, vẫn mở manh mối và vẫn tính mốc ≥ 50% để buộc tội nhận danh hiệu phá án.
- **Quyền Kính lúp (1 lần/ván):** Thích ứng từng dạng (Trắc nghiệm: ẩn 2 sai; Chọn nhiều: ẩn 1–2 sai; Tự luận ngắn: hé lộ chữ đầu + độ dài / gợi ý; Sắp xếp: ghim 1 vị trí đúng; Đúng/Sai: vô hiệu).

## 4. Nguồn câu hỏi & Xem trước
- **7 nguồn nhập:** Gõ trực tiếp (tự lưu nháp), Dán văn bản, Excel/CSV (kèm file mẫu), link Google Sheets công khai, Word (`.docx`), PDF, Chụp ảnh OCR (Gemini Vision + fallback Tesseract.js offline), AI soạn từ giáo án (Gemini API qua `GEMINI_API_KEY` + nhập key riêng, bắt buộc duyệt).
- **Màn hình xem trước:** Đánh dấu câu thiếu đáp án, câu trùng lặp, lỗi cú pháp KaTeX.
- **Kho dự phòng:** 3 môn (*Tiếng Anh, Toán tư duy, Lịch sử & Đời sống*) × ~50 câu (~150 câu phủ đủ 5 dạng).

## 5. Lớp học thời gian thực, Chống gian lận, Tài khoản & Deploy
- Server nắm đáp án, đồng hồ, chấm điểm; đảo đáp án từng máy; khóa phòng, lọc/đổi/mời ra tên phản cảm; báo chuyển tab (không tự đuổi).
- Tạm dừng/tiếp tục phòng; quét lại QR giữ nguyên điểm & câu hiện tại; tự gửi lại câu trả lời khi có mạng; tùy chọn cho vào trễ.
- Nút `+15s` cả phòng + cờ `Gia hạn riêng (+15s)` từng học sinh; tự chốt sớm khi cả phòng đã nộp.
- Học sinh báo lỗi câu hỏi → giáo viên sửa đáp án → hệ thống chấm lại tức thì toàn bộ điểm/manh mối/xếp hạng.
- Chỉ công khai Top 5, mỗi người xem riêng thứ hạng của mình.
- Giáo viên: Email + Mật khẩu trong PostgreSQL + nút "Mở phòng nhanh không cần đăng nhập"; thư viện chia sẻ & nhân bản; báo cáo sau ván (câu sai nhiều, học sinh cần hỗ trợ, xuất CSV, xóa dữ liệu lớp).
- Học sinh: Không cần tài khoản, tự nhận Mã Thám tử ngắn giữ cấp bậc (*Tập sự → Đại thám tử*), huy hiệu và khen tiến bộ.
- Deploy: 1 Render Web Service (`render.yaml`), PostgreSQL local / Supabase PostgreSQL qua biến `DATABASE_URL`.
