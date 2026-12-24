import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { getTypeAndConversation, IncomingEventType } from '../../src/helpers';
import type { StringIndexed } from '../../src/types/utilities';
import { buildUnhandledRequestMessage } from '../../src/unhandled-request';
import {
  createDummyBlockActionEventMiddlewareArgs,
  createDummyBlockSuggestionsMiddlewareArgs,
  createDummyCommandMiddlewareArgs,
  createDummyCustomFunctionMiddlewareArgs,
  createDummyGlobalShortcutMiddlewareArgs,
  createDummyMessageEventMiddlewareArgs,
  createDummyMessageShortcutMiddlewareArgs,
  createDummyViewClosedMiddlewareArgs,
  createDummyViewSubmissionMiddlewareArgs,
} from './helpers';

function buildMessage(body: StringIndexed): string {
  const { type } = getTypeAndConversation(body);
  assert.ok(type !== undefined);
  return buildUnhandledRequestMessage(type, body);
}

function assertMessage(body: StringIndexed, filteredBody: string, suggestion: string): void {
  assert.equal(
    buildMessage(body),
    `Unhandled request (${filteredBody})
---
[Suggestion] You can handle this type of event with the following listener function:

${suggestion}
`,
  );
}

/** Runs the suggested code with a fake `app` and returns the method called and its first argument */
function runSuggestion(message: string): { method: string; constraints: unknown } {
  const calls: { method: string; constraints: unknown }[] = [];
  const app = new Proxy(
    {},
    { get: (_, method) => (constraints: unknown) => calls.push({ method: String(method), constraints }) },
  );
  vm.runInNewContext(message.slice(message.indexOf('\napp.')), { app });
  assert.equal(calls.length, 1);
  // Copy the constraints because objects from another context have a different prototype
  return JSON.parse(JSON.stringify(calls[0]));
}

