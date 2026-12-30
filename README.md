<div align="center">

<img src="docs/img/banner.svg" alt="NEXORA — One desktop home for Claude Code & Codex" width="100%">

<br><br>

[![Release](https://img.shields.io/github/v/release/danny72vn/nexora?style=flat-square&color=6d4dff&label=release)](https://github.com/danny72vn/nexora/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-Apple%20Silicon-111?style=flat-square&logo=apple&logoColor=white)](https://github.com/danny72vn/nexora/releases/latest)
[![License](https://img.shields.io/badge/license-AGPL--3.0-1fb6ff?style=flat-square)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/danny72vn/nexora/total?style=flat-square&color=22c55e)](https://github.com/danny72vn/nexora/releases)

**English** · [Tiếng Việt](README.vi.md)

### [⬇️ Download NEXORA for Mac](https://github.com/danny72vn/nexora/releases/latest)

<sub>Free · macOS on Apple Silicon (M1 or later) · about 130 MB</sub>

<sub>🪟 <a href="https://github.com/danny72vn/nexora/releases/download/v1.0.0/NEXORA-1.0.0-x64-setup.exe">Windows 10/11 installer (beta, not yet tested on a real PC)</a></sub>

</div>

---

## What is NEXORA?

NEXORA is a free macOS app that puts **Claude Code** and **Codex** in one window. You chat with them, keep personal and work accounts apart, and always see how much of each account's limit is left.

It is **not** a new chatbot and has no server of its own. Every request goes through the `claude` and `codex` command-line tools already on your Mac, with your own sign-in and your own plan. Your chats, accounts and keys stay on your machine.

## Why people use it

| | |
|---|---|
| 💬 **One place for all your AIs** | Claude Code and Codex in one app. Chats are grouped by project folder, and you can search all of them, even without accents. |
| 👥 **Many accounts, never mixed** | Personal and work accounts each get their own separate profile. NEXORA warns you when two profiles are signed in to the same account. |
| 📊 **Limits at a glance** | The 5-hour and weekly limits of every account, live. Running low mid-task? **Hand off** moves the work to another account and it carries on. |
| 🧩 **Idea board** | Draw your workflow as connected steps and note which app and criteria each step needs. The AI reviews the board, then runs it for real. |
| 🛠 **Plugins · MCP · Skills** | Install and manage them per account. Each skill comes with a short plain-language explanation. |
| 🔔 **Never miss an update** | When Claude Code or Codex ships a new version, the release notes show up on Home, and Claude can explain them in one click. |
| 📚 **Learn** | AI news and YouTube videos picked for your goals. Ask the AI for a summary, or save them to read later. |
| 🤖 **Nexo** | A small assistant that tells you when the AI is done or waiting for your approval, and shares tips along the way. |
| 🌏 **5 languages** | Tiếng Việt · English · 中文 · 한국어 · 日本語 |

## Screenshots

**Home** — your Mac at a glance: CPU, RAM, network, battery, disk, plus what is new in Claude Code & Codex.

<img src="docs/img/home.png" alt="NEXORA home" width="100%">

**AI accounts** — every Claude Code / Codex account with its 5-hour and weekly limits, plus credits on image/video/voice platforms.

<img src="docs/img/accounts.png" alt="NEXORA accounts" width="100%">

## Install in 3 steps

> **Before you start:** install and sign in to at least one of [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) (2.1.326 or later) or the [Codex CLI](https://github.com/openai/codex). NEXORA uses them, it doesn't replace them.

**1. Download**: get `NEXORA-<version>-arm64.dmg` from the [latest release](https://github.com/danny72vn/nexora/releases/latest).

**2. Install**: open the DMG and drag **NEXORA** into **Applications**.

**3. Open it**: NEXORA isn't signed with an Apple developer certificate yet, so the first time macOS may say it is *damaged* or *can't be verified*. Open **Terminal**, run this once, then open NEXORA again:

```bash
xattr -dr com.apple.quarantine /Applications/NEXORA.app
```

That's it. NEXORA finds `claude` and `codex` on its own and uses the sign-in you already have. To change the language, go to **Settings → Appearance → Language**.

<details>
<summary><b>Something not working?</b></summary>

<br>

- **"Claude Code / Codex not found"**: go to **Settings → Claude Code & Codex → Choose manually** and point to the CLI.
- **Not signed in**: go to **Settings → Accounts → Sign in**. Terminal opens the official login command; when it's done, click **Check**.
- **Keychain asks about "NEXORA Safe Storage"**: choose **Allow**. NEXORA uses it to encrypt API keys and tokens.
- **Want a second Claude or Codex account?** Go to **Settings → Accounts → Add account**. Your current account stays signed in.

</details>

## FAQ

**Is it free?**
Yes. NEXORA is free and open source. You only use the Claude or ChatGPT plans you already pay for.

**Does it send my data anywhere?**
No. There is no NEXORA server. Chats, settings and keys are stored in `~/Library/Application Support/NEXORA/` on your Mac, and keys are encrypted with the macOS Keychain. NEXORA never edits or deletes the original Claude Code or Codex history.

**Does it work on Intel Macs or Windows?**
Not yet. The current build is for Macs with Apple Silicon (M1 or later).

**How do I back up my data?**
NEXORA backs up automatically every day and keeps 15 copies. For a manual backup, restore or export, go to **Settings → Data & Backup**.

## Build from source

You need Node.js 22 or later.

```bash
git clone https://github.com/danny72vn/nexora.git
```
```bash
cd nexora && npm install
```
```bash
npm run package
```

The app is written to `release/mac-arm64/NEXORA.app`, plus a `.dmg`. Run `npm run typecheck` after making changes. How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

[AGPL-3.0](LICENSE). You may use, modify and share NEXORA. If you distribute a modified version, or run one as a service, you must publish its source under the same license.

## Author

Made in Vietnam 🇻🇳 by **Hoang Duc Anh (Danny)** · anhhd72@gmail.com

If NEXORA helps you, a ⭐ on this repo means a lot.

<sub>Claude, OpenAI/Codex, Kling, Dreamina, ElevenLabs, Gemini, Flow, Firefly and Suno are trademarks of their owners. Their logos are used only to identify the services.</sub>
