---
"@slack/bolt": patch
---

Enforce `bodyLimit` on request bodies that were read before Bolt runs. Google Cloud Functions and Cloud Run with `@google-cloud/functions-framework` set `req.rawBody` before the receiver is called, and `ExpressReceiver` and `HTTPReceiver` skipped the size check in that case. Both receivers now respond with `413` when a pre-read body is larger than `bodyLimit`, before verifying the request signature.
