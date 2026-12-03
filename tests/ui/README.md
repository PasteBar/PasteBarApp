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
- `split-run.cjs`: history and boards in two windows
- `tauri2-run.cjs`: events between windows, hotkey message, updates, all pages

For the real program, see [../e2e](../e2e/README.md).
