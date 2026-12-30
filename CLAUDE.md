# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. `AGENTS.md` has
the same guidance for Codex and other coding agents: keep both in step.

## Project Overview

PasteBar is a cross-platform clipboard manager built with Tauri (Rust + TypeScript/React). It provides unlimited clipboard history, custom clip management, collections, and advanced features like programming language detection and web scraping.

**Technology Stack:**

- **Backend**: Rust (1.90 or newer) with Tauri 2, Diesel ORM (SQLite), Reqwest, Serde, Tokio
- **Frontend**: TypeScript, React 19 with the React Compiler, React Query, Vite, TailwindCSS, Jotai, Zustand
- **Platforms**: macOS and Windows (including Apple Silicon M1, Intel, AMD, and ARM)

## Development Commands

### Prerequisites

Install the packages with `npm ci` in the main folder. The Diesel CLI is only needed to change the database schema:

```bash
cargo install diesel_cli --no-default-features --features sqlite
```

### Main Development Commands

```bash
# Development (starts both frontend and backend in dev mode)
npm start
# or
npm run dev

# Build for production
npm run build

# Build debug version
npm run app:build:debug

# Platform-specific builds
npm run app:build:osx:universal
npm run app:build:osx:x86_64
npm run app:build:windows:arm

# Database migrations
npm run diesel:migration:run

# Code formatting
npm run format

# Version management
npm run version:sync

# Translation audit
npm run translation-audit
```

### Frontend Development (packages/pastebar-app-ui/)

The frontend is a workspace package that builds separately:

```bash
cd packages/pastebar-app-ui
npm run dev    # Development server on port 4422
npm run build  # Build to dist-ui/
npm run build:ts  # TypeScript check and build
npx vite preview --port 4472  # Serve the production build
```

### Rust/Tauri Development (src-tauri/)

```bash
cd src-tauri
cargo run --no-default-features  # Development mode
cargo build --release           # Production build
```

### Code Quality Commands

```bash
# TypeScript type checking (no ESLint configured)
cd packages/pastebar-app-ui && npx tsc --noEmit

# Rust linting
cd src-tauri && cargo clippy

# Format the files you changed
npx prettier --write <files>
```

- `tsc` has no errors: keep it so. Unused files made for packages that are not installed are in `exclude` of
  `packages/pastebar-app-ui/tsconfig.json`. Do not add files that the app uses there.
- `npm run format` formats the whole repository, and not all files are formatted. Format only what you changed, and leave
  out changes to lines that have nothing to do with your work.

### Tests

```bash
# Interface: the real pages in Chrome, with a fake backend and made-up data
cd tests/ui
npm install
node run.js                      # all suites
node run.js 4466 quickpaste-run  # one suite, with the port before it

# Rust unit tests. The interface has to be built first (dist-ui)
cd src-tauri && cargo test
```

- `tests/ui/README.md` says what each suite checks. Add a check for a changed behavior, and a new suite to the list in
  `run.js` and to the README.
- Do not edit files of the interface while the suites run: the development server reloads the pages.
- `drag-run` measures time. Run it alone, without a build or other suites next to it.
- On macOS, 18 checks failed on 2026-12-22, also before the changes of that day: `links-run` 8, `quickclip-run` 4,
  `history-find-run` 3, `delete-run` 2, `quickpaste-run` 1. Compare with the commit before your change.
- On macOS, a suite can hang while it closes Chrome. Its last checks are missing then: run it again.
- `tests/e2e` compares two builds of the real program, on Windows only. See `tests/e2e/README.md`.

## Architecture Overview

### High-Level Structure

**Tauri Architecture**: The app uses Tauri's hybrid architecture where:

- Rust backend handles core functionality (clipboard monitoring, database operations, system integration)
- TypeScript/React frontend provides the UI
- Communication happens via Tauri commands and events

**Core Components:**

1. **Clipboard Monitoring** (`src-tauri/src/clipboard/mod.rs`)

   - Real-time clipboard monitoring using `clipboard-master`
   - Automatic image capture and text processing
   - Language detection for code snippets
   - Configurable exclusion lists and masking

2. **Database Layer** (`src-tauri/src/db.rs` + Diesel)

   - SQLite database with migrations in `migrations/`
   - Custom data location support with path transformation
   - Connection pooling with r2d2

