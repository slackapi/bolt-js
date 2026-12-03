---
"@slack/bolt": patch
---

Match a pattern with the `y` flag the same way on every request in `app.action()`, `app.event()`, `app.message()`, `app.options()`, `app.shortcut()` and `app.view()` listeners. These listeners could skip the request after a match, or match a request they shouldn't. Skipped interactions went unacknowledged and timed out.
