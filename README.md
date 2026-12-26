# StockSense Academy — Ứng dụng Học & Thực Hành Chứng Khoán (React TypeScript + Python FastAPI)

Nền tảng web miễn phí giúp người mới **học hiểu bản chất chứng khoán, đọc biểu đồ kỹ thuật, quản trị vốn 1–2% và thực hành tiền ảo** trên Cổ phiếu Việt Nam (`FPT.VN`, `VCB.VN`, `HPG.VN`, `VNM.VN`...), Cổ phiếu Mỹ (`NVDA`, `AAPL`, `TSLA`...), Chỉ số, Vàng, Forex & Crypto — **không cần đăng nhập, không cần cài MT5**.

## Kiến trúc công nghệ
- **Frontend (`frontend/`):** React 19 + TypeScript + Vite + Tailwind CSS + TradingView `lightweight-charts`.
- **Backend (`app/`):** Python FastAPI (phân tích đa khung thời gian EMA 20/50/200, RSI, MACD, ATR, Hỗ trợ/Kháng cự, Trợ lý AI nội bộ + tùy chọn Gemini/OpenAI/Groq, Kiểm chứng Backtest không nhìn trước tương lai).
- **Lưu trữ cá nhân (Multi-user miễn phí):** Sổ lệnh giả lập tiền ảo, tiến độ Học viện và API Key AI tùy chọn được lưu hoàn toàn trên `localStorage` của từng trình duyệt — không lộ dữ liệu giữa các người dùng.
- **Triển khai Vercel (`vercel.json`):** Sử dụng **Vercel Services** *(Beta)* để deploy chung React frontend (`/(.*)`) và Python FastAPI backend (`/api/(.*)`) trong cùng một dự án.

## 4 Tính năng chính
1. **📊 Biểu Đồ & AI Phân Tích:**
   - 6 nhóm thị trường: **🇻🇳 Cổ phiếu VN**, **🏢 Cổ phiếu Mỹ**, **📈 Chỉ số & USD**, **🥇 Vàng & Hàng hóa**, **💱 Forex**, **₿ Crypto 24/7** + tìm mã tùy chọn.
   - Giải thích tín hiệu bằng tiếng Việt đời thường + Trợ lý AI hỏi đáp trực tiếp + Quét tín hiệu cả nhóm.
2. **🎓 Học Viện Chứng Khoán:**
   - 6 bài học thực chiến từ tâm lý tránh FOMO, đọc nến Nhật, Hỗ trợ/Kháng cự, RSI/MACD, quy tắc quản trị vốn 1–2% đến kỷ luật Cắt lỗ.
   - Trắc nghiệm kiểm tra hiểu bài + Công cụ tính khối lượng mua cổ phiếu an toàn.
3. **💼 Giả Lập Đầu Tư (Tiền Ảo `$10,000`):**
   - Mở lệnh ảo kèm SL/TP tự động, đồng bộ giá Live, ghi nhật ký lý do vào lệnh.
4. **🧪 Kiểm Chứng Quá Khứ (Backtest):**
   - Chạy mô phỏng lịch sử, vẽ đường cong vốn (Equity Curve), xem Win Rate, Profit Factor và Max Drawdown.

## Chạy thử trên máy tính (Development)

Mở 2 cửa sổ terminal:

1. **Chạy Backend Python (cổng 8000):**
   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```
2. **Chạy Frontend React TypeScript (cổng 5173, tự proxy `/api` sang 8000):**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Sau đó mở `http://localhost:5173`.

## Đưa lên Vercel để chia sẻ cho mọi người

1. Đẩy mã nguồn lên GitHub.
2. Vào [vercel.com](https://vercel.com) → **Add New Project** → Chọn repo của bạn → bấm **Deploy** (hoặc chạy `npx vercel --prod` trong thư mục gốc).
3. `vercel.json` sẽ tự động build `frontend/` (React Vite) và `app/main.py` (Python FastAPI) chạy chung trên một tên miền.

## Kiểm thử tự động
```powershell
.\.venv\Scripts\python.exe -m pytest -v
cd frontend; npm run build
```

> **Lưu ý giáo dục:** Ứng dụng phục vụ mục đích học tập và thực hành phân tích kỹ thuật, không phải khuyến nghị mua/bán hay tư vấn đầu tư tài chính.
