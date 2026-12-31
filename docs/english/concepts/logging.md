# Logging

By default, Bolt for JavaScript will log information from your app to the console. You can customize how much logging occurs by passing a `logLevel` in the constructor. The available log levels in order of most to least logs are `DEBUG`, `INFO`, `WARN`, and `ERROR`.

```javascript
// Import LogLevel from the package
import { App, LogLevel } from '@slack/bolt';

// Log level is one of the options you can set in the constructor
const app = new App({
  token,
  signingSecret,
  logLevel: LogLevel.DEBUG,
});
```

## Writing logs

The logger included with the constructed `App` can be used to log writings throughout your application code:

```javascript
(async () => {
  app.logger.debug('Starting the app now!');
  await app.start();
  app.logger.info('⚡️ Bolt app started');
})();
```

Different app listeners can use the same `logger` that's provided as an argument to output additional details:

```javascript
app.event('team_join', async ({ client, event, logger }) => {
  logger.info('Someone new just joined the team.');
  try {
    const result = await client.chat.postMessage({
      channel: 'C0123456789',
      text: `Welcome to the team, <@${event.user.id}>!`,
    });
    logger.debug(result);
  } catch (error) {
    logger.error(error);
  }
});
```

## Redirecting outputs

If you want to send logs to somewhere besides the console or want more control over the logger, you can implement a custom logger. A custom logger must implement specific methods (known as the `Logger` interface):

| Method       | Parameters        | Return type                                             |
| ------------ | ----------------- | ------------------------------------------------------- |
| `setLevel()` | `level: LogLevel` | `void`                                                  |
| `getLevel()` | None              | `string` with value `error`, `warn`, `info`, or `debug` |
| `setName()`  | `name: string`    | `void`                                                  |
| `debug()`    | `...msgs: any[]`  | `void`                                                  |
| `info()`     | `...msgs: any[]`  | `void`                                                  |
| `warn()`     | `...msgs: any[]`  | `void`                                                  |
| `error()`    | `...msgs: any[]`  | `void`                                                  |

Bolt calls these methods for messages of every level and doesn't filter them, so a custom logger must skip messages that are less severe than its current level. If your logger wraps a logging library that does this already, have `setLevel()` pass the level on to that library.

Set that level with the `logLevel` option instead of inside the logger. If `getLevel()` doesn't match `logLevel` when the app is created, Bolt calls `setLevel()` with `logLevel`. When `logLevel` isn't set, it defaults to `INFO`, or to `DEBUG` in developer mode.

A very simple custom logger might ignore the name, and write messages at or above the current level to a file.

```javascript
import { App, LogLevel } from '@slack/bolt';
import { createWriteStream } from 'node:fs';
const logWritable = createWriteStream('/var/my_log_file'); // Not shown: close this stream

// Ordered from least to most severe
const levels = [LogLevel.DEBUG, LogLevel.INFO, LogLevel.WARN, LogLevel.ERROR];
let currentLevel = LogLevel.INFO;

const writeLog = (level, msgs) => {
  if (levels.indexOf(level) >= levels.indexOf(currentLevel)) {
    logWritable.write(`${level}: ${JSON.stringify(msgs)}`);
  }
};

const app = new App({
  token,
  signingSecret,
  logLevel: LogLevel.INFO,
  // Creating a logger as a literal object. It's more likely that you'd create a class.
  logger: {
    debug: (...msgs) => {
      writeLog(LogLevel.DEBUG, msgs);
    },
    info: (...msgs) => {
      writeLog(LogLevel.INFO, msgs);
    },
    warn: (...msgs) => {
      writeLog(LogLevel.WARN, msgs);
    },
    error: (...msgs) => {
      writeLog(LogLevel.ERROR, msgs);
    },
    setLevel: (level) => {
      currentLevel = level;
    },
    getLevel: () => currentLevel,
    setName: (name) => {},
  },
});
```
