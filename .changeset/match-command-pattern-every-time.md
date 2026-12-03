---
"@slack/bolt": patch
---

Match a command pattern with the `g` or `y` flag the same way on every request. `app.command()` listeners registered with such a pattern could skip the request after a match, so it went unacknowledged and timed out.
