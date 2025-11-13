import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import * as Sentry from '@sentry/react-native';
import { sentryLogger } from '../utils/sentryLogger';

import type { User } from '../types';
import {
  getBackendClient,
  type Session,
  type AuthChangeEvent,
  type SignUpWithProfileInput,
} from '../services/supabase';

type SignUpPayload = SignUpWithProfileInput;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isAuthenticated: boolean;
  hasCompletedOnboarding: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (payload: SignUpPayload) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const backend = useMemo(() => getBackendClient(), []);
  const { auth, customers } = backend.modules;
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchProfile = useCallback(
    async (userId: string): Promise<User> => {
      try {
        const profile = await customers.getProfile(userId);

        if (!profile) {
          throw new Error('Customer profile is missing for this account.');
        }

        setUser(profile);
        return profile;
      } catch (error) {
        const capturedError =
          error instanceof Error ? error : new Error('Failed to load customer profile.');

        Sentry.captureException(capturedError, {
          level: 'error',
          tags: { action: 'fetchProfile' },
          contexts: {
            auth: {
              userId,
            },
          },
        });

        setUser(null);
        throw capturedError;
      }
    },
    [customers],
  );

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await auth.getSession();
      if (error) {
        console.error('Failed to load session', error);
        setSession(null);
        setUser(null);
        return;
      }

      const currentSession = data.session;
      setSession(currentSession);

      if (currentSession?.user?.id) {
        await fetchProfile(currentSession.user.id);
      } else {
        setUser(null);
      }
    } catch (error) {
      sentryLogger.error('Failed to restore authenticated session profile', {
        error: error instanceof Error ? error.message : 'unknown-error',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  }, [auth, fetchProfile]);

  useEffect(() => {
    loadSession().catch((error) => {
      sentryLogger.error('Initial session load failed', {
        error: error instanceof Error ? error.message : 'unknown-error',
      });
    });

    const unsubscribe = auth.onAuthStateChange(async (event, nextSession) => {
      switch (event as AuthChangeEvent | 'USER_DELETED') {
        case 'SIGNED_IN':
        case 'TOKEN_REFRESHED':
        case 'INITIAL_SESSION':
          setSession(nextSession);
          if (nextSession?.user?.id) {
            try {
              await fetchProfile(nextSession.user.id);
            } catch (error) {
              sentryLogger.error('Auth state change profile fetch failed', {
                error: error instanceof Error ? error.message : 'unknown-error',
              });
            }
          }
          break;
        case 'SIGNED_OUT':
        case 'USER_DELETED':
        default:
          setSession(null);
          setUser(null);
          break;
      }
    });

    return () => {
      unsubscribe();
    };
  }, [auth, fetchProfile, loadSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setLoading(true);
      sentryLogger.info('Attempting sign-in', { email });

      try {
        const { data, error } = await auth.signInWithCredentials(email, password);
        if (error) {
          Sentry.captureException(error, {
            level: 'error',
            tags: { action: 'signIn' },
            contexts: {
              auth: {
                status: 'error',
                email,
              },
            },
          });
          sentryLogger.error('Sign-in failed', {
            email,
            error: error.message,
          });
          throw error;
        }

        const nextSession = data.session ?? session;
        if (nextSession?.user?.id) {
          setSession(nextSession);
          await fetchProfile(nextSession.user.id);
        } else {
          await loadSession();
        }

        sentryLogger.info('User signed in', {
          action: 'signIn',
          userId: nextSession?.user?.id ?? 'unknown',
        });
      } finally {
        setLoading(false);
      }
    },
    [auth, fetchProfile, loadSession, session],
  );

  const signUp = useCallback(
    async (payload: SignUpPayload) => {
      setLoading(true);
      sentryLogger.info('Attempting sign-up', { email: payload.email });

      try {
        const { data, error } = await auth.signUpWithProfile(payload);
        if (error) {
          Sentry.captureException(error, {
            level: 'error',
            tags: { action: 'signUp' },
            contexts: {
              auth: {
                status: 'error',
                email: payload.email,
              },
            },
          });
          sentryLogger.error('Sign-up failed', {
            email: payload.email,
            error: error.message,
          });
          throw error;
        }

        const nextSession = data.session ?? null;
        setSession(nextSession);

        if (nextSession?.user?.id) {
          await fetchProfile(nextSession.user.id);
          sentryLogger.info('User signed up', {
            action: 'signUp',
            userId: nextSession.user.id,
          });
        } else {
          // Session may be null when email confirmation is required
          setUser(null);
          sentryLogger.info('User sign-up pending verification', {
            action: 'signUp',
            status: 'pending-verification',
            email: payload.email,
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [auth, fetchProfile],
  );

  const signOut = useCallback(async () => {
    setLoading(true);
    sentryLogger.info('Attempting sign-out', { userId: session?.user?.id ?? 'unknown' });

    try {
      await auth.signOut();
      sentryLogger.info('User signed out', {
        action: 'signOut',
        userId: session?.user?.id ?? 'unknown',
      });
    } finally {
      setSession(null);
      setUser(null);
      setLoading(false);
    }
  }, [auth, session]);

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) {
      setUser(null);
      return;
    }

    await fetchProfile(session.user.id);
  }, [fetchProfile, session]);

  const isAuthenticated = Boolean(session && user);
  const hasCompletedOnboarding = Boolean(
    user?.firstName && user?.lastName && user?.carRegistration,
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        isAuthenticated,
        hasCompletedOnboarding,
        signIn,
        signUp,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
