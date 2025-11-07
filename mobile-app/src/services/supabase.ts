// Supabase mobile backend client mirroring the admin-panel implementation
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createClient,
  type SupabaseClient,
  type Session,
  type AuthChangeEvent,
} from '@supabase/supabase-js';

import type { Database } from '../../../shared/types';
import type { User } from '../types';

type CustomerInsert = Database['public']['Tables']['customers']['Insert'];

type CustomerRow = Database['public']['Tables']['customers']['Row'];

type BackendClientConfig = {
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseFunctionsUrl: string;
};

export type SignUpWithProfileInput = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  carRegistration: string;
  notificationsEnabled: boolean;
};

function toUser(row: CustomerRow): User {
  const fullName = [row.firstname, row.lastname]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    id: row.id,
    email: row.email,
    name: fullName || row.firstname || row.lastname || row.email,
    firstName: row.firstname,
    lastName: row.lastname,
    carRegistration: row.car_registration,
    tyres: row.tyres_balance ?? 0,
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? row.created_at ?? new Date().toISOString(),
    notificationsEnabled: row.notifications_enabled ?? false,
  };
}

function createAuthModule(
  supabase: SupabaseClient<Database>,
  options: { functionsUrl: string; publishableKey: string },
) {
  const { functionsUrl, publishableKey } = options;
  const baseUrl = functionsUrl.replace(/\/?$/, '');
  const signupEndpoint = `${baseUrl}/signup-customer`;

  const invokeSignupFunction = async (payload: SignUpWithProfileInput): Promise<void> => {
    const response = await fetch(signupEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${publishableKey}`,
        apikey: publishableKey,
      },
      body: JSON.stringify({
        email: payload.email,
        password: payload.password,
        firstName: payload.firstName,
        lastName: payload.lastName,
        carRegistration: payload.carRegistration,
        notificationsEnabled: payload.notificationsEnabled,
      }),
    });

    const rawBody = await response.text();
    let parsedBody: unknown = null;
    if (rawBody) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = rawBody;
      }
    }

    if (!response.ok) {
      const message =
        (typeof parsedBody === 'object' && parsedBody !== null && 'error' in parsedBody
          ? String((parsedBody as { error?: unknown }).error)
          : undefined) ??
        (typeof parsedBody === 'object' && parsedBody !== null && 'message' in parsedBody
          ? String((parsedBody as { message?: unknown }).message)
          : undefined) ??
        `Failed to create customer (HTTP ${response.status})`;

      const error = new Error(message);
      (error as Error & { status?: number }).status = response.status;
      throw error;
    }
  };

  return {
    signInWithCredentials(email: string, password: string) {
      return supabase.auth.signInWithPassword({ email, password });
    },
    async signUpWithProfile(payload: SignUpWithProfileInput) {
      await invokeSignupFunction(payload);
      return supabase.auth.signInWithPassword({
        email: payload.email,
        password: payload.password,
      });
    },
    signOut() {
      return supabase.auth.signOut();
    },
    getSession() {
      return supabase.auth.getSession();
    },
    resetPasswordForEmail(email: string) {
      return supabase.auth.resetPasswordForEmail(email);
    },
    onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        callback(event, session);
      });

      return () => {
        subscription.unsubscribe();
      };
    },
  };
}

function createCustomersModule(supabase: SupabaseClient<Database>) {
  const createProfile = async (payload: CustomerInsert): Promise<User> => {
    const { data, error } = await supabase
      .from('customers')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      throw error;
    }

    return toUser(data);
  };

  const getProfile = async (userId: string): Promise<User | null> => {
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data ? toUser(data) : null;
  };

  const updateProfile = async (
    userId: string,
    updates: Partial<Pick<User, 'firstName' | 'lastName' | 'carRegistration' | 'notificationsEnabled'>>,
  ): Promise<User | null> => {
    const payload: Partial<CustomerRow> = {};

    if (updates.firstName !== undefined) {
      payload.firstname = updates.firstName;
    }
    if (updates.lastName !== undefined) {
      payload.lastname = updates.lastName;
    }
    if (updates.carRegistration !== undefined) {
      payload.car_registration = updates.carRegistration;
    }
    if (updates.notificationsEnabled !== undefined) {
      payload.notifications_enabled = updates.notificationsEnabled;
    }

    if (Object.keys(payload).length === 0) {
      return getProfile(userId);
    }

    const { data, error } = await supabase
      .from('customers')
      .update(payload)
      .eq('id', userId)
      .select('*')
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data ? toUser(data) : null;
  };

  return {
    createProfile,
    getProfile,
    updateProfile,
  };
}

type AuthModule = ReturnType<typeof createAuthModule>;
type CustomersModule = ReturnType<typeof createCustomersModule>;

export type MobileBackendClientModules = {
  auth: AuthModule;
  customers: CustomersModule;
};

class MobileBackendClient {
  private readonly supabase: SupabaseClient<Database>;
  readonly modules: MobileBackendClientModules;

  constructor(config: BackendClientConfig) {
    this.supabase = createClient<Database>(config.supabaseUrl, config.supabasePublishableKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });

    this.modules = {
      auth: createAuthModule(this.supabase, {
        functionsUrl: config.supabaseFunctionsUrl,
        publishableKey: config.supabasePublishableKey,
      }),
      customers: createCustomersModule(this.supabase),
    };
  }
}

export const getBackendClient = (() => {
  let instance: MobileBackendClient | null = null;

  return (override?: Partial<BackendClientConfig>): MobileBackendClient => {
    if (instance && !override) {
      return instance;
    }

    const config: BackendClientConfig = {
      supabaseUrl:
        override?.supabaseUrl ??
        process.env.EXPO_PUBLIC_SUPABASE_URL ??
        process.env.PUBLIC_SUPABASE_URL ??
        '',
      supabasePublishableKey:
        override?.supabasePublishableKey ??
        process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
        process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
        '',
      supabaseFunctionsUrl:
        override?.supabaseFunctionsUrl ??
        process.env.EXPO_PUBLIC_SUPABASE_FUNCTIONS_URL ??
        process.env.PUBLIC_SUPABASE_FUNCTIONS_URL ??
        '',
    };

    if (!config.supabaseUrl || !config.supabasePublishableKey || !config.supabaseFunctionsUrl) {
      throw new Error(
        'Supabase configuration is missing. Ensure Supabase URL, publishable key, and functions URL are set.',
      );
    }

    instance = new MobileBackendClient(config);
    return instance;
  };
})();

export type { Session, AuthChangeEvent } from '@supabase/supabase-js';