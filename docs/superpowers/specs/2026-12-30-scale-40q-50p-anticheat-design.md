# Thiết kế: Tối ưu 40 câu hỏi / 50 người chơi (Khám phá 2D, Render Free) & Chống nhắc bài

- **Ngày:** 2026-12-30
- **Trạng thái:** Chờ phê duyệt
- **Môi trường mục tiêu:** Render Web Service gói miễn phí (`plan: free` — 0.1 CPU, 512MB RAM) + PostgreSQL

## 1. Mục tiêu
1. Chạy mượt chế độ **Khám phá 2D (Exploration)** với **40 câu hỏi** và **50 người chơi đồng thời** trong cùng 1 phòng trên Render Free.
2. Giữ đủ **40 điểm chứng cứ riêng biệt** trên bản đồ, không bị xếp chồng lên nhau.
3. Chặn 3 kiểu nhắc bài phổ biến trong phòng đông người:
   - Nói/nhắn nội dung đáp án & vị trí câu hỏi cho nhau.
   - Ngồi cạnh nhìn màn hình chọn giống hệt.
   - Dồn quanh bạn học giỏi dựa vào tên / tiến độ / Top 5 để bám theo hỏi bài.

## 2. Không làm trong phạm vi này (Non-goals)
- Không tách sang Redis / nhiều server ngang (vẫn chạy gọn trên 1 instance Render Free).
- Không viết lại toàn bộ giao thức Socket.IO sang event-driven hoàn toàn.
- Không thay đổi chế độ Cổ điển (Classic) ngoài các cải tiến dùng chung (`batch flush` DB, `finishGame` song song có kiểm soát).

## 3. Các phương án đã cân nhắc
- **Phương án A (Đã chọn):** Tối ưu đúng điểm nghẽn trên kiến trúc `RoomManager` + Socket.IO hiện tại (delta peers tick, tách dữ liệu tĩnh/động + gom nhịp broadcast, phân bố lại 40 tọa độ không chồng chéo, hàng đợi ghi DB nền, và chống gian lận theo từng người). Nhẹ, ít rủi ro, hợp Render Free.
- **Phương án B:** Viết lại hoàn toàn sang event-driven thuần với hàng chục sự kiện nhỏ — mở rộng lớn hơn nhưng thay đổi quá rộng, dễ lệch trạng thái khi reconnect.
- **Phương án C:** Chỉ throttle `peers` và sửa 40 hotspot — chưa đủ vì vẫn phát sinh ~100.000 full snapshot khi 50 người trả lời 40 câu và vẫn nghẽn DB trên Render Free.

## 4. Thiết kế chi tiết

