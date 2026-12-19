---
"@slack/bolt": patch
---

Fix base64 request body decoding in `AwsLambdaReceiver` to use UTF-8 instead of ASCII, preserving non-ASCII content and preventing signature verification failures (#3233).
