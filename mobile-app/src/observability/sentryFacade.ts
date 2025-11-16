import * as Sentry from '@sentry/react-native';
import type { Scope } from '@sentry/types';

export type { SeverityLevel } from '@sentry/react-native';
export type { Breadcrumb, Event, Scope } from '@sentry/types';

export const addBreadcrumb: typeof Sentry.addBreadcrumb = breadcrumb => Sentry.addBreadcrumb(breadcrumb);

export const withScope: typeof Sentry.withScope = callback => Sentry.withScope(callback);

export const captureException: typeof Sentry.captureException = (error, captureContext) =>
  Sentry.captureException(error, captureContext);

export const captureMessage: typeof Sentry.captureMessage = (message, captureContext) =>
  Sentry.captureMessage(message, captureContext);

export const getCurrentScope: typeof Sentry.getCurrentScope = () => Sentry.getCurrentScope();

export const mutateScope = (callback: (scope: Scope) => void): void => {
  const scope = Sentry.getCurrentScope();
  if (scope) {
    callback(scope);
  }
};

export const setTag: typeof Sentry.setTag = (key, value) => Sentry.setTag(key, value);

export const setContext: typeof Sentry.setContext = (name, context) => Sentry.setContext(name, context);

export const init: typeof Sentry.init = options => Sentry.init(options);

export const wrap: typeof Sentry.wrap = component => Sentry.wrap(component);

export const startSpan: typeof Sentry.startSpan = (context, callback) =>
  Sentry.startSpan(context, callback);
