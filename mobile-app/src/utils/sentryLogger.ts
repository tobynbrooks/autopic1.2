import * as Sentry from '@sentry/react-native';

type LogLevel = 'info' | 'error';

const log = (
  level: LogLevel,
  message: string,
  data?: Record<string, unknown>,
): void => {
  Sentry.addBreadcrumb({
    category: 'log',
    level,
    message,
    data,
  });

  if (level === 'error') {
    Sentry.captureMessage(message, {
      level: 'error',
      extra: data,
    });
  }

  if (__DEV__) {
    const consoleMethod = level === 'error' ? console.error : console.info;
    consoleMethod('[Sentry]', message, data ?? {});
  }
};

export const sentryLogger = {
  info: (message: string, data?: Record<string, unknown>) => log('info', message, data),
  error: (message: string, data?: Record<string, unknown>) => log('error', message, data),
};
