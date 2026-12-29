# Kiến trúc NEXORA

## Lựa chọn nền tảng
Môi trường đã kiểm tra: macOS 27.0.1 arm64, Node 26, Swift CLT (**không có Xcode**, không có Rust), Claude Code 2.1.337, Codex CLI 0.174.0.

- **Electron 45 + React 19 + TypeScript.** Không có Xcode nên không build được app SwiftUI hoàn chỉnh; không có Rust nên không dùng Tauri. Electron cho phép chạy trực tiếp Agent SDK chính thức của Claude (Node) và tiến trình `codex app-server` trong main process.
- **SQLite có sẵn (`node:sqlite`)**: không cần module native, có FTS5 với `remove_diacritics` cho tìm kiếm tiếng Việt.
- Agent SDK được **bundle** vào `dist/main.mjs` và trỏ vào file `claude` đã cài (`pathToClaudeCodeExecutable`), nên không kéo theo binary Claude 400MB đi kèm SDK. App đóng gói không chứa `node_modules`.

## Các tiến trình
```
Renderer (React, sandbox, contextIsolation, CSP)
   │  window.nexora.invoke(method)  ← chỉ các method trong whitelist
   ▼
Preload (contextBridge, không có Node API)
   ▼
Main process
   ├─ db.ts          SQLite: migration, backup/restore, integrity, settings
   ├─ shellenv.ts    env của login shell, loại biến ANTHROPIC_*/CLAUDE_*/OPENAI_API_KEY; tìm CLI
   ├─ accounts.ts    tài khoản, hồ sơ CLAUDE_CONFIG_DIR / CODEX_HOME, kiểm tra đăng nhập, Keychain (safeStorage)
   ├─ sessions.ts    các phiên đang chạy, gom delta khi streaming (40ms), approval, log sự kiện gốc
   ├─ claude.ts      Claude Agent SDK → `claude` (stream-json, canUseTool, resume, get_usage)
   ├─ codex.ts       `codex app-server` JSON-RPC (mỗi tài khoản một tiến trình)
   ├─ history.ts     chỉ mục lịch sử local (Claude JSONL, Codex thread/list), nạp khi mở
   ├─ usage.ts       adapter hạn mức + lịch sử usage + thông báo
   ├─ extensions.ts  MCP / plugins / skills qua lệnh CLI chính thức
   └─ store.ts       hội thoại, tin nhắn, FTS, artifacts, thông báo
```

## Tích hợp Claude Code
- `query()` của `@anthropic-ai/claude-agent-sdk` với `prompt` là async iterable (giữ phiên mở qua nhiều lượt), `includePartialMessages` để stream, `settingSources: user/project/local` để nạp MCP, skills, plugins, CLAUDE.md của chính bạn.
- **Approval**: callback `canUseTool` → thẻ phê duyệt trong UI. "Luôn cho phép trong phiên" chỉ áp quy tắc với `destination: 'session'`, nên NEXORA không bao giờ ghi vào file settings của bạn. Không cung cấp `bypassPermissions`.
- Câu hỏi `AskUserQuestion` hiển thị dạng lựa chọn; câu trả lời trả về qua `updatedInput.answers`.
- **Resume**: `resume: session_id`. Phiên rảnh hơn 20 phút sẽ được đóng để giải phóng RAM và resume lại khi gửi tin tiếp.
- **Chi phí**: loại `ANTHROPIC_API_KEY`/`ANTHROPIC_BASE_URL` khỏi môi trường, nên request luôn đi qua gói claude.ai đã đăng nhập.
- **Hạn mức**: control request `get_usage` của SDK (cùng endpoint `/usage` của Claude Code) trong một phiên kiểm tra không gửi prompt, cộng với `rate_limit_event` trong lúc chạy.

## Tích hợp Codex
- `codex app-server` (JSON-RPC qua stdio): `initialize` → `thread/start|resume` → `turn/start`, stream `item/*`, `turn/interrupt` để dừng.
- Approval: `item/commandExecution/requestApproval`, `item/fileChange/requestApproval`, `item/permissions/requestApproval`, `item/tool/requestUserInput`. Request không có phiên sở hữu thì từ chối thay vì tự cho phép.
- Chế độ quyền mặc định "Theo config.toml", tức tôn trọng cấu hình của bạn.
- Hạn mức: `account/rateLimits/read` + thông báo `account/rateLimits/updated` (cửa sổ 300 phút → 5 giờ, 10080 phút → tuần, cộng hạn mức theo từng limit ID nếu có).
- Lịch sử: `thread/list` (index), `thread/read includeTurns` (khi mở).

## Mô hình dữ liệu (SQLite)
`accounts`, `projects`, `conversations` (source: nexora | claude-local | codex-local; unique theo provider+account+session_id), `messages` (item đã chuẩn hoá), `search` (FTS5), `usage_snapshots`, `manual_usage`, `artifacts` (chỉ đường dẫn + metadata + lịch sử phiên bản), `notifications`, `settings` (trạng thái UI, tab, kích thước panel), `secrets` (mã hoá bằng safeStorage/Keychain).

## Bảo mật
- Renderer: `sandbox`, `contextIsolation`, không `nodeIntegration`, CSP chặt, chặn điều hướng, link http(s) mở bằng trình duyệt mặc định.
- IPC: chỉ một kênh, chỉ các method có trong whitelist, chặn frame không phải `file://`.
- Đọc file / xem trước qua `nexora-file://`: chỉ cho phép artifacts, workspace của hội thoại, thư mục dự án và file người dùng đính kèm.
- Log có che token/key (`redact()`); API key lưu bằng safeStorage (Keychain), không lưu plaintext.
- Không tự chạy lại tác vụ sau khi khởi động lại: phiên đang chạy dở được đánh dấu `interrupted` (có thể resume).

## Thêm nền tảng mới
Thêm một dòng vào `PROVIDERS` trong `src/main/accounts.ts`. Nếu nền tảng có API chính thức, thêm nhánh adapter trong `refreshAccount()` (`src/main/usage.ts`) để lưu snapshot qua `save()`. UI tự hiển thị.
