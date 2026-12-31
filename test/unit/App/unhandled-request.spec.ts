import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import type App from '../../../src/App';
import { Assistant } from '../../../src/Assistant';
import type { AnyMiddlewareArgs, Middleware } from '../../../src/types';
import {
  createDummyAppMentionEventMiddlewareArgs,
  createDummyAssistantThreadStartedEventMiddlewareArgs,
  createDummyBlockActionEventMiddlewareArgs,
  createDummyCommandMiddlewareArgs,
  createDummyCustomFunctionMiddlewareArgs,
  createDummyMessageEventMiddlewareArgs,
  createFakeLogger,
  FakeReceiver,
  importApp,
  type MockFn,
  noopMiddleware,
} from '../helpers';

const noop = async () => {};

describe('App unhandled requests', () => {
  let fakeReceiver: FakeReceiver;
  let fakeAck: MockFn;
  let fakeErrorHandler: MockFn;
  let fakeLogger: ReturnType<typeof createFakeLogger>;
  let app: App;

  beforeEach(() => {
    fakeReceiver = new FakeReceiver();
    fakeAck = mock.fn(() => Promise.resolve());
    fakeErrorHandler = mock.fn(() => Promise.resolve());
    fakeLogger = createFakeLogger();
    const MockApp = importApp();
    app = new MockApp({
      logger: fakeLogger,
      receiver: fakeReceiver,
      authorize: async () => ({ botToken: '', botId: 'B1', botUserId: 'U_BOT' }),
    });
    app.error(fakeErrorHandler);
  });

  async function send({ body }: Pick<AnyMiddlewareArgs, 'body'>): Promise<void> {
    await fakeReceiver.sendEvent({ body, ack: fakeAck });
  }

  function assertSuggested(code: string): void {
    assert.equal(fakeLogger.warn.mock.callCount(), 1);
    assert.ok(String(fakeLogger.warn.mock.calls[0].arguments[0]).includes(code));
    assert.equal(fakeErrorHandler.mock.callCount(), 0);
  }

  function assertNotSuggested(): void {
    assert.equal(fakeLogger.warn.mock.callCount(), 0);
  }

  describe('should suggest a listener', () => {
    it('when no listener is registered, without acknowledging the request', async () => {
      await send(createDummyCommandMiddlewareArgs({ command: '/deploy' }));
      assertSuggested('app.command("/deploy",');
      assert.equal(fakeAck.mock.callCount(), 0);
    });

    it('once when many listeners do not match', async () => {
      app.action('reject', noop);
      app.action('defer', noop);
      app.command('/approve', noop);
      await send(createDummyBlockActionEventMiddlewareArgs({ action_id: 'approve' }));
      assertSuggested('app.action("approve",');
    });

    it('when a function has another callback_id', async () => {
      app.function('other', noop);
      await send(createDummyCustomFunctionMiddlewareArgs({ callbackId: 'reverse_string' }));
      assertSuggested('app.function("reverse_string",');
    });

    it('when listener middleware filters out an event', async () => {
      app.event('app_mention', noop, noop);
      await send(createDummyAppMentionEventMiddlewareArgs());
      assertSuggested('app.event("app_mention",');
    });

    it('when a message does not match any pattern', async () => {
      app.message('something else', noop);
      await send(createDummyMessageEventMiddlewareArgs());
      assertSuggested('app.event("message",');
    });
  });

  describe('should not suggest a listener', () => {
    it('when a listener runs', async () => {
      app.command('/deploy', noop);
      app.command('/other', noop);
      await send(createDummyCommandMiddlewareArgs({ command: '/deploy' }));
      assertNotSuggested();
    });

    it('when global middleware does not call next()', async () => {
      app.use(noop);
      await send(createDummyAppMentionEventMiddlewareArgs());
      assertNotSuggested();
    });

    it('when global middleware acknowledges the request and calls next()', async () => {
      app.use(async (args) => {
        if ('ack' in args && args.ack) await args.ack();
        await args.next();
      });
      await send(createDummyCommandMiddlewareArgs());
      assertNotSuggested();
      assert.equal(fakeAck.mock.callCount(), 1);
    });

    it('when listener middleware acknowledges the request without calling next()', async () => {
      app.command('/deploy', async ({ ack }) => ack('Not allowed'), noop);
      await send(createDummyCommandMiddlewareArgs({ command: '/deploy' }));
      assertNotSuggested();
      assert.deepEqual(fakeAck.mock.calls[0].arguments, ['Not allowed']);
    });

    it('when an event from the app itself is ignored', async () => {
      const { event } = createDummyAppMentionEventMiddlewareArgs();
      await send(createDummyAppMentionEventMiddlewareArgs({ event: { ...event, user: 'U_BOT' } }));
      assertNotSuggested();
    });

    it('when an assistant handles the event', async () => {
      const threadStarted = mock.fn(noop);
      app.assistant(new Assistant({ threadStarted, userMessage: noop }));
      await send(createDummyAssistantThreadStartedEventMiddlewareArgs());
      assertNotSuggested();
      assert.equal(threadStarted.mock.callCount(), 1);
    });

    for (const [name, message] of [
      ['a reply', { thread_ts: '1.0' }],
      ['the first message', { subtype: 'assistant_app_thread' }],
    ] as const) {
      it(`when ${name} in an assistant thread is edited`, async () => {
        app.assistant(new Assistant({ threadStarted: noop, userMessage: noop }));
        const { body } = createDummyMessageEventMiddlewareArgs();
        const event = {
          type: 'message',
          subtype: 'message_changed',
          channel: 'D1',
          channel_type: 'im',
          ts: '1.2',
          message: { type: 'message', bot_id: 'B1', user: 'U_BOT', ts: '1.1', text: 'edited', ...message },
        };
        await fakeReceiver.sendEvent({ body: { ...body, event } as typeof body, ack: fakeAck });
        assertNotSuggested();
      });
    }

    for (const [name, register] of [
      ['global', (middleware) => app.use(middleware)],
      ['listener', (middleware) => app.event('app_mention', middleware, noopMiddleware)],
    ] as [string, (middleware: Middleware<AnyMiddlewareArgs>) => void][]) {
      it(`when ${name} middleware throws`, async () => {
        register(async () => {
          throw new Error('failed');
        });
        await send(createDummyAppMentionEventMiddlewareArgs());
        assertNotSuggested();
        assert.equal(fakeErrorHandler.mock.callCount(), 1);
      });
    }
  });
});
