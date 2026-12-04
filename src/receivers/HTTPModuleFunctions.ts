import type { IncomingMessage, ServerResponse } from 'node:http';
import { parse as qsParse } from 'node:querystring';
import { Readable } from 'node:stream';
import type { Logger } from '@slack/logger';
import rawBody, { type RawBodyError } from 'raw-body';
import { AuthorizationError, type CodedError, HTTPReceiverDeferredRequestError } from '../errors';
import type { BufferedIncomingMessage } from './BufferedIncomingMessage';
import { verifySlackRequest } from './verify-request';

const verifyErrorPrefix = 'Failed to verify authenticity';

export const defaultBodyLimit = 4 * 1024 * 1024; // 4 MB

export const isRawBodyError = (error: unknown): error is RawBodyError => {
  if (!(error instanceof Error)) {
    return false;
  }
  const e = error as RawBodyError;
  return typeof e.type === 'string' && typeof e.statusCode === 'number';
};

/**
 * Rejects a request body that was already read into memory before Bolt saw it, when it is larger than `bodyLimit`.
 * Some environments, like Google Cloud Functions and Cloud Run with `@google-cloud/functions-framework`, set
 * `req.rawBody` before the receiver runs, so `raw-body` never reads the stream and its `limit` never applies.
 * Passing the known `length` to `raw-body` makes it reject an oversized body before reading it, with the same
 * `entity.too.large` error and limit parsing as the stream path, so receivers respond with a `413`.
 */
export const assertPreBufferedBodyWithinLimit = async (
  body: Buffer | string,
  bodyLimit?: number | string,
): Promise<void> => {
  if (bodyLimit === undefined) {
    return;
  }
  const buffer = typeof body === 'string' ? Buffer.from(body) : body;
  await rawBody(Readable.from(buffer), { limit: bodyLimit, length: buffer.length });
};

export const extractRetryNumFromHTTPRequest = (req: IncomingMessage): number | undefined => {
  let retryNum: number | undefined;
  const retryNumHeaderValue = req.headers['x-slack-retry-num'];
  if (retryNumHeaderValue === undefined) {
    retryNum = undefined;
  } else if (typeof retryNumHeaderValue === 'string') {
    retryNum = Number.parseInt(retryNumHeaderValue, 10);
  } else if (Array.isArray(retryNumHeaderValue) && retryNumHeaderValue.length > 0) {
    retryNum = Number.parseInt(retryNumHeaderValue[0], 10);
  }
  return retryNum;
};

export const extractRetryReasonFromHTTPRequest = (req: IncomingMessage): string | undefined => {
  let retryReason: string | undefined;
  const retryReasonHeaderValue = req.headers['x-slack-retry-reason'];
  if (retryReasonHeaderValue === undefined) {
    retryReason = undefined;
  } else if (typeof retryReasonHeaderValue === 'string') {
    retryReason = retryReasonHeaderValue;
  } else if (Array.isArray(retryReasonHeaderValue) && retryReasonHeaderValue.length > 0) {
    retryReason = retryReasonHeaderValue[0];
  }
  return retryReason;
};

// ------------------------------------------
// HTTP request parsing and verification
// ------------------------------------------
// biome-ignore lint/suspicious/noExplicitAny: HTTP request bodies could be anything
export const parseHTTPRequestBody = (req: BufferedIncomingMessage): any => {
  const bodyAsString = req.rawBody.toString();
  const contentType = req.headers['content-type'];
  if (contentType === 'application/x-www-form-urlencoded') {
    const parsedQs = qsParse(bodyAsString);
    const { payload } = parsedQs;
    if (typeof payload === 'string') {
      return JSON.parse(payload);
    }
    return parsedQs;
  }
  return JSON.parse(bodyAsString);
};

