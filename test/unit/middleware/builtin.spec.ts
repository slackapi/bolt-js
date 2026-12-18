import assert from 'node:assert/strict';
import path from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import { expectType } from 'tsd';
import { type CodedError, ErrorCode } from '../../../src/errors';
import { isSlackEventMiddlewareArgsOptions } from '../../../src/middleware/builtin';
import type { Context, SlackEventMiddlewareArgs, SlackEventMiddlewareArgsOptions } from '../../../src/types';
import {
  createDummyAppHomeOpenedEventMiddlewareArgs,
  createDummyAppMentionEventMiddlewareArgs,
  createDummyBlockActionEventMiddlewareArgs,
  createDummyCommandMiddlewareArgs,
  createDummyMemberChannelEventMiddlewareArgs,
  createDummyMessageEventMiddlewareArgs,
  createDummyReactionAddedEventMiddlewareArgs,
  createDummyViewSubmissionMiddlewareArgs,
  type Override,
  proxyquire,
  wrapMiddleware,
} from '../helpers';

interface DummyContext extends Context {
  matches?: RegExpExecArray;
}

// Dummy values
const dummyContext: DummyContext = { isEnterpriseInstall: false };
const ts = '1234.56';
const channel = 'C1234';

function importBuiltin(overrides: Override = {}): typeof import('../../../src/middleware/builtin') {
  const absolutePath = path.resolve(__dirname, '../../../src/middleware/builtin');
  return proxyquire(absolutePath, overrides);
}

