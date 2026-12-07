# PasteBar user requests from the Russian Telegram community

Handoff for the coding agent working in this repo (`feat/tauri-v2`).

**Source:** first batch of PasteBar Telegram chats (Russian users). The names of the reporters are left out, because this repository is public. The owner has the list. Do **not** look at GitHub issues for discovery; the issue numbers already named below are known from the chat. Create or update issues only as instructed in the next section.

**Repo snapshot (read-only inspection, 3 December 2026, America/New_York):** branch `feat/tauri-v2`, up to date with `origin/feat/tauri-v2`. Latest commit `a8054ae9` — *fix: check the lock again before a waiting tray item is used, and move the newest images* — 3 December 2026, 4:14 AM Eastern. Working tree had no uncommitted code (only untracked local DB files). Evidence below comes from commits, `.changeset/*.md`, `docs/BACKLOG.md`, `TESTING-0.7.1.md`, and `TESTING-0.8.0.md`. `CHANGELOG.md` is still at 0.7.0; 0.8.0 changesets are pending.

---

## Instructions for the coding agent

Create **one separate GitHub issue** in `PasteBar/PasteBarApp` for **each of the 18 product requests** in this document (items 1–18).

- For **item 1 (Joplin / near-simultaneous duplicate clips)**, use the **existing issue [#336](https://github.com/PasteBar/PasteBarApp/issues/336)**. Update it if needed. Do **not** open a second issue for the same request.
- For items 2–18, open a new issue only if one does not already exist for that exact request. If a known issue is listed in the item (for example #296 / #292 for clip-title editing), use that issue instead of opening a duplicate.
- Do **not** open GitHub issues for the two non-code notes at the end (project status questions, and the Visual Studio 2022 clipboard conflict). Those are informational only.

Each issue should include:

1. A clear **English title**.
2. The **user's description** (you may use the summary in this document; keep short Russian quotes where they help).
3. The **platform** (Windows, macOS, portable Win10, and so on).
4. The **current status** from this handoff: Fixed, Partly addressed, or Open.
5. **Evidence from the code** (commit hashes, files, changeset names, `docs/BACKLOG.md` references, remaining gaps).
6. **Acceptance criteria** from this handoff.
7. A note that the request **came from the PasteBar Russian Telegram community**.
8. The right label: **bug** or **enhancement** (use the category in the summary table: bug / performance → `bug`; feature / compact UI → `enhancement`).

After you create or reuse an issue, **fill in the Issue # column** in the summary table in this file.

For items already **Fixed** (and for the fixed part of a partly addressed item, once it is fully done): keep the issue, and **close it with the commit reference once the fix is in a released build**. Do not close a Fixed item only because the commit is on `feat/tauri-v2` if it has not shipped yet.

Priority while you work: **open bugs first, then the agreed features, then optional compact-UI requests.** Sergey declined the compact-UI changes (items 6–12) in the chat, so treat those as low priority / optional. He agreed to add Joplin dedupe and `${date}`, and planned to optimize drag-and-drop.

---

## Summary

| # | Issue # | Title | Category | Reporter | Date | Platform | Sergey in chat | Status |
|---|---------|-------|----------|----------|------|----------|----------------|--------|
| 1 | #336 (existing) | Ignore near-simultaneous duplicate clipboard copies (Joplin) | Feature | Reporter B | 2026-09-18 | Windows (Joplin WYSIWYG) | Agreed to add it | **Done** in 0.8.0 as a setting (off), released on 2026-12-07. Needs a test with the real Joplin |
| 2 | #351 | `${date}` variable / template in clips | Feature | Reporter B | 2026-09-24 | Windows | Agreed, worth adding | **Done** in 0.8.0 as a setting (off), released on 2026-12-07. With `{{date}}` instead of `${date}` |
| 3 | #352 | Export only app settings | Feature | Reporter A | 2025-12-08 | Windows | — | **Done** in 0.8.0, released on 2026-12-07 |
| 4 | #353 | Limit on number of clipboard history items | Feature | Reporter A | 2025-12-08 | Windows | — | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 5 | #354 | Show emails/links in Quick Paste as plain text | Feature | Reporter C | 2025-12-08 | Mac | Suggested not clicking the link; use keys or the copy icon | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 6 | #355 | Hide relative timestamps ("11 minutes ago") | Compact UI | Reporter A | 2025-12-08 | Windows 10 | Declined compact UI for now (use the current layout) | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 7 | #356 | Move "+ N lines" label to bottom-right | Compact UI | Reporter A | 2025-12-08 | Windows 10 | Declined compact UI for now | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 8 | #357 | Hide bottom bar (Clipboard History / Paste Menu) | Compact UI | Reporter A | 2025-12-08 | Windows 10 | Declined compact UI for now | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 9 | #358 | Hide window title bar / menu (View, Help) | Compact UI | Reporter A | 2025-12-08 | Windows 10 | Declined compact UI for now | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 10 | #359 | Close the main window with Esc | Compact UI | Reporter A | 2025-12-08 | Windows 10 | Declined compact UI for now | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 11 | #360 | Allow a smaller window (~300×400) | Compact UI | Reporter A | 2025-12-08 | Windows 10 | Declined compact UI for now | **Done** in 0.8.0 as a setting (off), released on 2026-12-07 |
| 12 | #330 (existing) | Option to disable delete confirmation | Compact UI | Reporter A | 2025-12-08 | Windows 10 | Declined compact UI for now | **Done** in 0.8.0 as a setting (off), released on 2026-12-07. With #330 |
| 13 | #296, #287 (existing) | Cursor jumping in the clip name field | Bug | Reporter D | 2026-09-18 | — (most reported bug) | — | **Fixed** in 0.8.0, released on 2026-12-07 |
| 14 | #361 | Slow drag-and-drop on boards with 40+ clips | Performance | Reporter D | 2026-09-19 to 2026-09-22 | Windows (i5-11400, 32 GB); offered to test | Planned to optimize for the next release | **Fixed** in 0.8.0, released on 2026-12-07 |
| 15 | #362 | Quick Paste pinned clips: Down arrow closes the pinned section | Bug | Reporter B | 2026-09-24 | Windows 10 (two PCs); mostly fresh installs, faded after a day | Could not reproduce on Mac; would try Windows later | **Fixed** in 0.8.0, released on 2026-12-07 |
| 16 | #363 | Hotkeys fail in the Windows portable build; Ctrl+~ shown as "CTRL + Undefined" | Bug | Reporter A | 2025-12-08 | Windows 10 portable | Suggested triple combos and trying the full install; hotkeys work on his Win10 | **Fixed** in 0.8.0, released on 2026-12-07. Tested with a portable copy on Windows 10 |
| 17 | #364 | Mac hotkey stops after a few uses; some 3-key combos never work | Bug | Reporter C | 2025-12-08 | Mac | Some combos (e.g. Command+/) are already taken; suggested Command+Control+V / P | **Rewritten** in 0.8.0, needs the test on a Mac |
| 18 | #365 | Quick Paste not shown over a full-screen app on Mac | Bug (behavior dispute) | Reporter C | 2025-12-08 | Mac | Said it opens in another space and that is expected | An experiment for the Mac agent, does not hold up 0.8.0 |

**On 3 December 2026:** 17 are done or fixed on `feat/tauri-v2` (1 to 17, where 17 still has to be tested on a Mac), and 18 is an experiment on a Mac. Nothing is released yet. All new features are settings that are off by default. All requests have an issue. Close them with the release.

---

## 1. Ignore near-simultaneous duplicate clipboard copies (Joplin)

- **Category:** Feature
- **Reporter / date:** Reporter B, 18 September 2026
- **Platform:** Windows, Joplin WYSIWYG editor
- **Existing issue:** [#336](https://github.com/PasteBar/PasteBarApp/issues/336) — use this issue; do not open a new one
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07; not tested with the real Joplin.

**What the user asked:** When copying formatted text from Joplin's WYSIWYG editor, PasteBar saves **two clips at once** — Rich Text and Markdown. That clutters the Quick Paste panel and gets in the way of fast Ctrl+C. CopyQ keeps only one clip. Reporter B asked for a setting to ignore copies that arrive within a few milliseconds of each other.

**What Sergey said:** He agreed this should be added.

**Finding:** Not implemented. `docs/BACKLOG.md` §5 still lists it as a post-0.8.0 request: *“No second history entry with Markdown (Joplin). The app writes the clipboard twice. Join two captures from the same app within about a second if one contains the other.”* There is no debounce or “same-app near-simultaneous capture” logic in the clipboard code. Commit `ef5f8a24` (*docs: add test steps for duplicated clips and clearing history*) is about **duplicating an image clip**, not this bug.

**Suggested acceptance criteria:**

- Copying formatted text from Joplin WYSIWYG produces **one** history item, not two.
- Two captures from the same app within a short window (backlog: about one second) are joined when one payload contains the other (e.g. HTML/RTF plus Markdown).
- A user-facing setting is ideal (ignore copies that arrive within N ms), with a sensible default that fixes Joplin without dropping real rapid copies from other apps.
- Copying twice on purpose, a few seconds apart, still creates two items.
- Rapid copies from two different apps are not merged.

**Done in 0.8.0:** Settings > Clipboard History > "Skip a Second Copy of the Same Text". The second copy is not added if it comes from the same app within one second, and is the same text with Markdown signs. The plain text stays, as #336 asks. Copies with a different text, from another app or later are always kept, and starring by copying twice works as before. Rust tests: `history_service::tests`.

---

## 2. `${date}` variable / template in clips

- **Category:** Feature
- **Reporter / date:** Reporter B, 24 September 2026
- **Platform:** Windows (clip templates / daily snippets)
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** A date function in clips, so a daily template pastes with today's date already filled in, instead of going through Special Copy every time. (“По поводу функции date — было бы очень удобно.”)

**What Sergey said:** Agreed. “Да насчет дате согласен, надо добрать будет.”

**Finding:** Not implemented. Clip templates still use `{{fieldName}}` placeholders. Special Copy already has “Add Current Date/Time” (`addCurrentDateTime` in `packages/pastebar-app-ui/src/lib/text-transforms.ts`). Changeset `brave-dollars-stay.md` / commit `5d291df3` only fixes template values **losing text after a `$`** (e.g. `$HOME`, `US$100`). That is unrelated to a live date variable.

**Suggested acceptance criteria:**

- A built-in variable such as `${date}` (and, if useful, time / format variants) can be placed in a saved clip or template and is replaced with the current date at paste/copy time.
- The user does not have to run Special Copy → Add Current Date/Time for a daily template.
- Existing `{{field}}` templates and the `$` typography fix still work.
- Date format should be documented and, ideally, configurable.

**Done in 0.8.0:** Settings > User Preferences > "Date and Time in Clips". It is `{{date}}`, `{{time}}` and `{{datetime}}`, because templates in PasteBar already use two braces and `${name}` has to stay as it is. The standard formats can be chosen, and a clip can have its own, such as `{{date:DD.MM.YYYY}}`. It works in text clips, templates and menu items, not in clips with code or history items. A field or global template of the user with the same name wins. Checks: `tests/ui/dates-run.cjs`, Rust tests in `date_placeholders.rs`.

---

## 3. Export only app settings

- **Category:** Feature
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows
- **Status:** **Done** on `feat/tauri-v2`. Released in 0.8.0 on 2026-12-07. It is a new card with two buttons, and does nothing until somebody uses it.

**What the user asked:** “Можно ли экспортировать только настройки приложения?” — export **only** the app settings, not the full clipboard database and images.

**What Sergey said:** No decision in this chat.

**Finding:** Not implemented. Backup/restore is still a full data backup (database + optional images) in `BackupRestoreSettings.tsx`. There is no settings-only export/import.

**Suggested acceptance criteria:**

- User can export settings (preferences, hotkeys, exclusions, layout flags, and so on) to a file without exporting history, clips, boards, or images.
- User can import that file on another machine or after a reinstall and get the same settings.
- Full backup/restore remains available and unchanged.

**Done in 0.8.0:** Settings > Backup and Restore > "Export and Import Settings". A JSON file with the settings, hotkeys, theme, font size and the order of the panels, without clips and history. **Not in the file:** the passcode and everything about locking, protected collections, the folder of the data, the choice about usage statistics, open windows and tours. The import asks first, and says so when the new settings delete old history items automatically. It saves all settings or none, ignores unknown ones, refuses wrong values, and restarts PasteBar. The full backup is not changed. Checks: `tests/ui/settings-file-run.cjs`, Rust tests in `settings_file_service.rs`. One of them fails when a new setting is neither exported nor left out on purpose.

---

## 4. Limit on number of clipboard history items

- **Category:** Feature
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** He could not find a setting for a **maximum number of history items**. He only found a setting for how long items stay in history. (“Не нашёл настройки ограничения количества элементов в буфере… Увидел только настройку длительности нахождения элемента в буфере. Можно попросить добавить настройки?”)

**What Sergey said:** No decision in this chat.

**Finding:** Not implemented. Auto-clear is duration-only (`isAutoClearSettingsEnabled`, `autoClearSettingsDuration`, `autoClearSettingsDurationType` in `settingsStore.ts` and `ClipboardHistorySettings.tsx`). There is no max-item count.

**Suggested acceptance criteria:**

- A setting caps how many history items are kept (for example 100, 500, 1000).
- When the cap is exceeded, oldest items are removed (respect existing “keep pinned / starred on clear” options if those are on).
- The duration-based auto-clear setting still works and can be used together with or instead of the count cap.
- The setting is easy to find next to the existing duration control.

**Done in 0.8.0:** Settings > Clipboard History > "Maximum Number of History Items", from 100 to 10,000. The oldest items are deleted after each copy and at the start, with their images and link cards. It works with and without Auto-Clear. Pinned and starred items stay if "Keep Items on Clear" says so, and then they do not count. Turning it on, or choosing a smaller number, shows how many items will be deleted, and asks. Checks: `tests/ui/limit-run.cjs`, Rust tests in `history_service.rs`.

---

## 5. Show emails and links in Quick Paste as plain text

- **Category:** Feature
- **Reporter / date:** Reporter C, 8 December 2025
- **Platform:** Mac
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** In the Quick Paste (fast) menu, emails appear as hyperlinks. Clicking one opens the Mail app. He wants them shown as ordinary text so a click does not launch Mail. (“вот тут гиперссылку превратить в обычный текст, чтобы по клику на нее не реагировало приложение mail”)

**What Sergey said:** Why click the links? Click next to the text to copy/paste, or use Up/Down and Enter, or Option+1…0 for the first ten items. The history menu also supports Up/Down and Enter; with the mouse, click the copy icon.

**Finding:** Not implemented as a setting. Quick Paste rows still run `hyperlinkText` / `hyperlinkTextWithPreview` in `ClipboardHistoryQuickPasteRow.tsx`. `isAutoGenerateLinkCardsEnabled` only toggles link-card previews, not whether mailto/URL text is clickable.

**Suggested acceptance criteria:**

- An option (or a safer default in Quick Paste) shows emails and URLs as plain text so a click copies/selects/pastes the item instead of opening Mail or a browser.
- Keyboard selection and the copy icon keep working as they do now.
- If link cards stay available, they should not steal the primary click used to pick a clip.

**Done in 0.8.0:** Settings > User Preferences > Quick Paste Window Options > "Do not open links with a click". Links, emails, link cards and videos then look and act like text in Quick Paste: a click selects the item, or pastes it if a single click pastes. Ctrl+click (Cmd on a Mac) still opens them. The main window is not changed. Checks: `tests/ui/links-run.cjs`.

---

## 6. Hide relative timestamps (“11 minutes ago”)

- **Category:** Compact UI
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10 (using PasteBar as a replacement for the Windows 10 clipboard history)
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** Ability to hide labels like «11 минут назад», to save vertical space.

**What Sergey said (applies to items 6–12):** He asked the user to try the current UI and get used to it. The app has around 100,000 users and he had not seen other interface complaints. The main window is meant mainly for **saved clips**; clipboard history is better inserted from the **Quick Paste** window or the **tray menu**.

**Finding:** Not implemented as a user setting. `showTimeAgo` only hides a repeated timestamp when it matches the previous row (`clipboardHistoryStore.ts`); it is not a “hide all timestamps” preference.

**Suggested acceptance criteria (if done later):** A setting hides relative timestamps in history / Quick Paste rows and reclaims the vertical space, without breaking other row actions.

**Done in 0.8.0:** Settings > User Preferences > "Compact Window" > "Hide the times between history items". In the main window, the history window and Quick Paste. The exact time is still shown when the mouse is on an item, and the button that scrolls back to the top still shows a time. Checks: `tests/ui/compact-run.cjs` and `quickpaste-run.cjs`.

---

## 7. Move the “+ N lines” label to the bottom-right

- **Category:** Compact UI
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** Move the «+ 8 строк» label to the **bottom-right** corner of the panel so the start of the last visible line stays readable.

**What Sergey said:** Same compact-UI decline as item 6.

**Finding:** Not changed. In `ClipboardHistoryRow.tsx` the label is still `absolute left-1 bottom-1` (bottom-left). Same pattern exists in Quick Paste / card previews.

**Suggested acceptance criteria (if done later):** The “+ N lines” / “+ N chars” control sits at the bottom-right and does not cover the beginning of the last preview line.

**Done in 0.8.0:** Settings > User Preferences > "Compact Window" > "Show the number of hidden lines on the right". It is next to the type labels, and still opens the item. Also in Quick Paste. Checks: `tests/ui/compact-run.cjs` and `quickpaste-run.cjs`.

---

## 8. Hide the bottom bar (Clipboard History / Paste Menu)

- **Category:** Compact UI
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10
- **Status:** **Done** on `feat/tauri-v2` as a setting that is **on** by default, as the owner decided on 4 December 2026. Released in 0.8.0 on 2026-12-07.

**What the user asked:** Ability to hide the bottom bar with the «История буфера» and «Меню вставки» buttons. He does not need it when using the app as a replacement for the Windows 10 advanced clipboard.

**What Sergey said:** Same compact-UI decline as item 6.

**Finding:** No new setting for that specific bottom bar. Older 0.7.0 layout flags exist (`isHistoryPanelVisibleOnly`, `isSavedClipsPanelVisibleOnly`, `isSimplifiedLayout` from June 2025) but they do not match this request as stated.

**Suggested acceptance criteria (if done later):** An opt-in setting hides that bottom bar and the layout still works for a history-only / Win10-clipboard-style workflow. Existing layout flags should not be broken.

**Done in 0.8.0:** Settings > User Preferences > "Hide the bar below the clipboard history", **on by default**. The list uses the space. The bar comes over the end of the list when the mouse is at the bottom, and it is there while items are dragged (trash) or selected (Alt+S). The Paste Menu page keeps it. The shortcuts in it still work. Checks: `tests/ui/compact-run.cjs`.

---

## 9. Hide the window title bar / menu (View, Help)

- **Category:** Compact UI
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** Ability to hide the window title bar that contains View, Help, and similar menus, to save vertical space.

**What Sergey said:** Same compact-UI decline as item 6.

**Finding:** Not implemented. Older options only hide navbar items until hover (`isShowNavBarItemsOnHoverOnly`) or collection names. Recent macOS work (`hidden-window-buttons.md`, `55bf6ea5`) hides traffic-light buttons over the logo — that is a different problem.

**Suggested acceptance criteria (if done later):** An opt-in setting hides the in-app title/menu bar (View, Help, etc.) and saves vertical space. Window move/close/minimize and essential actions must remain reachable (tray, hotkey, or another chrome).

**Done in 0.8.0:** Settings > User Preferences > "Compact Window" > "Hide the title bar". It slides over the page when the mouse stays at the top edge for a moment, and stays while one of its menus or the global search is open. The shortcuts in it still work. It is not shown over the lock screen, where it could not be used before either. The window can also be moved by the space between the panels and by empty places in them. Checks: `tests/ui/compact-run.cjs`.

---

## 10. Close the main window with Esc

- **Category:** Compact UI
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** Close the window with Esc, like the Windows 10 clipboard history.

**What Sergey said:** Same compact-UI decline as item 6.

**Finding:** Quick Paste **already** closes with Esc (pre-existing; tested in `TESTING-0.7.1.md` M4 / Q15). The **main window** does not. In `ClipboardHistoryPage.tsx`, Esc cancels delete confirmation, closes large view or a pinned context, and so on — it does not hide or close the main window.

**Suggested acceptance criteria (if done later):** Esc hides/closes the main window when no modal, menu, or in-progress edit is open (those should cancel first). Quick Paste Esc behavior stays as it is. Feels like Win10 clipboard history for the history-only workflow.

**Done in 0.8.0:** Settings > User Preferences > "Compact Window" > "Hide the window with Escape". Only when nothing else is open: a search, menu, dialog, large view, selection or edit field is closed first. Not on the lock screen. Also for the separate history window. Quick Paste is not changed. Checks: `tests/ui/compact-run.cjs`.

---

## 11. Allow a smaller window (~300×400)

- **Category:** Compact UI
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default. Released in 0.8.0 on 2026-12-07.

**What the user asked:** Allow shrinking the window to about **300×400** pixels. It is currently too large and covers too much of the screen when several apps are open.

**What Sergey said:** Same compact-UI decline as item 6.

**Finding:** Not done as requested. In `src-tauri/src/main_window.rs`, the main window minimum is **720×620** (width **310** only in history-only layout; height still **620**). Quick Paste minimum is **310×420**. Recent work remembers size and position (`c174168e`, `remember-main-window-size.md`, `remember-quick-paste-size.md`) but does not lower the main-window minimum to 300×400.

**Suggested acceptance criteria (if done later):** In a compact / history-only mode, the main window can be resized to about 300×400 and remain usable. Remembered size still works and does not snap back to 720×620 after restart.

**Done in 0.8.0:** Settings > User Preferences > "Compact Window" > "Allow a smaller window". With "history only", the smallest size is 300 × 400 instead of 310 × 620, without a restart, and it is remembered. When it is turned off, or the boards are shown again, a window that is too small grows to the normal minimum. Checks: `tests/ui/compact-run.cjs`, Rust test in `main_window.rs`.

---

## 12. Option to disable delete confirmation

- **Category:** Compact UI
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10
- **Status:** **Done** on `feat/tauri-v2` as a setting that is off by default, together with #330. Released in 0.8.0 on 2026-12-07.

**What the user asked:** Ability to turn off the confirmation when deleting an item from the three-dot menu. (“Возможность отключить подтверждение для удаления элементов из списка (кнопка в виде трёх точек — Удалить).”)

**What Sergey said:** Same compact-UI decline as item 6.

**Finding:** Not implemented. `docs/BACKLOG.md` §5 lists a related but narrower item, **#330**: a quick second click should not confirm a delete; ignore confirmation for about 400 ms, **or** make it an option.

**Suggested acceptance criteria (if done later):** A setting skips the confirmation in the row’s three-dot Delete action (and, if it is the same prompt, keyboard delete). Accidental deletes should still be hard to mass-trigger; pinned/starred behavior stays consistent. Consider #330 (ignore a double-click confirm) in the same change.

**Done in 0.8.0:** Settings > User Preferences > "Question before deleting" has three choices. "Ask, and confirm with a second click" is as before, and the default. "Ask, and ignore double clicks" ignores a second click within 0.6 seconds and a key that is held (#330). It works for history items, clips, boards and menu items. "Delete history items without asking" deletes them with one click or one press of the Delete key, and a held key deletes only one. Clips, boards and menu items still ask. Dialogs for tabs, collections and clearing the history are unchanged. Checks: `tests/ui/delete-run.cjs`.

---

## 13. Cursor jumping in the clip name field

- **Category:** Bug
- **Reporter / date:** Reporter D, 18 September 2026
- **Platform:** Not specified in the chat (widely reported)
- **Status:** **Fixed** on `feat/tauri-v2`. Released in 0.8.0 on 2026-12-07.

**What the user asked:** While typing in the clip name field, the cursor jumps around. This was described as the most reported bug at the time.

**What Sergey said:** Not quoted in this Telegram batch beyond it being the top reported bug.

**Finding:** Fixed in code. Changesets `click-clip-titles.md` (“Fixed clicking and selecting text in the title field when editing clips and boards”) and `select-name-on-rename.md` (“Fixed renaming clips and boards to select the whole name”). Early fix `48470ffe` (26 June 2025) adds `onMouseDown={e => e.stopPropagation()}` on clip/board name fields. Follow-up reviews on 2 December 2026: `ba4dc5f8`, `2d50d343`, `259b7e40` (do not start drag or long-press while editing; Shift-click in the full editor extends the selection instead of closing it). Tests A1–A7 in `TESTING-0.7.1.md`. Known issue links from the test matrix: **#296 / #292** (click and select in titles) and **#287 / #288** (rename selects the whole name). Prefer those existing issues over new ones.

**Remaining gaps:** Confirm in a shipped 0.7.1 / 0.8.0 build. Then close the issue(s) with the commit references.

**Suggested acceptance criteria:**

- Clicking in the middle of a clip or board title while renaming places the cursor there; it does not jump.
- Dragging across the name selects text and does not move the card.
- Rename selects the whole name so typing replaces it.
- After editing ends, drag-to-reorder still works (tests A1–A7).

**Done in 0.8.0:** The commits above. The checks in `tests/ui/drag-run.cjs` also edit names, because dragging was changed for request 14. The tests A1 to A7 in `TESTING-0.7.1.md` are for a person. Close #296 and #287 after the release.

---

## 14. Slow drag-and-drop on boards with many clips

- **Category:** Performance (bug)
- **Reporter / date:** Reporter D, 19–22 September 2026
- **Platform:** Windows, i5-11400 / 32 GB RAM. Reporter D offered to test a fix.
- **Status:** **Fixed** on `feat/tauri-v2`, released on 2026-12-07. Ask Reporter D to test it.

**What the user asked:** Drag-and-drop on a board becomes very laggy past about **40 clips**, each with **20–30 lines**, and often **never starts**. Moving clips from the context menu works fine.

**What Sergey said:** He planned to try to optimize this for the next release. Reporter D offered to test.

**Finding:** Not implemented. No recent performance or drag-and-drop commits for board reordering. December 2026 drag-related changes only prevent dragging **while a title is being edited** (item 13), which does not fix lag with many large clips.

**Suggested acceptance criteria:**

- On a board with 40+ clips of 20–30 lines each, a drag starts promptly and can be completed without a long freeze.
- Context-menu move keeps working.
- Title editing is still not turned into a drag (item 13).
- Ask Reporter D to retest on similar hardware (i5-11400, 32 GB) if possible.

**Done in 0.8.0:** Two causes. While organizing, every clip built its closed context menu, and each menu built the tree of all boards six times, so 120 clips kept the page busy for seconds. And "Organize Layout" waited 60 ms before a drag, and cancelled it without a word if the mouse moved before. Now only the clip under the mouse has a menu, and the drag starts after 5 pixels. Measured on a computer slowed down four times: with 40 clips it never started, now after 0.3 seconds. With 120 clips after 0.5 seconds. Checks: `tests/ui/drag-run.cjs`.

---

## 15. Quick Paste pinned clips: Down arrow closes the pinned section

- **Category:** Bug
- **Reporter / date:** Reporter B, 24 September 2026
- **Platform:** Windows 10, seen on two PCs; mostly on fresh installs; seemed to go away after a day of use
- **Status:** **Fixed** on `feat/tauri-v2`, released on 2026-12-07. Ask Reporter B to test it.

**What the user asked:** In Quick Paste, the first Down arrow inside the pinned clips section **closes the section** instead of moving to the next pinned clip. The bug was not stable.

**What Sergey said:** He asked if this was about pinning clips. He could not reproduce it on Mac and said he would try on Windows later.

**Finding:** A Quick Paste keyboard-navigation rewrite landed on 2 December 2026: `541e20fb` (*fix: Quick Paste navigation and window position*) and changeset `steady-quick-paste-arrows.md` (“Fixed keyboard navigation in Quick Paste window jumping to the top or to another item”). Test Q6 in `TESTING-0.7.1.md`: with pinned items, press Up on the first item — pinned items open, and Up and Down move through them and back to the list. Also `ed346013` (30 November 2026) added missing React keys on pinned Quick Paste rows.

**Remaining gap:** In `ClipboardHistoryQuickPastePage.tsx` (around lines 292–295), a `useMemo` still closes the pinned section when `keyboardIndexSelectedItem >= 0`. If the user **opens pinned items with the mouse** and then presses Down while a history item is selected, the section may still collapse. The official test starts from Up on the first history item, which is not the same path as the Telegram report.

**Suggested acceptance criteria:**

- With the pinned section already open, Down moves to the next pinned clip and does not close the section.
- From the last pinned clip, Down moves into the normal history list.
- Up from the first history item opens or enters pinned items (Q6 still passes).
- Reproduce on a fresh Windows 10 profile if possible (that is how Reporter B first saw it).

**Done in 0.8.0:** Opening the pinned items with the mouse left the selection on the first history item, so Down moved there and closed the section. Now the first pinned item is selected, and Down goes through the pinned items and then into the history, where the section closes as before. Two more problems in the same place are fixed: after opening the search, Enter pasted a pinned item that was no longer visible, and the first Up could mark another item than Enter pasted. Checks 25 to 29 in `tests/ui/quickpaste-run.cjs`.

---

## 16. Hotkeys fail in the Windows portable build; Ctrl+~ shown as “CTRL + Undefined”

- **Category:** Bug
- **Reporter / date:** Reporter A, 8 December 2025
- **Platform:** Windows 10, **portable** build
- **Status:** **Fixed** on `feat/tauri-v2`. Released in 0.8.0 on 2026-12-07. Ask Reporter A to test it.

**What the user asked:** In the portable Win10 build, hotkeys for the main window and Quick Paste do not work. He tried Ctrl+~ (the installer showed it as **“CTRL + Undefined”**) and Ctrl+|. No other clipboard manager was running. Triple combos (Ctrl+Alt+P, Ctrl+Alt+V) also did not invoke the window, even though they appeared to be set.

**What Sergey said:** Try triple combinations such as Ctrl+Alt+P (open app) and Ctrl+Alt+V (Quick Paste). He asked whether the shortcut was saved but still did nothing, suggested trying the **full** installer to see if only portable was broken, and noted that hotkeys work on his own Windows 10.

**Finding:** Global hotkeys were rewritten in Rust on 3 December 2026: `af7c5585` (*feat: global hotkeys in Rust, with a new editor in the settings*), plus `aa0ebfbf`, `d5c2f82f`, `cf0c43f8`. Changeset `reliable-hotkeys.md`: they work on all keyboard layouts and show a message when another app uses them. `src-tauri/src/hotkeys/keys.rs` maps `Backquote` to `` ` `` (Windows VK `0xC0`), which should stop **“CTRL + Undefined”** for Ctrl+~. `docs/BACKLOG.md` marks #317 / #295 as fixed in 0.8.0 and asks for a test with `Ctrl+ù`.

**Remaining gap:** Nothing in the commits, tests, or backlog specifically verifies the **portable Win10** build, which is what failed for Reporter A (set but never fired). The display bug and general reliability are addressed; portable activation is unproven.

**Suggested acceptance criteria:**

- In the **portable** Windows 10 build, user-defined hotkeys for the main window and Quick Paste fire reliably (including after a restart).
- Ctrl+~ / Ctrl+` (and similar OEM keys) are shown with a real key name, never “Undefined.”
- If another app already owns the combination, the settings UI says so (as the new editor already aims to do).
- The installed (non-portable) build keeps working. Test `Ctrl+ù` as noted in the backlog if a French/Belgian layout is available.

**Done in 0.8.0:** The hotkeys were rewritten in Rust. Tested on Windows 10 with real key presses in a copy of the program in a folder with a space and Cyrillic letters, like the portable version: 30 uses each for the main window and Quick Paste, 10 each after a restart, a changed hotkey, and 15 quick presses. Every press worked. Another program on the test computer already had Ctrl+`, and PasteBar refused it, as it should, so that key was tested as Ctrl+Alt+`. The settings show its name. The check is `tests/e2e/press-hotkeys.js`.

---

## 17. Mac hotkey stops responding after a few uses; some 3-key combos never work

- **Category:** Bug
- **Reporter / date:** Reporter C, 8 December 2025
- **Platform:** Mac
- **Status:** **Rewritten** on `feat/tauri-v2`. It still has to be tried many times on a Mac.

**What the user asked:** Every few uses, the hotkey stops responding. Some three-key combinations never work at all. A two-key shortcut works a few times and then the app stops reacting. Command+/ was one combination he tried.

**What Sergey said:** Three-key combos that never work are probably already taken by another app. Command+/ is clearly used by something else. He suggested Command+Control+V for Quick Paste and Command+Control+P for the main window, which always work for him. Reporter C had tried Option instead of Control at first.

**Finding:** Addressed only as part of the same Rust hotkey rewrite (`af7c5585` and follow-ups; `reliable-hotkeys.md`; `hotkeys-unregister.md` / earlier `9f2633a8` — old shortcuts are unregistered). Registration is now in Rust on the main thread; the new shortcut is registered before the old one is released. That is meant to stop stale or dying hotkeys. There is no named reproduction or test for “dies after a few uses on Mac.” `docs/BACKLOG.md` still notes that on macOS two apps can share a hotkey and the system will not say so.

**Remaining gap:** Confirm on a Mac that a valid, unused shortcut still works after many show/hide cycles. Conflicts should be explained rather than failing silently where the OS allows it. Command+/ remaining “broken” because it is a system shortcut is acceptable if the UI says the keys are in use or nothing arrived.

**Suggested acceptance criteria:**

- A free combination (e.g. Command+Control+V / P) still opens Quick Paste / the main window after many repeated uses, not only the first few.
- Changing a hotkey drops the old one (no double registration, no dead new key).
- If the keys are already taken, the user gets a clear message rather than a shortcut that appears saved but never fires.
- LAYOUT / recording issues from `aa0ebfbf` (hotkey names on Mac layouts) stay fixed.

**Done in 0.8.0:** The hotkeys are registered in Rust, on the main thread, and the old one is released when a new one is saved. The old cause was not found, because nobody could repeat the problem. So the tests R39 to R42 in `TESTING-0.8.0.md` decide whether this is done.

---

## 18. Quick Paste not shown over a full-screen app on Mac

- **Category:** Bug (Sergey treated this as expected window-space behavior)
- **Reporter / date:** Reporter C, 8 December 2025
- **Platform:** Mac
- **Status:** Open. Instructions for an experiment on a Mac are in `TESTING-0.8.0.md`. The owner decides after it.

**What the user asked:** The Quick Paste window does not appear if another window is in full screen. He reported it as a bug. (“окно быстрой вставки кстати не вылезает если другое окно открыто на весь экран”)

**What Sergey said:** It does appear, but in **another space**, not over the full-screen app, and **that is expected**. (“У меня вылезает но в другом окне, в том что на весь экран нет, но так и должно быть.”)

**Finding:** Not changed. There is no “visible on all Spaces” or full-screen overlay implementation. `docs/BACKLOG.md` still lists macOS full screen as a **future test** for topic 2 (“Quick Paste opens at once”), which is deferred until after 0.8.0.

**Remaining gap:** Product decision: keep “opens in another Space” and maybe document it, or implement appearance over the full-screen Space (usually a special window level / “all Spaces” behavior, with care for Stage Manager).

**Suggested acceptance criteria (only if you decide to change it):**

- Triggering the Quick Paste hotkey while a different app is full screen shows Quick Paste on top of that Space (or another clearly documented, user-visible behavior).
- Closing Quick Paste returns focus to the full-screen app.
- Stage Manager and multiple desktops still work (backlog topic 2 test list).

If the current behavior is kept, document it in the issue and close as “by design” rather than leaving it as an open bug.

**In 0.8.0:** Not changed. Quick Paste opens in another space, as before. The branch `try/macos-quick-paste-full-screen` tries to show it over a full-screen app, with a setting that is off by default. If it does not work reliably, the issue says so, and the current behavior stays.

---

## Non-code notes (do not open issues for these)

### Project still maintained?

- **Reporter / date:** Reporter B, 18 September 2026
- **What was asked:** How alive is the project? Last release was 25 June 2025. Is support still planned?
- **What Sergey said:** He asked whether there were problems with the app. He was working on another project but planned a PasteBar update too — mainly small bug fixes and new languages, not a large set of new features.
- **Note for the agent:** This is context, not a ticket. The current `feat/tauri-v2` work (hotkeys, Tauri 2, many bug fixes, Traditional Chinese, and so on) is that update in progress. No issue is required.

### Where to send feature requests?

- **Reporter / date:** Reporter B (the 3 October 2025 thread), after a Visual Studio 2022 copy problem
- **What was asked:** “куда написать о пожеланиях в доработке фич?”
- **Note for the agent:** Point people to GitHub issues on `PasteBar/PasteBarApp` (and this Telegram community). No product issue is required.

### Visual Studio 2022 copies missing from history — not a PasteBar bug

- **Reporter / date:** Reporter B, 3 October 2025, Visual Studio 2022, Windows
- **What was asked:** Copies from VS 2022 only sometimes appeared in clipboard history. PasteBar was not on the exclusion list. Other apps were fine. Another PC was also fine.
- **What happened:** Reporter D suggested checking other clipboard tools (Punto Switcher, etc.). Reporter B turned off other programs that watch the clipboard, and it started working. He thanked Reporter D; nothing to fix in PasteBar.
- **Do not open an issue.**

---

## Other work already on `feat/tauri-v2` (not in the 18 requests)

Useful so the agent does not confuse nearby fixes with the Telegram list:

- Tauri 2 migration (`0da2a741`, changeset `fresh-foundation.md`)
- Completed Traditional Chinese (`traditional-chinese.md`, `complete-traditional-chinese.md`)
- Window size/position memory; maximized state; tray/hotkey opening a minimized window
- Option to keep several clips open
- Persistent split view; tray menu actions for History / Boards / both / join / Quick Paste
- Windows clipboard lock and correct source-app attribution
- Template `$` typography fix; “Include images in backup” remembered
- Quick Paste position on the correct monitor
- macOS Tahoe Quick Paste crash fix; hidden macOS window buttons over the logo
- Usage-statistics toggle; image files removed from disk; search-focus and filtered-delete fixes
- Second-instance start opens the window; start/error log; data-folder move with images

`docs/BACKLOG.md` is the post-0.8.0 backlog (pasting reliability, faster Quick Paste, sync, and other GitHub requests such as #330, #290, #326). Keep it in sync if you implement items from this handoff.
