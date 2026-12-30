# Checks of the interface

Runs the real pages in Chrome (without a window), with a fake backend and made-up data. Nothing is copied or
pasted. The fake backend refuses plugin commands that `src-tauri/capabilities` does not allow.

```bash
npm ci            # in the main folder
cd tests/ui
npm install
node run.js
```

- `quickpaste-run.cjs`: keyboard, search and loading in Quick Paste
- `clips-run.cjs`: several open clips
- `drag-run.cjs`: dragging clips on large boards. `node drag.cjs 4 40 120` measures it with 40 and 120 clips on a computer
  that is four times slower. Measure with a production build, with its address in `QP_URL` (in `packages/pastebar-app-ui`:
  `npx vite build`, then `npx vite preview --port 4472`, and here `QP_URL=http://localhost:4472`)
- `delete-run.cjs`: the question before deleting, with single and double clicks and held keys
- `limit-run.cjs`: the maximum number of history items
- `texts-run.cjs`: every text of the app is there in all languages. Needs no browser: `node texts-run.cjs`
- `compact-run.cjs`: the switches of the card "Compact Window", the bar below the history and the search above it
- `settings-file-run.cjs`: exporting and importing the settings, and the age of a backup in the list
- `portable-run.cjs`: portable mode on Windows: the badges, the card with its folder, no autostart by itself, and an update that opens the page
  with the downloads
- `error-page-run.cjs`: the error page and what its report sends. Only in a production build, so it is not in `run.js`:
  `npx vite build` and `npx vite preview --port 4472` in `packages/pastebar-app-ui`, then here
  `QP_URL=http://localhost:4472 node error-page-run.cjs`
- `find-run.cjs`: "Find settings". Goes to every setting in the list, and fails when a card on a page is missing in
  `settingsMap.ts`
- `history-find-run.cjs`: Ctrl+F on each page, the arrow keys in the found items, and the end of the search after a copy
- `selected-scroll-run.cjs`: the history follows the item selected with the keys, no label covers it, the mouse can scroll away from it, and the rows stay in place when others change their height
- `languages-run.cjs`: each page loads only English and the language of the user, and follows a change in another window
- `links-run.cjs`: links in Quick Paste, and the setting for them
- `dates-run.cjs`: `{{date}}` and `{{time}}` in clips, and their setting
- `whats-new-run.cjs`: the tour of the new features, when it is offered and all its steps. `PICTURES=<folder>` saves pictures, and
  `LANGUAGE=<code>` goes through them in another language.
- `tours-run.cjs`: the regular tours that say more since 0.8.0. The same `PICTURES` and `LANGUAGE`.
- `announcement-run.cjs`: the announcement after an update, and the files of each one. With `PICTURES=<folder>` it saves pictures of
  the newest one in all languages
- `split-run.cjs`: history and boards in two windows
- `tauri2-run.cjs`: events between windows, hotkey message, updates, all pages

For the real program, see [../e2e](../e2e/README.md).
