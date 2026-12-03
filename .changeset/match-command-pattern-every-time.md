---
"@slack/bolt": patch
---

Match a pattern with the `g` or `y` flag the same way on every request. `app.command()` listeners registered with either flag, and `app.action()`, `app.event()`, `app.message()`, `app.options()`, `app.shortcut()` and `app.view()` listeners registered with the `y` flag, could skip the request after a match, and `y` patterns could match a request they shouldn't. Skipped commands and interactions went unacknowledged and timed out.
