import type { SeedQuizSet } from './englishQuestions';
import type { QuestionData } from '../../shared/types';

const sc = (
  prompt: string,
  options: [string, string, string, string],
  correctIdx: number,
  explanation: string,
): Omit<QuestionData, 'id'> => ({
  type: 'SINGLE_CHOICE',
  prompt,
  options: options.map((text, i) => ({ id: `opt_${i}`, text })),
  correctAnswer: `opt_${correctIdx}`,
  explanation,
  source: 'BUILTIN',
  aiReviewed: true,
});

const mc = (
  prompt: string,
  options: string[],
  correctIdxs: number[],
  explanation: string,
): Omit<QuestionData, 'id'> => ({
  type: 'MULTI_CHOICE',
  prompt,
  options: options.map((text, i) => ({ id: `opt_${i}`, text })),
  correctAnswer: correctIdxs.map((i) => `opt_${i}`),
  explanation,
  source: 'BUILTIN',
  aiReviewed: true,
});

const tf = (
  prompt: string,
  isTrue: boolean,
  explanation: string,
): Omit<QuestionData, 'id'> => ({
  type: 'TRUE_FALSE',
  prompt,
  options: [
    { id: 'true', text: 'Đúng' },
    { id: 'false', text: 'Sai' },
  ],
  correctAnswer: isTrue ? 'true' : 'false',
  explanation,
  source: 'BUILTIN',
  aiReviewed: true,
});

const sa = (
  prompt: string,
  accepted: string[],
  explanation: string,
  hintText = '',
): Omit<QuestionData, 'id'> => ({
  type: 'SHORT_ANSWER',
  prompt,
  options: [],
  correctAnswer: accepted,
  ignoreDiacritics: true,
  hintText,
  explanation,
  source: 'BUILTIN',
  aiReviewed: true,
});

const ord = (
  prompt: string,
  itemsInCorrectOrder: string[],
  explanation: string,
): Omit<QuestionData, 'id'> => ({
  type: 'ORDERING',
  prompt,
  options: itemsInCorrectOrder.map((text, i) => ({ id: `ord_${i}`, text })),
  correctAnswer: itemsInCorrectOrder.map((_, i) => `ord_${i}`),
  explanation,
  source: 'BUILTIN',
  aiReviewed: true,
});

