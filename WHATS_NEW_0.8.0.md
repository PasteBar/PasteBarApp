# PasteBar What's New in 0.8.0

PasteBar 0.8.0 moves the app to Tauri 2, adds Japanese, Brazilian Portuguese, Indonesian and Dutch, and brings many fixes and new options. **All new options are off by default**, so PasteBar works as before until you turn them on. Help > What's New in 0.8.0 shows a short tour of the new features.

Platforms: macOS (Apple Silicon and Intel), Windows x64 and Windows ARM64.

## Major Changes

### Tauri 2
PasteBar now runs on Tauri 2. Windows and Quick Paste load faster, because only the texts of English and of the selected language are loaded. App window permissions are limited to the features PasteBar uses.

### Faster Quick Paste
Quick Paste opens much faster on Windows and macOS and keeps the letters typed right after its hotkey. It opens on the right monitor, remembers its size however it is closed, and waits for the search results before Enter pastes.

### Separate History and Boards Windows
History and Boards stay in separate windows until you join them, and each window remembers its size and position. The tray menu has History Window, Boards Window, Both Windows, Join Windows and Open Quick Paste.

### Search in the Settings
A search in the settings finds settings in English and in your language, and goes to them.

### Better Global Hotkeys
Global hotkeys work on all keyboard layouts, show a message when another app uses them, and old hotkeys no longer stay active after changing them.

## New Options

All of them are off by default.

### Compact Window
Hide the title bar and the times, close the window with Escape, and allow a smaller window. View > Options > Hide Title Bar switches the title bar quickly. With the title bar hidden, empty places of the boards move the window.

### Clipboard History
- Maximum number of clipboard history items.
- Skip a second copy of the same text with Markdown signs, as Joplin makes it.
- Ignore double clicks on Delete, or delete history items without asking.
- Hide the search above the history until the mouse is at the top.

### Clips and Templates
- Fill in the current date and time in clips, templates and menu items.
- Keep several saved clips open at the same time.

### Quick Paste
- Do not open links with a click in the Quick Paste window.

### Backup
- Export and import of the settings, without clips and history.

### Privacy
- Turn off usage statistics.

## Changed Behavior

- Selected clips can be copied or moved to another tab or board: Copy To and Move To in the menu of the selection, as in the menu of one clip. They keep the order in which they were selected.
- More space for the clipboard history: the bar below it is hidden and slides in when the mouse is at the bottom. A setting brings it back.
- Ctrl+F (Cmd+F on Mac) goes to the search of the clipboard history.
- Typing while a history item or a clip is selected starts a search. Found items can be reached with the arrow keys, and the search is cleared after one is copied or pasted.
- Clicking the tray icon on Windows shows or hides PasteBar, and a right click opens the menu.
- Starting PasteBar again opens its window, and a message is shown when PasteBar cannot start.
- A clip dragged onto another tab opens that tab after a moment, so it can be dropped on any of its boards, also on a sub-board. Move To > Tab in the menu of a clip shows the boards of each tab.
- The pinned board can be resized again, and User Preferences > Board Sizes resets the sizes of all boards.
- A page after an update can present a new app or service, with a button to skip it.

## macOS

- PasteBar no longer has to be added to the accessibility list by hand. On macOS 27 the dialog names the list Device Control and Data Access.
- Fixed a crash after using Quick Paste on macOS 26 Tahoe.
- A paste without the Accessibility permission opens the window that asks for it, instead of doing nothing.
- The main window comes back where it was after Quick Paste, without taking the focus from the app you pasted into. Quick Paste leaves the history window on another space where it is.
- Fixed moving the window by its title bar, and the red, yellow and green buttons showing over the PasteBar logo.

## Windows

- Fixed other apps failing to copy because PasteBar was reading the clipboard at the same time.
- Fixed invisible characters at the end of text copied with some apps.
- Excluded apps that copy in the background are skipped too.
- Fixed the main window opening very small, in the wrong place, not maximized after a restart, or a little higher each time.

## Other Fixes

- Slow dragging of clips on boards with many clips, and drags that did not start.
- Keyboard navigation in Quick Paste, the pinned items in Quick Paste, and letters typed right after opening it.
- Deleted items staying in filtered history and search results, and image files staying on disk after deleting.
- Template values losing text after a "$" sign, and "Include images in backup" not being remembered.
- Moving or copying the PasteBar data to another folder with images.
- Masked words are masked in copied code too, and in the tray menu.
- The tray menu pasting after it opened a link or file, and pasting the name of an image.
- History showing only 50 items when auto-update on capture is off.
- Renaming clips and boards, and selecting text in their title field.
- The error page is no longer see-through, appears in Quick Paste too instead of an empty window, and its report has more details for fixing the error.

## Languages

- Added Traditional Chinese, by 3134q108-del.
- Added Japanese by dai, Brazilian Portuguese by gabrln, Indonesian by agrinfauzi and Dutch by jediha, from the PasteBar localization project.
- Added the missing translations, so all texts are there in all fourteen languages.

The full list is in the [change log](https://github.com/PasteBar/PasteBarApp/blob/main/CHANGELOG.md).
