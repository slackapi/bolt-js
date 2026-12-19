# directMention

```ts
const directMention: Middleware<SlackEventMiddlewareArgs<"message">>;
```

Defined in: [src/middleware/builtin.ts:369](https://github.com/slackapi/bolt-js/blob/main/src/middleware/builtin.ts#L369)

Filters out any message event whose text does not start with an @-mention of the handling app.
