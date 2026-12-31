# @slack/bolt

## 5.2.2

### Patch Changes

- 9305b2d: Await Socket Mode client shutdown before resolving `SocketModeReceiver.stop()`.
- 9c1c178: Fix base64 request body decoding in `AwsLambdaReceiver` to use UTF-8 instead of ASCII, preserving non-ASCII content and preventing signature verification failures (#3233).

## 5.2.1

### Patch Changes

- 551f9de: Update `@slack/oauth` to `^4.0.2`, so ES modules can import `ClearStateStore`, `FileInstallationStore`, `MemoryInstallationStore` and `defaultRenderHtmlForInstallPath` from `@slack/oauth` by name on Node.js 20 and 22. The [`@slack/oauth@4.0.2` release notes](https://github.com/slackapi/node-slack-sdk/releases/tag/%40slack%2Foauth%404.0.2) list every change.
- 88eb619: Update `@slack/types` to `^3.5.0`, which adds the `citation`, `file`, `list_record`, `salesforce_data_field` and `tag` rich text elements and the `highlight`, `client_highlight` and `unlink` rich text styles. The [`@slack/types@3.5.0` release notes](https://github.com/slackapi/node-slack-sdk/releases/tag/%40slack%2Ftypes%403.5.0) list every change.
- cc3fd38: Update `@slack/web-api` to `^8.9.0`, which adds 21 methods to `client`, including the `apps.collaborators.*`, `functions.distributions.permissions.*` and `workflows.triggers.permissions.*` families, and redacts secrets, webhook URLs and Socket Mode connection URLs from debug logs. The [`@slack/web-api@8.9.0` release notes](https://github.com/slackapi/node-slack-sdk/releases/tag/%40slack%2Fweb-api%408.9.0) list every change.
- 625b1c2: `HTTPReceiver` now passes synchronous errors from `customPropertiesExtractor` to `processEventErrorHandler` instead of leaving an unhandled rejection. If the OAuth install handler fails, `HTTPReceiver` finishes the response and returns HTTP 500 when headers haven't been sent.
- fea3d37: `ExpressReceiver`, `SocketModeReceiver` and `AwsLambdaReceiver` now handle synchronous errors from `customPropertiesExtractor` like other event processing errors instead of leaving an unhandled rejection. `ExpressReceiver` also stops the acknowledgment timer once the response has ended, even when `processEventErrorHandler` returns false, and `AwsLambdaReceiver` stops it when event processing fails.

## 5.2.0

### Minor Changes

- 821e3d1: Default `clientOptions.slackApiUrl` from the `SLACK_API_URL` environment variable when `clientOptions.slackApiUrl` is not explicitly provided.
- b8d11ae: Declare `undici` as a peer dependency (`^7.28.0 || ^8.0.0`). `@slack/bolt` constructs a `SocketModeClient` from `@slack/socket-mode@3`, which requires `undici` as a peer. Consumers on strict package managers (Yarn Berry, pnpm) should install `undici` alongside `@slack/bolt`. The `^7.28.0` floor avoids `undici` 7 releases affected by CVE-2026-12151 (GHSA-vxpw-j846-p89q), a high-severity WebSocket denial-of-service. `undici@^8` requires Node.js >=22.19; on Node.js 20, install `undici@^7`. Resolves #3039.

### Patch Changes

- 0dc739d: Enforce `bodyLimit` on request bodies that were read before Bolt runs. Google Cloud Functions and Cloud Run with `@google-cloud/functions-framework` set `req.rawBody` before the receiver is called, and `ExpressReceiver` and `HTTPReceiver` skipped the size check in that case. Both receivers now respond with `413` when a pre-read body is larger than `bodyLimit`, before verifying the request signature.
- cc36593: Match a command pattern with the `g` or `y` flag the same way on every request. `app.command()` listeners registered with such a pattern could skip the request after a match, so it went unacknowledged and timed out.
- 0be0088: Match a pattern with the `y` flag the same way on every request in `app.action()`, `app.event()`, `app.message()`, `app.options()`, `app.shortcut()` and `app.view()` listeners. These listeners could skip the request after a match, or match a request they shouldn't. Skipped interactions went unacknowledged and timed out.

## 5.1.0

### Minor Changes

- 6cf7b0c: Enforce a configurable request body size limit in `HTTPReceiver` and `ExpressReceiver` to prevent unauthenticated large-body denial-of-service attempts. Both receivers previously buffered the entire request body into memory _before_ signature verification, so a flood of large invalid requests could exhaust memory and crash a publicly exposed app.

  Both receivers now reject request bodies larger than a new `bodyLimit` option with an HTTP `413` response before the whole body is buffered. The limit is enforced on the bytes actually received (not the `Content-Length` header, which a client controls) and applies even when `signatureVerification` is `false`. It defaults to `4194304` (4 MB); pass a different `number` of bytes, a `bytes`-style string like `'4mb'`, or `Infinity` to disable it (not recommended in production).

  This is a security fix with a minor behavioral change: requests with bodies larger than 4 MB are now rejected with `413` by default (previously unbounded). Apps that legitimately receive larger payloads can raise `bodyLimit` on the receiver.

### Patch Changes

- b9acd4f: Fix `AwsEventV1.multiValueQueryStringParameters` to allow `null`, matching the actual AWS API Gateway payload and the `@types/aws-lambda` `APIGatewayProxyEvent` type. This resolves the type error when passing an `APIGatewayProxyEvent` directly to the handler returned by `AwsLambdaReceiver`.

## 5.0.0

### Major Changes

- d284e69: Drop Node.js 18 support. The minimum required runtime is now Node.js 20 (npm >=9.6.4).
- d284e69: Remove deprecated `WorkflowStep` class and all associated types, middleware, and utilities. Use `CustomFunction` and `app.function()` instead.
- d284e69: Replace axios with native fetch for response_url calls. Remove `agent` and `clientTls` options from `AppOptions` — use `clientOptions.fetch` to provide a custom fetch implementation for proxy/TLS needs. Add a `dispatcher` option to `SocketModeReceiver` for proxy/TLS configuration in socket mode.

  `respond()` now throws a `RespondError` when the `response_url` request returns a non-2xx status (restoring the throw-on-failure behavior that axios provided) and resolves to a `Response` on success rather than an axios response object.

### Minor Changes

- d284e69: Improve error handling by leveraging `@slack/web-api` v8 error classes. Authorization errors are now properly wrapped in an `AuthorizationError`, preserving the original thrown value (non-`Error` rejections are retained via the `cause` of the wrapped original). Default error handlers log richer details for web-api errors (API error codes, rate limit durations, HTTP status codes) alongside the full error object, so stack traces and causes remain available. The `@slack/web-api` error classes (`SlackError`, `WebAPIPlatformError`, `WebAPIRequestError`, `WebAPIHTTPError`, `WebAPIRateLimitedError`) can be imported from `@slack/web-api` for `instanceof` checks.

### Patch Changes

- 9839a50: Pass the App's named `bolt-app` `ConsoleLogger` to the default receivers when no `logger` option is provided. Previously the App constructor built a named logger on `this.logger` but threaded the raw (potentially undefined) constructor argument into `initReceiver`, so `HTTPReceiver` / `SocketModeReceiver` each built their own anonymous logger and receiver-side log lines (e.g. unhandled HTTP requests on custom routes) appeared without the `bolt-app` prefix.

  Behaviour change for the no-`logger` case: the default receiver now shares the same `Logger` instance as `app.logger`, so a downstream `app.logger.setLevel(...)` after construction will affect receiver-side logging too. This is consistent with the existing behaviour that already mutates `this.logger`'s level via the `logLevel` constructor option. Apps that supplied their own `logger` are unaffected; apps that relied on the receiver's logger being independent of `app.logger` will need to pass a separate `logger` into the receiver explicitly.

- e1c21d7: Fix `AwsLambdaReceiver.toHandler()` so Bolt apps on the AWS Lambda Node.js 24+ runtime no longer fail at startup with `Runtime.CallbackHandlerDeprecated`. The returned handler is now a 2-arg promise-based function; the unused trailing `callback` parameter has been removed from the `AwsHandler` type. The legacy `AwsCallback` export is retained and marked `@deprecated`.
- f2de079: Add `context_team_id` and `context_enterprise_id` as optional fields on the `EnvelopedEvent` type. Slack's Events API delivers these on the envelope for Slack Connect channels and Enterprise Grid org-wide apps, where `team_id` may refer to a workspace different from the one the bot is installed in. Without the typed fields, downstream code had to reach for `@ts-expect-error` or unsafe casts to route by the correct workspace.

## 4.7.3

### Patch Changes

- 341b60e: Reject empty `signingSecret` at initialization to prevent accidental HMAC signature forgery.

## 4.7.2

### Patch Changes

- 4545150: Require exact `ssl_check=1` value to bypass signature verification, preventing truthy but incorrect values from skipping authentication checks.

## 4.7.1

### Patch Changes

- a18c359: fix: correct InvalidCustomPropertyError code and MemoryStore promise handling