describe('Built-in global middleware', () => {
  let builtins: Awaited<ReturnType<typeof importBuiltin>>;
  beforeEach(async () => {
    builtins = importBuiltin();
  });
  describe('matchMessage()', () => {
    function matchesPatternTestCase(
      pattern: string | RegExp | (string | RegExp)[],
      event: SlackEventMiddlewareArgs<'message' | 'app_mention'>,
    ): () => Promise<void> {
      return async () => {
        const { matchMessage } = builtins;
        const middleware = matchMessage(pattern);
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(event, ctx);
        await middleware(args);

        assert.strictEqual(args.next.mock.callCount(), 1);
        // The following assertion(s) check behavior that is only targeted at RegExp patterns
        if (typeof pattern !== 'string' && !Array.isArray(pattern)) {
          if (ctx.matches !== undefined) {
            assert.strictEqual(ctx.matches.length, 1);
          } else {
            assert.fail();
          }
        }
      };
    }

    function notMatchesPatternTestCase(
      pattern: string | RegExp | (string | RegExp)[],
      event: SlackEventMiddlewareArgs<'message' | 'app_mention'>,
    ): () => Promise<void> {
      return async () => {
        const { matchMessage } = builtins;
        const middleware = matchMessage(pattern);
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(event, ctx);
        await middleware(args);

        assert.strictEqual(args.next.mock.callCount(), 0);
        assert.ok(!('matches' in ctx));
      };
    }

    describe('using a string pattern', () => {
      const pattern = 'foo';
      const matchingText = 'foobar';
      const nonMatchingText = 'bar';
      it(
        'should match message events with a pattern that matches',
        matchesPatternTestCase(pattern, createDummyMessageEventMiddlewareArgs({ text: matchingText })),
      );
      it(
        'should match app_mention events with a pattern that matches',
        matchesPatternTestCase(pattern, createDummyAppMentionEventMiddlewareArgs({ text: matchingText })),
      );
      it(
        'should filter out message events with a pattern that does not match',
        notMatchesPatternTestCase(pattern, createDummyMessageEventMiddlewareArgs({ text: nonMatchingText })),
      );
      it(
        'should filter out app_mention events with a pattern that does not match',
        notMatchesPatternTestCase(pattern, createDummyAppMentionEventMiddlewareArgs({ text: nonMatchingText })),
      );
      it(
        'should filter out message events which do not have text (block kit)',
        notMatchesPatternTestCase(
          pattern,
          createDummyMessageEventMiddlewareArgs({
            text: '',
            blocks: [
              {
                type: 'divider',
              },
            ],
          }),
        ),
      );
    });

    describe('using a RegExp pattern', () => {
      const pattern = /foo/;
      const matchingText = 'foobar';
      const nonMatchingText = 'bar';
      it(
        'should match message events with a pattern that matches',
        matchesPatternTestCase(pattern, createDummyMessageEventMiddlewareArgs({ text: matchingText })),
      );
      it(
        'should match app_mention events with a pattern that matches',
        matchesPatternTestCase(pattern, createDummyAppMentionEventMiddlewareArgs({ text: matchingText })),
      );
      it(
        'should filter out message events with a pattern that does not match',
        notMatchesPatternTestCase(pattern, createDummyMessageEventMiddlewareArgs({ text: nonMatchingText })),
      );
      it(
        'should filter out app_mention events with a pattern that does not match',
        notMatchesPatternTestCase(pattern, createDummyAppMentionEventMiddlewareArgs({ text: nonMatchingText })),
      );
      it(
        'should filter out message events which do not have text (block kit)',

        notMatchesPatternTestCase(
          pattern,
          createDummyMessageEventMiddlewareArgs({
            text: '',
            blocks: [
              {
                type: 'divider',
              },
            ],
          }),
        ),
      );
    });

    describe('using an array pattern', () => {
      const pattern = ['foo', /bar/];
      const matchingText = 'foobaz';
      const nonMatchingText = 'apple';
      it(
        'should match message events with a pattern that matches',
        matchesPatternTestCase(pattern, createDummyMessageEventMiddlewareArgs({ text: matchingText })),
      );
      it(
        'should match app_mention events with a pattern that matches',
        matchesPatternTestCase(pattern, createDummyAppMentionEventMiddlewareArgs({ text: matchingText })),
      );
      it(
        'should filter out message events with a pattern that does not match',
        notMatchesPatternTestCase(pattern, createDummyMessageEventMiddlewareArgs({ text: nonMatchingText })),
      );
      it(
        'should filter out app_mention events with a pattern that does not match',
        notMatchesPatternTestCase(pattern, createDummyAppMentionEventMiddlewareArgs({ text: nonMatchingText })),
      );
      it(
        'should filter out message events which do not have text (block kit)',
        notMatchesPatternTestCase(
          pattern,
          createDummyMessageEventMiddlewareArgs({
            text: '',
            blocks: [
              {
                type: 'divider',
              },
            ],
          }),
        ),
      );
      it('should expose capture groups via context.matches when a RegExp in the array matches', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: 'hello bar' }), ctx);
        await builtins.matchMessage(['foo', /nope/, /hello (\w+)/])(args);

        assert.strictEqual(args.next.mock.callCount(), 1);
        assert.deepStrictEqual(Array.from(ctx.matches ?? []), ['hello bar', 'bar']);
      });
      it('should stop at the first matching pattern', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: 'foobar' }), ctx);
        await builtins.matchMessage(['foo', /bar/])(args);

        assert.strictEqual(args.next.mock.callCount(), 1);
        assert.ok(!('matches' in ctx));
      });
    });

    it('should match the same message every time when the pattern carries the y flag', async () => {
      const middleware = builtins.matchMessage(/foo/y);

      const args1 = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: 'foobar' }), { ...dummyContext });
      await middleware(args1);
      assert.strictEqual(args1.next.mock.callCount(), 1);

      const args2 = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: 'foobar' }), { ...dummyContext });
      await middleware(args2);
      assert.strictEqual(args2.next.mock.callCount(), 1);
    });

    describe('directMention()', () => {
      it('should bail when the context does not provide a bot user ID', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs(), ctx);

        let error: Error | undefined;
        try {
          await builtins.directMention(args);
        } catch (err) {
          error = err as Error;
        }

        assert.ok(error instanceof Error);
        assert.strictEqual((error as CodedError).code, ErrorCode.ContextMissingPropertyError);
        assert.strictEqual((error as CodedError).missingProperty, 'botUserId');
      });

      it('should match message events that mention the bot user ID at the beginning of message text', async () => {
        const fakeBotUserId = 'B123456';
        const messageText = `<@${fakeBotUserId}> hi`;
        const ctx = { ...dummyContext, botUserId: fakeBotUserId };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: messageText }), ctx);

        await builtins.directMention(args);

        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should not match message events that do not mention the bot user ID', async () => {
        const fakeBotUserId = 'B123456';
        const messageText = 'hi';
        const ctx = { ...dummyContext, botUserId: fakeBotUserId };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: messageText }), ctx);

        await builtins.directMention(args);

        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should not match message events that mention the bot user ID NOT at the beginning of message text', async () => {
        const fakeBotUserId = 'B123456';
        const messageText = `hi <@${fakeBotUserId}> `;
        const ctx = { ...dummyContext, botUserId: fakeBotUserId };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: messageText }), ctx);

        await builtins.directMention(args);

        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should not match message events which do not have text (block kit)', async () => {
        const fakeBotUserId = 'B123456';
        const ctx = { ...dummyContext, botUserId: fakeBotUserId };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ blocks: [{ type: 'divider' }] }), ctx);

        await builtins.directMention(args);

        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should not match message events that contain a link to a conversation at the beginning', async () => {
        const fakeBotUserId = 'B123456';
        const messageText = '<#C1234> hi';
        const ctx = { ...dummyContext, botUserId: fakeBotUserId };
        const args = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ text: messageText }), ctx);

        await builtins.directMention(args);

        assert.strictEqual(args.next.mock.callCount(), 0);
      });
    });

    describe('ignoreSelf()', () => {
      const fakeBotUserId = 'BUSER1';
      it('should continue middleware processing for non-event payloads', async () => {
        const ctx = { ...dummyContext, botUserId: fakeBotUserId, botId: fakeBotUserId };
        const args = wrapMiddleware(createDummyCommandMiddlewareArgs(), ctx);
        await builtins.ignoreSelf(args);
        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should ignore message events identified as a bot message from the same bot ID as this app', async () => {
        const ctx = { ...dummyContext, botUserId: fakeBotUserId, botId: fakeBotUserId };
        const args = wrapMiddleware(
          createDummyMessageEventMiddlewareArgs({
            message: {
              bot_id: fakeBotUserId,
              channel,
              channel_type: 'channel',
              event_ts: ts,
              text: 'hi',
              type: 'message',
              ts,
              subtype: 'bot_message',
            },
          }),
          ctx,
        );
        await builtins.ignoreSelf(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should ignore events with only a botUserId', async () => {
        const ctx = { ...dummyContext, botUserId: fakeBotUserId };
        const args = wrapMiddleware(createDummyReactionAddedEventMiddlewareArgs({ user: fakeBotUserId }), ctx);
        await builtins.ignoreSelf(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should ignore events that match own app', async () => {
        const ctx = { ...dummyContext, botUserId: fakeBotUserId, botId: fakeBotUserId };
        const args = wrapMiddleware(createDummyReactionAddedEventMiddlewareArgs({ user: fakeBotUserId }), ctx);
        await builtins.ignoreSelf(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should not filter `member_joined_channel` and `member_left_channel` events originating from own app', async () => {
        const eventsWhichShouldNotBeFilteredOut = ['member_joined_channel', 'member_left_channel'] as const;
        const ctx = { ...dummyContext, botUserId: fakeBotUserId, botId: fakeBotUserId };

        const listOfFakeArgs = eventsWhichShouldNotBeFilteredOut.map((type) =>
          wrapMiddleware(createDummyMemberChannelEventMiddlewareArgs({ type, user: fakeBotUserId }), ctx),
        );

        await Promise.all(listOfFakeArgs.map(builtins.ignoreSelf));
        for (const args of listOfFakeArgs) {
          assert.strictEqual(args.next.mock.callCount(), 1);
        }
      });
    });

    describe('onlyCommands', () => {
      it('should continue middleware processing for a command payload', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyCommandMiddlewareArgs(), ctx);
        await builtins.onlyCommands(args);
        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should ignore non-command payloads', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyReactionAddedEventMiddlewareArgs(), ctx);
        await builtins.onlyCommands(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });
    });

    describe('matchCommandName', () => {
      it('should continue middleware processing for requests that match exactly', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), ctx);
        await builtins.matchCommandName('/hi')(args);
        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should continue middleware processing for requests that match a pattern', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), ctx);
        await builtins.matchCommandName(/h/)(args);
        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should skip other requests', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), ctx);
        await builtins.matchCommandName('/will-not-match')(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should match the same command every time when the pattern carries the g flag', async () => {
        const middleware = builtins.matchCommandName(/hi/g);

        const args1 = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), { ...dummyContext });
        await middleware(args1);
        assert.strictEqual(args1.next.mock.callCount(), 1);

        const args2 = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), { ...dummyContext });
        await middleware(args2);
        assert.strictEqual(args2.next.mock.callCount(), 1);
      });

      it('should match the same command every time when the pattern carries the y flag', async () => {
        const middleware = builtins.matchCommandName(/\/hi/y);

        const args1 = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), { ...dummyContext });
        await middleware(args1);
        assert.strictEqual(args1.next.mock.callCount(), 1);

        const args2 = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), { ...dummyContext });
        await middleware(args2);
        assert.strictEqual(args2.next.mock.callCount(), 1);
      });
    });

    describe('matchConstraints', () => {
      it('should match the same block_id every time when the pattern carries the y flag', async () => {
        const middleware = builtins.matchConstraints({ block_id: /block_id/y });

        const args1 = wrapMiddleware(createDummyBlockActionEventMiddlewareArgs(), { ...dummyContext });
        await middleware(args1);
        assert.strictEqual(args1.next.mock.callCount(), 1);

        const args2 = wrapMiddleware(createDummyBlockActionEventMiddlewareArgs(), { ...dummyContext });
        await middleware(args2);
        assert.strictEqual(args2.next.mock.callCount(), 1);
      });

      it('should match the same action_id every time when the pattern carries the y flag', async () => {
        const middleware = builtins.matchConstraints({ action_id: /action_id/y });

        const args1 = wrapMiddleware(createDummyBlockActionEventMiddlewareArgs(), { ...dummyContext });
        await middleware(args1);
        assert.strictEqual(args1.next.mock.callCount(), 1);

        const args2 = wrapMiddleware(createDummyBlockActionEventMiddlewareArgs(), { ...dummyContext });
        await middleware(args2);
        assert.strictEqual(args2.next.mock.callCount(), 1);
      });

      it('should match the same callback_id every time when the pattern carries the y flag', async () => {
        const middleware = builtins.matchConstraints({ callback_id: /Cb1234/y });

        const args1 = wrapMiddleware(createDummyViewSubmissionMiddlewareArgs(), { ...dummyContext });
        await middleware(args1);
        assert.strictEqual(args1.next.mock.callCount(), 1);

        const args2 = wrapMiddleware(createDummyViewSubmissionMiddlewareArgs(), { ...dummyContext });
        await middleware(args2);
        assert.strictEqual(args2.next.mock.callCount(), 1);
      });
    });

    describe('onlyEvents', () => {
      it('should continue middleware processing for valid requests', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs(), ctx);
        await builtins.onlyEvents(args);
        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should skip other requests', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyCommandMiddlewareArgs({ command: '/hi' }), ctx);
        await builtins.onlyEvents(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });
    });

    describe('matchEventType', () => {
      it('should continue middleware processing for when event type matches', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs(), ctx);
        await builtins.matchEventType('app_mention')(args);
        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should continue middleware processing for if RegExp match occurs on event type', async () => {
        const ctx = { ...dummyContext };
        const appMentionArgs = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs(), ctx);
        const appHomeArgs = wrapMiddleware(createDummyAppHomeOpenedEventMiddlewareArgs(), ctx);
        const middleware = builtins.matchEventType(/app_mention|app_home_opened/);
        await middleware(appMentionArgs);
        assert.strictEqual(appMentionArgs.next.mock.callCount(), 1);
        await middleware(appHomeArgs);
        assert.strictEqual(appHomeArgs.next.mock.callCount(), 1);
      });

      it('should skip non-matching event types', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs(), ctx);
        await builtins.matchEventType('app_home_opened')(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should skip non-matching event types via RegExp', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs(), ctx);
        await builtins.matchEventType(/foo/)(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });

      it('should match the same event type every time when the pattern carries the y flag', async () => {
        const middleware = builtins.matchEventType(/app_mention/y);

        const args1 = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs(), { ...dummyContext });
        await middleware(args1);
        assert.strictEqual(args1.next.mock.callCount(), 1);

        const args2 = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs(), { ...dummyContext });
        await middleware(args2);
        assert.strictEqual(args2.next.mock.callCount(), 1);
      });
    });

    describe('subtype', () => {
      it('should continue middleware processing for match message subtypes', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(
          createDummyMessageEventMiddlewareArgs({
            message: {
              bot_id: 'B1234',
              channel,
              channel_type: 'channel',
              event_ts: ts,
              text: 'hi',
              type: 'message',
              ts,
              subtype: 'bot_message',
            },
          }),
          ctx,
        );
        await builtins.subtype('bot_message')(args);
        assert.strictEqual(args.next.mock.callCount(), 1);
      });

      it('should skip non-matching message subtypes', async () => {
        const ctx = { ...dummyContext };
        const args = wrapMiddleware(
          createDummyMessageEventMiddlewareArgs({
            message: {
              bot_id: 'B1234',
              channel,
              channel_type: 'channel',
              event_ts: ts,
              text: 'hi',
              type: 'message',
              ts,
              subtype: 'bot_message',
            },
          }),
          ctx,
        );
        await builtins.subtype('me_message')(args);
        assert.strictEqual(args.next.mock.callCount(), 0);
      });
    });
  });

  describe(isSlackEventMiddlewareArgsOptions.name, () => {
    it('should return true if object is SlackEventMiddlewareArgsOptions', async () => {
      const actual = isSlackEventMiddlewareArgsOptions({ autoAcknowledge: true });
      assert.ok(actual);
    });

    it('should narrow proper type if object is SlackEventMiddlewareArgsOptions', async () => {
      const option = { autoAcknowledge: true };
      if (isSlackEventMiddlewareArgsOptions({ autoAcknowledge: true })) {
        expectType<SlackEventMiddlewareArgsOptions>(option);
      } else {
        assert.fail(`${option} should be of type SlackEventMiddlewareArgsOption`);
      }
    });

    it('should return false if object is Middleware', async () => {
      const actual = isSlackEventMiddlewareArgsOptions(async () => {});
      assert.strictEqual(actual, false);
    });
  });
});
