export type GlossaryCategory = 'vn_market' | 'fundamental' | 'technical' | 'risk_psychology';

export interface GlossaryItem {
  term: string;
  fullName: string;
  category: GlossaryCategory;
  shortExplain: string;
  example: string;
}

export const GLOSSARY_CATEGORIES: Array<{ id: 'all' | GlossaryCategory; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'vn_market', label: '🇻🇳 Sàn & Lệnh VN' },
  { id: 'fundamental', label: '📊 Cơ bản (FA)' },
  { id: 'technical', label: '📈 Kỹ thuật (TA)' },
  { id: 'risk_psychology', label: '🛡️ Quản trị Vốn & Tâm lý' },
];

export const STOCK_GLOSSARY: GlossaryItem[] = [
  // --- Sàn & Lệnh Việt Nam ---
  {
    term: 'HOSE (HSX)',
    fullName: 'Ho Chi Minh Stock Exchange — Sở Giao dịch Chứng khoán TP.HCM',
    category: 'vn_market',
    shortExplain:
      'Sàn chứng khoán lớn nhất Việt Nam, nơi niêm yết các doanh nghiệp đầu ngành (FPT, VCB, HPG, VNM...). Biên độ dao động giá trong ngày là ±7%.',
    example: 'Giá tham chiếu FPT là 100,000đ → Giá trần tối đa hôm đó là 107,000đ (+7%), giá sàn là 93,000đ (-7%).',
  },
  {
    term: 'HNX',
    fullName: 'Hanoi Stock Exchange — Sở Giao dịch Chứng khoán Hà Nội',
    category: 'vn_market',
    shortExplain: 'Sàn niêm yết cổ phiếu doanh nghiệp vừa và lớn tại Hà Nội, biên độ dao động ±10%/ngày.',
    example: 'Các mã như SHS, PVS, CEO giao dịch trên sàn HNX.',
  },
  {
    term: 'UPCOM',
    fullName: 'Unlisted Public Company Market',
    category: 'vn_market',
    shortExplain: 'Sàn dành cho công ty đại chúng chưa niêm yết chính thức trên HOSE/HNX. Biên độ rộng ±15%/ngày nên rủi ro biến động mạnh hơn.',
    example: 'ACV, VGI, BSR từng hoặc đang giao dịch trên UPCOM với biên độ ±15%.',
  },
  {
    term: 'VN-Index / VN30',
    fullName: 'Chỉ số thị trường Việt Nam & Rổ 30 cổ phiếu lớn nhất',
    category: 'vn_market',
    shortExplain:
      'VN-Index phản ánh biến động toàn bộ cổ phiếu trên HOSE. VN30 là nhóm 30 cổ phiếu vốn hóa lớn và thanh khoản cao nhất (như FPT, VCB, TCB, HPG, MWG).',
    example: 'Người mới nên tập phân tích các mã trong VN30 vì thanh khoản cao, khó bị làm giá hơn cổ phiếu nhỏ.',
  },
  {
    term: 'ATO / ATC',
    fullName: 'At The Open / At The Close — Lệnh khớp định kỳ mở & đóng cửa',
    category: 'vn_market',
    shortExplain:
      'ATO đặt trong 15 phút đầu phiên (9:00–9:15), ATC đặt trong 15 phút cuối phiên (14:30–14:45). Lệnh được ưu tiên khớp trước lệnh LO nhưng bạn không biết trước giá chính xác.',
    example: 'Người mới nên hạn chế dùng ATO/ATC khi thị trường hoảng loạn, thay vào đó hãy dùng lệnh LO để chủ động giá.',
  },
  {
    term: 'LO / MP / MTL',
    fullName: 'Limit Order (Lệnh giới hạn) / Market Price (Lệnh thị trường)',
    category: 'vn_market',
    shortExplain:
      'LO cho phép bạn ghi rõ mức giá muốn mua hoặc bán (an toàn nhất cho người mới). MP/MTL mua hoặc bán ngay lập tức bằng mọi giá tốt nhất hiện có trên sổ lệnh.',
    example: 'Đặt lệnh LO mua HPG giá 28,000đ: lệnh chỉ khớp ở 28,000đ hoặc thấp hơn.',
  },
  {
    term: 'T+2.5',
    fullName: 'Chu kỳ thanh toán cổ phiếu tại Việt Nam',
    category: 'vn_market',
    shortExplain:
      'Khi bạn mua cổ phiếu vào ngày T (ví dụ Thứ 2), cổ phiếu sẽ về tài khoản vào đầu giờ chiều ngày T+2 (13:00 Thứ 4) để có thể bán. Không mua bán lướt trong cùng 1 ngày như Crypto/Forex.',
    example: 'Mua FPT sáng Thứ 2 → Chiều Thứ 4 lúc 13:00 mới có thể đặt lệnh bán.',
  },
  {
    term: 'Trần / Sàn / Tham chiếu',
    fullName: 'Màu tím (Trần) — Xanh lơ (Sàn) — Vàng (Tham chiếu)',
    category: 'vn_market',
    shortExplain:
      'Giá tham chiếu (màu vàng) là giá đóng cửa phiên hôm trước. Màu xanh lá là tăng, màu đỏ là giảm, màu tím là tăng kịch biên độ (Trần), màu xanh dương/lơ là giảm kịch biên độ (Sàn).',
    example: 'Tránh FOMO mua đuổi khi cổ phiếu đã "tím" trần 2–3 phiên liên tiếp.',
  },
  {
    term: 'Margin / Call Margin',
    fullName: 'Giao dịch ký quỹ (Vay công ty chứng khoán) & Cảnh báo bổ sung tiền',
    category: 'vn_market',
    shortExplain:
      'Margin là vay thêm tiền từ CTCK để mua cổ phiếu (tăng lãi khi đúng nhưng nhân đôi lỗ khi sai). Nếu cổ phiếu giảm sâu chạm ngưỡng an toàn, CTCK sẽ Call Margin hoặc bán giải chấp (Force Sell).',
    example: 'Người mới tuyệt đối KHÔNG nên dùng Margin trong 6–12 tháng đầu.',
  },
  // --- Phân tích Cơ bản (FA) ---
  {
    term: 'EPS',
    fullName: 'Earnings Per Share — Lợi nhuận sau thuế trên mỗi cổ phiếu',
    category: 'fundamental',
    shortExplain: 'Cho biết mỗi 1 cổ phiếu làm ra bao nhiêu đồng lợi nhuận trong 1 năm. EPS tăng trưởng đều qua các năm là dấu hiệu doanh nghiệp khỏe.',
    example: 'Công ty lãi 1,000 tỷ và có 200 triệu cổ phiếu → EPS = 5,000đ/cổ phiếu.',
  },
  {
    term: 'P/E',
    fullName: 'Price to Earnings — Hệ số Giá trên Lợi nhuận',
    category: 'fundamental',
    shortExplain: 'Cho biết bạn đang trả gấp bao nhiêu lần lợi nhuận 1 năm của doanh nghiệp (số năm hoàn vốn lý thuyết). P/E thấp thường rẻ hơn nhưng cần so với các công ty cùng ngành.',
    example: 'Giá cổ phiếu 50,000đ, EPS 5,000đ → P/E = 10 lần.',
  },
  {
    term: 'P/B',
    fullName: 'Price to Book — Giá thị trường trên Giá trị sổ sách',
    category: 'fundamental',
    shortExplain: 'So sánh giá cổ phiếu với tài sản ròng thực tế trên sổ sách kế toán. Rất phổ biến khi định giá cổ phiếu Ngân hàng và Chứng khoán.',
    example: 'Ngân hàng có P/B = 1.2 nghĩa là bạn mua với giá gấp 1.2 lần vốn chủ sở hữu trên sổ sách.',
  },
  {
    term: 'ROE / ROA',
    fullName: 'Return on Equity / Return on Assets — Tỷ suất sinh lời trên Vốn / Tài sản',
    category: 'fundamental',
    shortExplain: 'ROE đo hiệu quả sử dụng vốn của cổ đông. Doanh nghiệp tốt thường duy trì ROE ổn định trên 15%/năm.',
    example: 'ROE = 20% nghĩa là cứ 100 đồng vốn chủ sở hữu, doanh nghiệp tạo ra 20 đồng lãi ròng mỗi năm.',
  },
  {
    term: 'Cổ tức (Dividend)',
    fullName: 'Phần lợi nhuận chia lại cho cổ đông bằng tiền mặt hoặc cổ phiếu',
    category: 'fundamental',
    shortExplain: 'Doanh nghiệp làm ăn có lãi trích một phần trả cho người nắm giữ cổ phiếu. Lưu ý: vào ngày giao dịch không hưởng quyền, giá cổ phiếu sẽ tự điều chỉnh giảm tương ứng.',
    example: 'VNM trả cổ tức tiền mặt 3,850đ/cổ phiếu mỗi năm.',
  },
  {
    term: 'Blue-chip / Mid-cap / Penny',
    fullName: 'Phân loại cổ phiếu theo quy mô vốn hóa',
    category: 'fundamental',
    shortExplain:
      'Blue-chip là doanh nghiệp đầu ngành, vốn hóa lớn, an toàn hơn (VCB, FPT). Mid-cap là nhóm vốn hóa vừa, tăng trưởng nhanh. Penny là cổ phiếu thị giá nhỏ (dưới 10,000đ), đầu cơ cao, rất dễ mất tiền.',
    example: 'Người mới nên dành phần lớn danh mục cho Blue-chip thay vì đánh bạc với cổ phiếu Penny.',
  },
  // --- Phân tích Kỹ thuật (TA) ---
  {
    term: 'OHLC',
    fullName: 'Open - High - Low - Close (Mở - Cao - Thấp - Đóng)',
    category: 'technical',
    shortExplain: '4 mức giá tạo nên một cây nến Nhật trong mỗi khung thời gian (15 phút, 1 giờ, 1 ngày...).',
    example: 'Nếu Close > Open → Nến xanh (tăng). Nếu Close < Open → Nến đỏ (giảm).',
  },
  {
    term: 'EMA (20 / 50 / 200)',
    fullName: 'Exponential Moving Average — Đường Trung bình Động Hàm mũ',
    category: 'technical',
    shortExplain:
      'Tính giá trung bình có ưu tiên nến gần nhất. Trong StockSense: Đường Vàng (EMA20) = nhịp ngắn hạn, Đường Xanh (EMA50) = xu hướng trung hạn, Đường Tím (EMA200) = xu hướng dài hạn.',
    example: 'Giá > EMA20 > EMA50 > EMA200 là xu hướng tăng chuẩn mực.',
  },
  {
    term: 'RSI (14)',
    fullName: 'Relative Strength Index — Chỉ số Sức mạnh Tương đối (0–100)',
    category: 'technical',
    shortExplain:
      'Đo độ nóng lực mua/bán. RSI > 70 là Quá mua (giá tăng nóng, tránh mua đuổi), RSI < 30 là Quá bán (giá giảm sâu, dễ hồi kỹ thuật), vùng 52–68 là lực tăng khỏe.',
    example: 'RSI đang 78 → Kiên nhẫn chờ giá hạ nhiệt thay vì bấm mua ngay đỉnh.',
  },
  {
    term: 'MACD',
    fullName: 'Moving Average Convergence Divergence — Hội tụ / Phân kỳ Trung bình động',
    category: 'technical',
    shortExplain:
      'Đo động lượng xu hướng gồm đường MACD, đường Signal và cột Histogram. MACD cắt lên Signal (Histogram chuyển xanh) báo hiệu lực mua quay lại.',
    example: 'MACD cắt lên trên trục 0 kèm xu hướng tăng là tín hiệu cộng hưởng tốt.',
  },
  {
    term: 'ATR (14)',
    fullName: 'Average True Range — Biên độ dao động trung bình',
    category: 'technical',
    shortExplain:
      'Đo mức độ rung lắc bình quân của mỗi cây nến. StockSense dùng 1.5 × ATR để đặt điểm Cắt lỗ (SL) hợp lý, tránh đặt quá sát bị thị trường rung lắc quét mất lệnh.',
    example: 'FPT có ATR = 1,200đ → Nên đặt khoảng cắt lỗ ít nhất 1,800đ (1.5 × ATR).',
  },
  {
    term: 'Hỗ trợ (Support)',
    fullName: 'Vùng sàn đỡ giá',
    category: 'technical',
    shortExplain: 'Vùng giá thấp hơn giá hiện tại, nơi dòng tiền mua từng nhảy vào đỡ khiến giá bật lên. Thường là vùng tìm điểm mua đẹp.',
    example: 'Giá chạm vùng 45,000đ 3 lần đều bật tăng → 45,000đ là vùng Hỗ trợ mạnh.',
  },
  {
    term: 'Kháng cự (Resistance)',
    fullName: 'Vùng trần cản giá',
    category: 'technical',
    shortExplain: 'Vùng giá cao hơn giá hiện tại, nơi nhiều người muốn bán chốt lời hoặc cắt hòa vốn. Tránh mua ngay sát vùng kháng cự.',
    example: 'Cổ phiếu nhiều lần lên 52,000đ rồi bị bán dội ngược → 52,000đ là Kháng cự.',
  },
  {
    term: 'Trendline',
    fullName: 'Đường xu hướng chéo nối các Đỉnh hoặc các Đáy',
    category: 'technical',
    shortExplain: 'Đường nối các đáy cao dần tạo đường đỡ xu hướng Tăng; nối các đỉnh thấp dần tạo đường cản xu hướng Giảm. Khi giá phá vỡ Trendline, xu hướng có thể đảo chiều.',
    example: 'Giá phá lên đường cản xu hướng giảm kèm khối lượng lớn → Tín hiệu Breakout.',
  },
  {
    term: 'Breakout / Pullback',
    fullName: 'Bứt phá cản / Nhịp kiểm định lại (Hồi nhẹ)',
    category: 'technical',
    shortExplain: 'Breakout là giá vượt dứt khoát qua Kháng cự. Pullback là nhịp giá chỉnh nhẹ quay về gần đường EMA20 hoặc vùng cản cũ — thường là điểm vào an toàn hơn mua đuổi.',
    example: 'Chờ Pullback về EMA20 trong xu hướng tăng giúp cắt lỗ ngắn hơn nhiều.',
  },
  {
    term: 'Uptrend / Downtrend / Sideway',
    fullName: 'Xu hướng Tăng / Xu hướng Giảm / Đi ngang tích lũy',
    category: 'technical',
    shortExplain: 'Uptrend tạo đỉnh sau cao hơn đỉnh trước, đáy sau cao hơn đáy trước. Downtrend ngược lại. Sideway là giá đi ngang trong hộp — rất dễ bị quét lỗ nếu giao dịch theo chỉ báo xu hướng.',
    example: 'Khi 3 đường EMA xoắn vào nhau (Sideway), người mới nên đứng ngoài giữ tiền.',
  },
  {
    term: 'Bid / Ask / Spread',
    fullName: 'Giá chào mua / Giá chào bán / Chênh lệch mua-bán',
    category: 'technical',
    shortExplain: 'Ask là giá bạn phải trả khi Mua ngay; Bid là giá bạn nhận được khi Bán ngay. Spread = Ask − Bid (chi phí chênh lệch thị trường).',
    example: 'Mã có thanh khoản cao như FPT, AAPL, BTC có Spread rất nhỏ.',
  },
  // --- Quản trị Vốn & Tâm lý ---
  {
    term: 'SL (Stop Loss)',
    fullName: 'Điểm Cắt lỗ bảo vệ tài khoản',
    category: 'risk_psychology',
    shortExplain: 'Mức giá thoát lệnh bắt buộc khi kịch bản dự báo bị sai, giúp giới hạn khoản lỗ ở mức nhỏ (1–2% vốn) và không bao giờ bị kẹp hàng nặng.',
    example: 'Mua ở 50,000đ, đặt SL ở 47,000đ → Sai chỉ lỗ đúng 6% lệnh đó (tương đương 1–2% tổng vốn).',
  },
  {
    term: 'TP (Take Profit)',
    fullName: 'Điểm Chốt lời mục tiêu',
    category: 'risk_psychology',
    shortExplain: 'Mức giá mục tiêu để hiện thực hóa lợi nhuận. Nên chia chốt từng phần (TP1 ở 1.5R và TP2 ở 2.5R).',
    example: 'Khi giá chạm TP1, có thể chốt 50% và kéo SL về điểm hòa vốn (Entry).',
  },
  {
    term: 'R:R (Risk : Reward)',
    fullName: 'Tỷ lệ Rủi ro trên Lợi nhuận kỳ vọng',
    category: 'risk_psychology',
    shortExplain: 'So sánh số tiền có thể mất (nếu chạm SL) với số tiền kỳ vọng ăn (nếu chạm TP). Quy tắc hợp lý là R:R ≥ 1:1.5 hoặc 1:2.',
    example: 'Với R:R 1:2, bạn sai 5 lệnh (-5R) và đúng 5 lệnh (+10R) vẫn lời ròng +5R!',
  },
  {
    term: 'FOMO / FUD',
    fullName: 'Fear Of Missing Out (Sợ lỡ tàu) / Fear, Uncertainty, Doubt (Hoảng loạn tin đồn)',
    category: 'risk_psychology',
    shortExplain: 'Hai cái bẫy tâm lý lớn nhất: FOMO khiến người mới mua ngay đỉnh vì thấy người khác khoe lãi; FUD khiến bán tháo ngay đáy vì tin xấu.',
    example: 'Luôn kiểm tra kế hoạch SL/TP và chỉ báo trên biểu đồ thay vì bấm lệnh theo cảm xúc.',
  },
  {
    term: 'DCA',
    fullName: 'Dollar-Cost Averaging — Trung bình giá định kỳ',
    category: 'risk_psychology',
    shortExplain: 'Chiến lược mua đều đặn một số tiền cố định mỗi tháng vào cổ phiếu đầu ngành hoặc quỹ ETF để giảm rủi ro mua sai thời điểm. Khác hoàn toàn với "gồng lỗ trung bình giá xuống" ở cổ phiếu rác!',
    example: 'Mỗi tháng trích 5 triệu mua tích sản cổ phiếu cơ bản tốt hoặc chứng chỉ quỹ VN30.',
  },
  {
    term: 'Win Rate / Profit Factor',
    fullName: 'Tỷ lệ lệnh thắng / Hệ số lợi nhuận',
    category: 'risk_psychology',
    shortExplain: 'Win Rate = % số lệnh có lãi. Profit Factor = Tổng tiền lãi / Tổng tiền lỗ (PF > 1.3 là chiến lược có lợi thế thống kê, PF < 1 là đang lỗ).',
    example: 'Chiến lược Win Rate 45% nhưng R:R 1:2 vẫn có Profit Factor ~1.64 (rất tốt).',
  },
  {
    term: 'Max Drawdown (MDD)',
    fullName: 'Mức sụt giảm tài khoản tối đa từ đỉnh xuống đáy',
    category: 'risk_psychology',
    shortExplain: 'Cho biết giai đoạn xấu nhất tài khoản từng tụt bao nhiêu %. Quản trị vốn tốt giữ Max Drawdown dưới 10–15%.',
    example: 'Nếu MDD lên tới -50%, bạn phải kiếm lời +100% mới quay lại mức vốn ban đầu.',
  },
  {
    term: 'Backtest / Paper Trading',
    fullName: 'Kiểm chứng trên dữ liệu quá khứ / Giao dịch giả lập tiền ảo',
    category: 'risk_psychology',
    shortExplain: 'Hai bước bắt buộc trước khi dùng tiền thật: Backtest kiểm tra logic trên dữ liệu lịch sử, còn Paper Trading rèn tâm lý và theo dõi dự báo đúng/sai trên giá thực tế.',
    example: 'Dùng ngay tab Kiểm Chứng Backtest và Giả Lập Tiền Ảo trong ứng dụng này.',
  },
];