export const HISTORY_LIFE_QUIZZES: SeedQuizSet[] = [
  {
    title: 'Lịch sử & Đời sống 1: Dòng chảy Lịch sử Việt Nam',
    description: '13 câu ôn tập các mốc son lịch sử hào hùng từ thời Lý đến thế kỷ XX.',
    subject: 'Lịch sử & Đời sống',
    grade: 'THCS (6-9)',
    topic: 'Lịch sử Việt Nam',
    difficulty: 'EASY',
    questions: [
      sc('Ai là người dời đô từ Hoa Lư về Thăng Long năm 1010?', ['Lý Công Uẩn', 'Ngô Quyền', 'Đinh Bộ Lĩnh', 'Trần Hưng Đạo'], 0, 'Vua Lý Thái Tổ (Lý Công Uẩn) ban Chiếu dời đô năm 1010.'),
      sc('Chiến thắng Bạch Đằng năm 938 do ai lãnh đạo?', ['Hai Bà Trưng', 'Ngô Quyền', 'Lê Lợi', 'Quang Trung'], 1, 'Ngô Quyền đánh tan quân Nam Hán trên sông Bạch Đằng năm 938.'),
      sc('Tác phẩm "Hịch tướng sĩ" là của vị tướng nào?', ['Lý Thường Kiệt', 'Trần Quốc Tuấn', 'Nguyễn Trãi', 'Phan Bội Châu'], 1, 'Trần Hưng Đạo (Trần Quốc Tuấn) viết Hịch tướng sĩ trước kháng chiến chống Nguyên Mông.'),
      sc('Bác Hồ đọc Tuyên ngôn Độc lập ngày 2/9/1945 tại đâu?', ['Quảng trường Ba Đình', 'Bến Nhà Rồng', 'Pác Bó', 'Tân Trào'], 0, 'Sự kiện lịch sử diễn ra tại Quảng trường Ba Đình, Hà Nội.'),
      mc('Chọn TẤT CẢ các chiến thắng diễn ra trên sông Bạch Đằng trong lịch sử Việt Nam:', ['Năm 938 (Ngô Quyền)', 'Năm 981 (Lê Hoàn)', 'Năm 1288 (Trần Hưng Đạo)', 'Năm 1789 (Quang Trung)'], [0, 1, 2], 'Năm 1789 là chiến thắng Ngọc Hồi – Đống Đa.'),
      tf('Quang Trung – Nguyễn Huệ đại phá quân Thanh vào mùa xuân năm Kỷ Dậu 1789.', true, 'Đúng, dịp Tết Kỷ Dậu 1789.'),
      tf('Triều đại phong kiến cuối cùng của Việt Nam là nhà Trần.', false, 'Triều đại phong kiến cuối cùng là nhà Nguyễn (1802–1945).'),
      sa('Quốc hiệu đầu tiên của nước ta thời các vua Hùng là gì?', ['Van Lang', 'Văn Lang'], 'Thời Hùng Vương quốc hiệu là Văn Lang.', '2 từ'),
      sa('Thành phố nào từng là kinh đô của triều Nguyễn?', ['Hue', 'Huế'], 'Cố đô Huế là kinh đô triều Nguyễn suốt 143 năm.', '1 từ ở miền Trung'),
      ord('Sắp xếp các sự kiện lịch sử theo thứ tự THỜI GIAN tăng dần:', ['Chiến thắng Bạch Đằng (938)', 'Dời đô về Thăng Long (1010)', 'Khởi nghĩa Lam Sơn thắng lợi (1428)', 'Chiến thắng Điện Biên Phủ (1954)'], '938 → 1010 → 1428 → 1954.'),
      sc('Người viết "Bình Ngô đại cáo" là ai?', ['Nguyễn Du', 'Nguyễn Trãi', 'Hồ Xuân Hương', 'Cao Bá Quát'], 1, 'Nguyễn Trãi soạn thảo thay lời Lê Lợi năm 1428.'),
      sc('Ngày 5/6/1911, người thanh niên Nguyễn Tất Thành ra đi tìm đường cứu nước từ đâu?', ['Cảng Hải Phòng', 'Bến Nhà Rồng', 'Cảng Đà Nẵng', 'Pác Bó'], 1, 'Bến cảng Nhà Rồng (Sài Gòn).'),
      sa('Chiến dịch lịch sử năm 1954 được gọi là "lừng lẫy năm châu, chấn động địa cầu" diễn ra ở đâu?', ['Dien Bien Phu', 'Điện Biên Phủ'], 'Chiến thắng Điện Biên Phủ ngày 7/5/1954.', '3 từ'),
    ],
  },
  {
    title: 'Lịch sử & Đời sống 2: Địa lý & Văn hóa Việt Nam',
    description: '13 câu về địa danh, di sản thế giới, vùng miền và ẩm thực văn hóa Việt Nam.',
    subject: 'Lịch sử & Đời sống',
    grade: 'Tất cả',
    topic: 'Địa lý & Văn hóa',
    difficulty: 'EASY',
    questions: [
      sc('Đỉnh núi nào được mệnh danh là "Nóc nhà Đông Dương"?', ['Fansipan', 'Bà Đen', 'Langbiang', 'Bạch Mã'], 0, 'Đỉnh Fansipan (Lào Cai) cao hơn 3.143 m.'),
      sc('Sông nào dài nhất chảy qua lãnh thổ Việt Nam?', ['Sông Hồng', 'Sông Mê Kông (Cửu Long)', 'Sông Đà', 'Sông Mã'], 1, 'Sông Mê Kông có chiều dài lớn nhất khu vực Đông Nam Á.'),
      sc('Di sản thiên nhiên thế giới Vịnh Hạ Long nằm ở tỉnh nào?', ['Hải Phòng', 'Quảng Ninh', 'Ninh Bình', 'Thanh Hóa'], 1, 'Vịnh Hạ Long thuộc tỉnh Quảng Ninh.'),
      mc('Chọn TẤT CẢ các di sản ở Việt Nam được UNESCO công nhận:', ['Phố cổ Hội An', 'Quần thể di tích Cố đô Huế', 'Vườn quốc gia Phong Nha – Kẻ Bàng', 'Hồ Hoàn Kiếm'], [0, 1, 2], 'Hồ Hoàn Kiếm là di tích quốc gia đặc biệt, chưa phải di sản UNESCO.'),
      tf('Việt Nam nằm ở khu vực Đông Nam Á và có đường bờ biển dài hơn 3.260 km.', true, 'Đúng theo số liệu địa lý chính thức.'),
      tf('Thủ đô Hà Nội giáp biển Đông.', false, 'Hà Nội nằm sâu trong đất liền, không giáp biển.'),
      sa('Quần thể danh thắng Tràng An nằm ở tỉnh nào?', ['Ninh Binh', 'Ninh Bình'], 'Tràng An là di sản hỗn hợp thế giới tại Ninh Bình.', '2 từ ở đồng bằng Bắc Bộ'),
      sa('Thành phố nào được mệnh danh là "Thành phố ngàn hoa"?', ['Da Lat', 'Đà Lạt'], 'Đà Lạt (Lâm Đồng) nổi tiếng khí hậu mát mẻ và ngàn hoa.', 'Thuộc Tây Nguyên'),
      ord('Sắp xếp các thành phố từ BẮC vào NAM:', ['Hà Nội', 'Huế', 'Đà Nẵng', 'Nha Trang', 'TP. Hồ Chí Minh'], 'Thứ tự vĩ độ giảm dần từ Bắc vào Nam.'),
      sc('Loại hình âm nhạc dân gian nào của vùng Đồng bằng Bắc Bộ nổi tiếng với các liền anh liền chị?', ['Đờn ca tài tử', 'Quan họ Bắc Ninh', 'Hát Then', 'Bài Chòi'], 1, 'Dân ca Quan họ Bắc Ninh được UNESCO ghi danh.'),
      sc('Phở truyền thống gắn liền nhiều nhất với ẩm thực vùng nào?', ['Miền Bắc (Hà Nội)', 'Miền Tây', 'Tây Nguyên', 'Duyên hải Nam Trung Bộ'], 0, 'Phở Hà Nội nổi tiếng lâu đời với nước dùng trong, thanh.'),
      sc('Hồ nước ngọt tự nhiên lớn nhất Việt Nam là:', ['Hồ Ba Bể', 'Hồ Tây', 'Hồ Xuân Hương', 'Hồ Dầu Tiếng'], 0, 'Hồ Ba Bể (Bắc Kạn) là hồ nước ngọt tự nhiên lớn nhất Việt Nam.'),
      sa('Tỉnh/thành phố cực Nam trên đất liền của nước ta là tỉnh nào?', ['Ca Mau', 'Cà Mau'], 'Mũi Cà Mau thuộc tỉnh Cà Mau.', '2 từ'),
    ],
  },
  {
    title: 'Lịch sử & Đời sống 3: Khoa học Thường thức & Sức khỏe',
    description: '12 câu đố vui kiến thức đời sống, cơ thể người, môi trường và thiên văn.',
    subject: 'Lịch sử & Đời sống',
    grade: 'Tất cả',
    topic: 'Khoa học & Đời sống',
    difficulty: 'MEDIUM',
    questions: [
      sc('Hành tinh nào nằm gần Mặt Trời nhất trong Hệ Mặt Trời?', ['Sao Kim', 'Sao Thủy', 'Sao Hỏa', 'Trái Đất'], 1, 'Sao Thủy (Mercury) nằm gần Mặt Trời nhất.'),
      sc('Khí nào chiếm tỷ lệ lớn nhất trong bầu khí quyển Trái Đất?', ['Oxy', 'Nitơ', 'Cacbonic', 'Hydro'], 1, 'Khí Nitơ chiếm khoảng 78%, Oxy khoảng 21%.'),
      sc('Vitamin nào cơ thể có thể tổng hợp tốt khi tắm nắng sớm đúng cách?', ['Vitamin A', 'Vitamin B1', 'Vitamin C', 'Vitamin D'], 3, 'Tia UVB giúp da tổng hợp Vitamin D.'),
      mc('Chọn TẤT CẢ các nguồn năng lượng tái tạo:', ['Năng lượng mặt trời', 'Năng lượng gió', 'Than đá', 'Thủy điện'], [0, 1, 3], 'Than đá là nhiên liệu hóa thạch không tái tạo.'),
      tf('Âm thanh truyền đi nhanh nhất trong chân không.', false, 'Âm thanh cần môi trường vật chất nên KHÔNG truyền được trong chân không.'),
      tf('Tim người bình thường có 4 ngăn: 2 tâm nhĩ và 2 tâm thất.', true, 'Đúng về cấu tạo giải phẫu tim người.'),
      sa('Công thức hóa học của nước tinh khiết là gì?', ['H2O'], 'Một phân tử nước gồm 2 nguyên tử Hydro và 1 nguyên tử Oxy: H2O.', '3 ký tự'),
      sa('Trong hệ thập phân, nước sôi ở bao nhiêu độ C (ở áp suất chuẩn)?', ['100', '100C', '100°C'], 'Ở áp suất 1 atm, nước sôi ở 100°C.', 'Số tròn trăm'),
      ord('Sắp xếp các hành tinh theo khoảng cách TĂNG DẦN từ Mặt Trời:', ['Sao Thủy', 'Sao Kim', 'Trái Đất', 'Sao Hỏa', 'Sao Mộc'], 'Thứ tự: Mercury → Venus → Earth → Mars → Jupiter.'),
      sc('Cơ quan nào giúp cây thực hiện quá trình quang hợp chủ yếu?', ['Rễ', 'Thân', 'Lá', 'Hoa'], 2, 'Lá chứa nhiều lục lạp và diệp lục thực hiện quang hợp.'),
      sc('Đâu là biện pháp sơ cứu đúng khi bị bỏng nhẹ do nước nóng?', ['Bôi kem đánh răng ngay', 'Ngâm/rửa dưới nước mát sạch 15–20 phút', 'Chườm đá trực tiếp', 'Chọc vỡ bóng nước'], 1, 'Làm mát bằng nước mát sạch (không đá lạnh) là bước đúng nhất.'),
      sa('Đơn vị đo cường độ dòng điện trong hệ SI là gì?', ['ampe', 'ampere', 'a'], 'Cường độ dòng điện đo bằng Ampe (ký hiệu A).', 'Bắt đầu bằng chữ A'),
    ],
  },
  {
    title: 'Lịch sử & Đời sống 4: Thế giới & Kỹ năng Công dân số',
    description: '12 câu kiến thức thế giới, an toàn mạng và kỹ năng sống hiện đại.',
    subject: 'Lịch sử & Đời sống',
    grade: 'THCS - THPT',
    topic: 'Thế giới & An toàn số',
    difficulty: 'HARD',
    questions: [
      sc('Kim tự tháp Giza nằm ở quốc gia nào?', ['Hy Lạp', 'Ai Cập', 'Ấn Độ', 'Mexico'], 1, 'Quần thể Kim tự tháp Giza thuộc Ai Cập.'),
      sc('Khi nhận được tin nhắn trúng thưởng yêu cầu cung cấp mã OTP, bạn nên làm gì?', ['Gửi mã ngay', 'Chuyển tiếp cho bạn bè', 'Không cung cấp OTP và kiểm chứng chính thức', 'Nhập mật khẩu ngân hàng để xác nhận'], 2, 'Mã OTP tuyệt đối không chia sẻ cho bất kỳ ai.'),
      sc('Mật khẩu nào dưới đây là MẠNH và an toàn nhất?', ['12345678', 'ngaythangnamsinh', 'K7#mP9!vQ2@x', 'password123'], 2, 'Mật khẩu mạnh dài, trộn chữ hoa, chữ thường, số và ký tự đặc biệt.'),
      mc('Chọn TẤT CẢ các dấu hiệu của một email/tin nhắn lừa đảo (phishing):', ['Thúc giục bấm link khẩn cấp', 'Sai tên miền chính thức của tổ chức', 'Yêu cầu cung cấp mật khẩu/mã xác thực', 'Gửi từ trang web chính thức đã lưu sẵn dấu trang'], [0, 1, 2], 'Các tổ chức uy tín không bao giờ yêu cầu mật khẩu qua tin nhắn khẩn cấp.'),
      tf('Dấu chân số (digital footprint) là mọi dữ liệu bạn để lại khi sử dụng Internet.', true, 'Bình luận, ảnh đăng, lịch sử truy cập đều tạo nên dấu chân số.'),
      tf('Bật xác thực hai yếu tố (2FA) làm tài khoản kém an toàn hơn.', false, '2FA tăng thêm lớp bảo mật rất quan trọng cho tài khoản.'),
      sa('Đại dương nào có diện tích lớn nhất trên Trái Đất?', ['Thai Binh Duong', 'Thái Bình Dương', 'Pacific'], 'Thái Bình Dương chiếm khoảng 1/3 bề mặt Trái Đất.', '3 từ tiếng Việt'),
      sa('Tổ chức Liên Hợp Quốc viết tắt tiếng Anh là gì?', ['UN', 'UNO'], 'United Nations viết tắt là UN.', '2 chữ cái'),
      ord('Sắp xếp quy trình xử lý tin tức nghi là tin giả trên mạng:', ['Dừng lại, không vội chia sẻ', 'Kiểm tra nguồn gốc bài đăng', 'Đối chiếu với báo chí chính thống', 'Báo cáo nếu xác định là tin giả'], 'Nguyên tắc vàng: dừng lại → kiểm chứng → đối chiếu → báo cáo.'),
      sc('Thành phố nào là thủ đô của Nhật Bản?', ['Osaka', 'Kyoto', 'Tokyo', 'Nagoya'], 2, 'Tokyo là thủ đô của Nhật Bản.'),
      sc('Quy tắc "3R" trong bảo vệ môi trường gồm Reduce, Reuse và gì?', ['Replace', 'Recycle', 'Remove', 'Repair'], 1, 'Reduce (Giảm thiểu), Reuse (Tái sử dụng), Recycle (Tái chế).'),
      sa('Nước nào có diện tích lãnh thổ lớn nhất thế giới?', ['Nga', 'Lien bang Nga', 'Russia'], 'Liên bang Nga có diện tích hơn 17 triệu km².', '1 từ'),
    ],
  },
];
