export function CandlestickVisualGuide() {
  const patterns = [
    {
      name: 'Hammer (Nến Búa)',
      bias: 'Tín hiệu Đảo chiều TĂNG',
      biasColor: 'text-emerald-400 bg-emerald-500/15',
      desc: 'Thân nhỏ ở trên, râu dưới dài gấp 2–3 lần thân. Phe bán đạp mạnh xuống nhưng phe mua kéo bật lên cuối phiên — rất đáng chú ý khi xuất hiện tại vùng Hỗ trợ.',
      svg: (
        <svg viewBox="0 0 120 110" className="h-28 w-full">
          {/* Previous downtrend candles */}
          <line x1="25" y1="15" x2="25" y2="48" stroke="#f43f5e" strokeWidth="2" />
          <rect x="19" y="20" width="12" height="22" fill="#f43f5e" rx="1" />
          <line x1="48" y1="32" x2="48" y2="66" stroke="#f43f5e" strokeWidth="2" />
          <rect x="42" y="38" width="12" height="22" fill="#f43f5e" rx="1" />
          {/* Hammer candle */}
          <line x1="76" y1="54" x2="76" y2="98" stroke="#10b981" strokeWidth="2.5" />
          <rect x="69" y="56" width="14" height="14" fill="#10b981" rx="1.5" />
          {/* Support line */}
          <line x1="8" y1="98" x2="112" y2="98" stroke="#10b981" strokeDasharray="4 3" strokeWidth="1.2" />
          <text x="86" y="92" fill="#6ee7b7" fontSize="9">Râu đỡ dài</text>
        </svg>
      ),
    },
    {
      name: 'Shooting Star (Sao Băng)',
      bias: 'Tín hiệu Đảo chiều GIẢM',
      biasColor: 'text-rose-400 bg-rose-500/15',
      desc: 'Thân nhỏ ở dưới, râu trên dài vút. Giá bị đẩy lên cao nhưng bị xả mạnh trở lại cuối phiên — cảnh báo tạo đỉnh khi chạm Kháng cự.',
      svg: (
        <svg viewBox="0 0 120 110" className="h-28 w-full">
          <line x1="8" y1="14" x2="112" y2="14" stroke="#f43f5e" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="25" y1="62" x2="25" y2="95" stroke="#10b981" strokeWidth="2" />
          <rect x="19" y="68" width="12" height="22" fill="#10b981" rx="1" />
          <line x1="48" y1="42" x2="48" y2="75" stroke="#10b981" strokeWidth="2" />
          <rect x="42" y="48" width="12" height="22" fill="#10b981" rx="1" />
          {/* Shooting Star */}
          <line x1="76" y1="15" x2="76" y2="56" stroke="#f43f5e" strokeWidth="2.5" />
          <rect x="69" y="42" width="14" height="12" fill="#f43f5e" rx="1.5" />
          <text x="84" y="28" fill="#fda4af" fontSize="9">Bị xả mạnh</text>
        </svg>
      ),
    },
    {
      name: 'Doji (Nến Chữ Thập)',
      bias: 'Thị trường Lưỡng lự',
      biasColor: 'text-amber-300 bg-amber-500/15',
      desc: 'Giá mở cửa gần bằng giá đóng cửa (thân cực mỏng). Phe mua và phe bán cân sức tuyệt đối — báo hiệu xu hướng cũ đang yếu dần, hãy chờ nến tiếp theo xác nhận.',
      svg: (
        <svg viewBox="0 0 120 110" className="h-28 w-full">
          <line x1="35" y1="25" x2="35" y2="85" stroke="#94a3b8" strokeWidth="2" />
          <rect x="24" y="53" width="22" height="4" fill="#fbbf24" rx="1" />
          <line x1="78" y1="18" x2="78" y2="92" stroke="#94a3b8" strokeWidth="2" />
          <rect x="67" y="53" width="22" height="3" fill="#fbbf24" rx="1" />
          <text x="15" y="103" fill="#cbd5e1" fontSize="9">Doji chuẩn</text>
          <text x="61" y="103" fill="#cbd5e1" fontSize="9">Doji chân dài</text>
        </svg>
      ),
    },
    {
      name: 'Bullish Engulfing (Nhấn chìm Tăng)',
      bias: 'Tín hiệu MUA Mạnh',
      biasColor: 'text-emerald-400 bg-emerald-500/15',
      desc: 'Cây nến xanh thân lớn bao trùm hoàn toàn thân cây nến đỏ đứng trước. Dòng tiền mua vừa áp đảo hoàn toàn phe bán.',
      svg: (
        <svg viewBox="0 0 120 110" className="h-28 w-full">
          <line x1="42" y1="36" x2="42" y2="74" stroke="#f43f5e" strokeWidth="2" />
          <rect x="35" y="42" width="14" height="24" fill="#f43f5e" rx="1" />
          <line x1="72" y1="18" x2="72" y2="88" stroke="#10b981" strokeWidth="2.5" />
          <rect x="62" y="26" width="20" height="52" fill="#10b981" rx="1.5" />
          <text x="20" y="103" fill="#6ee7b7" fontSize="9">Nến xanh nuốt trọn nến đỏ</text>
        </svg>
      ),
    },
    {
      name: 'Bearish Engulfing (Nhấn chìm Giảm)',
      bias: 'Tín hiệu BÁN / Cảnh báo đỉnh',
      biasColor: 'text-rose-400 bg-rose-500/15',
      desc: 'Cây nến đỏ thân lớn nuốt trọn cây nến xanh liền trước. Áp lực bán bất ngờ áp đảo — nên cẩn trọng bảo vệ lợi nhuận.',
      svg: (
        <svg viewBox="0 0 120 110" className="h-28 w-full">
          <line x1="42" y1="34" x2="42" y2="72" stroke="#10b981" strokeWidth="2" />
          <rect x="35" y="40" width="14" height="24" fill="#10b981" rx="1" />
          <line x1="72" y1="18" x2="72" y2="88" stroke="#f43f5e" strokeWidth="2.5" />
          <rect x="62" y="24" width="20" height="54" fill="#f43f5e" rx="1.5" />
          <text x="18" y="103" fill="#fda4af" fontSize="9">Nến đỏ nuốt trọn nến xanh</text>
        </svg>
      ),
    },
    {
      name: 'Marubozu (Nến Đặc Thân)',
      bias: 'Xu hướng Cực Mạnh',
      biasColor: 'text-sky-300 bg-sky-500/15',
      desc: 'Thân dài, hầu như không có râu trên/dưới. Cho thấy một phe kiểm soát tuyệt đối từ đầu đến cuối phiên (tăng dứt khoát hoặc giảm dứt khoát).',
      svg: (
        <svg viewBox="0 0 120 110" className="h-28 w-full">
          <rect x="28" y="20" width="20" height="66" fill="#10b981" rx="2" />
          <rect x="72" y="20" width="20" height="66" fill="#f43f5e" rx="2" />
          <text x="20" y="102" fill="#6ee7b7" fontSize="9">Tăng mạnh</text>
          <text x="64" y="102" fill="#fda4af" fontSize="9">Giảm mạnh</text>
        </svg>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Section 1: Anatomy of a Japanese Candlestick */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <h3 className="text-lg font-bold text-white">
          🕯️ 1. Giải phẫu cấu tạo 1 cây Nến Nhật (Bullish vs Bearish)
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Mỗi cây nến tóm tắt toàn bộ cuộc chiến giữa Phe Mua và Phe Bán trong 1 khung thời gian
          (M15, H1, H4 hoặc 1 ngày D1).
        </p>

        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Bullish Candle SVG */}
          <div className="rounded-xl border border-emerald-500/30 bg-slate-950/80 p-4">
            <div className="text-sm font-bold text-emerald-400">Nến Xanh (Nến Tăng — Bullish)</div>
            <p className="mt-0.5 text-xs text-slate-400">
              Giá Đóng cửa CAO HƠN giá Mở cửa → Phe Mua chiến thắng.
            </p>
            <svg viewBox="0 0 320 220" className="mt-3 w-full max-w-sm mx-auto">
              {/* Upper wick */}
              <line x1="110" y1="22" x2="110" y2="62" stroke="#10b981" strokeWidth="3.5" />
              {/* Body */}
              <rect x="82" y="62" width="56" height="92" fill="#10b981" rx="4" />
              {/* Lower wick */}
              <line x1="110" y1="154" x2="110" y2="198" stroke="#10b981" strokeWidth="3.5" />

              {/* Guide lines & labels */}
              <line x1="118" y1="22" x2="180" y2="22" stroke="#64748b" strokeDasharray="3 3" />
              <text x="186" y="26" fill="#e2e8f0" fontSize="11" fontWeight="bold">Giá Cao nhất (High)</text>

              <line x1="142" y1="42" x2="180" y2="42" stroke="#64748b" strokeDasharray="3 3" />
              <text x="186" y="46" fill="#94a3b8" fontSize="10">Râu trên (Áp lực bán)</text>

              <line x1="142" y1="62" x2="180" y2="62" stroke="#10b981" strokeDasharray="3 3" />
              <text x="186" y="66" fill="#34d399" fontSize="11" fontWeight="bold">Giá Đóng cửa (Close)</text>

              <text x="186" y="112" fill="#6ee7b7" fontSize="11" fontWeight="bold">← Thân nến (Body)</text>
              <text x="186" y="126" fill="#94a3b8" fontSize="10">Thân càng dài, lực mua càng mạnh</text>

              <line x1="142" y1="154" x2="180" y2="154" stroke="#10b981" strokeDasharray="3 3" />
              <text x="186" y="158" fill="#34d399" fontSize="11" fontWeight="bold">Giá Mở cửa (Open)</text>

              <line x1="118" y1="198" x2="180" y2="198" stroke="#64748b" strokeDasharray="3 3" />
              <text x="186" y="202" fill="#e2e8f0" fontSize="11" fontWeight="bold">Giá Thấp nhất (Low)</text>

              <text x="14" y="180" fill="#6ee7b7" fontSize="10">Râu dưới</text>
              <text x="14" y="193" fill="#94a3b8" fontSize="9">(Lực bắt đáy)</text>
            </svg>
          </div>

          {/* Bearish Candle SVG */}
          <div className="rounded-xl border border-rose-500/30 bg-slate-950/80 p-4">
            <div className="text-sm font-bold text-rose-400">Nến Đỏ (Nến Giảm — Bearish)</div>
            <p className="mt-0.5 text-xs text-slate-400">
              Giá Đóng cửa THẤP HƠN giá Mở cửa → Phe Bán áp đảo.
            </p>
            <svg viewBox="0 0 320 220" className="mt-3 w-full max-w-sm mx-auto">
              <line x1="110" y1="22" x2="110" y2="62" stroke="#f43f5e" strokeWidth="3.5" />
              <rect x="82" y="62" width="56" height="92" fill="#f43f5e" rx="4" />
              <line x1="110" y1="154" x2="110" y2="198" stroke="#f43f5e" strokeWidth="3.5" />

              <line x1="118" y1="22" x2="180" y2="22" stroke="#64748b" strokeDasharray="3 3" />
              <text x="186" y="26" fill="#e2e8f0" fontSize="11" fontWeight="bold">Giá Cao nhất (High)</text>

              <line x1="142" y1="62" x2="180" y2="62" stroke="#f43f5e" strokeDasharray="3 3" />
              <text x="186" y="66" fill="#fb7185" fontSize="11" fontWeight="bold">Giá Mở cửa (Open)</text>

              <text x="186" y="112" fill="#fda4af" fontSize="11" fontWeight="bold">← Thân nến (Body)</text>
              <text x="186" y="126" fill="#94a3b8" fontSize="10">Thân càng dài, lực xả càng mạnh</text>

              <line x1="142" y1="154" x2="180" y2="154" stroke="#f43f5e" strokeDasharray="3 3" />
              <text x="186" y="158" fill="#fb7185" fontSize="11" fontWeight="bold">Giá Đóng cửa (Close)</text>

              <line x1="118" y1="198" x2="180" y2="198" stroke="#64748b" strokeDasharray="3 3" />
              <text x="186" y="202" fill="#e2e8f0" fontSize="11" fontWeight="bold">Giá Thấp nhất (Low)</text>
            </svg>
          </div>
        </div>
      </div>

      {/* Section 2: 6 Classic Candlestick Patterns */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <h3 className="text-lg font-bold text-white">
          ✨ 2. 6 Mô hình Nến Nhật thực chiến hay gặp nhất
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Ghi nhớ hình dáng 6 mô hình này để nhận diện điểm đảo chiều tại vùng Hỗ trợ & Kháng cự.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {patterns.map((p) => (
            <div
              key={p.name}
              className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-white">{p.name}</h4>
                </div>
                <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${p.biasColor}`}>
                  {p.bias}
                </span>
                <div className="my-3 rounded-lg bg-slate-900/90 p-2">{p.svg}</div>
                <p className="text-xs leading-relaxed text-slate-300">{p.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 3: Visual Guide to Chart Lines (EMA + Support/Resistance + SL/TP) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <h3 className="text-lg font-bold text-white">
          📐 3. Minh họa trực quan các đường trên biểu đồ StockSense
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* EMA Stack Visual */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4">
            <h4 className="text-sm font-bold text-amber-300">
              3 đường EMA xếp tầng (Vàng 20 • Xanh 50 • Tím 200)
            </h4>
            <svg viewBox="0 0 320 140" className="mt-3 w-full rounded-lg bg-slate-900 p-2">
              {/* EMA 200 Purple */}
              <path d="M 10 120 Q 150 110 305 78" fill="none" stroke="#a855f7" strokeWidth="2.5" />
              {/* EMA 50 Blue */}
              <path d="M 10 105 Q 150 85 305 48" fill="none" stroke="#38bdf8" strokeWidth="2.5" />
              {/* EMA 20 Yellow */}
              <path d="M 10 90 Q 150 62 305 24" fill="none" stroke="#f59e0b" strokeWidth="2.5" />
              {/* Price zig-zag above EMA20 */}
              <polyline
                points="15,82 55,66 85,74 135,48 165,58 225,28 255,38 300,12"
                fill="none"
                stroke="#10b981"
                strokeWidth="2"
              />
              <circle cx="165" cy="58" r="5" fill="#10b981" />
              <text x="155" y="75" fill="#6ee7b7" fontSize="9">Điểm hồi đẹp về EMA20</text>
              <text x="242" y="21" fill="#fbbf24" fontSize="9">EMA20</text>
              <text x="242" y="54" fill="#38bdf8" fontSize="9">EMA50</text>
              <text x="242" y="84" fill="#c084fc" fontSize="9">EMA200</text>
            </svg>
            <p className="mt-2 text-xs text-slate-300">
              Khi <strong>Vàng &gt; Xanh &gt; Tím</strong> và hướng dốc lên, xu hướng tăng rất bền. Điểm mua an
              toàn nhất là khi giá chỉnh nhẹ chạm về gần đường Vàng (Pullback).
            </p>
          </div>

          {/* Support / Resistance + SL/TP R:R 1:2 Visual */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4">
            <h4 className="text-sm font-bold text-emerald-300">
              Sàn Hỗ trợ, Trần Kháng cự & Kế hoạch SL / TP (R:R 1:2)
            </h4>
            <svg viewBox="0 0 320 140" className="mt-3 w-full rounded-lg bg-slate-900 p-2">
              {/* Resistance / TP zone */}
              <rect x="10" y="16" width="300" height="14" fill="rgba(244,63,94,0.14)" />
              <line x1="10" y1="24" x2="310" y2="24" stroke="#f43f5e" strokeDasharray="4 3" strokeWidth="1.5" />
              <text x="16" y="21" fill="#fda4af" fontSize="9" fontWeight="bold">Kháng cự / Chốt lời TP (+2R)</text>

              {/* Entry line */}
              <line x1="10" y1="84" x2="310" y2="84" stroke="#38bdf8" strokeWidth="1.5" />
              <text x="16" y="80" fill="#7dd3fc" fontSize="9" fontWeight="bold">Vùng Mua gần Hỗ trợ (Entry)</text>

              {/* Support zone */}
              <rect x="10" y="86" width="300" height="14" fill="rgba(16,185,129,0.15)" />
              <line x1="10" y1="94" x2="310" y2="94" stroke="#10b981" strokeDasharray="4 3" strokeWidth="1.5" />

              {/* Stop Loss */}
              <line x1="10" y1="118" x2="310" y2="118" stroke="#ef4444" strokeDasharray="2 3" strokeWidth="1.8" />
              <text x="16" y="131" fill="#fca5a5" fontSize="9" fontWeight="bold">Cắt lỗ SL dưới sàn (-1R = tối đa 1–2% vốn)</text>

              {/* Profit & Risk boxes */}
              <rect x="210" y="24" width="75" height="60" fill="rgba(16,185,129,0.22)" stroke="#10b981" strokeWidth="1" />
              <text x="225" y="58" fill="#6ee7b7" fontSize="10" fontWeight="bold">Lãi +2R</text>
              <rect x="210" y="84" width="75" height="34" fill="rgba(239,68,68,0.22)" stroke="#ef4444" strokeWidth="1" />
              <text x="227" y="105" fill="#fca5a5" fontSize="10" fontWeight="bold">Lỗ -1R</text>
            </svg>
            <p className="mt-2 text-xs text-slate-300">
              Mua gần sàn Hỗ trợ giúp khoảng Cắt lỗ (SL) ngắn, còn khoảng chạy lên Kháng cự (TP) dài
              gấp 1.5–2 lần — giúp bạn kiếm lời bền vững ngay cả khi chỉ đúng 45–50% số lệnh.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
