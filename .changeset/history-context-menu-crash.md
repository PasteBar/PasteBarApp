---
'pastebar-app-ui': patch
---

Clipboard history: a newer version of the context menu of the items. In 0.8.0 it could stop the window with an error (React error #185) on Windows and macOS. It now sets its position only when that changes, which makes the error less likely
