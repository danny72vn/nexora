# NEXORA — AI Workspace & Monitor

A macOS desktop app for working every day with the **Claude Code** and **Codex** CLIs you already have installed. It adds a chat history you can search, several accounts kept apart, Plugins / MCP / Skills, an Idea board that turns your workflow into steps the AI follows, and an **AI Monitor** that shows each account's 5-hour and weekly limits.

NEXORA is **not** a new chatbot. Every request goes through the `claude` and `codex` CLIs on your Mac, using the sign-in you already have. Nothing is sent to any NEXORA server; all data stays on your machine.

UI languages: Tiếng Việt · English · 中文 · 한국어 · 日本語. [Đọc bằng tiếng Việt](README.vi.md)

## Features

- **One place for all your AIs.** Chat with Claude Code and Codex. History is grouped by project folder, and approvals are shown as cards in the chat.
- **Many accounts, never mixed.** Personal and work accounts each get their own profile (`CLAUDE_CONFIG_DIR` / `CODEX_HOME`). You get a warning when two profiles are signed in to the same account.
- **Limits at a glance.** See what's left of the 5-hour and weekly quota on every account. Out of tokens mid-task? **Hand off** writes a HANDOFF.md and continues on another account.
- **Idea board.** Draw your workflow as connected steps (n8n-style), note which app and criteria each step needs, let the AI review it, then run it for real.
- **Workspace.** Outputs, Notebook, prompt templates, Projects, Plugins & MCP, and Skills with plain-language explanations.
- **Update notes.** When Claude Code or Codex ships a new version, its release notes appear on Home, with a button to have Claude explain them.
- **Learn.** AI news and YouTube videos picked for your goals. Ask AI for a summary or save them to read later.
- **Nexo**, a small assistant that talks, gives tips and tells you when the AI is done or waiting for you.
- **Credits for video / marketing tools.** Dreamina, Kling (official MCP), ElevenLabs, plus manual entry for others.

## Install

**Requirements:** macOS on Apple Silicon (M1 or later), and at least one of [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) ≥ 2.1.326 or the [Codex CLI](https://github.com/openai/codex). NEXORA never installs or updates these CLIs itself.

1. Download `NEXORA-<version>-arm64.dmg` from Releases, open it and drag **NEXORA** into Applications.
2. Release builds are ad-hoc signed, not notarized. If macOS says NEXORA "is damaged" or "can't be verified", run this once, then open it again:
   ```bash
   xattr -dr com.apple.quarantine /Applications/NEXORA.app
   ```
3. NEXORA finds `claude` and `codex` on its own (login-shell PATH, Homebrew, npm, `~/.local/bin`). If it can't, go to **Settings → Claude Code & Codex → Choose manually**.
4. If the CLI is already signed in, NEXORA uses that sign-in. Otherwise go to **Settings → Accounts → Sign in**: Terminal opens the official login command, then click **Check**.
5. macOS may ask about "NEXORA Safe Storage" (Keychain). Choose **Allow**: API keys and tokens are encrypted with that key.

Change the language in **Settings → Language**.

## Build from source

```bash
npm install
```
```bash
npm run package
```
You need Node.js 22 or later. `npm run package` creates `release/mac-arm64/NEXORA.app` and `release/NEXORA-<version>-arm64.dmg`. Typecheck with `npm run typecheck`.

## Data and backups

- All data lives in `~/Library/Application Support/NEXORA/`: `nexora.db` (SQLite), `backups/`, `logs/`, and `profiles/` for extra accounts.
- It is backed up automatically every day (15 copies kept). For manual backup, restore or JSON export, go to **Settings → Data & Backup**.
- NEXORA never edits or deletes the original history of Claude Code (`~/.claude/projects`) or Codex (`~/.codex/sessions`).

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## License

[AGPL-3.0](LICENSE). You may use, modify and share NEXORA. If you distribute a modified version, or run one as a service, you must publish its source under the same license.

## Author

**Hoang Duc Anh (Danny)**, from Vietnam · anhhd72@gmail.com

The logos of Claude, OpenAI/Codex, Kling, Dreamina, ElevenLabs, Gemini, Flow, Firefly and Suno come from each platform's official site. They belong to their owners and are used only to identify the services.
