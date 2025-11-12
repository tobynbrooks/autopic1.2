import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import AppNavigator from './src/navigation/AppNavigator';
import { AuthProvider } from './src/contexts/AuthContext';
import * as Sentry from '@sentry/react-native';
import {
  DevPanelProvider,
  DevPanel,
  DevPanelRegistry,
  sendSentryTestLog as sendSentryTestLogFromUtil,
} from './src/devpanel';

const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;


if (!sentryDsn) {
  throw new Error(
    'SENTRY_DSN environment variable is not set. The app cannot start without a valid Sentry DSN.',
  );
}

Sentry.init({
  dsn: sentryDsn,
  enableLogs: true,

  // Adds more context data to events (IP address, cookies, user, etc.)
  // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: true,

  // Configure Session Replay
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1,
  integrations: [
    Sentry.consoleLoggingIntegration({ levels: ['log', 'warn', 'error'] }),
    Sentry.mobileReplayIntegration(),
    Sentry.feedbackIntegration(),
  ],

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

export const sendSentryTestLog = sendSentryTestLogFromUtil;

export default Sentry.wrap(function App() {
  return (
    <DevPanelProvider>
      <AuthProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <NavigationContainer>
            <AppNavigator />
            <StatusBar style="light" backgroundColor="#00704A" />
          </NavigationContainer>
          <DevPanelRegistry />
          <DevPanel />
        </GestureHandlerRootView>
      </AuthProvider>
    </DevPanelProvider>
  );
});