# Đồng bộ Jessica

Mã nguồn trong dự án này và Jessica WebUI trên server 04 (`pc@100.86.5.3`, thư mục `/home/pc/jessica-webui`) là cùng một ứng dụng.

- Mặc định, khi người dùng yêu cầu thay đổi ứng dụng, cập nhật mã nguồn tại đây, kiểm thử, build và triển khai lên server 04 theo `HERMES.md` trong cùng lượt làm việc. Tôn trọng yêu cầu giới hạn phạm vi của người dùng.
- Kiểm tra khác biệt trước khi ghi đè. Nếu sửa trực tiếp trên server, đưa thay đổi tương ứng về mã nguồn. Giữ nguyên bí mật, dữ liệu người dùng và profile Hermes khi triển khai.
- Kiểm tra `app.sha256`, trạng thái dịch vụ `jessica-webui`, phản hồi WebUI và chức năng vừa sửa. Nếu chưa đồng bộ hoặc chưa xác minh được, báo rõ phần còn thiếu và nguyên nhân.
- Thay đổi chỉ liên quan đến tài liệu hoặc hướng dẫn làm việc không cần triển khai hay khởi động lại dịch vụ.
