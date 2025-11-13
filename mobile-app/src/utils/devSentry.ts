import * as Sentry from '@sentry/react-native';
import { sentryLogger } from './sentryLogger';

const DEV_TAGS = { log_source: 'dev_panel' } as const;

export const sendSentryTestLog = (
  message = 'User triggered test log',
  attributes: Record<string, unknown> = { log_source: 'sentry_test' },
) => {
  sentryLogger.info(message, attributes);
};

export const sendDevLog = () => {
  sentryLogger.info('Dev panel log test', {
    ...DEV_TAGS,
    message: 'Dev panel log triggered',
    timestamp: new Date().toISOString(),
  });
};

export const addDevBreadcrumb = () => {
  Sentry.addBreadcrumb({
    category: 'dev-panel',
    message: 'Dev panel breadcrumb recorded',
    data: {
      ...DEV_TAGS,
      timestamp: new Date().toISOString(),
    },
    level: 'info',
  });

  Sentry.captureMessage('Dev panel breadcrumb event', {
    level: 'info',
    tags: DEV_TAGS,
  });
};

export const runDevTrace = async () => {
  await Sentry.startSpan({ name: 'dev-panel-trace', op: 'dev.panel' }, async span => {
    span.setAttribute?.('dev.panel.phase', 'start');
    await new Promise(resolve => setTimeout(resolve, 150));
    span.setAttribute?.('dev.panel.phase', 'mid');
    await new Promise(resolve => setTimeout(resolve, 150));
    span.setAttribute?.('dev.panel.phase', 'end');
  });

  Sentry.captureMessage('Dev panel trace completed', {
    level: 'info',
    tags: DEV_TAGS,
  });
};

export const captureDevError = () => {
  const error = new Error('Dev panel test error');
  error.name = 'DevPanelTestError';

  Sentry.captureException(error, {
    level: 'error',
    tags: DEV_TAGS,
    contexts: {
      devPanel: {
        triggeredAt: new Date().toISOString(),
      },
    },
  });
};
