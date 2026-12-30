# pastebar-app

## 0.8.2

### Patch Changes

- Clipboard history and Quick Paste: the list no longer jumps while scrolling. The visible items stay in place when images load, when long items come into view, and when the width of the list changes
- Clipboard history: after scrolling with the mouse or the scrollbar, the list stays there until a key is used, instead of going back to the selected item. Quick Paste keeps its place when something new is copied
- The close button stays visible in a narrow window: a long collection name gets shorter instead of pushing it out
- Clipboard history: the time and status labels no longer cover the item selected with the arrow keys
- Windows: portable mode. With a folder named `pastebar-data` next to `PasteBar.exe`, PasteBar keeps its clips, history, images, settings, window positions and logs in it, and nothing in AppData. The PasteBar menu and About show "portable". The first time, it offers to copy the data from the computer. It does not turn on its autostart by itself, and an update opens the page with the downloads instead of starting the installer
- When the custom data folder is missing, for example on a drive that is not connected, PasteBar says so and offers to start with the default folder this time, instead of failing to start or making an empty one

## 0.8.1

### Patch Changes

- Quick Clip Paste: a new window to paste any clip of the current collection, as Quick Paste does for the history. Tabs, boards and clips are in three columns with their colors, the current tab first and a pinned board for the pinned clips. The arrow keys move through them, Enter pastes, and typing searches all clips, with the words found highlighted. Clips Show of a board is used. It opens with its own global hotkey, set in Settings, or from View > Quick Clip Paste Window
- Quick Clip Paste: the line of keys at the bottom of the window can be hidden with the X at its end. A small (?) in the bottom right corner of the clips, when they do not scroll, then shows it again, as does Show Keyboard Help in Quick Clip Paste in User Preferences. It is shown by default
- Forms: Space, Tab, Space, Space, Tab and Tab, Space, Tab in Key Press After Paste, to tick a checkbox and go on to the next field (#369)
- Clips with a key press after paste: the text is pasted again before the key press. Pasted right after the copy, it could be lost while PasteBar saved the copy to its history, and only the key was pressed
- Clipboard history: a Secret Apps List. Text copied from the apps in it, such as KeePass, is saved as Secret and masked. An app is added to it from the menu of a history item copied from that app, which masks the item too, and removed from it there again. Another switch saves as Secret what password managers mark as concealed when they copy it. Both are off until turned on (#326)
- An option in User Preferences: a paste from the main or history window hides PasteBar and pastes at once into the app that was in front of it, as Quick Paste does. It is off until turned on (#332)
- Windows: an option in User Preferences hides the main and history windows while Quick Paste or Quick Clip Paste is open, as on macOS. They come back when it closes, behind the app that was pasted into. It is off until turned on
- Boards: Clips Show in the menu of a board, and in its edit view, shows the content of its closed clips, under their titles or instead of them. Title, as before, is the default (#332)
- Preferences: Default border size for new clips, 0 to 5, for clips added to a board, also from the history. 2, as before, is the default
- Clipboard history: Mask and Unmask in the menu of an item take effect at once in every open window, also when the history does not update by itself. A masked link shows no page title or picture, and a clip or menu item made from it is named with the masked text. Mask is not offered for a plain image
- Clipboard history: when the same JSON is copied again from an app in the Secret Apps List, its older copy is masked too, also when it was formatted differently
- A Secret history item dropped on a clip makes it a masked text clip, also a link or an image clip, and an open Quick Clip Paste window shows it masked at once
- A masked link opens as a link, from the tray menu too, and mask tags over several lines are removed when the text is pasted
- Quick Paste and Quick Clip Paste opened from a PasteBar window that stays in front only copy, and say so, instead of pasting into PasteBar. With "Hide PasteBar While Quick Paste Is Open" on, they paste into the app behind it. A form stops, with a message, when another app comes in front while it fills its fields. Nothing is pasted, copied or typed when PasteBar is locked meanwhile
- Quick Paste with "Auto-close window after action" off: a paste now goes into the app that was in front, which keeps the focus, and the window stays open on top with the same item selected, for the next paste. Its hotkey then gives it the focus, and closes it when pressed again. Before, the paste went into the Quick Paste window itself. The same in Quick Clip Paste. Auto close stays on by default
- Settings: the Quick Paste options card is now "Quick Paste and Quick Clip Paste Options", since the same options (Copy only, Single click, Auto-close) apply to both windows
- Quick Clip Paste: a copied clip shows "Copied" for a moment, as on a board, with Copy only. With auto close off, a pasted clip shows "Pasted", or "Copied" when it could only be copied. A form, which Copy only does not run, says so on the clip
- Help > App Guided Tours > What's New in 0.8.1 shows the new features. It starts with Quick Clip Paste, and with Quick Paste when it has no hotkey yet: a short demo with made-up clips in the language of the app, and its hotkey, which can be set right there. A new installation shows these screens after the choice of the language, before the welcome tour
- Boards: Done saves a board title, a subtitle or a clip name that is still open, as their own Save does
- View menu: Open History Window and Quick Paste Window no longer show a shortcut, which was not the one set as global hotkey
- The history filter menu uses Radix dropdown-menu 2.2.4. A Tab key sent to PasteBar, such as one of a form pasted into PasteBar, could make it update without end, and the window failed
- Clipboard history: a newer version of the context menu of the items. In 0.8.0 it could stop the window with an error (React error #185) on Windows and macOS. It now sets its position only when that changes, which makes the error less likely
- Clipboard history: the items of the list are no longer made again each time the page changes. An open context menu stays open while new items come in, and the list does much less work, also with links in it

## 0.8.0

### Minor Changes

- Moved PasteBar to Tauri 2
- Added four languages: Japanese by dai, Brazilian Portuguese by gabrln, Indonesian by agrinfauzi and Dutch by jediha, from the PasteBar localization project. The texts added since they were translated are filled in, and the tray menu, time labels, dates and language detection on first run speak these languages too
- Selected clips can be copied or moved to another tab or board: Copy To and Move To in the menu of the selection, as in the menu of one clip (#290)

### Patch Changes

- On macOS PasteBar no longer has to be added to the accessibility list by hand: the dialog asks macOS, which adds PasteBar to the list, and only its switch has to be turned on
- On macOS 27 the dialog for the accessibility permission names the list Device Control and Data Access and shows it in its picture, and its button always opens that list
- Added the missing translations, so all texts are there in all fourteen languages
- The announcement of this version presents TalkBar, with its logo for the light and the dark theme. Only its text scrolls in a small window, "Skip" is now "Maybe Later", and Help > Learn About TalkBar shows it again. It comes after the welcome tour in a new installation, and after What's New after an update
- Added a page that can present a new app or service after an update, with a button to skip it.
- Fixed template values losing text after a "$" sign
- Fixed "Include images in backup" option not being remembered
- Fixed invisible characters at the end of text copied on Windows with clip and some other apps
- Fixed clicking and selecting text in the title field when editing clips and boards
- Added options for a compact window: hide the title bar and the times, close with Escape, and allow a smaller size
- Completed Traditional Chinese translation, including the tray menu, time labels and language detection on first run
- Fixed history on Windows showing the app in front instead of the app that copied, so excluded apps that copy in the background are also skipped
- Ctrl+F (Cmd+F on Mac) now goes to the search of the clipboard history, and no longer opens the search of the browser
- Added an option to fill in the current date and time in clips, templates and menu items
- Escape after a clip went to another tab puts it back at once, and passing over a tab does not open it
- A clip dragged onto another tab opens that tab after a moment, so it can be dropped on any of its boards, also on a sub-board. Dropped on the tab itself, it goes to the top of the tab's first board. A clip dragged onto a sub-board, also an empty one, now goes into it instead of the board around it. In the menu of a clip, Move To > Tab shows the boards of each tab. A board for moved clips is only made when the tab has no boards
- Fixed the small space below the tabs of the clipboard history, and below the boards on Windows
- Limited app window permissions to the features PasteBar uses
- Added a search in the settings. It finds settings in English and in your language, and goes to them.
- Found history items can be reached with the arrow keys, and the search is cleared after one is copied or pasted
- Fixed the red, yellow and green window buttons of macOS showing over the PasteBar logo, for example after a restart or after splitting the windows
- Added View > Options > Hide Title Bar, to hide or show the title bar quickly. It is the same switch as "Hide the title bar" in the settings
- More space for the clipboard history: the bar below it is hidden, and slides in when the mouse is at the bottom. A setting brings it back
- Added an option for the maximum number of clipboard history items
- Added an option to hide the search above the clipboard history until the mouse is at the top
- Quick Paste on macOS leaves the history window on another space where it is
- Fixed old global hotkeys staying active after changing them
- Added an option in User Preferences to keep multiple saved clips open at the same time
- History and Boards stay in separate windows until you join them, and each window remembers its size and position
- Fixed labels of history items being stacked and sticking out of the row when an item has masked words
- Clicking the tray icon on Windows shows or hides PasteBar by default, and a right click opens the menu
- Fixed history showing only the first 50 items when auto-update on capture is off
- Windows and Quick Paste load faster: only the texts of English and of the selected language are loaded, not all languages
- Fixed Quick Paste and a newly opened history window being usable while PasteBar is locked
- Fixed moving the window by its title bar on macOS: sometimes it did not move, or jumped with its corner under the mouse, for example after Quick Paste
- Fixed the main window staying closed on macOS after Quick Paste closed. It now comes back where it was, without taking the focus from the app you pasted into
- Masked words are masked in copied code too, not only in text
- With the title bar hidden, the empty part of a board moves the window too. Its header does not
- Fixed moving or copying the PasteBar data to another folder when there are images
- Fixed the print dialog on Ctrl+P, which now closes the Quick Paste window
- Fixed the tray menu, tray icon and hotkey not opening the main window when it is minimized
- Starting PasteBar again opens its window, and a message is shown when PasteBar cannot start
- Fixed other Windows apps failing to copy because PasteBar was reading the clipboard at the same time
- The pinned board can be resized again: a saved layout whose sizes did not add up made it only snap between its smallest and largest size, or not move at all. Such a layout is no longer saved or used, the pinned board no longer collapses, and User Preferences > Board Sizes resets the sizes of all boards
- Fixed arrow keys closing the pinned items in Quick Paste, and Enter pasting a hidden pinned item
- Added an option to ignore double clicks on Delete, or to delete history items without asking
- Fixed slow dragging of clips on boards with many clips, and drags that did not start
- Fixed Quick Paste pasting another item when Enter was pressed right after typing a search. It now waits for the results
- Quick Paste on macOS also hides the history window in its own window while it is open, and shows it again afterwards. A window that was closed stays closed
- Fixed PasteBar forgetting the open main window in the split view when Quick Paste was closed with its close button, or when PasteBar quit while Quick Paste was open
- Added an option not to open links with a click in the Quick Paste window
- Fixed Quick Paste window opening on the wrong monitor or partly outside the screen
- Fixed letters typed right after opening Quick Paste being lost or put in the wrong order in its search
- Quick Paste opens much faster on Windows and macOS, and keeps the letters typed right after its hotkey
- Improved global hotkeys: they work on all keyboard layouts and show a message when another app uses them
- Fixed main window opening very small or in the wrong place after it was minimized
- Fixed main window not opening maximized after Windows was restarted
- Quick Paste window remembers its size however it is closed
- Fixed the scrollbars of the history and the boards with the title bar hidden: dragging them moved the window instead of scrolling
- Fixed renaming clips and boards to select the whole name
- Added export and import of the settings, without clips and history
- Added an option to skip a second copy of the same text with Markdown signs, as Joplin makes it
- The windows that were open last are remembered when the main window is kept closed at the start
- Fixed keyboard navigation in Quick Paste window jumping to the top or to another item
- Fixed history search field losing focus while typing when an item is selected
- Fixed a crash after using Quick Paste on macOS 26 Tahoe
- Fixed deleted items staying in filtered history and Quick Paste search results
- Fixed image files staying on disk after deleting images from history or clips
- Added Traditional Chinese language by 3134q108-del
- Fixed the start of a long masked word being readable in the tray menu
- Fixed the tray menu pasting after it opened a link or file, and pasting the name of an image instead of the image
- Added History Window, Boards Window, Both Windows, Join Windows and Open Quick Paste to the tray menu
- Typing while a history item or a clip is selected with the keyboard now starts a search
- Added user setting to turn off usage statistics
- The link What's New in the settings is at the bottom of their sidebar, on the right
- The tour What's New keeps the hidden title bar out of the way, and its list of fixes and its link in the settings fit in small windows
- The tour What's New no longer skips a step when Next is pressed again while a slow page of the settings opens, and it shows a spinner on Next when a step takes longer than 600 ms
- Added a short tour of the new features, which is offered after the update and is in the Help menu and the settings, and added them to the other tours
- Fixed the red, yellow and green window buttons of macOS showing over the PasteBar logo while a folder picker is open
- Fixed windows becoming a little higher each time they open on Windows
- The error page is no longer see-through, appears in Quick Paste too instead of an empty window, and its report tells which components, window, page and build had the error
- macOS: a paste without the Accessibility permission no longer does nothing. PasteBar opens its window that asks for the permission, from every paste (the boards, the history, Quick Paste, the menu bar, form fill), also after the window at the start was skipped

## 0.7.0

### Minor Changes

- Added keyboard shortcuts to improve navigation efficiency within the application
- Added custom data location to store application data in a folder of your choice instead of the default location

### Patch Changes

- Added long press on clip to activate clips organize
- Added "Trim Spaces" option for clips and "Auto Trim Spaces" option for History Capture
- Added Quick history window user options
- Added option to disable capturing and storing images from clipboard
- Implemented clipboard history filtering based on text length limits
- Added support for setting hotkeys with up to 3-key combinations
- Fixed update history items in quick paste window after delete operation in main window
- Added user setting for single-click keyboard focus in history
- Refactored terminology for history window split to open
- Updated to React 19 and React Compiler
- Auto-activate search in quick paste window when typing any letter or number
- Added single-click copy/paste option in user preferences
- Added persistent note icons for clips with descriptions
- Added detect and select language modal on first app run
- Fixed refresh native menu on history items delete
- Added history item preview max lines user setting
- Added protected collection with PIN access
- Added special copy/paste for history items context menu and settings
- Added backup and restore database and images
- Added global templates in user preferences for saved clips
- Press Delete key to delete single or multiple items with confirmation on second press
- Added customizable tray icon behavior on Windows as user settings
- Added user preference to copy only menu items to clipboard without auto-pasting
- Fixed enhance value preview logic to fix text overflow
- Updated French language translation from Jean-Michel Robert
- Added deleting menu folders with children by moving submenus up one level
- Fixed user preferences UI color bug for languages
- Added settings to preserve pinned and starred items when clearing clipboard history
- Added option "Show Always on Top" for main window
- Added support for notes matching in global search
- Added Turkish language translation by AlijonMurodov
- Updated Chinese translation by katelya77

## 0.6.2

### Patch Changes

- Updated shortcut for quick copy paste ctrl + number to include cmd key press on macOS

## 0.6.1

### Patch Changes

- Fixed autogenerate link settings not working in Quick Paste Window

## 0.6.0

### Minor Changes

- Added support for zhCN Simplified Chinese language translation (thanks to @katelya77)
- Added support for UK Ukrainian language with auto-generated translation (seeking help to improve)
- Added support for esES Spanish language with auto-generated translation (seeking help to improve)
- Added support for IT Italian language with auto-generated translation (seeking help to improve)
- Added data-fn locale for each language
- Added global hotkeys for show/hide the main app window option
- Added global hotkeys for show/hide Quick Paste window near user's current cursor position
- Added hide the app dock icon (macOS) option
- Added "The app starts with main window hidden" option
- Added "Show navbar elements on hover only" option
- Added "Hide collections name on the navbar" option
- Added PasteBar Quick Paste window with keyboard navigation, Enter or Ctrl + [number] to paste, Ctrl + F to search
- Added Ctrl + click or Cmd + click to multi select/deselect history items
- Fixed a bug where the contact form used an invalid link on Windows (#125)
- Fixed a bug causing a markdown undefined error on window

## 0.5.2

### Patch Changes

- Added excluded apps list in clipboard settings
- Added copied item source app hover indicator on history item
- Added "Exclude Source App and Delete" option in history item context menu
- Added "Add to Filter by Source App" option in history item context menu
- Added new source app filter in history filters

## 0.5.1

### Patch Changes

- Added after paste key press clip option

## 0.5.0

### Minor Changes

- Free and Open Source Release

## 0.3.0

### Minor Changes

- Added integrated Audio Player with playlist support for both local and remote MP3 files
- Added clipboard history now accessible in a separate window from the main interface
- Added automatically generate card links in clipboard history
- Added auto preview for X.com (Twitter) links in clips
- Added auto preview for Instagram links in clips
- Added auto preview for YouTube links in clipboard history and clips
- Fixed issue with clearing clipboard history, now includes option to delete recent items

## 0.2.5

### Patch Changes

- Added Application Submission Error Report Page

## 0.2.4

### Patch Changes

- Added Application Submission Error Report Page

## 0.2.3

### Patch Changes

- Added new version release notes markdown view

## 0.2.2

### Patch Changes

- Added React compiler to build frontend UI

## 0.2.1

### Patch Changes

- Added Contact Form and Pro Support Form

## 0.2.0

### Minor Changes

- Added Application Guided Tours

### Patch Changes

- Fixed window size auto update in min size detection
- Added move to position to context menu for clips and boards
- Updated hardware UUID detection for Mac and Windows

## 0.0.22

### Patch Changes

- Added larger view for board with expand/collapse functionality

## 0.0.21

### Patch Changes

- Added code viewer for markdown with render HTML view

## 0.0.20

### Patch Changes

- Save clip now saves clip name if edit is active

## 0.0.19

### Patch Changes

- Added user preferences for clip notes hover delay
- Added edit clip name direct context menu
- Added auto check for system permissions in accessibility preferences on macOS

## 0.0.18

### Patch Changes

- Added code viewer for markdown with render HTML view
- Added clip notes popup maximum dimensions user preferences

## 0.0.15

### Patch Changes

- Added user preferences for clip notes hover delay

## 0.0.14

### Patch Changes

- Added prioritized languages list settings
- Added history and menu panel size adaptive change

## 0.0.13

### Patch Changes

- Added prioritized languages list settings

## 0.0.12

### Patch Changes

- Added history and menu panel size adaptive change

## 0.0.8

### Patch Changes

- Updated to Dark Theme for Global Search

## 0.0.5

### Patch Changes

- Added Lock Screen and Security Settings for Application