export const parseAndVerifyHTTPRequest = async (
  options: RequestVerificationOptions,
  req: IncomingMessage,
  _res?: ServerResponse,
): Promise<BufferedIncomingMessage> => {
  const { signingSecret } = options;

  // Consume the readable stream (or use the previously consumed readable stream)
  const bufferedReq = await bufferIncomingMessage(req, options.bodyLimit);

  if (options.enabled !== undefined && !options.enabled) {
    // As the validation is disabled, immediately return the buffered request
    return bufferedReq;
  }
  const textBody = bufferedReq.rawBody.toString();

  const contentType = req.headers['content-type'];
  if (contentType === 'application/x-www-form-urlencoded') {
    // Slack sends `ssl_check=1` to verify SSL connectivity, these requests do not require x-slack-signature verification
    // https://docs.slack.dev/interactivity/implementing-slash-commands/#responding_basic_receipt
    const parsedQs = qsParse(textBody);
    if (parsedQs?.ssl_check === '1') {
      // ssl_check requests don't require signature verification, but we must
      // strip any smuggled payload to prevent unauthenticated event injection
      const sanitized = `ssl_check=${parsedQs.ssl_check}`;
      bufferedReq.rawBody = Buffer.from(sanitized);
      return bufferedReq;
    }
  }

  // Find the relevant request headers
  const signature = getHeader(req, 'x-slack-signature');
  const requestTimestampSec = Number(getHeader(req, 'x-slack-request-timestamp'));
  try {
    verifySlackRequest({
      signingSecret,
      body: textBody,
      headers: {
        'x-slack-signature': signature,
        'x-slack-request-timestamp': requestTimestampSec,
      },
      logger: options.logger,
    });
  } catch (err) {
    if (options.invalidRequestSignatureHandler) {
      options.invalidRequestSignatureHandler({
        rawBody: textBody,
        signature,
        requestTimestampSec,
        request: req,
      });
    }
    throw err;
  }

  // Checks have passed! Return the value that has a side effect (the buffered request)
  return bufferedReq;
};

export const isBufferedIncomingMessage = (req: IncomingMessage): req is BufferedIncomingMessage => {
  // TODO: why are we casting the argument if we're using this as a type guard?
  return Buffer.isBuffer((req as BufferedIncomingMessage).rawBody);
};

export const getHeader = (req: IncomingMessage, header: string): string => {
  const value = req.headers[header];
  if (value === undefined || Array.isArray(value)) {
    throw new Error(
      `${verifyErrorPrefix}: header ${header} did not have the expected type (received ${typeof value}, expected string)`,
    );
  }
  return value;
};

export const bufferIncomingMessage = async (
  req: IncomingMessage,
  bodyLimit?: number | string,
): Promise<BufferedIncomingMessage> => {
  if (isBufferedIncomingMessage(req)) {
    await assertPreBufferedBodyWithinLimit(req.rawBody, bodyLimit);
    return req;
  }
  const bufferedRequest = req as BufferedIncomingMessage;
  const rawBodyOptions = bodyLimit !== undefined ? { limit: bodyLimit } : undefined;
  bufferedRequest.rawBody = await rawBody(req, rawBodyOptions);
  return bufferedRequest;
};

// ------------------------------------------
// HTTP response builder methods
// ------------------------------------------

export const buildNoBodyResponse = (res: ServerResponse, status: number): void => {
  res.writeHead(status);
  res.end();
};

// biome-ignore lint/suspicious/noExplicitAny: HTTP request bodies could be anything
export const buildUrlVerificationResponse = (res: ServerResponse, body: any): void => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ challenge: body.challenge }));
};

export const buildSSLCheckResponse = (res: ServerResponse): void => {
  res.writeHead(200);
  res.end();
};

// biome-ignore lint/suspicious/noExplicitAny: HTTP request bodies could be anything
export const buildContentResponse = (res: ServerResponse, body: any): void => {
  if (!body) {
    res.writeHead(200);
    res.end();
  } else if (typeof body === 'string') {
    res.writeHead(200);
    res.end(body);
  } else {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  }
};

