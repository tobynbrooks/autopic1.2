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
const sentryEnvironment = process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? 'production';

if (sentryDsn) {
  try {
    Sentry.init({
      dsn: sentryDsn,
      debug: __DEV__,
      environment: sentryEnvironment,

      // Adds more context data to events (IP address, cookies, user, etc.)
      // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
      sendDefaultPii: true,

      // uncomment the line below to enable Spotlight (https://spotlightjs.com)
      // spotlight: __DEV__,
    });
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to initialize Sentry', error);
    }
  }
} else if (__DEV__) {
  console.warn('Sentry is disabled because EXPO_PUBLIC_SENTRY_DSN is not set.');
}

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