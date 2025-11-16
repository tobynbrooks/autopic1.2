import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { logger } from '../observability';

import type { User } from '../types';
import {
  getBackendClient,
  type Session,
  type AuthChangeEvent,
  type SignUpWithProfileInput,
} from '../services/supabase';

type SignUpPayload = SignUpWithProfileInput;

const normalizeError = (error: unknown, fallbackMessage: string): Error => {
  if (error instanceof Error) {
    return error;
  }

  return new Error(fallbackMessage);
};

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
        const capturedError = normalizeError(error, 'Failed to load customer profile.');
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
        logger.error('Failed to load session', {
          category: 'auth',
          action: 'loadSession',
          error,
          context: {
            reason: error instanceof Error ? error.message : 'unknown',
          },
          tags: {
            feature: 'auth',
          },
        });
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
      throw normalizeError(error, 'Failed to restore authenticated session profile');
    } finally {
      setLoading(false);
    }
  }, [auth, fetchProfile]);

  useEffect(() => {
    loadSession().catch(error => {
      logger.error('Initial session load failed', {
        category: 'auth',
        action: 'initialSessionLoad',
        error,
        context: {
          reason: error instanceof Error ? error.message : 'unknown-error',
        },
        tags: {
          feature: 'auth',
        },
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
              logger.error('Auth state change profile fetch failed', {
                category: 'auth',
                action: 'onAuthStateChangeFetchProfile',
                error,
                context: {
                  reason: error instanceof Error ? error.message : 'unknown-error',
                },
                tags: {
                  feature: 'auth',
                },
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
      logger.info('Attempting sign-in', {
        category: 'auth',
        action: 'signIn',
        context: {
          email,
        },
        tags: {
          feature: 'auth',
        },
      });

      try {
        const { data, error } = await auth.signInWithCredentials(email, password);
        if (error) {
          throw normalizeError(error, 'Sign-in failed');
        }

        const nextSession = data.session ?? session;
        if (nextSession?.user?.id) {
          setSession(nextSession);
          await fetchProfile(nextSession.user.id);
        } else {
          await loadSession();
        }

        logger.info('User signed in', {
          category: 'auth',
          action: 'signInSuccess',
          context: {
            userId: nextSession?.user?.id ?? 'unknown',
          },
          tags: {
            feature: 'auth',
          },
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
      logger.info('Attempting sign-up', {
        category: 'auth',
        action: 'signUp',
        context: {
          email: payload.email,
        },
        tags: {
          feature: 'auth',
        },
      });

      try {
        const { data, error } = await auth.signUpWithProfile(payload);
        if (error) {
          throw normalizeError(error, 'Sign-up failed');
        }

        const nextSession = data.session ?? null;
        setSession(nextSession);

        if (nextSession?.user?.id) {
          await fetchProfile(nextSession.user.id);
          logger.info('User signed up', {
            category: 'auth',
            action: 'signUpSuccess',
            context: {
              userId: nextSession.user.id,
            },
            tags: {
              feature: 'auth',
            },
          });
        } else {
          // Session may be null when email confirmation is required
          setUser(null);
          logger.info('User sign-up pending verification', {
            category: 'auth',
            action: 'signUpPendingVerification',
            context: {
              email: payload.email,
            },
            tags: {
              feature: 'auth',
            },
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
    logger.info('Attempting sign-out', {
      category: 'auth',
      action: 'signOut',
      context: {
        userId: session?.user?.id ?? 'unknown',
      },
      tags: {
        feature: 'auth',
      },
    });

    try {
      await auth.signOut();
      logger.info('User signed out', {
        category: 'auth',
        action: 'signOutSuccess',
        context: {
          userId: session?.user?.id ?? 'unknown',
        },
        tags: {
          feature: 'auth',
        },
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
