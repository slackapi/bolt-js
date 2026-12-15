---
"@slack/bolt": patch
---

`ExpressReceiver`, `SocketModeReceiver` and `AwsLambdaReceiver` now handle synchronous errors from `customPropertiesExtractor` like other event processing errors instead of leaving an unhandled rejection. `ExpressReceiver` also stops the acknowledgment timer once the response has ended, even when `processEventErrorHandler` returns false, and `AwsLambdaReceiver` stops it when event processing fails.
