# Jessica v1 · Hermes

[Xem hướng dẫn kết nối server 04 và thêm kỹ năng](HERMES.md).

Trợ lý anime 3D chạy trên trình duyệt hỗ trợ WebGL 2. Dùng Node.js 22.12 trở lên. Trong thư mục dự án, chạy `npm ci` khi cài lần đầu rồi `npm run dev`. Mở địa chỉ Vite in trong terminal.

## Trải nghiệm

Gõ phím và dùng mic trong cùng một cuộc trò chuyện. Với mic, Jessica hiện “Đang suy nghĩ…” cho đến khi bắt đầu phát tiếng. Nếu không phát được, chọn **Xem bằng chữ** để đọc câu trả lời.

- Chọn Toàn thân, Bán thân hoặc Cận mặt. Kéo để xoay, cuộn hoặc chụm hai ngón để zoom. Nút mũi tên vòng đặt lại camera. Esc thoát chế độ mở rộng.
- Khung chat nằm trên nền nhân vật. Yêu cầu trực tiếp như “Jessica, vẫy tay nhé” để thực hiện chuyển động hoặc biểu cảm theo quy tắc trong SOUL.md của profile Jessica.
- Thử nhắn “Chào Jessica”, “Em làm được gì?”, “Anh hơi mệt”, “Cười lên” hoặc “Gật đầu”. Hermes trả lời từ profile jessica trên server 04.
- Trên [Jessica HTTPS](https://ai.dqtech.cloud/), bấm mic, cho phép thu âm rồi bấm nút vuông để gửi. Jessica tự gửi khi bạn ngừng nói hoặc sau 60 giây. Bấm × để hủy. Whisper Small nhận dạng tiếng Việt và tiếng Anh trên server 04. Jessica chuyển sang chế độ nói và cử động miệng theo tiếng đọc. Bấm × khi đang nghe để dừng phát.
- Model mặc định nằm tại `public/jessica.vrm`. Thay file trong mã nguồn và build lại để cập nhật nhân vật.

Chọn **Tiếng Việt** hoặc **English** ở đầu khung chat trước khi gửi. Hai ngôn ngữ dùng cùng lịch sử. Lựa chọn lưu trên trình duyệt. Mở **Tài khoản → Nghe thử** để nghe VAIS-1000 (tiếng Việt) hoặc Lessac (tiếng Anh Mỹ).

## Phát triển

- src/avatar.ts quản lý Three.js, bộ nạp VRM, camera, chuyển động và biểu cảm.
- src/main.tsx điều phối giao diện và trạng thái hội thoại.
- src/provider.ts kết nối với server/hermes.mjs. Chế độ test dùng phản hồi mô phỏng.
- Chạy `npx playwright install chromium` khi chưa có trình duyệt cho Playwright, rồi `npm test` để kiểm tra tương tác. Dùng `npm run build` để kiểm tra TypeScript và tạo dist, `npm run preview` để xem bản build.

## Model


Model mặc định `public/jessica.vrm` là [VRM1_Constraint_Twist_Sample](https://github.com/pixiv/three-vrm/tree/dev/packages/three-vrm/examples/models) © 2022 pixiv Inc. [Giấy phép VRM 1.0](https://vrm.dev/licenses/1.0/) cùng các điều kiện trong metadata của tệp được giữ nguyên. Model cho phép sửa đổi và phân phối lại, cấm sử dụng cho mục đích thù ghét, phản xã hội, chính trị hoặc tôn giáo.
