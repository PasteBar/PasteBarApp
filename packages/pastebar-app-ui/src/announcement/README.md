# The announcement

An announcement presents a new app or service to all users of PasteBar. It covers the whole main window, with a button
that opens a page in the browser, and "Skip". Everybody sees it once in each version that contains it:

- after each update, also when the update was installed by hand, and when it is the same as in the version before
- in a new installation, after the choice of the language (and the question for the permissions on a Mac), and before the
  welcome tour

It waits while PasteBar is locked, or when the main window is closed. When PasteBar is quit without an answer, it is shown again.

There is one announcement at a time. **Without `en.md` in this folder, there is none.**

## Adding or changing it

1. Write a file for each language in this folder: `en.md`, `esES.md`, `de.md`, `fr.md`, `it.md`, `tr.md`, `zhCN.md`, `ru.md`, `uk.md` and
   `zhTW.md`. Each one looks like this:

   ```markdown
   ---
   title: Meet Example App
   button: Try it for free
   url: https://www.example.com/
   ---

   The text, with **Markdown**: lists, [links](https://www.example.com/) and so on.
   ```

   The title, the button, the url and the text are all needed. Links open in the browser. A language without a file gets English.
2. If you like, add a picture: `image.svg`, `image.png`, `image.jpg` or `image.webp`. It is shown above the title, at most 620 points
   wide, on a light and on a dark background.
3. Check it: `node run.js` in `tests/ui` fails when a language or a line is missing. For pictures in all languages, light and dark,
   in a large and in the smallest window:

   ```bash
   PICTURES=<folder> node run.js 4466 announcement-run
   ```

**It comes again with every version until these files are deleted.**

The folder `example` is not part of the app. To see it in the development version, run this in the console and reload the page:
`localStorage.setItem('exampleAnnouncement', '1')`.
