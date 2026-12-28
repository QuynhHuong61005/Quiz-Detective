import type { QuestionData } from '../../shared/types';

export interface SeedQuizSet {
  title: string;
  description: string;
  subject: string;
  grade: string;
  topic: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  questions: Omit<QuestionData, 'id'>[];
}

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
  ignoreDiacritics = true,
): Omit<QuestionData, 'id'> => ({
  type: 'SHORT_ANSWER',
  prompt,
  options: [],
  correctAnswer: accepted,
  ignoreDiacritics,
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

export const ENGLISH_QUIZZES: SeedQuizSet[] = [
  {
    title: 'Tiếng Anh 1: Thì hiện tại & Từ vựng trường học',
    description: '13 câu ôn tập nhanh thì hiện tại đơn, hiện tại tiếp diễn và từ vựng đời sống học đường.',
    subject: 'Tiếng Anh',
    grade: 'THCS (6-7)',
    topic: 'Ngữ pháp & Từ vựng cơ bản',
    difficulty: 'EASY',
    questions: [
      sc('She ___ to school by bicycle every morning.', ['go', 'goes', 'going', 'went'], 1, 'Chủ ngữ ngôi thứ ba số ít "She" ở thì hiện tại đơn thêm "-es": goes.'),
      sc('Look! The students ___ football in the yard.', ['play', 'played', 'are playing', 'plays'], 2, 'Từ "Look!" báo hiệu hành động đang diễn ra nên dùng hiện tại tiếp diễn: are playing.'),
      sc('Từ nào có nghĩa là "thư viện"?', ['Canteen', 'Library', 'Laboratory', 'Playground'], 1, 'Library nghĩa là thư viện.'),
      sc('We usually have English lessons ___ Monday and Wednesday.', ['in', 'on', 'at', 'by'], 1, 'Dùng giới từ "on" trước các thứ trong tuần.'),
      mc('Chọn TẤT CẢ các động từ bất quy tắc ở quá khứ đúng dạng:', ['go → went', 'buy → buyed', 'eat → ate', 'write → wrote'], [0, 2, 3], 'Quá khứ của "buy" là "bought", còn went/ate/wrote đều đúng.'),
      tf('Câu "He don\'t like coffee." là đúng ngữ pháp.', false, 'Với chủ ngữ "He" phải dùng "doesn\'t": He doesn\'t like coffee.'),
      tf('Trong tiếng Anh, "child" ở dạng số nhiều là "children".', true, 'Child là danh từ số nhiều bất quy tắc → children.'),
      sa('Viết dạng quá khứ đơn (V2) của động từ "see".', ['saw'], 'Quá khứ đơn của "see" là "saw".', 'Gồm 3 chữ cái'),
      sa('Dịch sang tiếng Anh từ "quyển từ điển".', ['dictionary', 'a dictionary'], 'Dictionary = quyển từ điển.', 'Bắt đầu bằng chữ D'),
      ord('Sắp xếp các từ thành câu tiếng Anh đúng:', ['I', 'usually', 'read', 'books', 'before bed.'], 'Trạng từ tần suất "usually" đứng trước động từ thường "read".'),
      sc('What is the opposite of "expensive"?', ['cheap', 'heavy', 'tall', 'loud'], 0, 'Opposite của expensive (đắt) là cheap (rẻ).'),
      sc('My brother is very good ___ solving math puzzles.', ['in', 'at', 'on', 'with'], 1, 'Cấu trúc "be good at + V-ing/N" = giỏi về việc gì.'),
      sa('Điền từ còn thiếu: "Thank you very ___ for your help!"', ['much'], 'Cụm quen thuộc: Thank you very much.', 'Từ chỉ mức độ nhiều'),
    ],
  },
  {
    title: 'Tiếng Anh 2: Quá khứ đơn, So sánh & Giao tiếp',
    description: '13 câu rèn luyện thì quá khứ, so sánh hơn/nhất và tình huống giao tiếp thực tế.',
    subject: 'Tiếng Anh',
    grade: 'THCS (7-8)',
    topic: 'Quá khứ & So sánh',
    difficulty: 'MEDIUM',
    questions: [
      sc('Yesterday, we ___ a great movie at the cinema.', ['watch', 'watched', 'watching', 'will watch'], 1, 'Có "Yesterday" nên chia thì quá khứ đơn: watched.'),
      sc('Mount Everest is the ___ mountain in the world.', ['high', 'higher', 'highest', 'most high'], 2, 'So sánh nhất với tính từ ngắn "high" → the highest.'),
      sc('This backpack is ___ than that one.', ['more light', 'lighter', 'lightest', 'more lighter'], 1, '"Light" là tính từ ngắn → lighter.'),
      sc('___ did you go last summer holiday? — To Da Nang.', ['When', 'Where', 'Why', 'Who'], 1, 'Câu trả lời là nơi chốn nên dùng từ hỏi "Where".'),
      mc('Chọn TẤT CẢ các tính từ mang nghĩa tích cực:', ['generous', 'polite', 'careless', 'reliable'], [0, 1, 3], 'Careless nghĩa là bất cẩn (tiêu cực).'),
      tf('Câu "I have lived here since 2020." dùng đúng giới từ thời gian.', true, '"Since" đi với mốc thời gian cụ thể (2020).'),
      tf('So sánh hơn của "good" là "gooder".', false, 'So sánh hơn bất quy tắc của "good" là "better".'),
      sa('Viết dạng so sánh nhất (không cần "the") của "bad".', ['worst'], 'So sánh của bad: bad → worse → worst.', '5 chữ cái'),
      sa('Viết dạng V-ing của động từ "run".', ['running'], 'Gấp đôi phụ âm cuối "n" trước khi thêm -ing: running.', 'Chú ý phụ âm cuối'),
      ord('Sắp xếp các bước trong câu giao tiếp hỏi đường hợp lý:', ['Excuse me,', 'could you', 'tell me', 'the way', 'to the museum?'], 'Cấu trúc hỏi đường lịch sự: Excuse me, could you tell me the way to ...?'),
      sc('There isn\'t ___ milk left in the fridge.', ['many', 'some', 'any', 'a few'], 2, 'Dùng "any" trong câu phủ định và nghi vấn.'),
      sc('If it rains tomorrow, we ___ stay at home.', ['will', 'would', 'did', 'are'], 0, 'Câu điều kiện loại 1: If + hiện tại đơn, S + will + V.'),
      sa('Viết từ tiếng Anh trái nghĩa với "noisy" (ồn ào).', ['quiet', 'silent', 'calm'], 'Quiet nghĩa là yên tĩnh, trái nghĩa với noisy.', 'Bắt đầu bằng chữ Q'),
    ],
  },
  {
    title: 'Tiếng Anh 3: Phrasal Verbs & Từ đồng nghĩa',
    description: '12 câu chinh phục cụm động từ phổ biến, giới từ và từ đồng nghĩa/trái nghĩa.',
    subject: 'Tiếng Anh',
    grade: 'THCS (8-9)',
    topic: 'Cụm động từ & Đọc hiểu',
    difficulty: 'MEDIUM',
    questions: [
      sc('Please ___ your shoes before entering the room.', ['take off', 'take on', 'take up', 'take after'], 0, 'Take off = cởi ra (quần áo, giày dép).'),
      sc('Never ___! Keep trying until you solve the mystery.', ['give up', 'give in', 'look up', 'turn on'], 0, 'Give up = bỏ cuộc.'),
      sc('A person who investigates crimes is called a ___.', ['chef', 'detective', 'pilot', 'dentist'], 1, 'Detective = thám tử.'),
      sc('The word "clue" is closest in meaning to ___.', ['problem', 'hint', 'danger', 'mistake'], 1, 'Clue = manh mối, gần nghĩa nhất với hint (gợi ý).'),
      mc('Chọn TẤT CẢ các cặp từ đồng nghĩa:', ['big – large', 'happy – sad', 'fast – quick', 'start – begin'], [0, 2, 3], 'Happy và sad là từ trái nghĩa.'),
      tf('"Look after" có nghĩa là chăm sóc ai đó.', true, 'Look after = take care of (chăm sóc).'),
      tf('"Turn down the volume" nghĩa là vặn to âm lượng lên.', false, 'Turn down = giảm âm lượng; vặn to là turn up.'),
      sa('Điền 1 từ hoàn thành cụm từ: "look forward ___ seeing you soon."', ['to'], 'Cấu trúc: look forward to + V-ing.', 'Giới từ ngắn'),
      ord('Sắp xếp câu điều kiện loại 1 đúng cấu trúc:', ['If', 'we', 'study hard,', 'we will', 'pass the exam.'], 'If + mệnh đề hiện tại đơn, mệnh đề chính có will.'),
      sc('She enjoys ___ detective novels in her free time.', ['read', 'to read', 'reading', 'reads'], 2, 'Sau động từ "enjoy" luôn dùng danh động từ V-ing.'),
      sc('The book ___ by Nguyen Nhat Anh is very popular.', ['write', 'wrote', 'written', 'writing'], 2, 'Mệnh đề quan hệ rút gọn dạng bị động dùng V3/ed: written.'),
      sa('Viết dạng danh từ của động từ "decide" (quyết định).', ['decision'], 'Decide (v) → decision (n).', 'Kết thúc bằng -sion'),
    ],
  },
  {
    title: 'Tiếng Anh 4: Câu bị động, Hiện tại hoàn thành & Logic',
    description: '12 câu nâng cao về câu bị động, thì hoàn thành và thành ngữ tiếng Anh thông dụng.',
    subject: 'Tiếng Anh',
    grade: 'THPT (10-12)',
    topic: 'Nâng cao & Học thuật',
    difficulty: 'HARD',
    questions: [
      sc('The ancient vase ___ stolen from the museum last night.', ['is', 'was', 'were', 'has'], 1, 'Bị động quá khứ đơn với chủ ngữ số ít "vase": was stolen.'),
      sc('By the time the police arrived, the thief ___ away.', ['run', 'ran', 'has run', 'had run'], 3, 'Hành động xảy ra trước một hành động quá khứ khác dùng quá khứ hoàn thành: had run.'),
      sc('Not only ___ smart, but he is also very kind.', ['he is', 'is he', 'he was', 'was he'], 1, 'Đảo ngữ với "Not only" ở đầu câu: Not only + trợ động từ/to be + S.'),
      mc('Chọn TẤT CẢ các câu dùng đúng thì Hiện tại hoàn thành:', ['She has just finished her report.', 'They have seen that film yesterday.', 'We have known each other for 5 years.', 'He has already eaten lunch.'], [0, 2, 3], 'Không dùng thì hiện tại hoàn thành với "yesterday".'),
      tf('"Piece of cake" có nghĩa là một việc cực kỳ dễ dàng.', true, 'Idiom "a piece of cake" = rất dễ làm.'),
      tf('Câu "Despite it rained, we went out." là đúng ngữ pháp.', false, 'Sau "Despite" dùng danh từ/V-ing; dùng "Although" trước mệnh đề.'),
      sa('Viết dạng quá khứ phân từ (V3) của động từ "break".', ['broken'], 'Break → broke → broken.', '6 chữ cái'),
      sa('Hoàn thành câu: "He asked me ___ I liked mystery stories."', ['if', 'whether'], 'Câu tường thuật dạng Yes/No dùng "if" hoặc "whether".', '2 chữ cái hoặc 7 chữ cái'),
      ord('Sắp xếp để tạo câu bị động đúng nghĩa:', ['The secret clue', 'was carefully', 'hidden', 'behind', 'the old painting.'], 'S + be + adv + V3 + cụm giới từ.'),
      sc('You had better ___ the instructions carefully.', ['read', 'to read', 'reading', 'reads'], 0, 'Cấu trúc "had better + V nguyên mẫu".'),
      sc('A synonym for "essential" is ___.', ['optional', 'crucial', 'tiny', 'temporary'], 1, 'Essential = crucial = thiết yếu, rất quan trọng.'),
      sa('Điền 1 giới từ: "She is responsible ___ checking all the clues."', ['for'], 'Cấu trúc: be responsible for + V-ing/N.', '3 chữ cái'),
    ],
  },
];
