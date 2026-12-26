export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface Lesson {
  id: string;
  order: number;
  level: 'Cơ bản' | 'Trung cấp' | 'Kỷ luật';
  duration: string;
  title: string;
  subtitle: string;
  summary: string;
  keyPoints: string[];
  goldenRule: string;
  practiceSymbol: string;
  quiz: QuizQuestion;
}

export const ACADEMY_LESSONS: Lesson[] = [
  {
    id: 'mindset-basics',
    order: 1,
    level: 'Cơ bản',
    duration: '4 phút',
    title: 'Bản chất Chứng khoán & Cách tránh bẫy FOMO',
    subtitle: 'Hiểu đúng trước khi bỏ 1 đồng tiền thật vào thị trường',
    summary:
      'Mua cổ phiếu là sở hữu một phần doanh nghiệp (như FPT, Vietcombank, Apple, NVIDIA). Giá cổ phiếu ngắn hạn dao động theo tâm lý cung - cầu, nhưng dài hạn đi theo lợi nhuận doanh nghiệp. Sai lầm lớn nhất của người mới là mua đuổi khi giá đã tăng nóng (FOMO) và bán tháo vì hoảng loạn.',
    keyPoints: [
      'Không bao giờ dùng tiền vay nóng, tiền sinh hoạt thiết yếu để mua cổ phiếu.',
      'Đầu tư hợp lý là quản trị xác suất: không ai đúng 100% số lệnh, người thắng là người thua ít khi sai và ăn đủ khi đúng.',
      'Tránh "All-in" (dồn toàn bộ tiền vào 1 mã) — luôn chia vốn và để lại sức mua dự phòng.',
      'Phân biệt rõ: Đầu tư tích sản dài hạn (nhìn khung D1/Tuần) và Giao dịch ngắn hạn (nhìn khung H1/H4).',
    ],
    goldenRule: 'Mục tiêu số 1 của người mới không phải nhân đôi tài khoản, mà là KHÔNG ĐỂ CHÁY TÀI KHOẢN trong 6 tháng đầu.',
    practiceSymbol: 'FPT.VN',
    quiz: {
      question: 'Khi thấy một cổ phiếu vừa tăng trần 3 phiên liên tiếp và khắp mạng xã hội đều hô mua, hành động hợp lý nhất là gì?',
      options: [
        'Vay thêm tiền mua ngay lập tức kẻo lỡ cơ hội',
        'Kiểm tra xem giá đã cách quá xa đường trung bình EMA20 và RSI có đang quá mua (>70) hay chưa, kiên nhẫn chờ nhịp điều chỉnh',
        'Bán khống toàn bộ tài khoản ngay lập tức',
      ],
      correctIndex: 1,
      explanation:
        'Mua đuổi khi RSI > 70 và giá cách xa EMA20 rất dễ mua đúng đỉnh ngắn hạn. Kiên nhẫn chờ nhịp chỉnh về vùng hỗ trợ giúp điểm cắt lỗ ngắn và an toàn hơn nhiều.',
    },
  },
  {
    id: 'candlesticks-trend',
    order: 2,
    level: 'Cơ bản',
    duration: '5 phút',
    title: 'Đọc Nến Nhật & Xu hướng với EMA 20 / 50 / 200',
    subtitle: 'Trend is your friend — Đi cùng dòng tiền lớn thay vì chặn đầu xe lửa',
    summary:
      'Mỗi cây nến Nhật cho biết 4 mức giá (Mở cửa, Đóng cửa, Cao nhất, Thấp nhất) trong một khung thời gian. Nến xanh cho thấy bên mua thắng, nến đỏ cho thấy bên bán thắng. Kết hợp đường trung bình động EMA 20 (ngắn hạn), EMA 50 (trung hạn), EMA 200 (xu hướng lớn) giúp bạn nhìn ra xu hướng chỉ trong 3 giây.',
    keyPoints: [
      'Xu hướng TĂNG đẹp: Giá nằm trên EMA20 > EMA50 > EMA200 — ưu tiên tìm điểm MUA khi giá chỉnh nhẹ.',
      'Xu hướng GIẢM: Giá nằm dưới EMA20 < EMA50 < EMA200 — hạn chế bắt đáy sớm.',
      'Râu nến dưới dài (Pin Bar / Búa) tại vùng hỗ trợ cho thấy lực mua bắt đáy mạnh.',
      'Luôn xem 2 khung thời gian: Khung lớn (H4 hoặc D1) xác định xu hướng chính, khung nhỏ (M15 hoặc H1) tìm điểm vào.',
    ],
    goldenRule: 'Tuyệt đối không bắt dao rơi khi giá nằm dưới cả 3 đường EMA 20, 50 và 200.',
    practiceSymbol: 'VCB.VN',
    quiz: {
      question: 'Cấu trúc nào thể hiện một xu hướng TĂNG bền vững nhất trên biểu đồ?',
      options: [
        'Giá nằm trên EMA20, EMA20 nằm trên EMA50, và EMA50 nằm trên EMA200',
        'Ba đường EMA đan xen xoắn vào nhau nằm ngang',
        'Giá nằm dưới EMA200 nhưng vừa có 1 cây nến xanh nhỏ',
      ],
      correctIndex: 0,
      explanation:
        'Khi Giá > EMA20 > EMA50 > EMA200, cả ngắn hạn, trung hạn và dài hạn đều đồng thuận tăng — đây là cấu trúc thuận lợi nhất để tìm điểm mua.',
    },
  },
  {
    id: 'support-resistance',
    order: 3,
    level: 'Cơ bản',
    duration: '5 phút',
    title: 'Hỗ trợ (Sàn) & Kháng cự (Trần) — Mua ở đâu cho hợp lý?',
    subtitle: 'Nguyên tắc kinh điển: Mua gần sàn đỡ, chốt lời gần trần cản',
    summary:
      'Hỗ trợ là vùng giá mà trước đó lực mua thường xuất hiện để đỡ giá không giảm thêm. Kháng cự là vùng giá mà người nắm giữ thường mang hàng ra bán khiến giá khó vượt qua. Nhìn đúng Hỗ trợ & Kháng cự giúp bạn tránh sai lầm mua ngay sát trần.',
    keyPoints: [
      'Hỗ trợ & Kháng cự là một VÙNG giá, không phải một con số cứng nhắc đến từng đồng.',
      'Vùng giá được chạm và bật lại càng nhiều lần thì độ tin cậy càng cao.',
      'Khi Kháng cự cũ bị phá vỡ dứt khoát, nó thường biến thành Hỗ trợ mới.',
      'Trên biểu đồ của StockSense, các mức Hỗ trợ/Kháng cự được tính tự động từ các đỉnh/đáy xoay chiều gần nhất.',
    ],
    goldenRule: 'Không mua khi giá chỉ còn cách Kháng cự gần nhất một khoảng quá nhỏ — tỷ lệ lời/lỗ sẽ không xứng đáng.',
    practiceSymbol: 'HPG.VN',
    quiz: {
      question: 'Vì sao không nên bấm Mua khi cổ phiếu đang chạm sát vùng Kháng cự mạnh?',
      options: [
        'Vì công ty chứng khoán không cho đặt lệnh',
        'Vì vùng Kháng cự thường có áp lực chốt lời lớn, xác suất giá bị dội ngược xuống cao trong khi dư địa tăng ngay trước mắt rất hẹp',
        'Vì Kháng cự chỉ áp dụng cho tiền điện tử',
      ],
      correctIndex: 1,
      explanation:
        'Mua sát Kháng cự là điểm vào có tỷ lệ Rủi ro/Lợi nhuận rất xấu. Nên chờ giá điều chỉnh về gần Hỗ trợ hoặc bứt phá hẳn qua Kháng cự rồi kiểm định lại.',
    },
  },
  {
    id: 'rsi-macd',
    order: 4,
    level: 'Trung cấp',
    duration: '5 phút',
    title: 'Đọc độ nóng thị trường bằng RSI & MACD',
    subtitle: 'Tránh mua lúc quá hưng phấn và nhận diện sớm động lượng đảo chiều',
    summary:
      'RSI (0–100) đo tốc độ tăng/giảm để biết thị trường đang quá nóng (Quá mua > 70) hay quá lạnh (Quá bán < 30). MACD đo động lượng xu hướng thông qua giao cắt giữa đường nhanh và đường tín hiệu. Dùng kết hợp với xu hướng chính sẽ lọc bỏ rất nhiều tín hiệu nhiễu.',
    keyPoints: [
      'RSI > 70: Thị trường đang hưng phấn cao — hạn chế mua đuổi, cân nhắc chốt lời từng phần.',
      'RSI vùng 52–68 trong xu hướng tăng: Vùng động lượng khỏe và còn dư địa đi tiếp.',
      'RSI < 30: Quá bán — không bán tháo đuổi đáy, chờ tín hiệu tạo đáy rõ ràng.',
      'MACD cắt lên đường Signal kèm Histogram chuyển xanh là tín hiệu lực mua đang quay trở lại.',
    ],
    goldenRule: 'Chỉ báo là công cụ xác nhận, KHÔNG dùng RSI một mình để bắt đỉnh hay bắt đáy ngược xu hướng lớn.',
    practiceSymbol: 'NVDA',
    quiz: {
      question: 'Trong một xu hướng tăng, vùng RSI nào thường được xem là khỏe và an toàn hơn để tham gia?',
      options: [
        'RSI trên 85 (càng cao càng tốt)',
        'RSI trong khoảng 52–68, chưa bị quá mua cực đoan',
        'RSI bằng 0',
      ],
      correctIndex: 1,
      explanation:
        'RSI từ 52–68 cho thấy phe mua đang kiểm soát tốt nhưng giá chưa bị đẩy lên trạng thái quá nóng (>70–80).',
    },
  },
  {
    id: 'risk-management',
    order: 5,
    level: 'Kỷ luật',
    duration: '6 phút',
    title: 'Quy tắc vàng Quản trị Vốn 1–2% & Tỷ lệ R:R',
    subtitle: 'Toán học đứng sau việc đầu tư bền vững lâu dài',
    summary:
      'Giả sử bạn có 100 triệu đồng. Nếu mỗi lệnh sai bạn chỉ chấp nhận mất tối đa 1–2% tổng vốn (1–2 triệu), thì dù có sai liên tiếp 5 lệnh, bạn vẫn còn hơn 90% vốn để làm lại. Ngược lại, nếu lỗ 50% tài khoản, bạn phải lãi tới 100% mới về bờ!',
    keyPoints: [
      'Quy tắc 1–2%: Số tiền mất khi chạm Cắt lỗ (SL) không vượt quá 1%–2% tổng tài khoản.',
      'Tỷ lệ R:R (Risk : Reward) tối thiểu 1:1.5 — tức chấp nhận rủi ro 1 đồng để kỳ vọng lợi nhuận ít nhất 1.5 đồng.',
      'Với R:R = 1:1.5, bạn chỉ cần đúng trên 40% số lệnh là đã hòa vốn; đúng 50% là đã có lãi đều!',
      'Dùng ngay Công cụ tính khối lượng ở cuối trang Học viện trước mỗi lệnh mua.',
    ],
    goldenRule: 'Nếu lỗ 50% vốn, bạn cần lãi +100% mới về bờ. Giữ lỗ nhỏ quan trọng hơn tìm siêu cổ phiếu.',
    practiceSymbol: 'AAPL',
    quiz: {
      question: 'Bạn có vốn 100 triệu và áp dụng quy tắc rủi ro tối đa 2%/lệnh. Nếu cổ phiếu giá 50,000đ và điểm cắt lỗ (SL) ở 45,000đ (lỗ 5,000đ/cp), bạn nên mua tối đa bao nhiêu cổ phiếu?',
      options: [
        '2,000 cổ phiếu (hết sạch 100 triệu)',
        '400 cổ phiếu (vì 400 × 5,000đ = 2,000,000đ = đúng 2% vốn)',
        '1,000 cổ phiếu',
      ],
      correctIndex: 1,
      explanation:
        'Số tiền rủi ro tối đa = 2% × 100 triệu = 2 triệu. Khoảng cách cắt lỗ = 5,000đ/cp → Khối lượng an toàn = 2,000,000 / 5,000 = 400 cổ phiếu (tương đương 20 triệu giải ngân).',
    },
  },
  {
    id: 'stop-loss-journal',
    order: 6,
    level: 'Kỷ luật',
    duration: '4 phút',
    title: 'Kỷ luật Cắt lỗ (Stop Loss) & Thực hành Tiền Ảo',
    subtitle: 'Luyện tay trên Sổ Lệnh Giả Lập & Backtest trước khi dùng tiền thật',
    summary:
      'Mọi nhà đầu tư chuyên nghiệp đều xác định điểm thoát lệnh TRƯỚC khi bấm nút mua. Cắt lỗ không phải thất bại — nó là chiếc bảo hiểm giúp bạn không bao giờ bị "kẹp hàng" lỗ -40% đến -70%. Hãy dùng tab Giả Lập Tiền Ảo và Backtest ngay trong ứng dụng này để luyện kỷ luật ít nhất 20 lệnh.',
    keyPoints: [
      'Luôn ghi rõ 3 con số trước khi vào lệnh: Giá vào (Entry), Điểm cắt lỗ (SL), Điểm chốt lời (TP).',
      'Tuyệt đối không dời điểm Cắt lỗ ra xa hơn chỉ để "gồng lỗ hy vọng giá hồi".',
      'Ghi lại lý do vào lệnh vào Nhật ký (Journal) để tự rút kinh nghiệm sau mỗi tuần.',
      'Kiểm chứng ý tưởng trên tab Backtest để thấy thực tế xác suất thắng/thua trong quá khứ.',
    ],
    goldenRule: 'Thị trường luôn đúng. Hãy luyện ít nhất 20 lệnh trên Sổ Giả Lập Tiền Ảo với kỷ luật SL/TP trước khi đầu tư thật.',
    practiceSymbol: 'XAUUSD',
    quiz: {
      question: 'Khi cổ phiếu giảm chạm đúng mức Cắt lỗ (Stop Loss) bạn đã đặt ra từ đầu, bạn nên làm gì?',
      options: [
        'Tắt app đi ngủ và hủy lệnh cắt lỗ để chờ 2 năm nữa về bờ',
        'Tuân thủ kế hoạch, đóng lệnh chấp nhận khoản lỗ nhỏ đã tính trước và ghi lại bài học vào nhật ký',
        'Nạp thêm tiền gấp đôi để trung bình giá xuống liên tục',
      ],
      correctIndex: 1,
      explanation:
        'Tuân thủ Stop Loss giúp bảo vệ vốn và tâm lý. Khoản lỗ nhỏ 1–2% hoàn toàn dễ gỡ lại ở cơ hội tiếp theo, còn gồng lỗ vô kỷ luật dễ phá hủy cả tài khoản.',
    },
  },
];
