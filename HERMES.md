# Jessica trên server 04

## Bản chạy trực tiếp

Mở [Jessica qua Cloudflare](https://ai.dqtech.cloud/) hoặc [qua Tailscale](http://100.86.5.3:5184/) từ máy ai-server (100.88.227.44). Trên server 04 có thể dùng http://localhost:5184/. WebUI tự chạy, không phụ thuộc Vite trên máy phát triển.

Cloudflare Tunnel chuyển ai.dqtech.cloud tới http://localhost:5184 trên server 04. Giữ Host mặc định. Backend chỉ nhận tên miền này qua loopback, kiểm tra CF-Connecting-IP và X-Forwarded-Proto, yêu cầu Origin https://ai.dqtech.cloud cho API và đặt cookie Secure cho phiên qua HTTPS. Người truy cập Internet có thể thấy trang đăng nhập nếu không có Cloudflare Access. Giới hạn IP Tailscale chỉ áp dụng cho đường Tailscale. Cả ba đường đều yêu cầu đăng nhập để chat và truy cập kỹ năng.

## Đăng nhập

Mật khẩu ban đầu của server 04 nằm trên máy ai-server trong `~/.config/jessica-webui/server04-initial.txt`. Tài khoản là `admin`. Đổi trong Tài khoản → Đổi mật khẩu. Sau khi lưu mật khẩu mới trong trình quản lý mật khẩu, xóa tệp ban đầu. Tệp này không cập nhật theo mật khẩu mới. Tài khoản → Đăng xuất kết thúc phiên. Phiên đăng nhập kéo dài 8 giờ, mất hiệu lực sau khi khởi động lại dịch vụ hoặc đổi mật khẩu ở phiên khác. Sau 5 lần sai, chờ một phút trước khi thử lại.

Server lưu salt và giá trị băm scrypt trong `/home/pc/.config/jessica-webui/auth.json`, ngoài thư mục triển khai. Không đưa tệp này hoặc mật khẩu vào dist hay git. Khi cập nhật WebUI, giữ nguyên auth.json. Nếu dựng máy mới, chạy `node server/init-admin.mjs` một lần dưới tài khoản chạy dịch vụ để khởi tạo admin riêng trên máy đó.

Bản phát triển có tài khoản admin độc lập, mật khẩu ban đầu trong `~/.config/jessica-webui/local-initial.txt`. Các bài kiểm thử trình duyệt mặc định đọc tệp ban đầu tương ứng. Sau khi đổi mật khẩu, đặt biến JESSICA_PASSWORD_FILE trỏ đến tệp riêng quyền 600 chứa mật khẩu kiểm thử. Không truyền mật khẩu qua tham số dòng lệnh.

## Cấu trúc dịch vụ

Trong /home/pc/jessica-webui trên server 04 có các thành phần sau.

- dist/ chứa giao diện đã build, font và file VRM.
- server/attachments.mjs xử lý ảnh và tệp đính kèm theo phiên đăng nhập. Ảnh đã lưu và tệp đầu ra nằm ngoài mã nguồn.
- server/auth.mjs quản lý đăng nhập, phiên và đổi mật khẩu.
- server/serve.mjs phục vụ giao diện cùng API, lắng nghe trên 127.0.0.1, ::1 và IP Tailscale tại cổng 5184.
- server/hermes.mjs chạy trực tiếp /home/pc/.local/bin/jessica với profile jessica. Mỗi tin nhắn được truyền qua stdin và các lượt tiếp theo dùng --resume. Agent và dữ liệu tại ~/.hermes/profiles/jessica/ không bị sao chép hay thay đổi cấu hình.
- server/hermes-resume.py đặt mức suy luận trên phiên Hermes trước khi gửi lượt tiếp theo. Mọi lượt dùng chung phiên Hermes và mặc định dùng `low`. Nút hình bộ não cạnh ô nhập bật `high` cho một lượt và tự tắt sau khi gửi.
- bin/node và bin/LICENSE là runtime riêng cùng giấy phép. app.sha256 dùng kiểm tra bản sao.
- Tệp dịch vụ nằm tại ~/.config/systemd/user/jessica-webui.service trên server 04. Bản gốc ở server/jessica-webui.service trong dự án.

Kiểm tra trên server 04 bằng `systemctl --user status jessica-webui`. Xem nhật ký bằng `journalctl --user -u jessica-webui -n 50`. Khi cập nhật, build trên máy phát triển, thay toàn bộ dist/ cùng server/serve.mjs, server/auth.mjs, server/hermes.mjs, server/voice.mjs, server/hermes-resume.py và server/attachments.mjs qua SSHFS đã xác minh và cập nhật app.sha256. Chỉ khi sửa unit mới cần chép lại unit và chạy `systemctl --user daemon-reload`. Dùng `systemctl --user restart jessica-webui` để đọc lại nội dung. Phiên WebUI cũ sẽ hết hạn.

Kiểm thử qua tên miền bằng `JESSICA_URL=https://ai.dqtech.cloud/ node tests/auth.mjs`. Kiểm thử chat trực tiếp qua Tailscale bằng `JESSICA_URL=http://100.86.5.3:5184/ node tests/hermes-live.mjs`. Thao tác này tạo phiên thật và gửi hai lượt chat.

## Trò chuyện bằng giọng nói

Mic cần HTTPS hoặc localhost. Ngừng nói khoảng 0,8 giây để tự gửi hoặc bấm nút vuông. Mỗi lượt tối đa 60 giây. Trình duyệt ước lượng khoảng lặng theo âm lượng. Ở nơi ồn, nên bấm nút vuông. Bấm × để hủy trước khi gửi.

WebUI gửi WAV mono 16 kHz PCM16 đến `/api/jessica/stt`. Server 04 dùng Faster-Whisper Small đa ngôn ngữ INT8, lọc khoảng lặng bằng Silero VAD. Bản thu chỉ nằm trong bộ nhớ. Văn bản nhận dạng đi qua luồng chat Hermes hiện có. API `/api/jessica/tts` gửi từng đoạn trả lời tối đa 300 ký tự tới Piper để tạo WAV. Cả hai API yêu cầu đăng nhập. Với mic, giao diện giữ trạng thái “Đang suy nghĩ…” trong lúc chờ Hermes trả lời xong rồi mới tạo giọng đọc. Toàn bộ lời đáp và tệp đính kèm xuất hiện khi bắt đầu phát đoạn âm thanh đầu tiên. Nếu chưa phát được, người dùng có thể chọn “Xem bằng chữ”.

### Cài dịch vụ trên server 04

Từ thư mục ~/jessica-webui, dùng tài khoản pc. Cần Python 3.12 và venv có pip. Khi triển khai chép cả server/voice-worker.py, server/voice-requirements.txt và server/jessica-voice.service. WebUI kết nối tới socket riêng ~/.config/jessica-webui/voice.sock. Vite trên máy phát triển dùng SSH vào server 04 để gọi cùng socket.

```bash
mkdir -p ~/.config/jessica-webui ~/.config/systemd/user
python3 -m venv ~/.local/share/jessica-stt/venv
py=~/.local/share/jessica-stt/venv/bin/python
"$py" -m pip install -r server/voice-requirements.txt
"$py" -c 'from faster_whisper import WhisperModel; [WhisperModel(m,device="cpu",compute_type="int8") for m in ("base","small")]'
cp server/jessica-voice.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now jessica-voice
```

JESSICA_MODEL trong unit mặc định là small. Có thể đổi thành base để giảm thời gian nhận dạng. Sau khi thay unit, chép lại và chạy daemon-reload. Sau khi thay mã Python hoặc model, chạy `systemctl --user restart jessica-voice`. Xem log bằng `journalctl --user -u jessica-voice -n 30`.

### Piper trên server 04

Chọn Tiếng Việt (vi) hoặc English (en) trên WebUI. Header X-Jessica-Language áp dụng cho STT, chat và TTS từng lượt, mặc định vi. Không đổi phiên Hermes khi chuyển ngôn ngữ. Piper dùng socket riêng ~/.config/jessica-webui/piper.sock với đường dẫn /tts/vi hoặc /tts/en. Whisper dùng /stt/vi hoặc /stt/en trên voice.sock. Cả hai chạy cục bộ. Vào Tài khoản để nghe thử giọng đã chọn.

Từ ~/jessica-webui, triển khai server/piper-worker.py và server/jessica-piper.service. Dùng môi trường riêng có pip và Python 3.12. Nếu thiếu ensurepip, tạo venv với --without-pip và dùng pip --python từ môi trường đã có pip để cài gói.

```bash
py=~/.local/share/jessica-tts/venv/bin/python
python3 -m venv ~/.local/share/jessica-tts/venv
"$py" -m pip install piper-tts==1.9.2
(cd ~/.local/share/jessica-tts && "$py" -m piper.download_voices vi_VN-vais1000-medium en_US-lessac-medium)
cp server/jessica-piper.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now jessica-piper
```

Giọng [VAIS-1000 medium](https://huggingface.co/rhasspy/piper-voices/blob/main/vi/vi_VN/vais1000/medium/MODEL_CARD) dùng dữ liệu VAIS-1000, CC BY 4.0. Xem giấy phép của [Piper](https://github.com/OHF-Voice/piper1-gpl) trước khi phân phối phần mềm.

[Lessac medium](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD) dùng cho tiếng Anh Mỹ.

Trong lúc phát âm thanh, Web Audio đo âm lượng và mức biến thiên tín hiệu để điều khiển ba biểu cảm miệng aa, oh và ee. Cử động đồng bộ theo âm thanh, không phân tích từng âm vị. Khi hết đoạn hoặc bấm hủy, Jessica thoát chế độ nói.

Thời gian trên giao diện tính từ lúc dừng thu đến khi bắt đầu phát đoạn đầu. STT bao gồm chuyển đổi WAV và tải lên. Thời gian Hermes tính tới khi có câu trả lời hoàn chỉnh. TTS bao gồm tải xuống và giải mã đoạn đầu. Dừng phát không thu hồi tác vụ đã gửi.

Chạy `node tests/voice-api.mjs` để thử backend giả lập. Sau khi build, chạy `node tests/voice.mjs` để thử giao diện với mic và API mô phỏng. Có thể đặt biến môi trường BROWSER_CHANNEL thành msedge.

## Bản phát triển trên máy cá nhân

Chạy `npm run dev` trong thư mục Jessica. Máy này phải kết nối được với Tailscale và đăng nhập SSH không tương tác bằng tài khoản đã cấu hình. Kiểm tra bằng lệnh sau.

```bash
ssh -o BatchMode=yes pc@100.86.5.3 '~/.local/bin/jessica skills list --enabled-only'
```

WebUI gọi /api/jessica/chat và /api/jessica/skills qua POST cùng nguồn. Vite chạy server/hermes.mjs trên máy này. Mỗi lượt hỏi dùng SSH để gọi ~/.local/bin/jessica, tức hermes -p jessica trên server 04. Câu hỏi đi qua stdin. Với tin nhắn gõ tay, giao diện hiển thị từng đoạn văn bản khi Hermes gửi qua SSE. Nếu Hermes chỉ gửi kết quả cuối, giao diện hiển thị khi lượt trả lời hoàn tất. Cử động được điều khiển cục bộ. Chưa có xem tiến độ công cụ hoặc phê duyệt từ trình duyệt.

Khi tải lại hoặc xóa cuộc trò chuyện, WebUI bắt đầu phiên mới. Hermes có thể lưu lịch sử và bộ nhớ trong profile riêng. Phiên đăng nhập hết hạn sau 8 giờ hoặc khi khởi động lại Vite. Nếu hết thời gian chờ 180 giây, kiểm tra kết quả trên server trước khi lặp lại thao tác có tác dụng phụ.

Chỉ dùng trên máy cá nhân tin cậy. Ai dùng được WebUI trên máy này cũng có thể yêu cầu Jessica làm việc với quyền hiện có của agent. Không chuyển tiếp cổng hay công khai qua tunnel. Chỉ phục vụ dist bằng máy chủ tĩnh sẽ không có API. Dùng npm run preview để thử bản build.

## Kỹ năng

Bấm Kỹ năng để đọc danh sách đang bật, chọn một tên, bổ sung yêu cầu và gửi. Việc chọn chỉ thêm hướng dẫn vào câu hỏi. Hermes quyết định gọi công cụ. Ví dụ chọn meeting-action-items rồi dán ghi chú cuộc họp và yêu cầu liệt kê việc, người phụ trách, thời hạn.

Để quản lý đúng profile, đăng nhập server 04 rồi dùng alias jessica. Thay mã ví dụ bằng mã đầy đủ từ kết quả tìm kiếm.

```bash
ssh pc@100.86.5.3
~/.local/bin/jessica skills search calendar
~/.local/bin/jessica skills inspect OWNER/REPO/SKILL
~/.local/bin/jessica skills install OWNER/REPO/SKILL
~/.local/bin/jessica skills list --enabled-only
~/.local/bin/jessica skills config
```

Đọc hướng dẫn, scripts và quyền cần thiết trước khi cài. Nếu tự viết, tạo ~/.hermes/profiles/jessica/skills/personal/tom-tat-viec/SKILL.md trên server 04. Nội dung mẫu sau chỉ dùng dữ liệu trong tin nhắn.

```markdown
---
name: tom-tat-viec
description: Tách đầu việc từ ghi chú tiếng Việt.
---

Khi người dùng yêu cầu tổng hợp việc từ ghi chú, lập bảng gồm việc cần làm, người phụ trách và hạn hoàn thành. Đánh dấu dữ liệu thiếu là "chưa rõ". Không gửi thông báo hay tạo lịch.
```

Mở lại danh sách Kỹ năng và bắt đầu cuộc trò chuyện mới để thử. Các thư mục skills trên máy phát triển không tự động đồng bộ. Kiểm tra đường dẫn, scripts, công cụ, tài khoản và khóa API của từng skill. Skill là hướng dẫn làm việc, bản thân nó không cấp quyền Google Drive, Gmail hoặc các hệ thống khác.

Tài liệu [Skills](https://hermesagent.com/docs/user-guide/features/skills) và [Profiles](https://hermesagent.com/docs/user-guide/profiles).

## Kiểm thử

npm test dùng phản hồi mô phỏng. Chạy node tests/hermes-live.mjs khi cổng 5173 đang chạy để thử hai lượt thật với profile Jessica. Bài thử tạo phiên trên Hermes và có thể tính phí theo nhà cung cấp.
