import { createServer, type Server, type ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { ConsoleLogger, type Logger, LogLevel } from '@slack/logger';
import {
  type CallbackOptions,
  type InstallPathOptions,
  InstallProvider,
  type InstallProviderOptions,
  type InstallURLOptions,
} from '@slack/oauth';
import type { SocketModeOptions } from '@slack/socket-mode';
import { SocketModeClient } from '@slack/socket-mode';
import type { AppsConnectionsOpenResponse } from '@slack/web-api';
import type { ParamsDictionary } from 'express-serve-static-core';
import { match } from 'path-to-regexp';
import type App from '../App';
import type { CodedError } from '../errors';
import type { Receiver, ReceiverEvent } from '../types';
import type { StringIndexed } from '../types/utilities';
import { buildReceiverRoutes, type ReceiverRoutes } from './custom-routes';
import type { ParamsIncomingMessage, QueryDictionary } from './ParamsIncomingMessage';
import {
  defaultProcessEventErrorHandler,
  type SocketModeReceiverProcessEventErrorHandlerArgs,
} from './SocketModeFunctions';
import { SocketModeResponseAck } from './SocketModeResponseAck';
import { verifyRedirectOpts } from './verify-redirect-opts';

// TODO: we throw away the key names for endpoints, so maybe we should use this interface. is it better for migrations?
// if that's the reason, let's document that with a comment.
export interface SocketModeReceiverOptions {
  logger?: Logger;
  logLevel?: LogLevel;
  clientId?: string;
  clientSecret?: string;
  stateSecret?: InstallProviderOptions['stateSecret']; // required when using default stateStore
  redirectUri?: string;
  installationStore?: InstallProviderOptions['installationStore']; // default MemoryInstallationStore
  scopes?: InstallURLOptions['scopes'];
  installerOptions?: InstallerOptions;
  appToken: string; // App Level Token
  dispatcher?: SocketModeOptions['dispatcher'];
  customRoutes?: CustomRoute[];
  clientPingTimeout?: number;
  serverPingTimeout?: number;
  pingPongLoggingEnabled?: boolean;
  autoReconnectEnabled?: boolean;
  // biome-ignore lint/suspicious/noExplicitAny: user-provided custom properties can be anything
  customPropertiesExtractor?: (args: any) => StringIndexed;
  processEventErrorHandler?: (args: SocketModeReceiverProcessEventErrorHandlerArgs) => Promise<boolean>;
}

export interface CustomRoute {
  path: string;
  method: string | string[];
  handler: (req: ParamsIncomingMessage, res: ServerResponse) => void;
}

// Additional Installer Options
interface InstallerOptions {
  stateStore?: InstallProviderOptions['stateStore']; // default ClearStateStore
  stateVerification?: InstallProviderOptions['stateVerification']; // default true
  legacyStateVerification?: InstallProviderOptions['legacyStateVerification'];
  stateCookieName?: InstallProviderOptions['stateCookieName'];
  stateCookieExpirationSeconds?: InstallProviderOptions['stateCookieExpirationSeconds'];
  authVersion?: InstallProviderOptions['authVersion']; // default 'v2'
  metadata?: InstallURLOptions['metadata'];
  installPath?: string;
  directInstall?: boolean; // see https://api.slack.com/start/distributing/directory#direct_install
  renderHtmlForInstallPath?: InstallProviderOptions['renderHtmlForInstallPath'];
  redirectUriPath?: string;
  installPathOptions?: InstallPathOptions;
  callbackOptions?: CallbackOptions;
  userScopes?: InstallURLOptions['userScopes'];
  clientOptions?: InstallProviderOptions['clientOptions'];
  authorizationUrl?: InstallProviderOptions['authorizationUrl'];
  port?: number; // used to create a server when doing OAuth or serving custom routes
}

/**
 * Receives Events, Slash Commands, and Actions of a web socket connection
 */
export default class SocketModeReceiver implements Receiver {
  /* Express app */
  public client: SocketModeClient;

  private app: App | undefined;

  private logger: Logger;

  public installer: InstallProvider | undefined = undefined;

  private httpServer?: Server;

  private httpServerPort?: number;

  private routes: ReceiverRoutes;

  private processEventErrorHandler: (args: SocketModeReceiverProcessEventErrorHandlerArgs) => Promise<boolean>;

  public constructor({
    appToken,
    dispatcher,
    logger = undefined,
    logLevel = LogLevel.INFO,
    clientPingTimeout = undefined,
    serverPingTimeout = undefined,
    pingPongLoggingEnabled = undefined,
    autoReconnectEnabled = undefined,
    clientId = undefined,
    clientSecret = undefined,
    stateSecret = undefined,
    redirectUri = undefined,
    installationStore = undefined,
    scopes = undefined,
    installerOptions = {},
    customRoutes = [],
    customPropertiesExtractor = (_args) => ({}),
    processEventErrorHandler = defaultProcessEventErrorHandler,
  }: SocketModeReceiverOptions) {
    this.client = new SocketModeClient({
      appToken,
      dispatcher,
      logLevel,
      logger,
      clientPingTimeout,
      serverPingTimeout,
      pingPongLoggingEnabled,
      autoReconnectEnabled,
      clientOptions: installerOptions.clientOptions,
    });

    this.logger =
      logger ??
      (() => {
        const defaultLogger = new ConsoleLogger();
        defaultLogger.setLevel(logLevel);
        return defaultLogger;
      })();
    this.routes = buildReceiverRoutes(customRoutes);
    this.processEventErrorHandler = processEventErrorHandler;

    // Verify redirect options if supplied, throws coded error if invalid
    verifyRedirectOpts({ redirectUri, redirectUriPath: installerOptions.redirectUriPath });

    if (
      clientId !== undefined &&
      clientSecret !== undefined &&
      (installerOptions.stateVerification === false || // state store not needed
        stateSecret !== undefined ||
        installerOptions.stateStore !== undefined) // user provided state store
    ) {
      this.installer = new InstallProvider({
        clientId,
        clientSecret,
        stateSecret,
        installationStore,
        logLevel,
        logger, // pass logger that was passed in constructor, not one created locally
        directInstall: installerOptions.directInstall,
        stateStore: installerOptions.stateStore,
        stateVerification: installerOptions.stateVerification,
        legacyStateVerification: installerOptions.legacyStateVerification,
        stateCookieName: installerOptions.stateCookieName,
        stateCookieExpirationSeconds: installerOptions.stateCookieExpirationSeconds,
        renderHtmlForInstallPath: installerOptions.renderHtmlForInstallPath,
        authVersion: installerOptions.authVersion,
        clientOptions: installerOptions.clientOptions,
        authorizationUrl: installerOptions.authorizationUrl,
      });
    }

    // Add OAuth and/or custom routes to receiver
    if (this.installer !== undefined || customRoutes.length) {
      const installPath = installerOptions.installPath === undefined ? '/slack/install' : installerOptions.installPath;
      this.httpServerPort = installerOptions.port === undefined ? 3000 : installerOptions.port;
      this.httpServer = createServer(async (req, res) => {
        // biome-ignore lint/style/noNonNullAssertion: method should always be defined for an HTTP request right?
        const method = req.method!.toUpperCase();

        // Handle OAuth-related requests
        if (this.installer) {
          // create install url options
          const installUrlOptions = {
            metadata: installerOptions.metadata,
            scopes: scopes ?? [],
            userScopes: installerOptions.userScopes,
            redirectUri,
          };
          // Installation has been initiated
          const redirectUriPath =
            installerOptions.redirectUriPath === undefined ? '/slack/oauth_redirect' : installerOptions.redirectUriPath;
          if (req.url?.startsWith(redirectUriPath)) {
            const { stateVerification, callbackOptions } = installerOptions;
            if (stateVerification === false) {
              // if stateVerification is disabled make install options available to handler
              // since they won't be encoded in the state param of the generated url
              await this.installer.handleCallback(req, res, callbackOptions, installUrlOptions);
            } else {
              await this.installer.handleCallback(req, res, callbackOptions);
            }
            return;
          }
          // Visiting the installation endpoint
          if (req.url?.startsWith(installPath)) {
            const { installPathOptions } = installerOptions;
            await this.installer.handleInstallPath(req, res, installPathOptions, installUrlOptions);
            return;
          }
        }

        // Handle request for custom routes
        if (customRoutes.length && req.url) {
          // NOTE: the domain and scheme are irrelevant here.
          // The URL object is only used to safely obtain the path to match
          const parsedUrl = new URL(req.url as string, 'http://localhost');
          const { pathname: path } = parsedUrl;
          const routes = Object.keys(this.routes);
          for (let i = 0; i < routes.length; i += 1) {
            const route = routes[i];
            const matchRegex = match(route, { decode: decodeURIComponent });
            const pathMatch = matchRegex(path);
            if (pathMatch && this.routes[route][method] !== undefined) {
              const params = pathMatch.params as ParamsDictionary;
              const query = parseSearchParams(parsedUrl.searchParams);
              const message: ParamsIncomingMessage = Object.assign(req, { params, query });
              this.routes[route][method](message, res);
              return;
            }
          }
        }

        this.logger.info(`An unhandled HTTP request (${req.method}) made to ${req.url} was ignored`);
        res.writeHead(404, {});
        res.end();
      });

      this.logger.debug(`Listening for HTTP requests on port ${this.httpServerPort}`);

      if (this.installer) {
        this.logger.debug(`Go to http://localhost:${this.httpServerPort}${installPath} to initiate OAuth flow`);
      }
    }

    this.client.on('slack_event', async (args) => {
      const { body, retry_num, retry_reason } = args;
      const ack = new SocketModeResponseAck({ logger: this.logger, socketModeClientAck: args.ack });
      const event: ReceiverEvent = {
        body,
        ack: ack.bind(),
        retryNum: retry_num,
        retryReason: retry_reason,
      };
      try {
        event.customProperties = customPropertiesExtractor(args);
        await this.app?.processEvent(event);
      } catch (error) {
        const shouldBeAcked = await this.processEventErrorHandler({
          error: error as Error | CodedError,
          logger: this.logger,
          event,
        });
        if (shouldBeAcked) {
          await event.ack();
        }
      }
    });
  }

  public init(app: App): void {
    this.app = app;
  }

  public start(): Promise<AppsConnectionsOpenResponse> {
    if (this.httpServer !== undefined) {
      // This HTTP server is only for the OAuth flow support
      this.httpServer.listen(this.httpServerPort);
    }
    // start socket mode client
    return this.client.start();
  }

  public stop(): Promise<void> {
    if (this.httpServer !== undefined) {
      // This HTTP server is only for the OAuth flow support
      this.httpServer.close((error) => {
        if (error) this.logger.error(`Failed to shutdown the HTTP server for OAuth flow: ${error}`);
      });
    }
    return new Promise((resolve, reject) => {
      try {
        this.client.disconnect();
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  }
}

function parseSearchParams(searchParams: URLSearchParams): QueryDictionary {
  const query: QueryDictionary = {};
  for (const key of searchParams.keys()) {
    const values = searchParams.getAll(key);
    query[key] = values.length === 1 ? values[0] : values;
  }
  return query;
}