// ------------------------------------------
// Error handlers for event processing
// ------------------------------------------

// The default dispatchErrorHandler implementation:
// Developers can customize this behavior by passing dispatchErrorHandler to the constructor
// Note that it was not possible to make this function async due to the limitation of http module
export const defaultDispatchErrorHandler = (args: ReceiverDispatchErrorHandlerArgs): void => {
  const { error, logger, request, response } = args;
  if (error instanceof HTTPReceiverDeferredRequestError) {
    logger.info(`Unhandled HTTP request (${request.method}) made to ${request.url}`);
    response.writeHead(404);
    response.end();
    return;
  }
  logger.error(`An unexpected error occurred during a request (${request.method}) made to ${request.url}`);
  logger.debug(`Error details: ${error}`);
  response.writeHead(500);
  response.end();
};

export const defaultAsyncDispatchErrorHandler = async (args: ReceiverDispatchErrorHandlerArgs): Promise<void> => {
  return defaultDispatchErrorHandler(args);
};

// The default processEventErrorHandler implementation:
// Developers can customize this behavior by passing processEventErrorHandler to the constructor
export const defaultProcessEventErrorHandler = async (args: ReceiverProcessEventErrorHandlerArgs): Promise<boolean> => {
  const { error, response, logger, storedResponse } = args;

  // Check if the response headers have already been sent
  if (response.headersSent) {
    logger.error('An unhandled error occurred after ack() called in a listener');
    logger.debug(`Error details: ${error}, storedResponse: ${storedResponse}`);
    return false;
  }

  if (error instanceof AuthorizationError) {
    // authorize function threw an exception, which means there is no valid installation data
    response.writeHead(401);
    response.end();
    return true;
  }
  logger.error('An unhandled error occurred while Bolt processed an event');
  logger.debug(`Error details: ${error}, storedResponse: ${storedResponse}`);
  response.writeHead(500);
  response.end();
  return false;
};

// The default unhandledRequestHandler implementation:
// Developers can customize this behavior by passing unhandledRequestHandler to the constructor
// Note that this method cannot be an async function to align with the implementation using setTimeout
export const defaultUnhandledRequestHandler = (args: ReceiverUnhandledRequestHandlerArgs): void => {
  const { logger, response } = args;
  logger.error(
    'An incoming event was not acknowledged within 3 seconds. ' +
      'Ensure that the ack() argument is called in a listener.',
  );

  // Check if the response has already been sent
  if (!response.headersSent) {
    // If not, set the status code and end the response to close the connection
    response.writeHead(404); // Not Found
    response.end();
  }
};

export interface RequestVerificationOptions {
  enabled?: boolean;
  signingSecret: string;
  nowMilliseconds?: () => number;
  logger?: Logger;
  bodyLimit?: number | string;
  invalidRequestSignatureHandler?: (args: ReceiverInvalidRequestSignatureHandlerArgs) => void;
}

export interface ReceiverInvalidRequestSignatureHandlerArgs {
  rawBody: string;
  signature: string;
  requestTimestampSec: number;
  request: IncomingMessage;
}

// which handles errors occurred while dispatching a request
export interface ReceiverDispatchErrorHandlerArgs {
  error: Error | CodedError;
  logger: Logger;
  request: IncomingMessage;
  response: ServerResponse;
}

// The arguments for the processEventErrorHandler,
// which handles errors `await app.processEvent(even)` method throws
export interface ReceiverProcessEventErrorHandlerArgs {
  error: Error | CodedError;
  logger: Logger;
  request: IncomingMessage;
  response: ServerResponse;
  // biome-ignore lint/suspicious/noExplicitAny: user responses could be anything
  storedResponse: any;
}

// The arguments for the unhandledRequestHandler,
// which deals with any unhandled incoming requests from Slack.
// (The default behavior is just printing error logs)
export interface ReceiverUnhandledRequestHandlerArgs {
  logger: Logger;
  request: IncomingMessage;
  response: ServerResponse;
}
