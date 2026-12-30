# 📋 PasteBar - Limitless, Free Clipboard Manager for Mac and Windows

[![Version](https://img.shields.io/badge/version-0.8.0-blue.svg)](https://github.com/PasteBar/PasteBarApp/releases)
[![License](https://img.shields.io/badge/license-Open%20Source-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20|%20Windows-lightgrey.svg)](https://www.pastebar.app)

<a href="https://www.pastebar.app"><img width="1144" alt="Screenshot 2024-07-25 at 14 11 09" src="https://github.com/user-attachments/assets/ce861bdb-d7df-4944-885e-12d37177e56d"></a>

![pastebar-screenshot-main-split](https://github.com/user-attachments/assets/c3024edb-67ae-4e92-a02f-a0957fb153a2)

## 🚀 Effortless Management Of Everything You Copy and Paste

**Free and open-source clipboard manager** that revolutionizes your copy-paste workflow with unlimited history, advanced organization, and powerful features.

## What's New in Version 0.8.0

PasteBar now runs on **Tauri 2**, with many fixes and new options. All new options are off by default, so PasteBar works as before until you turn them on.

### ⚡ **Faster Quick Paste**
Quick Paste opens much faster on Windows and macOS, keeps the letters typed right after its hotkey, and opens on the right monitor.

### 🪟 **Compact Window**
Hide the title bar and the times, close the window with Escape, and use a smaller window. More space for the history by default.

### 🔎 **Search in the Settings**
Find any setting in English or in your language, and go straight to it.

### 🗂️ **Separate History and Boards Windows**
History and Boards stay in separate windows until you join them, each with its own size and position.

### 🧹 **History Options**
A maximum number of history items, skipping the second copy that apps such as Joplin make, and a safer Delete key.

### 📅 **Date and Time in Clips**
Fill in the current date and time in clips, templates and menu items.

### 📖 **[View Complete Release Notes](WHATS_NEW_0.8.0.md)**
See all features, improvements, and bug fixes in detail.

## 💼 Portable Mode on Windows
Keep PasteBar and all its data in one folder, for example on a USB drive:

1. Unpack the portable zip from the [latest release](https://github.com/PasteBar/PasteBarApp/releases/latest), 0.8.2 or newer
2. Create a folder named `pastebar-data` next to `PasteBar.exe`
3. Start PasteBar. If it already has data on this computer, it offers to copy it into the folder

To update, replace `PasteBar.exe` with the new one and keep the folder. Only autostart (when you turn it on), `pastebar://` links and passwords in the Windows Credential Manager belong to the computer. Close an installed PasteBar first, because only one can run at a time.

## What's New in Version 0.7.0

### 🔐 **Protected Collections**
Secure your sensitive clips with PIN-protected collections. Keep confidential information safe while maintaining quick access.

### 📁 **Custom Data Location**
Choose where to store your clipboard data. Perfect for syncing across devices using cloud storage or shared network drives.

### ⌨️ **Advanced Keyboard Shortcuts**
Navigate faster with enhanced keyboard shortcuts and support for up to 3-key combinations. Streamline your workflow without touching the mouse.

### 💾 **Backup & Restore**
Export and import your entire clipboard database and images. Never lose your valuable clips again with comprehensive backup functionality.

### 🎯 **Special Copy/Paste Operations for Different Workflows**
Over 30 specialized copy/paste operations for different workflows. Enhanced clipboard operations with context-aware options.

### 🔍 **Smart Auto-Search**
Quick Paste window automatically activates search when you start typing. Find what you need instantly without manual search activation.

### 📖 **[View Complete Release Notes](WHATS_NEW_0.7.0.md)** 
See all features, improvements, and bug fixes in detail.

---

## Core Features

### 📋 **Clipboard Management**
- Unlimited clipboard history
- Searchable copy history with notes support
- Custom saved clips with organization
- Quick-access paste menus
- Collections, tabs, and boards for organization

### 🛡️ **Privacy & Security**
- Local storage for privacy and security
- Lock screen and passcode protection
- Custom data location support
- PIN-protected collections

### 💡 **Smart Features**
- Support for text, images, files, links, and code snippets
- Automatic programming language detection and syntax highlighting
- Markdown support in notes and descriptions
- Instant pasting from system menu
- Dark theme support
- Global search functionality across all content

### ⚙️ **Customization**
- Customizable clips and menus
- Support for forms and global templates
- Advanced hotkey configuration (up to 3-key combinations)
- Customizable tray icon behavior
- Auto-trim spaces and text length filtering

### 🌍 **Cross-Platform & Integration**
- Available for macOS and Windows (Apple Silicon M1, Intel, AMD, and ARM)
- Web scraping and API data extraction capabilities
- Backup and restore functionality
- Multi-language support (**English**, **Chinese**, **Ukrainian**, **Spanish**, **Italian**, **French**, **Russian**, **Turkish**, **German**)

Help to improve translations quality: https://github.com/PasteBar/pastebar-localization

---

## 🌐 Download & Links

**Official Website:** https://www.pastebar.app

---

## 🛠️ Technology Stack

- **Rust**: Tauri Apps, Diesel ORM, Reqwest, Anyhow, Serde, Tokio
- **JavaScript**: TypeScript, React 19, React Query, Vite, TailwindCSS, Signals, Jotai, Zustand

---

## 🚀 Quick Start

### Build Local PasteBar App

```bash
npm install
npm run build
```

### Development Setup

After cloning the repository:

```bash
# Install Diesel CLI for database management
cargo install diesel_cli --no-default-features --features sqlite

# Install dependencies and start development server
npm install
npm start
```

---

## 🎙️ From the makers of PasteBar

<a href="https://www.talkbar.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/talkbar-logos/talkbar-logo-warm-white.svg">
    <img alt="TalkBar" src="assets/talkbar-logos/talkbar-logo.svg" width="280">
  </picture>
</a>

### TalkBar, Private Meeting Note Taker with Built-in AI

If you already rely on PasteBar to keep copied work on your computer, [TalkBar](https://www.talkbar.app) does the same for your conversations. It captures meetings and calls from your desktop, then turns them into searchable notes that stay on your machine — no account, and no cloud.

- Records meetings and calls on your computer, with no bot joining the call
- Live transcript, summaries, and action items, stored locally
- Local AI on your machine, or your own API key

Available for Windows and Mac with Apple silicon.

**[Learn more about TalkBar](https://www.talkbar.app)**

---

## 🤝 Contributing

We welcome contributions! PasteBar is open-source and community-driven. Feel free to:
- Report bugs
- Suggest new features  
- Help with translations
- Improve documentation

---

## 📄 License

Open Source, Creative Commons Attribution-NonCommercial (CC BY-NC) License with Limited Commercial Use Exception. See the [LICENSE](LICENSE) file for details.

---

## 👍 UI Videos 

<details open>
<summary>Copy/Paste and Create Clip</summary>

https://github.com/user-attachments/assets/33a1cd09-0865-42d0-acc8-14376d8e675b

</details>

<details>
<summary>Create Board Clip with Image</summary>

https://github.com/user-attachments/assets/a95bebec-d7a8-499a-9a43-69e2fba7a04a

</details>

<details>
<summary>Panel and board resize</summary>

https://github.com/user-attachments/assets/d336498d-f430-43b8-9e87-a4fedeee1fae

</details>

<div align="center">

For more videos and information visit https://www.pastebar.app

<br/>

**⭐ Star this repository if you find PasteBar useful!**

</div>
