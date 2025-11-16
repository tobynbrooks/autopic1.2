import * as Sentry from '@sentry/react-native';

import { logger } from '../observability';

const DEV_TAGS = { log_source: 'dev_panel' } as const;

export const sendSentryTestLog = (
  message = 'User triggered test log',
  attributes: Record<string, unknown> = { log_source: 'sentry_test' },
) => {
  logger.info(message, {
    category: 'dev-panel',
    context: attributes,
    tags: DEV_TAGS,
    sendEvent: true,
  });
};

export const sendDevLog = () => {
  logger.info('Dev panel log test', {
    category: 'dev-panel',
    context: {
      message: 'Dev panel log triggered',
      timestamp: new Date().toISOString(),
    },
    tags: DEV_TAGS,
    sendEvent: true,
  });
};

export const addDevBreadcrumb = () => {
  logger.info('Dev panel breadcrumb recorded', {
    category: 'dev-panel',
    context: {
      timestamp: new Date().toISOString(),
    },
    tags: DEV_TAGS,
    sendEvent: true,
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

  logger.error('Dev panel test error captured', {
    category: 'dev-panel',
    error,
    context: {
      triggeredAt: new Date().toISOString(),
    },
    tags: DEV_TAGS,
  });
};
