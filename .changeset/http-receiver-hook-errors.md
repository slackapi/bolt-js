---
"@slack/bolt": patch
---

`HTTPReceiver` now passes synchronous errors from `customPropertiesExtractor` to `processEventErrorHandler` instead of leaving an unhandled rejection. If the OAuth install handler fails, `HTTPReceiver` finishes the response and returns HTTP 500 when headers haven't been sent.
