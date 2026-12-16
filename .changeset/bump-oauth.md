---
"@slack/bolt": patch
---

Update `@slack/oauth` to `^4.0.2`, so ES modules can import `ClearStateStore`, `FileInstallationStore`, `MemoryInstallationStore` and `defaultRenderHtmlForInstallPath` from `@slack/oauth` by name on Node.js 20 and 22. The [`@slack/oauth@4.0.2` release notes](https://github.com/slackapi/node-slack-sdk/releases/tag/%40slack%2Foauth%404.0.2) list every change.