3. **System Integration**

   - System tray menu with dynamic content (`menu.rs`, `tray.rs`)
   - Global hotkeys (`hotkeys/`)
   - Windows (`main_window.rs`, `app_windows.rs`, `quick_paste.rs`)
   - Platform-specific features (macOS accessibility, Windows compatibility)

4. **State Management** (Frontend)
   - Jotai for atomic state management
   - Zustand stores for settings, collections, clipboard history
   - React Query for server state and caching

### Key Patterns

**Path Transformation System**:

- Images are stored with `{{base_folder}}` placeholders for relative paths
- `to_relative_image_path()` and `to_absolute_image_path()` handle conversion
- Enables custom database locations without breaking image references

**Event-Driven Communication**:

- Tauri events for real-time updates between backend and frontend
- Settings synchronization across multiple windows
- Menu rebuilding on state changes

**Multi-Window Architecture**:

- `main`: the main window (`index.html`, `App.tsx`)
- `history`: the clipboard history in its own window (`history-index.html`)
- `quickpaste`: Quick Paste with the history, or Quick Clip Paste with the clips (`quickpaste-index.html`,
  `QuickPasteApp.tsx`). It is one window with two modes, see `Mode` in `quick_paste.rs`.
- `src-tauri/capabilities/` lists the plugin commands each window may use. Another one has to be added there, or it is
  refused.

### Tauri Command Patterns

Commands follow consistent patterns in `src-tauri/src/commands/`:

```rust
#[tauri::command]
pub fn command_name(
    app_handle: tauri::AppHandle,
    app_settings: tauri::State<AppSettings>,
    params: Type
) -> Result<ReturnType, String> {
    // Implementation
}
```

- `AppSettings` is the shared state with the settings
- Add a new command to `generate_handler!` in `main.rs`

### Database Schema

Main entities:

- `items` - Custom clips and menu items
- `clipboard_history` - Automatic clipboard captures
- `collections` - Organization containers
- `tabs` - Sub-organization within collections
- `link_metadata` - Web scraping and link preview data
- `settings` - User preferences and configuration
- `collection_clips`, `collection_menu` - Which clips and menu items are in a collection

### Frontend Structure

```
packages/pastebar-app-ui/src/
├── components/     # Reusable UI components
├── pages/         # Main application pages
├── store/         # State management (Jotai + Zustand)
├── hooks/         # Custom React hooks
├── lib/, libs/    # Utilities and helpers
├── locales/       # Internationalization
├── announcement/  # The announcement after an update
├── types/         # Shared types
└── assets/        # Static assets
```

### Backend Structure

```
src-tauri/src/
├── commands/      # Tauri command handlers
├── services/      # Business logic layer
├── models/        # Database models
├── clipboard/     # Clipboard monitoring
├── hotkeys/       # Global hotkeys
├── quick_paste.rs # Quick Paste and Quick Clip Paste
├── menu.rs        # System tray menu
├── db.rs          # Database configuration
└── main.rs        # Application entry point
```

## Important Development Notes

### Builds: local only, never on GitHub without the owner's word

- **Do not start GitHub Actions builds.** No `gh workflow run`, no re-runs, no installers on GitHub, and
  no downloads of artifacts, unless the owner asks for that one build. This covers "PR Build Check"
  (also with "Also build installers") and "Build Test and Version Bump". The checks GitHub runs by itself on a
  pull request are not affected.
- **Test builds are made on your own computer:**
  - Debug: `npm run app:build:debug`, or `npm start` to work on the code.
  - A test installer that sits next to the real PasteBar, with its own data, hotkeys and autostart entry,
    and that never updates itself: `npx tauri build --config src-tauri/tauri.test.conf.json --bundles nsis` on
    Windows, or `--bundles dmg` on macOS. The results are in `src-tauri/target/release/bundle/`.
  - Leave the updater signing keys out of test builds, and never print them.
- **Release builds** are made by the owner on their own computers, with the signing certificates. How to build, name, check and upload
  them: `docs/RELEASE-0.8.0.md`. Upload only to a draft release; publishing it is the update, and only the owner publishes.

### Git

