# NEXORA — AI Workspace & Monitor

Ứng dụng desktop macOS để làm việc hằng ngày với **Claude Code** và **Codex** đã cài sẵn trên máy, kèm lịch sử trò chuyện, quản lý nhiều tài khoản, Plugins/MCP/Skills, Artifacts và **AI Monitor** theo dõi hạn mức 5 giờ / tuần.

NEXORA **không** phải chatbot mới: mọi yêu cầu đi qua chính CLI `claude` và `codex` trên máy, với phiên đăng nhập sẵn có của bạn.

## Cài đặt

**Yêu cầu:** macOS trên Apple Silicon (M1 trở lên). Cần cài sẵn ít nhất một trong hai: [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) ≥ 2.1.326, hoặc [Codex CLI](https://github.com/openai/codex) có `app-server`. NEXORA không tự cài hay cập nhật các CLI này.

1. Tải `NEXORA-<version>-arm64.dmg` ở mục Releases, mở ra và kéo **NEXORA** vào Applications.
2. Bản phát hành được ký ad-hoc, chưa notarize. Nếu macOS báo "NEXORA bị hỏng" hoặc "không xác minh được nhà phát triển", chạy một lần rồi mở lại:
   ```bash
   xattr -dr com.apple.quarantine /Applications/NEXORA.app
   ```
3. NEXORA tự tìm `claude` và `codex` (PATH của login shell, Homebrew, npm, `~/.local/bin`). Nếu không thấy: **Cài đặt → Claude Code & Codex → Chọn thủ công**.
4. **Đăng nhập:**
   - CLI đã đăng nhập sẵn trên máy thì NEXORA dùng luôn, không đăng nhập lại.
   - Chưa đăng nhập thì vào **Cài đặt → Tài khoản → Đăng nhập**. Terminal sẽ mở lệnh đăng nhập chính thức; xong bấm **Kiểm tra**.
   - CLI chưa cài thì nút đổi thành **Hướng dẫn cài**.
5. macOS có thể hỏi quyền cho "NEXORA Safe Storage" (Keychain). Chọn **Cho phép**: API key và token được mã hoá bằng khoá này.

Dữ liệu của NEXORA nằm ở `~/Library/Application Support/NEXORA` trên máy của từng người. Repo không chứa tài khoản, token hay lịch sử nào.

## Sử dụng nhanh

| Thao tác | Cách làm |
|---|---|
| Cuộc trò chuyện mới | **Tạo mới** (⌘N); mũi tên ▾ để chọn Claude Code / Codex hoặc chọn thư mục làm việc |
| Tìm toàn văn | ô tìm kiếm (⌘K), có hỗ trợ gõ không dấu; lọc theo khoảng thời gian, tài khoản, nhà cung cấp |
| Chế độ hiển thị | Standard ⌘1 · Focus ⌘2 · Developer ⌘3; ẩn/hiện sidebar ⌘B / ⌥⌘B; kéo mép panel để đổi kích thước |
| Model / effort / quyền | các ô chọn trên đầu cuộc trò chuyện |
| Phê duyệt | thẻ màu vàng trong luồng chat: Cho phép · Luôn cho phép trong phiên · Từ chối |
| Đính kèm | nút 📎 hoặc kéo-thả file vào ô nhập |
| Skills / lệnh | nút ▦ trong ô nhập |
| Mở bằng CLI gốc | menu ⋯ của cuộc trò chuyện → mở Terminal và chạy `claude --resume <id>` / `codex resume <id>` |
| Đổi tài khoản | ô chọn tài khoản trên thanh trên, hoặc mục Tài khoản trong sidebar |
| Thêm tài khoản | AI Monitor → Thêm tài khoản (hoặc Cài đặt → Tài khoản) |

### Thêm tài khoản Claude / Codex thứ hai
NEXORA tạo một hồ sơ riêng (`CLAUDE_CONFIG_DIR` / `CODEX_HOME`) trong thư mục dữ liệu của NEXORA rồi mở Terminal với lệnh đăng nhập chính thức (`claude auth login` / `codex login`). Tài khoản đang dùng **không** bị đăng xuất. Sau khi đăng nhập xong, bấm **Kiểm tra**, rồi chạy **Kiểm tra cách ly tài khoản** trong Cài đặt.

### Credit của nền tảng video / marketing
Thêm tài khoản ở **Cài đặt → Tài khoản → Thêm tài khoản**. Với nền tảng có nguồn chính thức, phần đăng nhập mở ngay sau khi thêm. Nút **Kết nối / Đăng nhập** và nút ↻ (kiểm tra lại) có ở cả bảng tài khoản lẫn thẻ trong AI Monitor.

| Nền tảng | Nguồn chính thức | Cách kết nối |
|---|---|---|
| Dreamina / Seedance | CLI `dreamina-canvas` (cần cài trước) | Tài khoản đầu dùng profile `default`. Mỗi tài khoản thêm có profile riêng: **Đăng nhập** mở Terminal, NEXORA tự nhận khi đăng nhập xong |
| Kling | MCP chính thức `kling.ai/mcp`, OAuth (PKCE), chỉ xin quyền `account.credit.read` | **Kết nối** mở cửa sổ đăng nhập riêng cho từng tài khoản, cookie riêng, nên nhiều tài khoản Kling không dính nhau |
| ElevenLabs | REST `/v1/user/subscription` | **Nhập API key** (chỉ cần quyền User: Read), lưu mã hoá |

- **Nền tảng chưa có trong danh sách:** dùng **Thêm nền tảng mới**, rồi chọn một trong hai cách:
  - **Nhập thủ công:** bạn tự gõ số credit.
  - **MCP chính thức:** dán địa chỉ MCP của nền tảng, bấm **Kiểm tra** để biết NEXORA có kết nối được không.
- **Cách NEXORA đọc credit qua MCP:** NEXORA tự tìm công cụ đọc credit và chỉ gọi công cụ chỉ đọc, không có tham số. Nó không bao giờ gọi công cụ tạo ảnh hay video.
- **Lưu ý về MCP:** chỉ dùng được với máy chủ MCP hỗ trợ OAuth có đăng ký ứng dụng tự động (dynamic client registration). Máy chủ chỉ nhận API key cố định thì dùng Nhập thủ công.
- **Nền tảng chưa có nguồn chính thức** (Flow, Midjourney, Firefly, Suno, ChatGPT, Gemini…): nhập thủ công, có gắn nhãn rõ.

## Build từ mã nguồn

```bash
npm install
```
```bash
npm run dev
```
```bash
npm run package
```
Cần Node.js 22 trở lên. `npm run dev` build rồi chạy app; `npm run package` tạo `release/mac-arm64/NEXORA.app` (ký ad-hoc) và `release/NEXORA-<version>-arm64.dmg`. Typecheck: `npm run typecheck`. Muốn thử như máy mới cài (dữ liệu trống) mà không đụng dữ liệu thật: `NEXORA_DATA_DIR=/tmp/nexora-test npm run dev`.

## Dữ liệu, backup và khôi phục

- Toàn bộ dữ liệu: `~/Library/Application Support/NEXORA/` — `nexora.db` (SQLite, WAL), `backups/`, `logs/`, `profiles/` (hồ sơ CLI của tài khoản thêm mới).
- Cập nhật app không đụng tới thư mục này. Database có migration theo phiên bản; trước mỗi migration sẽ tự backup.
- **Backup tự động** mỗi ngày (giữ 15 bản). Backup tay / khôi phục / xuất JSON: **Cài đặt → Dữ liệu & Backup**. Khôi phục sẽ backup dữ liệu hiện tại trước khi thay thế.
- Kiểm tra toàn vẹn (`PRAGMA quick_check`) chạy mỗi lần khởi động và hiển thị trong Cài đặt.
- Backup thủ công khi app đã tắt: chép nguyên thư mục `~/Library/Application Support/NEXORA/`.
- Lịch sử gốc của Claude Code (`~/.claude/projects`) và Codex (`~/.codex/sessions`) **không** bị NEXORA sửa hay xoá; "Xoá" trong NEXORA chỉ xoá bản ghi trong NEXORA.

Xem thêm: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/TEST-RESULTS.md](docs/TEST-RESULTS.md) (tính năng, kết quả kiểm thử, giới hạn).

Tác giả: **Hoang Duc Anh (Danny)**, người Việt Nam · anhhd72@gmail.com. Logo của Claude, OpenAI/Codex, Kling, Dreamina, ElevenLabs, Gemini, Flow, Firefly, Suno lấy từ trang chính thức của từng nền tảng, thuộc về chủ sở hữu, chỉ dùng để nhận diện dịch vụ.
