import {
  addBreadcrumb,
  captureException,
  captureMessage,
  withScope,
} from './sentryFacade';
import type { SeverityLevel } from './sentryFacade';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogOptions {
  category?: string;
  action?: string;
  context?: Record<string, unknown>;
  tags?: Record<string, string>;
  fingerprint?: string[];
  error?: unknown;
  /**
   * When true, also send a structured Sentry message for info events instead of breadcrumbs only.
   */
  sendEvent?: boolean;
}

const BREADCRUMB_LEVEL_MAP: Record<LogLevel, SeverityLevel> = {
  debug: 'debug',
  info: 'info',
  warn: 'warning',
  error: 'error',
};

const MESSAGE_LEVEL_MAP: Record<LogLevel, SeverityLevel> = {
  debug: 'debug',
  info: 'info',
  warn: 'warning',
  error: 'error',
};

const ensureError = (error: unknown, fallbackMessage: string): Error => {
  if (error instanceof Error) {
    return error;
  }

  if (typeof error === 'string') {
    return new Error(error);
  }

  return new Error(fallbackMessage);
};

const logInternal = (level: LogLevel, message: string, options: LogOptions = {}): void => {
  const {
    category = 'app',
    action,
    context,
    tags = {},
    fingerprint,
    error,
    sendEvent,
  } = options;

  const contextData = context;
  const composedMessage = action ? `${action}: ${message}` : message;

  addBreadcrumb({
    category,
    message,
    level: BREADCRUMB_LEVEL_MAP[level],
    data: contextData,
  });

  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    const consoleMethod: typeof console.log =
      level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    consoleMethod(`[logger][${level}] ${composedMessage}`, contextData ?? {}, tags);
  }

  withScope(scope => {
    scope.setTag('log.level', level);
    scope.setTag('log.category', category);
    if (action) {
      scope.setTag('log.action', action);
    }

    Object.entries(tags).forEach(([key, value]) => {
      if (value !== undefined) {
        scope.setTag(key, value);
      }
    });

    if (fingerprint) {
      scope.setFingerprint(fingerprint);
    }

    if (contextData) {
      scope.setContext('log.context', contextData);
    }

    if (level === 'error') {
      const ensuredError = ensureError(error ?? message, message);
      captureException(ensuredError, {
        level: MESSAGE_LEVEL_MAP[level],
      });
      return;
    }

    const severity = MESSAGE_LEVEL_MAP[level];
    if (level === 'warn' || level === 'debug' || sendEvent) {
      captureMessage(composedMessage, severity);
    }
  });
};

export const logger = {
  debug: (message: string, options?: LogOptions) => logInternal('debug', message, options),
  info: (message: string, options?: LogOptions) => logInternal('info', message, options),
  warn: (message: string, options?: LogOptions) => logInternal('warn', message, options),
  error: (message: string, options?: LogOptions) => logInternal('error', message, options),
};