- Commit, push, or change the history only when the owner asks for it.
- The branch `macstoresubmit-tauri-2` is the Mac App Store version. Changes of other branches are not in it until they
  are merged.

### Settings Management

- Settings are stored as generic key-value pairs in the database
- Frontend uses `settingsStore.ts` with automatic synchronization
- Use `updateSetting()` function and include `invoke('build_system_menu')` for settings that affect the system tray

### Custom Data Locations

- The app supports custom database locations via user settings
- All file operations must use `get_data_dir()`, `get_clip_images_dir()`, etc.
- Path transformation ensures image references work across location changes

**Portable mode** (`src-tauri/src/portable.rs`, Windows only): with a folder `pastebar-data` next to `PasteBar.exe`, and no
`uninstall.exe` there, all data is in that folder and nothing in AppData. `is_old_copy` leaves out a folder that is only an
old custom location.

- Something new that is saved outside of the database has to go there too: use `get_data_dir()`, or ask `portable::data_dir()`
- A new window needs `portable::with_webview_dir()`, or WebView2 saves its data in AppData
- Do not add the folder to the portable zip: unpacked over an older copy, it would start with an empty history

### History Lists

The history panel and Quick Paste share `hooks/use-history-row-heights.ts` and `HistoryListRow.tsx`.

- Browsers do not keep the scroll position of the rows in a virtual list. The hook does, when a row above the visible ones
  gets another height.
- A new kind of content in a row needs its height in `lib/history-row-height.ts`, or the list jumps when it is measured.
- Give react-window the same row component on each render, not an inline function: React would mount all rows again.
- A row scrolls itself into view only after a key, never while the user scrolls with the mouse or the scrollbar.
- Check changes with `selected-scroll-run` and `quickpaste-run`. The app uses WebKit on macOS and Chromium on Windows, and
  the suites run only in Chrome.

### Image Handling

- Images are stored in both thumbnail and full resolution
- Use path transformation helpers when storing/retrieving image paths
- Images support relative paths with `{{base_folder}}` placeholders

### Internationalization

- Backend translations in `src-tauri/src/services/translations/translations.yaml`
- Frontend translations in `packages/pastebar-app-ui/src/locales/lang/`
- Use `t()` function in React components and `Translations::get()` in Rust
- A new text is needed in all languages: `cd tests/ui && node texts-run.cjs` checks this, without a browser

### Debug Logging

- Use `debug_output(|| { println!("message") })` in Rust for debug-only logging
- Debug messages only appear in debug builds, keeping release builds clean

### Error Reports

- Release builds show `error.tsx` when a window fails. Its report has the minified stack, the components, the window,
  page, build commit and React version.
- `node scripts/decode-error-stack.cjs <report.txt>`, in a checkout of the commit of the report, turns the stack into
  source files and lines. It builds the interface again with hidden source maps; nothing extra is shipped. It warns
  when the line where the error was thrown does not contain what the error names: then the rebuilt code differs from
  the reporting build (`--rebuild` after changing `.env` or `VITE_` variables).
- A thrown value that is not an `Error` is reported only by its type, never by its content (it could be user data).
- React 19 does not apply `defaultProps` of function components rendered with JSX. Give such defaults explicitly
  (see `components/atoms/time-ago/TimeAgo.tsx`).

### System Tray Menu

- Dynamic menu built from database items and settings
- Rebuild required when items or relevant settings change
- Use `invoke('build_system_menu')` after operations that affect menu content

### Database Migrations

- Use Diesel migrations for schema changes
- Place migration files in `migrations/` directory
- Run migrations on the development database with `npm run diesel:migration:run`. The app has them built in, and runs the
  missing ones when it starts.

### TypeScript Configuration

- Strict mode enabled in `packages/pastebar-app-ui/tsconfig.json`. The one in the main folder only extends it, and
  `tsconfig.node.json` is for the Vite config.
- Path alias configured: `~/` maps to `packages/pastebar-app-ui/src/`
- Target: ESNext with React JSX transform

### Build Configuration

- Frontend build output: `packages/pastebar-app-ui/dist-ui/`
- Dev server runs on port 4422
- Tauri configs: `tauri.conf.json` (base and development), `tauri.release.conf.json` (added for production) and
  `tauri.test.conf.json` (added for a test installer)