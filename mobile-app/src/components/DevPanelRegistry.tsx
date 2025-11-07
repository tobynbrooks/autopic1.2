import { useEffect } from 'react';

import { useDevPanel } from '../hooks/useDevPanel';
import {
  sendDevLog,
  addDevBreadcrumb,
  runDevTrace,
  captureDevError,
  sendSentryTestLog,
} from '../utils/devSentry';
import { useAuth } from '../contexts/AuthContext';

const DevPanelRegistry = () => {
  const registerAction = useDevPanel();
  const { signOut } = useAuth();

  useEffect(() => {
    if (!__DEV__) {
      return;
    }

    if (!signOut) {
      return;
    }

    const unregisters = [
      registerAction({
        id: 'auth/sign-out',
        label: 'Sign Out',
        group: 'Authentication',
        run: () => {
          void signOut();
        },
      }),
      registerAction({
        id: 'sentry/send-log',
        label: 'Sentry: Send Structured Log',
        group: 'Sentry Diagnostics',
        run: () => {
          sendDevLog();
        },
      }),
      registerAction({
        id: 'sentry/console-log',
        label: 'Sentry: Console Log (capture)',
        group: 'Sentry Diagnostics',
        run: () => {
          sendSentryTestLog('Dev panel console log');
        },
      }),
      registerAction({
        id: 'sentry/breadcrumb',
        label: 'Sentry: Add Breadcrumb',
        group: 'Sentry Diagnostics',
        run: () => {
          addDevBreadcrumb();
        },
      }),
      registerAction({
        id: 'sentry/trace',
        label: 'Sentry: Run Trace',
        group: 'Sentry Diagnostics',
        run: () => runDevTrace(),
      }),
      registerAction({
        id: 'sentry/error',
        label: 'Sentry: Capture Error',
        group: 'Sentry Diagnostics',
        run: () => {
          captureDevError();
        },
      }),
    ];

    return () => {
      unregisters.forEach(unregister => unregister());
    };
  }, [registerAction, signOut]);

  return null;
};

export default DevPanelRegistry;
