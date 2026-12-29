# Tính năng, kết quả kiểm thử thực tế và giới hạn

Kiểm thử ngày 2026-12-06 trên MacBook arm64 / macOS 27.0.1, với Claude Code 2.1.337 và Codex CLI 0.174.0, dùng phiên đăng nhập có sẵn. Script kiểm thử: `scripts/e2e-agents.js`, `scripts/e2e-history.js`, chạy trong app qua test hook `NEXORA_CAPTURE_JS`.

## Đã kiểm thử thực tế — ĐẠT
| Hạng mục | Kết quả |
|---|---|
| Phát hiện Claude Code / Codex | `~/.local/bin/claude` 2.1.337, `/opt/homebrew/bin/codex` 0.174.0 qua PATH của login shell |
| Dùng phiên xác thực sẵn có | cả hai `auth_state=ok`, không đăng nhập lại, không mở trang tải |
| Gửi yêu cầu, nhận phản hồi, streaming | Claude (haiku, effort low) 5 giây; Codex (effort low) 8 giây |
| Tạo file trong workspace | `claude.txt` (tool Write) và `codex.txt` (Shell) được tạo đúng nội dung |
| Tool calls + Approval | mỗi provider phát sinh 1 yêu cầu phê duyệt, duyệt qua UI flow rồi tiếp tục chạy |
| Lưu lịch sử, mở lại sau khi khởi động lại | 2 hội thoại NEXORA còn nguyên sau khi tắt/mở app; tab được khôi phục |
| Resume session | lượt 2 dùng đúng session ID cũ, trả lời đúng nội dung file đã tạo |
| Nhập lịch sử local | 29 phiên Claude Code + 97 thread Codex; mở phiên Claude (114 mục) và thread Codex (400 mục) |
| Tìm kiếm toàn văn | "xin chao" → 2 kết quả kèm trích đoạn; "hoc viet" (không dấu) → "Học viết content" |
| Hạn mức từ nguồn chính thức | Claude 5h đã dùng 3.5% / tuần 18.9% (`get_usage`); Codex 5h 62% / tuần 46% (`app-server`) |
| MCP / plugins / skills | Claude: 6 MCP đều connected; Codex: 8 MCP, 27 plugin, 112 skill |
| Artifacts | file do tool Write của Claude tạo được tự ghi nhận |
| Kiểm tra cách ly | thư mục cấu hình mới → `claude auth status`: chưa đăng nhập; `codex login status`: chưa đăng nhập (cách ly hoạt động) |
| Standard / Focus / Developer, sidebar, thu gọn | kiểm tra bằng ảnh chụp cửa sổ |
| Đóng gói và chạy | `NEXORA.app` (ký ad-hoc) khởi động, phát hiện CLI, quét lịch sử |
| Không phát sinh phí API | biến API key bị loại khỏi env; request đi qua gói đăng ký |

## Chưa kiểm thử / cần bạn tự kiểm tra
- **Đăng nhập tài khoản Claude/Codex thứ hai**: cần bạn đăng nhập trong Terminal. Đã xác minh cơ chế cách ly với hồ sơ trống, nhưng chưa thử hai tài khoản đã đăng nhập chạy song song.
- **Khởi động lại máy**: chưa reboot. Dữ liệu nằm trong SQLite ở Application Support (WAL được checkpoint khi thoát), cùng cơ chế với lần tắt/mở app đã kiểm thử.
- Thêm/xoá MCP, bật/tắt plugin, tạo/sửa skill: đã viết bằng lệnh CLI chính thức nhưng chưa chạy thật, vì sẽ thay đổi cấu hình hiện có của bạn.
- Đồng bộ ElevenLabs bằng API key: chưa có key để thử.

## Giới hạn kỹ thuật
1. **Lịch sử cloud** (Claude.ai, ChatGPT, Codex cloud) không được đồng bộ: không có API chính thức cho phép. NEXORA chỉ đọc lịch sử local của Claude Code/Codex và hội thoại tạo trong NEXORA.
2. **Hạn mức Claude** lấy qua API `get_usage` mà SDK đánh dấu *experimental*. Nếu Claude Code đổi API này, số liệu hiện "Chưa có dữ liệu" (không tự tạo số liệu). Mỗi lần đồng bộ (mặc định 15 phút) mở một phiên `claude` ngắn, không gửi prompt.
3. **Kling, Dreamina, Flow, Midjourney, Firefly, Suno, Gemini, ChatGPT**: không có API công khai để đọc credit, nên chỉ nhập thủ công. NEXORA không scrape web và không vượt CAPTCHA.
4. **Trạng thái MCP của Codex** chỉ có khi có thread đang chạy (`notStarted` khi rảnh): Codex khởi động MCP theo từng thread.
5. **Artifacts của Codex**: file Codex tạo bằng lệnh shell (thay vì `fileChange`) không tự được ghi nhận. Thêm bằng "Thêm file" trong Dự án.
6. **Terminal trong Developer Mode** là trình chạy lệnh không tương tác (không có PTY: cần `node-pty` native và Xcode). Nếu cần tương tác gốc, dùng "Mở bằng CLI gốc (Terminal)" hoặc "Mở Terminal.app".
7. **Xem trước DOCX** không hỗ trợ (mở bằng ứng dụng mặc định). PDF, ảnh, audio, video, HTML (sandbox), Markdown, code đều xem được.
8. App ký ad-hoc, chưa notarize: lần đầu mở cần chuột phải → Open. Build chỉ cho arm64.
9. Tiêu đề tự động lấy từ câu đầu của yêu cầu (không gọi AI thêm, nên không tốn hạn mức). Codex có thể tự đặt tên thread; tên đó sẽ được cập nhật.
10. Chính sách của Anthropic: SDK được dùng để điều khiển Claude Code CLI **của chính bạn** trên máy của bạn (sử dụng cá nhân). Đừng phân phối NEXORA cho người khác dùng chung đăng nhập claude.ai.
