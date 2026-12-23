import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { LogLevel } from '@slack/logger';
import { type CodedError, ErrorCode } from '../../../src/errors';
import SocketModeReceiver from '../../../src/receivers/SocketModeReceiver';
import {
  createFakeConversationStore,
  createFakeLogger,
  FakeReceiver,
  importApp,
  type MockFn,
  mergeOverrides,
  noop,
  noopMiddleware,
  withConversationContext,
  withMemoryStore,
  withNoopAppMetadata,
  withNoopWebClient,
  withSuccessfulBotUserFetchingWebClient,
} from '../helpers';

const fakeAppToken = 'xapp-1234';
const fakeBotId = 'B_FAKE_BOT_ID';
const fakeBotUserId = 'U_FAKE_BOT_USER_ID';

describe('App basic features', () => {
  const overrides = mergeOverrides(
    withNoopAppMetadata(),
    withSuccessfulBotUserFetchingWebClient(fakeBotId, fakeBotUserId),
  );

  describe('constructor', () => {
    describe('with a custom port value in HTTP Mode', () => {
      it('should accept a port value at the top-level', async () => {
        const MockApp = importApp(overrides);
        const app = new MockApp({ token: '', signingSecret: 'test-signing-secret', port: 9999 });
        // biome-ignore lint/complexity/useLiteralKeys: reaching into private fields
        assert.strictEqual(Reflect.get(app['receiver'], 'port'), 9999);
      });
      it('should accept a port value under installerOptions', async () => {
        const MockApp = importApp(overrides);
        const app = new MockApp({
          token: '',
          signingSecret: 'test-signing-secret',
          port: 7777,
          installerOptions: { port: 9999 },
        });
        // biome-ignore lint/complexity/useLiteralKeys: reaching into private fields
        assert.strictEqual(Reflect.get(app['receiver'], 'port'), 9999);
      });
    });

    describe('with a custom port value in Socket Mode', () => {
      const installationStore = {
        storeInstallation: async () => {},
        fetchInstallation: async () => {
          throw new Error('Failed fetching installation');
        },
        deleteInstallation: async () => {},
      };
      it('should accept a port value at the top-level', async () => {
        const MockApp = importApp(overrides);
        const app = new MockApp({
          socketMode: true,
          appToken: fakeAppToken,
          port: 9999,
          clientId: '',
          clientSecret: '',
          stateSecret: '',
          installerOptions: {},
          installationStore,
        });
        // biome-ignore lint/complexity/useLiteralKeys: reaching into private fields
        assert.strictEqual(Reflect.get(app['receiver'], 'httpServerPort'), 9999);
      });
      it('should accept a port value under installerOptions', async () => {
        const MockApp = importApp(overrides);
        const app = new MockApp({
          socketMode: true,
          appToken: fakeAppToken,
          port: 7777,
          clientId: '',
          clientSecret: '',
          stateSecret: '',
          installerOptions: {
            port: 9999,
          },
          installationStore,
        });
        // biome-ignore lint/complexity/useLiteralKeys: reaching into private fields
        assert.strictEqual(Reflect.get(app['receiver'], 'httpServerPort'), 9999);
      });
    });

    // TODO: test when the single team authorization results fail. that should still succeed but warn. it also means
    // that the `ignoreSelf` middleware will fail (or maybe just warn) a bunch.
    describe('with successful single team authorization results', () => {
      it('should succeed with a token for single team authorization', async () => {
        const MockApp = importApp(overrides);
        const app = new MockApp({ token: '', signingSecret: 'test-signing-secret' });
        // TODO: verify that the fake bot ID and fake bot user ID are retrieved
        assert.ok(app instanceof MockApp);
      });
      it('should pass the given token to app.client', async () => {
        const MockApp = importApp(overrides);
        const app = new MockApp({ token: 'xoxb-foo-bar', signingSecret: 'test-signing-secret' });
        assert.ok(app.client !== undefined);
        assert.equal(app.client.token, 'xoxb-foo-bar');
      });
    });
    it('should succeed with an authorize callback', async () => {
      const authorizeCallback: MockFn = mock.fn();
      const MockApp = importApp();
      new MockApp({ authorize: authorizeCallback, signingSecret: 'test-signing-secret' });
      assert(authorizeCallback.mock.callCount() === 0, 'Should not call the authorize callback on instantiation');
    });
    it('should fail without a token for single team authorization, authorize callback, nor oauth installer', async () => {
      const MockApp = importApp();
      try {
        new MockApp({ signingSecret: 'test-signing-secret' });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
      }
    });
    it('should fail when both a token and authorize callback are specified', async () => {
      const authorizeCallback: MockFn = mock.fn();
      const MockApp = importApp();
      try {
        new MockApp({ token: '', authorize: authorizeCallback, signingSecret: 'test-signing-secret' });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
        assert.strictEqual(authorizeCallback.mock.callCount(), 0);
      }
    });
    it('should fail when both a token is specified and OAuthInstaller is initialized', async () => {
      const authorizeCallback: MockFn = mock.fn();
      const MockApp = importApp();
      try {
        new MockApp({
          token: '',
          clientId: '',
          clientSecret: '',
          stateSecret: '',
          signingSecret: 'test-signing-secret',
        });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
        assert.strictEqual(authorizeCallback.mock.callCount(), 0);
      }
    });
    it('should fail when both a authorize callback is specified and OAuthInstaller is initialized', async () => {
      const authorizeCallback: MockFn = mock.fn();
      const MockApp = importApp();
      try {
        new MockApp({
          authorize: authorizeCallback,
          clientId: '',
          clientSecret: '',
          stateSecret: '',
          signingSecret: 'test-signing-secret',
        });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
        assert.strictEqual(authorizeCallback.mock.callCount(), 0);
      }
    });
    describe('with a custom receiver', () => {
      it('should succeed with no signing secret', async () => {
        const MockApp = importApp();
        new MockApp({
          receiver: new FakeReceiver(),
          authorize: noop,
        });
      });
    });
    it('should fail when no signing secret for the default receiver is specified', async () => {
      const MockApp = importApp();
      try {
        new MockApp({ authorize: noop });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
      }
    });
    it('should fail when signingSecret is empty string for the default receiver', async () => {
      const MockApp = importApp();
      try {
        new MockApp({ authorize: noop, signingSecret: '' });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
      }
    });
    it('should fail when signingSecret is null for the default receiver', async () => {
      const MockApp = importApp();
      try {
        new MockApp({ authorize: noop, signingSecret: null as unknown as string });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
      }
    });
    it('should fail when both socketMode and a custom receiver are specified', async () => {
      const fakeReceiver = new FakeReceiver();
      const MockApp = importApp();
      try {
        new MockApp({ token: '', signingSecret: 'test-signing-secret', socketMode: true, receiver: fakeReceiver });
        assert.fail();
      } catch (error) {
        assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
      }
    });
    it('should succeed when both socketMode and SocketModeReceiver are specified', async () => {
      const MockApp = importApp(overrides);
      const socketModeReceiver = new SocketModeReceiver({ appToken: fakeAppToken });
      new MockApp({ token: '', signingSecret: 'test-signing-secret', socketMode: true, receiver: socketModeReceiver });
    });
    it('should initialize MemoryStore conversation store by default', async () => {
      const fakeMemoryStore = mock.fn();
      const fakeConversationContext = mock.fn(() => noopMiddleware);
      const overrides = mergeOverrides(
        withNoopAppMetadata(),
        withNoopWebClient(),
        withMemoryStore(fakeMemoryStore),
        withConversationContext(fakeConversationContext),
      );
      const MockApp = importApp(overrides);

      new MockApp({ authorize: noop, signingSecret: 'test-signing-secret' });
      assert.ok(fakeMemoryStore.mock.calls[0].target !== undefined);
      assert.ok(fakeConversationContext.mock.callCount() > 0);
    });
    describe('conversation store', () => {
      const fakeConversationContext = mock.fn(() => noopMiddleware);
      const overrides = mergeOverrides(
        withNoopAppMetadata(),
        withNoopWebClient(),
        withConversationContext(fakeConversationContext),
      );
      it('should initialize without a conversation store when option is false', async () => {
        const MockApp = importApp(overrides);
        new MockApp({ convoStore: false, authorize: noop, signingSecret: 'test-signing-secret' });
        assert.strictEqual(fakeConversationContext.mock.callCount(), 0);
      });
      it('should initialize the conversation store', async () => {
        const dummyConvoStore = createFakeConversationStore();
        const MockApp = importApp(overrides);
        const app = new MockApp({ convoStore: dummyConvoStore, authorize: noop, signingSecret: 'test-signing-secret' });
        assert.ok(app instanceof MockApp);
        assert.deepStrictEqual(fakeConversationContext.mock.calls[0].arguments, [dummyConvoStore]);
      });
    });
    describe('with custom redirectUri supplied', () => {
      it('should fail when missing installerOptions', async () => {
        const MockApp = importApp();
        try {
          new MockApp({ token: '', signingSecret: 'test-signing-secret', redirectUri: 'http://example.com/redirect' }); // eslint-disable-line no-new
          assert.fail();
        } catch (error) {
          assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
        }
      });
      it('should fail when missing installerOptions.redirectUriPath', async () => {
        const MockApp = importApp();
        try {
          new MockApp({
            token: '',
            signingSecret: 'test-signing-secret',
            redirectUri: 'http://example.com/redirect',
            installerOptions: {},
          });
          assert.fail();
        } catch (error) {
          assert.strictEqual((error as CodedError).code, ErrorCode.AppInitializationError);
        }
      });
    });
    it('with WebClientOptions', async () => {
      const fakeConstructor: MockFn = mock.fn();
      const overrides = mergeOverrides(withNoopAppMetadata(), {
        '@slack/web-api': {
          WebClient: class {
            // biome-ignore lint/suspicious/noExplicitAny: test overrides can be anything
            public constructor(...args: any[]) {
              fakeConstructor(...args);
            }
          },
        },
      });

      const MockApp = importApp(overrides);
      const clientOptions = { slackApiUrl: 'proxy.slack.com' };
      new MockApp({ clientOptions, authorize: noop, signingSecret: 'test-signing-secret', logLevel: LogLevel.ERROR });
      assert.ok(fakeConstructor.mock.callCount() > 0);
      const lastCall = fakeConstructor.mock.calls.at(-1);
      assert.ok(lastCall);
      const [token, options] = lastCall.arguments;
      assert.strictEqual(token, undefined, 'token should be undefined');
      assert.strictEqual(clientOptions.slackApiUrl, options.slackApiUrl);
      assert.strictEqual(LogLevel.ERROR, options.logLevel, 'override logLevel');
    });
    describe('with SLACK_API_URL environment variable', () => {
      let originalSlackApiUrl: string | undefined;
      beforeEach(() => {
        originalSlackApiUrl = process.env.SLACK_API_URL;
      });
      afterEach(() => {
        if (originalSlackApiUrl === undefined) {
          delete process.env.SLACK_API_URL;
        } else {
          process.env.SLACK_API_URL = originalSlackApiUrl;
        }
      });

      function createWebClientCapture() {
        const fakeConstructor: MockFn = mock.fn();
        const overrides = mergeOverrides(withNoopAppMetadata(), {
          '@slack/web-api': {
            WebClient: class {
              // biome-ignore lint/suspicious/noExplicitAny: test overrides can be anything
              public constructor(...args: any[]) {
                fakeConstructor(...args);
              }
            },
          },
        });
        return { fakeConstructor, MockApp: importApp(overrides) };
      }

      it('should use SLACK_API_URL when clientOptions is omitted', async () => {
        process.env.SLACK_API_URL = 'https://qa.slack.com/api/';
        const { fakeConstructor, MockApp } = createWebClientCapture();
        new MockApp({ authorize: noop, signingSecret: 'test-signing-secret', logLevel: LogLevel.ERROR });
        const lastCall = fakeConstructor.mock.calls.at(-1);
        assert.ok(lastCall);
        const [, options] = lastCall.arguments;
        assert.strictEqual(options.slackApiUrl, 'https://qa.slack.com/api/');
      });

      it('should use SLACK_API_URL when clientOptions has no slackApiUrl', async () => {
        process.env.SLACK_API_URL = 'https://qa.slack.com/api/';
        const { fakeConstructor, MockApp } = createWebClientCapture();
        new MockApp({
          clientOptions: {},
          authorize: noop,
          signingSecret: 'test-signing-secret',
          logLevel: LogLevel.ERROR,
        });
        const lastCall = fakeConstructor.mock.calls.at(-1);
        assert.ok(lastCall);
        const [, options] = lastCall.arguments;
        assert.strictEqual(options.slackApiUrl, 'https://qa.slack.com/api/');
      });

      it('should prefer explicit clientOptions.slackApiUrl over SLACK_API_URL', async () => {
        process.env.SLACK_API_URL = 'https://qa.slack.com/api/';
        const { fakeConstructor, MockApp } = createWebClientCapture();
        new MockApp({
          clientOptions: { slackApiUrl: 'https://custom.slack.com/api/' },
          authorize: noop,
          signingSecret: 'test-signing-secret',
          logLevel: LogLevel.ERROR,
        });
        const lastCall = fakeConstructor.mock.calls.at(-1);
        assert.ok(lastCall);
        const [, options] = lastCall.arguments;
        assert.strictEqual(options.slackApiUrl, 'https://custom.slack.com/api/');
      });

      it('should not set slackApiUrl when SLACK_API_URL is empty', async () => {
        process.env.SLACK_API_URL = '';
        const { fakeConstructor, MockApp } = createWebClientCapture();
        new MockApp({ authorize: noop, signingSecret: 'test-signing-secret', logLevel: LogLevel.ERROR });
        const lastCall = fakeConstructor.mock.calls.at(-1);
        assert.ok(lastCall);
        const [, options] = lastCall.arguments;
        assert.strictEqual(options.slackApiUrl, undefined);
      });
    });
    describe('with auth.test failure', () => {
      const fakeConstructor: MockFn = mock.fn();
      const exception = 'This API method call should not be performed';
      const overrides = mergeOverrides(withNoopAppMetadata(), {
        '@slack/web-api': {
          WebClient: class {
            // biome-ignore lint/suspicious/noExplicitAny: test overrides can be anything
            public constructor(...args: any[]) {
              fakeConstructor(args);
            }

            public auth = {
              test: () => {
                throw new Error(exception);
              },
            };
          },
        },
      });
      it('should not perform auth.test API call if tokenVerificationEnabled is false', async () => {
        const MockApp = importApp(overrides);
        new MockApp({
          token: 'xoxb-completely-invalid-token',
          signingSecret: 'invalid-one',
          tokenVerificationEnabled: false,
        });
      });

      it('should fail in await App#init()', async () => {
        const MockApp = importApp(overrides);
        const app = new MockApp({
          token: 'xoxb-completely-invalid-token',
          signingSecret: 'invalid-one',
          deferInitialization: true,
        });
        assert.ok(app instanceof MockApp);
        try {
          await app.start();
          assert.fail('The start() method should fail before init() call');
        } catch (err) {
          assert.strictEqual(
            (err as Error).message,
            'This App instance is not yet initialized. Call `await App#init()` before starting the app.',
          );
        }
        try {
          await app.init();
          assert.fail('The init() method should fail here');
        } catch (err) {
          console.log(err);
          assert.strictEqual((err as Error).message, exception);
        }
      });
    });

    describe('with developerMode', () => {
      it('should accept developerMode: true', async () => {
        const overrides = mergeOverrides(
          withNoopAppMetadata(),
          withSuccessfulBotUserFetchingWebClient('B_FAKE_BOT_ID', 'U_FAKE_BOT_USER_ID'),
        );
        const fakeLogger = createFakeLogger();
        const MockApp = importApp(overrides);
        const app = new MockApp({ logger: fakeLogger, token: '', appToken: fakeAppToken, developerMode: true });
        assert.strictEqual(Reflect.get(app, 'logLevel'), LogLevel.DEBUG);
        assert.strictEqual(Reflect.get(app, 'socketMode'), true);
      });
    });

    describe('with logger option', () => {
      // Regression for https://github.com/slackapi/bolt-js/issues/2521.
      // When `logger` was omitted, the constructor still built a named
      // `bolt-app` ConsoleLogger on `this.logger`, but threaded the
      // *raw* (undefined) `logger` argument into `initReceiver`. The
      // default HTTPReceiver / SocketModeReceiver then constructed their
      // own anonymous ConsoleLogger, so receiver-side log lines (e.g.
      // "An unhandled HTTP request (GET) made to /ohno was ignored")
      // appeared without the `bolt-app` name prefix.
      it("should share the app's named ConsoleLogger with the default receiver when no logger is provided", async () => {
        const overrides = mergeOverrides(
          withNoopAppMetadata(),
          withSuccessfulBotUserFetchingWebClient('B_FAKE_BOT_ID', 'U_FAKE_BOT_USER_ID'),
        );
        const MockApp = importApp(overrides);
        const app = new MockApp({ token: '', signingSecret: 'signing-secret' });

        // The receiver should be holding the same Logger instance the
        // app surfaces as `.logger`; without the fix the receiver had
        // its own unnamed ConsoleLogger and receiver-side log lines
        // dropped the `bolt-app` name prefix.
        const receiverLogger = ((app as unknown as { receiver: unknown }).receiver as { logger?: unknown }).logger;
        const appLogger = (app as unknown as { logger: unknown }).logger;
        assert.ok(receiverLogger !== undefined, 'default receiver should expose a logger');
        assert.strictEqual(receiverLogger, appLogger, 'receiver logger should be the same instance as app.logger');
      });

      it('should still honor an explicit logger option and pass it to the receiver', async () => {
        const overrides = mergeOverrides(
          withNoopAppMetadata(),
          withSuccessfulBotUserFetchingWebClient('B_FAKE_BOT_ID', 'U_FAKE_BOT_USER_ID'),
        );
        const fakeLogger = createFakeLogger();
        const MockApp = importApp(overrides);
        const app = new MockApp({
          token: '',
          signingSecret: 'signing-secret',
          logger: fakeLogger,
        });

        const receiverLogger = ((app as unknown as { receiver: unknown }).receiver as { logger?: unknown }).logger;
        assert.strictEqual(receiverLogger, fakeLogger, 'an explicit logger must reach the receiver unchanged');
      });

      it('should set the level of a custom logger to logLevel', async () => {
        const fakeLogger = createFakeLogger();
        fakeLogger.getLevel.mock.mockImplementation(() => LogLevel.INFO);
        const MockApp = importApp(overrides);
        new MockApp({ token: '', signingSecret: 'signing-secret', logger: fakeLogger, logLevel: LogLevel.ERROR });

        assert.deepStrictEqual(fakeLogger.setLevel.mock.calls[0].arguments, [LogLevel.ERROR]);
      });

      it('should set the level of a custom logger to INFO when logLevel is omitted', async () => {
        const fakeLogger = createFakeLogger();
        fakeLogger.getLevel.mock.mockImplementation(() => LogLevel.ERROR);
        const MockApp = importApp(overrides);
        new MockApp({ token: '', signingSecret: 'signing-secret', logger: fakeLogger });

        assert.deepStrictEqual(fakeLogger.setLevel.mock.calls[0].arguments, [LogLevel.INFO]);
      });

      it('should leave filtering by level to a custom logger', async () => {
        const fakeLogger = createFakeLogger();
        fakeLogger.getLevel.mock.mockImplementation(() => LogLevel.INFO);
        const MockApp = importApp(overrides);
        new MockApp({ token: '', signingSecret: 'signing-secret', logger: fakeLogger, logLevel: LogLevel.INFO });

        assert.ok(fakeLogger.debug.mock.callCount() > 0);
      });
    });

    // TODO: tests for providing botId and botUserId options
    // TODO: tests for providing endpoints option
  });

  describe('#start', () => {
    it('should pass calls through to receiver', async () => {
      // Arrange
      const dummyReturn = Symbol();
      const fakeReceiver = new FakeReceiver();
      const MockApp = importApp();
      const app = new MockApp({ receiver: fakeReceiver, authorize: noop });
      fakeReceiver.start.mock.mockImplementation(async () => dummyReturn);
      await app.start(1337);
      assert.deepEqual(fakeReceiver.start.mock.calls[0].arguments, [1337]);
    });
  });

  describe('#stop', () => {
    it('should pass calls through to receiver', async () => {
      const dummyReturn = Symbol();
      const dummyParams = [Symbol(), Symbol()];
      const fakeReceiver = new FakeReceiver();
      const MockApp = importApp();
      fakeReceiver.stop.mock.mockImplementation(async () => dummyReturn);

      const app = new MockApp({ receiver: fakeReceiver, authorize: noop });
      const actualReturn = await app.stop(...dummyParams);

      assert.deepEqual(actualReturn, dummyReturn);
      assert.deepEqual(fakeReceiver.stop.mock.calls[0].arguments, dummyParams as unknown);
    });
  });
});
