import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import * as Device from 'expo-device';
import * as Network from 'expo-network';

import { getSession } from './session';
import { logger } from './logger';
import { setContext, setTag } from './sentryFacade';

const OBSERVABILITY_TAGS = { feature: 'observability' } as const;

const setBaseScope = (): void => {
  const session = getSession();
  const expoConfig = Constants.expoConfig ?? undefined;

  setTag('app.session_id', session.id);
  setContext('session', {
    id: session.id,
    startedAt: session.startedAt,
  });

  if (expoConfig) {
    setContext('app', {
      name: expoConfig.name,
      slug: expoConfig.slug,
      version: expoConfig.version,
      iosBuildNumber: expoConfig.ios?.buildNumber,
      androidVersionCode: expoConfig.android?.versionCode,
    });
  }

  setContext('updates', {
    channel: Updates.channel ?? 'unknown',
    runtimeVersion: Updates.runtimeVersion ?? 'unknown',
    updateId: Updates.updateId ?? 'embedded',
    launchType: Updates.isEmbeddedLaunch ? 'embedded' : 'ota',
  });
};

const collectDeviceInfo = async (): Promise<void> => {
  try {
    const deviceContext = {
      brand: Device.brand,
      manufacturer: Device.manufacturer,
      modelName: Device.deviceName ?? Device.modelName,
      osName: Device.osName,
      osVersion: Device.osVersion,
      totalMemory: Device.totalMemory,
      isDevice: Device.isDevice,
    } as const;

    setContext('device', deviceContext);
  } catch (error) {
    logger.warn('Failed to collect device info', {
      tags: OBSERVABILITY_TAGS,
      context: {
        reason: error instanceof Error ? error.message : 'unknown',
      },
    });
  }
};

const collectNetworkInfo = async (): Promise<void> => {
  try {
    const state = await Network.getNetworkStateAsync();
    const networkState = state as Network.NetworkState & { details?: unknown };

    setContext('network', {
      type: networkState.type ?? 'UNKNOWN',
      isConnected: networkState.isConnected ?? null,
      isInternetReachable: networkState.isInternetReachable ?? null,
      details: networkState.details ?? null,
    });
  } catch (error) {
    logger.warn('Failed to collect network info', {
      tags: OBSERVABILITY_TAGS,
      context: {
        reason: error instanceof Error ? error.message : 'unknown',
      },
    });
  }
};

export const initializeObservability = async (): Promise<void> => {
  setBaseScope();
  await Promise.allSettled([collectDeviceInfo(), collectNetworkInfo()]);

  logger.info('Observability initialized', {
    tags: OBSERVABILITY_TAGS,
    context: {
      sessionId: getSession().id,
      runtimeVersion: Updates.runtimeVersion ?? 'unknown',
    },
  });
};
