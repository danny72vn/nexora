<div align="center">

<img src="docs/img/banner.svg" alt="NEXORA — Một nơi cho Claude Code & Codex" width="100%">

<br><br>

[![Release](https://img.shields.io/github/v/release/danny72vn/nexora?style=flat-square&color=6d4dff&label=release)](https://github.com/danny72vn/nexora/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-Apple%20Silicon-111?style=flat-square&logo=apple&logoColor=white)](https://github.com/danny72vn/nexora/releases/latest)
[![License](https://img.shields.io/badge/license-AGPL--3.0-1fb6ff?style=flat-square)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/danny72vn/nexora/total?style=flat-square&color=22c55e)](https://github.com/danny72vn/nexora/releases)

[English](README.md) · **Tiếng Việt**

### [⬇️ Tải NEXORA cho Mac](https://github.com/danny72vn/nexora/releases/latest)

<sub>Miễn phí · macOS chip Apple (M1 trở lên) · khoảng 130 MB</sub>

<sub>🪟 <a href="https://github.com/danny72vn/nexora/releases/download/v1.0.0/NEXORA-1.0.0-x64-setup.exe">Bản cài Windows 10/11 (bản thử, chưa kiểm tra trên máy thật)</a></sub>

</div>

---

## NEXORA là gì?

NEXORA là app macOS miễn phí, gom **Claude Code** và **Codex** vào một cửa sổ. Bạn trò chuyện, giao việc, tách riêng tài khoản cá nhân và công ty, và luôn biết mỗi tài khoản còn bao nhiêu hạn mức.

NEXORA **không** phải chatbot mới và không có máy chủ riêng. Mọi yêu cầu đi qua chính `claude` và `codex` đã cài trên máy bạn, dùng tài khoản và gói của bạn. Lịch sử chat, tài khoản và key đều nằm trên máy bạn.

## Có gì hay

| | |
|---|---|
| 💬 **Mọi AI ở một nơi** | Claude Code và Codex trong một app. Lịch sử xếp theo thư mục dự án, tìm được toàn bộ nội dung, gõ không dấu cũng ra. |
| 👥 **Nhiều tài khoản, không lẫn** | Tài khoản cá nhân và công ty, mỗi cái một hồ sơ riêng. Hai hồ sơ lỡ đăng nhập cùng một tài khoản thì NEXORA báo ngay. |
| 📊 **Hạn mức nhìn là thấy** | Hạn mức 5 giờ và theo tuần của từng tài khoản, cập nhật liên tục. Sắp hết giữa chừng thì **Bàn giao** sang tài khoản khác làm tiếp. |
| 🧩 **Bảng ý tưởng** | Vẽ quy trình thành các bước nối nhau, ghi app và tiêu chí cho từng bước. AI góp ý rồi chạy thật theo bảng. |
| 🛠 **Plugins · MCP · Skills** | Cài và quản lý theo từng tài khoản. Mỗi skill có giải thích ngắn bằng tiếng Việt dễ hiểu. |
| 🔔 **Không lỡ bản mới** | Claude Code hay Codex ra bản mới là ghi chú hiện ở Trang chủ, bấm một cái để Claude giải thích. |
| 📚 **Kiến thức** | Tin AI và video YouTube chọn theo mục tiêu của bạn. Nhờ AI tóm tắt hoặc lưu lại đọc sau. |
| 🤖 **Nexo** | Trợ lý nhỏ báo khi AI làm xong hay cần bạn duyệt, kèm mẹo dùng hằng ngày. |
| 🌏 **5 ngôn ngữ** | Tiếng Việt · English · 中文 · 한국어 · 日本語 |

## Ảnh chụp màn hình

**Trang chủ** — tình hình máy Mac: CPU, RAM, mạng, pin, ổ đĩa, kèm tin mới của Claude Code & Codex.

<img src="docs/img/home.png" alt="NEXORA home" width="100%">

**Tài khoản AI** — mọi tài khoản Claude Code / Codex với hạn mức 5 giờ và tuần, cùng credit các nền tảng ảnh/video/giọng.

<img src="docs/img/accounts.png" alt="NEXORA accounts" width="100%">

## Cài đặt 3 bước

> **Trước khi cài:** cần cài sẵn và đăng nhập ít nhất một trong hai: [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) (2.1.326 trở lên) hoặc [Codex CLI](https://github.com/openai/codex). NEXORA dùng chúng chứ không thay thế.

**1. Tải về**: lấy file `NEXORA-<phiên bản>-arm64.dmg` ở [bản phát hành mới nhất](https://github.com/danny72vn/nexora/releases/latest).

**2. Cài**: mở file DMG, kéo **NEXORA** vào **Applications**.

**3. Mở app**: NEXORA chưa có chứng chỉ nhà phát triển của Apple, nên lần đầu macOS có thể báo app *bị hỏng* hoặc *không xác minh được*. Mở **Terminal**, chạy lệnh này một lần rồi mở lại NEXORA:

```bash
xattr -dr com.apple.quarantine /Applications/NEXORA.app
```

Xong. NEXORA tự tìm `claude` và `codex`, dùng luôn tài khoản đang đăng nhập. Đổi ngôn ngữ ở **Cài đặt → Giao diện → Ngôn ngữ**.

<details>
<summary><b>Gặp lỗi?</b></summary>

<br>

- **Không tìm thấy Claude Code / Codex**: vào **Cài đặt → Claude Code & Codex → Chọn thủ công** và chỉ tới CLI.
- **Chưa đăng nhập**: vào **Cài đặt → Tài khoản → Đăng nhập**. Terminal mở lệnh đăng nhập chính thức, xong bấm **Kiểm tra**.
- **Keychain hỏi "NEXORA Safe Storage"**: chọn **Cho phép**. NEXORA dùng nó để mã hoá API key và token.
- **Muốn thêm tài khoản Claude/Codex thứ hai?** Vào **Cài đặt → Tài khoản → Thêm tài khoản**. Tài khoản đang dùng không bị đăng xuất.

</details>

## Câu hỏi thường gặp

**Có mất phí không?**
Không. NEXORA miễn phí và mã nguồn mở. Bạn chỉ dùng gói Claude hoặc ChatGPT mình đang có.

**Dữ liệu có bị gửi đi đâu không?**
Không. NEXORA không có máy chủ. Lịch sử chat, cài đặt và key nằm ở `~/Library/Application Support/NEXORA/` trên máy bạn, key được mã hoá bằng Keychain của macOS. NEXORA không sửa hay xoá lịch sử gốc của Claude Code và Codex.

**Chạy trên Mac Intel hay Windows được không?**
Chưa. Bản hiện tại dành cho Mac chip Apple (M1 trở lên).

**Sao lưu dữ liệu thế nào?**
NEXORA tự sao lưu mỗi ngày, giữ 15 bản. Sao lưu tay, khôi phục hoặc xuất dữ liệu ở **Cài đặt → Dữ liệu & Backup**.

## Build từ mã nguồn

Cần Node.js 22 trở lên.

```bash
git clone https://github.com/danny72vn/nexora.git
```
```bash
cd nexora && npm install
```
```bash
npm run package
```

App nằm ở `release/mac-arm64/NEXORA.app`, kèm file `.dmg`. Sửa code xong chạy `npm run typecheck`. Cấu trúc app: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Giấy phép

[AGPL-3.0](LICENSE). Bạn được dùng, sửa và chia sẻ NEXORA. Nếu phát hành bản đã sửa, hoặc chạy nó thành dịch vụ, bạn phải công khai mã nguồn theo cùng giấy phép.

## Tác giả

Làm tại Việt Nam 🇻🇳 bởi **Hoang Duc Anh (Danny)** · anhhd72@gmail.com

NEXORA có ích thì tặng repo một ⭐ nhé.

<sub>Claude, OpenAI/Codex, Kling, Dreamina, ElevenLabs, Gemini, Flow, Firefly, Suno là thương hiệu của chủ sở hữu. Logo chỉ dùng để nhận diện dịch vụ.</sub>