### 4.1. Phân bố 40 điểm chứng cứ không chồng chéo
- Nâng cấp `buildHotspotAssignments()` trong [roomManager.ts](file:///media/tony/my_volume/Game/Quiz-Detective/server/src/services/roomManager.ts#L123-L148):
  - Từ danh sách phòng và điểm gốc trong `DetectiveCase`, sinh đủ vị trí hợp lệ nằm trong ranh giới bản đồ, tránh tường/vật cản (tái sử dụng kiểm tra va chạm hiện có) và giữ khoảng cách tối thiểu giữa các hotspot (mục tiêu ≥ 48–60px trên map).
  - Nếu câu hỏi nhiều hơn số hotspot gốc (ví dụ 40 câu trên ~10–12 điểm gốc), trải đều theo vòng/lưới an toàn quanh khu vực các phòng thay vì chỉ cộng `±34px / ±24px` chồng lặp tại đúng một chỗ.
  - Có fallback rõ ràng để luôn đảm bảo không mất câu hỏi nào và không bị kẹt ngoài tường.

### 4.2. Chống nhắc bài & chống gian lận trong phòng 50 người
1. **Xáo trộn ánh xạ `hotspot → question` theo từng `player.id` (deterministic):**
   - Dùng seed ổn định từ `(roomCode, player.id)` để tạo hoán vị riêng của 40 câu hỏi vào 40 vị trí trên bản đồ (không tốn thêm bộ nhớ lớn; vẫn giữ được ánh xạ đúng khi người chơi reconnect).
   - Kết hợp với `shuffleOptionsForPlayer()` đã có (đảo thứ tự đáp án A/B/C/D).
   - Kết quả: 2 bạn ngồi cạnh mở cùng 1 điểm chứng cứ sẽ nhận 2 câu hỏi khác nhau và thứ tự đáp án khác nhau.
   - Đảm bảo `openHotspot`, `answerHotspot`, `unlockHotspotWithKey`, `useMagnifierForQuestion`, và `buildPlayerSnapshot` đều dùng chung hàm tra cứu `getPlayerHotspotQuestion(room, player, hotspotId)` để không lệch câu hỏi.
2. **Ẩn lời giải (`explanation`) trong suốt lúc đang chơi:**
   - Trong `answerHotspot`, khi `phase === 'EXPLORING'`, không trả `explanation` (kể cả khi trả lời đúng). Chỉ báo đúng/sai, điểm cộng và manh mối vụ án mở được.
   - Toàn bộ lời giải chi tiết vẫn hiển thị đầy đủ khi `phase === 'FINISHED'` (tổng kết).
3. **Ẩn thông tin nhận diện & tiến độ của người chơi khác trong lúc chơi (phía học sinh):**
   - Trong sự kiện gửi cho học sinh (`room:peers` / `room:peers_delta` và `room:player_state`):
     - Ẩn `displayName` (hoặc không gửi tên), ẩn `correctCount` và `finished` của người chơi khác khi đang trong `EXPLORING`.
     - Chỉ gửi `{ id, avatarId, x, y, teamId }` cho màn hình học sinh.
     - Ẩn bảng xếp hạng **Top 5** trên màn hình học sinh khi `phase === 'EXPLORING'` (giữ lại ở `FINISHED`).
   - Màn hình **Giáo viên (Host)** vẫn nhận đầy đủ tên, `correctCount`, `finished`, điểm số và bảng xếp hạng theo thời gian thực.
4. **Chống tra Google / AI (chặn copy + bắt rời màn hình/chia đôi cửa sổ + trừ điểm):**
   - Trên khung câu hỏi của học sinh ([PlayRoomPage.tsx](file:///media/tony/my_volume/Game/Quiz-Detective/client/src/pages/PlayRoomPage.tsx)): vô hiệu hóa bôi đen (`user-select: none`), chặn `copy`, `cut`, `contextmenu` và phím tắt copy (`Ctrl/Cmd+C`).
   - Bắt cả `document.visibilitychange` (chuyển tab) **và** `window.blur` (chia đôi màn hình / Alt-Tab sang ứng dụng khác):
     - Áp dụng **grace period 3 giây**: nếu quay lại trong ≤ 3 giây (ví dụ lỡ chạm thông báo trên điện thoại) thì bỏ qua, không tính vi phạm.
     - Nếu rời màn hình **> 3 giây**, gửi `player:tab_switch` lên server:
       - **Lần 1:** hiện cảnh báo nhẹ cho học sinh + báo lên bảng cảnh báo của Host.
       - **Từ lần thứ 2 trở đi:** hiện cảnh báo + **trừ 50 điểm** (sàn 0, không để điểm âm) + gắn cờ đỏ trên màn hình Host.
     - Có cơ chế chống đếm trùng nếu `blur` và `visibilitychange` bắn cùng lúc trong 1 lần rời màn hình.
5. **Giới hạn thời gian bắt buộc cho từng câu khi mở điểm chứng cứ (`EXPLORING`):**
   - Đồng hồ tính theo giờ server từ thời điểm `hotspotOpenedAt` lần đầu mở (đóng modal rồi mở lại **không reset giờ**).
   - Server trả thêm `expiresAtMs` trong `openHotspot` để client hiện thanh đếm ngược.
   - Khi hết giờ (`now > expiresAtMs + 1500ms` grace mạng, hoặc client báo hết giờ):
     - Tự đóng câu hỏi và **khóa điểm chứng cứ 60 giây** (học sinh có thể dùng Chìa khóa để mở ngay hoặc chờ hết 60s để làm lại với lượt giờ mới).
     - **Không cộng vào `wrongCount`** (không bị phạt nặng về ngưỡng `maxMistakes`).
     - Khi hết khóa 60s hoặc mở bằng Chìa khóa, xóa `hotspotOpenedAt` cũ để lượt làm lại có đủ thời gian mới.
6. **Thủ phạm & bộ manh mối vụ án riêng (chống rỉ tai tên thủ phạm):**
   - **Chế độ Cá nhân (`INDIVIDUAL`):** mỗi học sinh được gán ngẫu nhiên (deterministic theo `(roomCode, player.id)`) 1 `culpritId` riêng trong danh sách nghi phạm của vụ án, kèm `suspectStatements`, `evidenceOptions`, và `cluesPool` tương ứng với thủ phạm của riêng em đó.
   - **Chế độ Đội (`TEAM`):** mỗi đội được gán 1 `culpritId` riêng (các thành viên cùng đội dùng chung thủ phạm và gộp chung manh mối của đội; khác đội khác thủ phạm).
   - Khi `submitExplorationAccusation` / `submitAccusation`, chấm đúng/sai theo đúng `culpritId` của học sinh (hoặc của đội).
   - Khi `FINISHED`:
     - Màn hình học sinh hiển thị đúng thủ phạm và lời kết vụ án của riêng em đó (hoặc của đội mình).
     - Màn hình Host hiển thị thống kê tỉ lệ phá án đúng, ghi chú kịch bản thủ phạm cá nhân hóa, và hiển thị thủ phạm của từng học sinh trong bảng kết quả.

### 4.3. Giảm tải CPU & băng thông cho Render Free (0.1 CPU, 512MB RAM)
1. **Gom nhịp `peers` dạng delta (250ms / 4 lần/giây):**
   - `movePlayer()` chỉ cập nhật `posX/posY` trong RAM và đánh dấu `dirtyPeerIds.add(player.id)` (không emit ngay).
   - Mỗi phòng có 1 timer nhẹ chạy mỗi **250ms** (chỉ chạy khi `phase === 'EXPLORING'`): nếu có thay đổi, gom thành 1 gói nhỏ `room:peers_delta` chỉ chứa các người vừa di chuyển rồi gửi 1 lần cho phòng:
     - Gói gửi cho học sinh **lược bỏ** tên/`correctCount`/`finished`.
     - Gói gửi cho Host có đủ thông tin tiến độ.
   - Khi học sinh mới vào / reconnect vẫn nhận đủ danh sách `peers` ban đầu.
   - Trên [CrimeSceneMap.tsx](file:///media/tony/my_volume/Game/Quiz-Detective/client/src/components/CrimeSceneMap.tsx), nội suy vị trí (lerp/CSS transition hoặc animation frame) để 4 lần/giây vẫn nhìn mượt.
2. **Tách dữ liệu tĩnh/động & gom nhịp broadcast snapshot:**
   - Gói `room:player_state` gửi liên tục sẽ tránh nhồi lại `caseData` nặng nếu client đã có (hoặc tách event tĩnh `room:static_case` gửi 1 lần lúc join/reconnect).
   - Gom nhịp `emitChange(room)` (debounce/throttle ~300–400ms) cho các sự kiện thay đổi chung (Host dashboard, điểm tổng), trong khi người vừa bấm trả lời/nhặt chìa/mở khóa vẫn nhận kết quả ngay qua Socket ACK callback.
   - `buildHostSnapshot` không gửi lại dữ liệu thừa như `questionSummaries` trên mỗi lần cập nhật nhỏ; lịch sử `answers` chỉ cập nhật khi cần.

### 4.4. Hàng đợi ghi DB nền (Batched Persistence Queue)
- Khi người chơi trả lời câu hỏi (`answerHotspot` / `submitAnswer`) hoặc đổi tab (`tab_switch`):
  - Cập nhật trạng thái điểm/manh mối/đúng sai trong RAM ngay lập tức và trả ACK tức thì cho học sinh.
  - Đưa thay đổi (`ParticipantAnswer` upsert + `SessionParticipant` update) vào hàng đợi bẩn trong RAM của phòng (`pendingAnswerWrites`, `pendingParticipantWrites` — deduplicate theo khóa).
  - Timer nền chạy mỗi **750ms–1000ms** xả hàng đợi theo lô nhỏ (concurrency giới hạn để không quá tải pool kết nối PostgreSQL của Render Free).
- Khi gọi `finishGame()`:
  - **Flush bắt buộc** toàn bộ hàng đợi còn tồn trước khi chốt hạng.
  - Gộp truy vấn cập nhật `DetectiveProfile` và `SessionParticipant` (prefetch danh sách profile bằng 1 query `where: { code: { in: [...] } }`, cập nhật theo batch song song nhỏ thay vì vòng lặp tuần tự 150 query).
  - Lưu ý đánh đổi đã thống nhất: nếu server sập đột ngột giữa chừng có thể mất tối đa ~1 giây dữ liệu chưa kịp xả.

## 5. Tiêu chí kiểm chứng sau khi triển khai
1. Unit test cho:
   - 40 hotspot sinh ra không trùng nhau, nằm trong biên bản đồ, không mắc vào tường.
   - 2 người chơi khác nhau có ánh xạ `hotspot → question` khác nhau, và luôn nhất quán khi mở/trả lời/mở khóa/dùng kính lúp.
   - Trong `EXPLORING`, payload gửi học sinh không chứa `explanation`, không chứa `displayName`/`correctCount` của người khác, và không chứa `top5`.
   - Rời màn hình: lần 1 chỉ cảnh báo, từ lần 2 trừ 50 điểm (không âm điểm); hết giờ câu hỏi trong `EXPLORING` khóa 60s và không tăng `wrongCount`, đóng mở lại không reset giờ.
   - Thủ phạm riêng: ở `INDIVIDUAL` mỗi học sinh có `culpritId` & `cluesPool` riêng và chấm buộc tội theo đúng `culpritId` đó; ở `TEAM` cùng đội chung thủ phạm, khác đội khác thủ phạm.
   - Hàng đợi ghi DB nền deduplicate đúng và `finishGame()` flush sạch toàn bộ trước khi chốt.
2. Load test / script giả lập **50 kết nối Socket.IO + 40 câu hỏi** cùng di chuyển và trả lời:
   - Đo số gói tin/giây, kích thước payload trung bình, RAM sử dụng và độ trễ ACK.
   - Xác nhận không có lỗi crash, không lệch điểm giữa RAM và DB sau khi kết thúc ván.
3. Kiểm tra bằng `npm run build` và toàn bộ test suite hiện có.

## 6. Ghi chú triển khai để lại cho bước lập kế hoạch
- Khoảng cách tối thiểu giữa các hotspot (48px/56px/60px) sẽ tinh chỉnh dựa trên kích thước thực tế từng map trong [cases.ts](file:///media/tony/my_volume/Game/Quiz-Detective/prisma/seedData/cases.ts).
- Ngưỡng debounce/tick (250ms cho `peers_delta`, 350ms cho Host snapshot, 800ms cho DB flush) giữ dưới dạng hằng số dễ chỉnh.
