import { assertNever, IncomingEventType } from './helpers';
import type { StringIndexed } from './types/utilities';

const SUGGESTION_PREFIX = '[Suggestion] You can handle this type of event with the following listener function:';

/**
 * Builds the message logged when no listener handled an incoming request. It names the request and suggests a listener
 * that would handle it.
 *
 * Only the fields that identify which listener should run are included. Everything else in the body, such as tokens and
 * text entered by users, is left out.
 */
export function buildUnhandledRequestMessage(type: IncomingEventType, body: StringIndexed): string {
  return `Unhandled request (${JSON.stringify(filterBody(type, body))})
---
${SUGGESTION_PREFIX}

${buildSuggestion(type, body)}
`;
}

/**
 * Whether a request is an edit or deletion in an assistant thread. `Assistant` does not handle these, and the app causes
 * them itself when it calls `chat.update`, so there is no listener to suggest. Bolt for Python skips them too.
 */
export function isAssistantThreadSubEvent({ event }: StringIndexed): boolean {
  return (
    event?.type === 'message' &&
    event.channel_type === 'im' &&
    [event.message, event.previous_message].some(
      (message) => message?.subtype === 'assistant_app_thread' || message?.thread_ts !== undefined,
    )
  );
}

function filterBody(type: IncomingEventType, body: StringIndexed): StringIndexed {
  // JSON.stringify() drops the properties that are undefined
  switch (type) {
    case IncomingEventType.Event:
      return { type: body.type, event: { type: body.event?.type, subtype: body.event?.subtype } };
    case IncomingEventType.Command:
      return { command: body.command };
    case IncomingEventType.ViewAction:
      return { type: body.type, view: { type: body.view?.type, callback_id: body.view?.callback_id } };
    case IncomingEventType.Action:
    case IncomingEventType.Options:
    case IncomingEventType.Shortcut: {
      // Only block_actions has its identifiers in the list of actions
      const { block_id, action_id } = body.type === 'block_actions' ? (body.actions?.[0] ?? {}) : body;
      return { type: body.type, block_id, action_id, callback_id: body.callback_id };
    }
    default:
      return assertNever(type);
  }
}

function buildSuggestion(type: IncomingEventType, body: StringIndexed): string {
  switch (type) {
    case IncomingEventType.Event:
      if (body.event?.type === 'function_executed') {
        return `app.function(${toLiteral(body.event.function?.callback_id, 'callback_id')}, async ({ complete, fail, inputs, logger }) => {
  try {
    logger.info(inputs);
    // TODO: do something here
    await complete({ outputs: {} });
  } catch (error) {
    await fail({ error: \`Failed to handle a function request (error: \${error})\` });
  }
});`;
      }
      return `app.event(${toLiteral(body.event?.type, 'event_type')}, async ({ body, logger }) => {
  logger.info(body);
});`;
    case IncomingEventType.Action:
      return buildAckSuggestion(
        'action',
        body.type === 'block_actions' ? toLiteral(body.actions?.[0]?.action_id, 'action_id') : toConstraints(body),
      );
    case IncomingEventType.Command:
      return buildAckSuggestion('command', toLiteral(body.command, '/command'));
    case IncomingEventType.Options:
      return `app.options(${body.type === 'block_suggestion' ? toLiteral(body.action_id, 'action_id') : toConstraints(body)}, async ({ ack }) => {
  await ack({ options: [] });
});`;
    case IncomingEventType.Shortcut:
      return buildAckSuggestion('shortcut', toLiteral(body.callback_id, 'callback_id'));
    case IncomingEventType.ViewAction:
      return buildAckSuggestion(
        'view',
        // A callback_id alone only matches view_submission
        body.type === 'view_closed'
          ? toConstraints({ type: body.type, callback_id: body.view?.callback_id })
          : toLiteral(body.view?.callback_id, 'callback_id'),
      );
    default:
      return assertNever(type);
  }
}

function buildAckSuggestion(method: 'action' | 'command' | 'shortcut' | 'view', constraints: string): string {
  return `app.${method}(${constraints}, async ({ ack, body, logger }) => {
  await ack();
  logger.info(body);
});`;
}

function toConstraints({ type, callback_id }: StringIndexed): string {
  return `{ type: ${toLiteral(type, 'type')}, callback_id: ${toLiteral(callback_id, 'callback_id')} }`;
}

/** Quotes and escapes a value from the request, since it can contain any character */
function toLiteral(value: unknown, placeholder: string): string {
  return JSON.stringify(typeof value === 'string' ? value : placeholder);
}
