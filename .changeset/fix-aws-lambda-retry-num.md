---
"@slack/bolt": patch
---

Parse the `X-Slack-Retry-Num` header in `AwsLambdaReceiver` so that `context.retryNum` is a number, matching `HTTPReceiver` and `ExpressReceiver`.
