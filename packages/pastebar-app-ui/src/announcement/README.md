# The announcement

An announcement presents a new app or service to all users of PasteBar. It covers the whole main window, with a button
that opens a page in the browser, "Skip" and an X. Everybody sees it once in each version that contains it:

- after each update, also when the update was installed by hand, and when it is the same as in the version before: after the
  tour of the new features (What's New) was taken, skipped or put off with Later
- in a new installation, after the choice of the language, the question for the permissions on a Mac, and the welcome tour
  (taken, skipped, or put off with Later)

It waits while a tour is open, and while a message about a tour is shown (such as "Start Next Tour" after one).

It waits while PasteBar is locked, or when the main window is closed. PasteBar saves its version
(`announcementShownIn` in the settings) as soon as the window with the announcement is in front, so it does not come again after a
restart, also when it was not closed.

There is one announcement at a time. **Without `en.md` in this folder, there is none.**

## Adding or changing it

1. Write a file for each language in this folder: `en.md`, `esES.md`, `de.md`, `fr.md`, `it.md`, `tr.md`, `zhCN.md`, `ru.md`, `uk.md`,
   `zhTW.md`, `nl.md`, `ptBR.md`, `id.md` and `ja.md`. Each one looks like this:

   ```markdown
   ---
   title: Meet Example App
   button: Try it for free
   url: https://www.example.com/
   ---

   The text, with **Markdown**: lists, [links](https://www.example.com/) and so on.
   ```

   The title, the button, the url and the text are all needed. Links open in the browser. A language without a file gets English.
   A line `tags: No account | No cloud | Local AI` is optional: each part is shown as a small label with a check mark under the title.
   In the Mac App Store build, a paragraph with a link to a `download.` site (such as `https://download.talkbar.app`) is left out,
   as Apple does not allow links to downloads outside the App Store. Keep such a link in a paragraph of its own.
2. If you like, add a picture: `image.svg`, `image.png`, `image.jpg` or `image.webp`. It is shown above the title, at most 620 points
   wide, on a light and on a dark background. For a picture that only fits a light background, add one for the dark theme as
   `image-dark.svg` (or `.png`, `.jpg`, `.webp`); it is shown instead while PasteBar is dark. An SVG needs `width` and `height`.
3. Check it: `node run.js` in `tests/ui` fails when a language or a line is missing. For pictures in all languages, light and dark,
   in a large and in the smallest window:

   ```bash
   PICTURES=<folder> node run.js 4466 announcement-run
   ```

**It comes again with every version until these files are deleted.**

## Seeing it in development

Add this line to `packages/pastebar-app-ui/.env` and run `npm start`:

```
VITE_SHOW_ANNOUNCEMENT=true
```

It is then shown at each start. With `once` instead of `true`, it is shown as in the installed app: once, and again after an update. To
try an update, change `version` in the main `package.json` for a moment and run `npm start` again.

Without a real announcement, both show the one in the folder `example`. Installers ignore this line, and the folder `example` is not in them.