describe('buildUnhandledRequestMessage()', () => {
  it('should suggest an event listener', () => {
    assertMessage(
      createDummyMessageEventMiddlewareArgs().body,
      '{"type":"event_callback","event":{"type":"message"}}',
      `app.event("message", async ({ body, logger }) => {
  logger.info(body);
});`,
    );
  });

  it('should include the subtype of an event', () => {
    const body = { type: 'event_callback', event: { type: 'message', subtype: 'message_changed' } };
    assert.ok(buildMessage(body).includes('{"type":"message","subtype":"message_changed"}'));
  });

  it('should suggest a function listener', () => {
    assertMessage(
      createDummyCustomFunctionMiddlewareArgs({ callbackId: 'reverse_string' }).body,
      '{"type":"event_callback","event":{"type":"function_executed"}}',
      `app.function("reverse_string", async ({ complete, fail, inputs, logger }) => {
  try {
    logger.info(inputs);
    // TODO: do something here
    await complete({ outputs: {} });
  } catch (error) {
    await fail({ error: \`Failed to handle a function request (error: \${error})\` });
  }
});`,
    );
  });

  it('should suggest an action listener for block_actions', () => {
    assertMessage(
      createDummyBlockActionEventMiddlewareArgs({ action_id: 'approve', block_id: 'review' }).body,
      '{"type":"block_actions","block_id":"review","action_id":"approve"}',
      `app.action("approve", async ({ ack, body, logger }) => {
  await ack();
  logger.info(body);
});`,
    );
  });

  for (const body of [
    { type: 'interactive_message', callback_id: 'cb', actions: [{ name: 'game', value: 'secret' }] },
    { type: 'dialog_submission', callback_id: 'cb', submission: { name: 'secret' } },
  ]) {
    it(`should suggest an action listener for ${body.type}`, () => {
      assertMessage(
        body,
        `{"type":"${body.type}","callback_id":"cb"}`,
        `app.action({ type: "${body.type}", callback_id: "cb" }, async ({ ack, body, logger }) => {
  await ack();
  logger.info(body);
});`,
      );
    });
  }

  it('should suggest a command listener', () => {
    assertMessage(
      createDummyCommandMiddlewareArgs({ command: '/deploy' }).body,
      '{"command":"/deploy"}',
      `app.command("/deploy", async ({ ack, body, logger }) => {
  await ack();
  logger.info(body);
});`,
    );
  });

  for (const { body } of [
    createDummyGlobalShortcutMiddlewareArgs('open_ticket'),
    createDummyMessageShortcutMiddlewareArgs('open_ticket'),
  ]) {
    it(`should suggest a shortcut listener for ${body.type}`, () => {
      assertMessage(
        body,
        `{"type":"${body.type}","callback_id":"open_ticket"}`,
        `app.shortcut("open_ticket", async ({ ack, body, logger }) => {
  await ack();
  logger.info(body);
});`,
      );
    });
  }

  it('should suggest an options listener for block_suggestion', () => {
    assertMessage(
      createDummyBlockSuggestionsMiddlewareArgs({ action_id: 'pick_repo', block_id: 'repo' }).body,
      '{"type":"block_suggestion","block_id":"repo","action_id":"pick_repo"}',
      `app.options("pick_repo", async ({ ack }) => {
  await ack({ options: [] });
});`,
    );
  });

  for (const type of ['interactive_message', 'dialog_suggestion']) {
    it(`should suggest an options listener for ${type}`, () => {
      assertMessage(
        { type, name: 'field', callback_id: 'cb', value: 'secret' },
        `{"type":"${type}","callback_id":"cb"}`,
        `app.options({ type: "${type}", callback_id: "cb" }, async ({ ack }) => {
  await ack({ options: [] });
});`,
      );
    });
  }

  it('should suggest a view listener for view_submission', () => {
    assertMessage(
      createDummyViewSubmissionMiddlewareArgs({ callback_id: 'modal', type: 'modal' }).body,
      '{"type":"view_submission","view":{"type":"modal","callback_id":"modal"}}',
      `app.view("modal", async ({ ack, body, logger }) => {
  await ack();
  logger.info(body);
});`,
    );
  });

  it('should suggest a view listener for view_closed', () => {
    assertMessage(
      createDummyViewClosedMiddlewareArgs({ callback_id: 'modal', type: 'modal' }).body,
      '{"type":"view_closed","view":{"type":"modal","callback_id":"modal"}}',
      `app.view({ type: "view_closed", callback_id: "modal" }, async ({ ack, body, logger }) => {
  await ack();
  logger.info(body);
});`,
    );
  });

  describe('with unusual identifiers', () => {
    const id = 'a"b\'c`\\e\n\u2028*/});';

    for (const { method, constraints, body } of [
      { method: 'event', constraints: id, body: { type: 'event_callback', event: { type: id } } },
      {
        method: 'function',
        constraints: id,
        body: { type: 'event_callback', event: { type: 'function_executed', function: { callback_id: id } } },
      },
      { method: 'action', constraints: id, body: { type: 'block_actions', actions: [{ action_id: id }] } },
      {
        method: 'action',
        constraints: { type: 'dialog_submission', callback_id: id },
        body: { type: 'dialog_submission', callback_id: id },
      },
      { method: 'command', constraints: id, body: { command: id } },
      { method: 'shortcut', constraints: id, body: { type: 'shortcut', callback_id: id } },
      { method: 'options', constraints: id, body: { type: 'block_suggestion', action_id: id } },
      { method: 'view', constraints: id, body: { type: 'view_submission', view: { callback_id: id } } },
      {
        method: 'view',
        constraints: { type: 'view_closed', callback_id: id },
        body: { type: 'view_closed', view: { callback_id: id } },
      },
    ]) {
      it(`should suggest valid code for app.${method}() with ${typeof constraints} constraints`, () => {
        assert.deepEqual(runSuggestion(buildMessage(body)), { method, constraints });
      });
    }
  });

  it('should not include tokens or user content', () => {
    const secret = 'do-not-log';
    const common = { token: secret, response_url: secret, trigger_id: secret, user: { id: secret, name: secret } };
    for (const body of [
      {
        ...common,
        type: 'event_callback',
        event: { type: 'function_executed', bot_access_token: secret, inputs: { a: secret } },
      },
      { ...common, type: 'event_callback', event: { type: 'message', text: secret } },
      {
        ...common,
        type: 'block_actions',
        actions: [{ action_id: 'a', value: secret }],
        state: secret,
        message: secret,
        bot_access_token: secret,
      },
      { ...common, command: '/a', text: secret },
      { ...common, type: 'message_action', callback_id: 'a', message: { text: secret } },
      { ...common, type: 'block_suggestion', action_id: 'a', value: secret },
      {
        ...common,
        type: 'view_submission',
        view: { type: 'modal', callback_id: 'a', state: secret, private_metadata: secret },
      },
    ]) {
      assert.ok(!buildMessage(body).includes(secret));
    }
  });

  it('should not throw when identifiers are missing', () => {
    const types = Object.values(IncomingEventType).filter(
      (type): type is IncomingEventType => typeof type === 'number',
    );
    for (const type of types) {
      const { method } = runSuggestion(buildUnhandledRequestMessage(type, {}));
      assert.ok(method);
    }
  });
});
