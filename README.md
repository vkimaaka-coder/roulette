# Roulette Analyzer Private

Website thống kê Roulette châu Âu (0–36), có bảo vệ bằng HTTP Basic Authentication ở middleware. Lịch sử được lưu trong localStorage của trình duyệt, không đồng bộ giữa các thiết bị.

## Deploy lên Vercel

1. Tạo tài khoản tại https://vercel.com và https://github.com nếu chưa có.
2. Tạo GitHub repository mới, ví dụ `roulette-analyzer-private`.
3. Giải nén ZIP này và tải toàn bộ nội dung thư mục lên repository (các file `package.json`, `middleware.js`, `app/` phải nằm ở thư mục gốc).
4. Vào Vercel → Add New → Project → Import Git Repository → chọn repository vừa tạo → Deploy.
5. Trong Vercel, mở Project → Settings → Environment Variables.
6. Thêm biến:
   - Name: `ROULETTE_PASSWORD`
   - Value: tự đặt một mật khẩu mạnh, không dùng mật khẩu email/ngân hàng.
   - Environments: Production (có thể chọn thêm Preview/Development nếu muốn).
7. Save, sau đó vào Deployments → Redeploy deployment mới nhất để áp dụng mật khẩu.
8. Vercel sẽ cấp URL dạng `https://ten-du-an.vercel.app`. Mở URL, trình duyệt sẽ hỏi tên người dùng và mật khẩu. Có thể nhập username tùy ý; mật khẩu là giá trị `ROULETTE_PASSWORD`.

## Bảo mật và giới hạn

- Không ghi mật khẩu trực tiếp vào mã nguồn hoặc GitHub.
- Đổi mật khẩu bằng cách cập nhật Environment Variable và redeploy.
- HTTP Basic Auth bảo vệ trang bằng một lớp đăng nhập; dùng HTTPS của Vercel.
- Dữ liệu lịch sử nằm trong localStorage của từng trình duyệt/thiết bị. Xóa dữ liệu trình duyệt có thể làm mất lịch sử.
- Không nhập thông tin tài khoản casino, ngân hàng hoặc dữ liệu nhạy cảm vào app.
- Thống kê quá khứ không dự báo kết quả roulette; mỗi vòng quay công bằng là độc lập.


## Nhập kết quả từ ảnh (OCR)
- App có thể dùng Tesseract.js để nhận dạng chữ/số trong ảnh được người dùng tải lên.
- Nên crop ảnh sát vùng lịch sử kết quả Roulette, chỉ chứa các ô số; OCR có thể nhầm số từ các thành phần giao diện khác.
- Kết quả OCR chỉ là danh sách gợi ý. Người dùng phải kiểm tra và xác nhận trước khi đưa vào lịch sử.
- Không tự động đăng nhập, đọc dữ liệu nền, điều khiển tài khoản hoặc đặt cược trên Danske Spil.
