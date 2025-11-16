import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';

const mockFacade = vi.hoisted(() => {
  const scopeHistory: Array<{
    setTag: ReturnType<typeof vi.fn>;
    setContext: ReturnType<typeof vi.fn>;
    setFingerprint: ReturnType<typeof vi.fn>;
  }> = [];

  const addBreadcrumb = vi.fn();
  const captureException = vi.fn();
  const captureMessage = vi.fn();

  return { addBreadcrumb, captureException, captureMessage, scopeHistory, withScope: vi.fn() };
});

vi.mock('../sentryFacade', () => ({
  addBreadcrumb: mockFacade.addBreadcrumb,
  captureException: mockFacade.captureException,
  captureMessage: mockFacade.captureMessage,
  withScope: (callback: (scope: any) => void) => {
    const scope = {
      setTag: vi.fn(),
      setContext: vi.fn(),
      setFingerprint: vi.fn(),
    };
    mockFacade.scopeHistory.push(scope);
    callback(scope);
  },
}));

import { logger } from '../logger';

const getLatestScope = () =>
  mockFacade.scopeHistory[mockFacade.scopeHistory.length - 1];

describe('logger', () => {
  beforeEach(() => {
    mockFacade.scopeHistory.length = 0;
    mockFacade.addBreadcrumb.mockClear();
    mockFacade.captureException.mockClear();
    mockFacade.captureMessage.mockClear();
    (globalThis as any).__DEV__ = false;
  });

  afterEach(() => {
    (globalThis as any).__DEV__ = undefined;
  });

  it('captures info logs with sanitized context when sendEvent is true', () => {
    logger.info('Profile updated', {
      category: 'profile',
      action: 'update',
      context: {
        email: 'someone@example.com',
        token: 'abc123',
        nested: { status: 'ok' },
      },
      tags: {
        feature: 'profile',
      },
      sendEvent: true,
    });

    expect(mockFacade.addBreadcrumb).toHaveBeenCalledTimes(1);
    expect(mockFacade.addBreadcrumb).toHaveBeenCalledWith({
      category: 'profile',
      message: 'Profile updated',
      level: 'info',
      data: {
        email: 'someone@example.com',
        token: 'abc123',
        nested: { status: 'ok' },
      },
    });

    expect(mockFacade.captureException).not.toHaveBeenCalled();
    expect(mockFacade.captureMessage).toHaveBeenCalledTimes(1);
    expect(mockFacade.captureMessage).toHaveBeenCalledWith('update: Profile updated', 'info');

    const latestScope = getLatestScope();
    expect(latestScope.setTag).toHaveBeenCalledWith('log.category', 'profile');
    expect(latestScope.setContext).toHaveBeenCalledWith('log.context', {
      email: 'someone@example.com',
      token: 'abc123',
      nested: { status: 'ok' },
    });
  });

  it('captures errors via captureException without captureMessage', () => {
    const error = new Error('Boom');

    logger.error('Boom happened', {
      category: 'profile',
      action: 'save',
      error,
      context: {
        sensitiveToken: 'abc',
      },
    });

    expect(mockFacade.captureException).toHaveBeenCalledTimes(1);
    expect(mockFacade.captureException.mock.calls[0][0]).toBe(error);
    expect(mockFacade.captureMessage).not.toHaveBeenCalled();

    const latestScope = getLatestScope();
    expect(latestScope.setTag).toHaveBeenCalledWith('log.action', 'save');
  });
});
