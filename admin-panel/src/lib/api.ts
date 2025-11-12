import { createBrowserClient, createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import type { SupabaseClient, AuthChangeEvent, Session } from "@supabase/supabase-js";
import type { Database } from "../../../shared/types";

import type {
  ApiResponse,
  PaginatedResponse,
  TransactionMetadata,
  TyreTransaction,
  User,
  UserStats,
} from "@/types";

type Fetcher = typeof fetch;
type CustomerRow = Database["public"]["Tables"]["customers"]["Row"];
type TyreTransactionRow = Database["public"]["Tables"]["tyre_transactions"]["Row"] & {
  customers?: unknown;
};
export function mapCustomerRowToUser(row: CustomerRow): User {
  const fullName = [row.firstname, row.lastname]
    .filter(Boolean)
    .join(" ")
    .trim();

  return {
    id: row.id,
    email: row.email,
    name: fullName || row.firstname || row.lastname || row.email,
    firstName: row.firstname,
    lastName: row.lastname,
    carRegistration: row.car_registration,
    tyres: row.tyres_balance,
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
    notificationsEnabled: row.notifications_enabled ?? false,
  };
}

export function mapTransactionRowToTyreTransaction(row: TyreTransactionRow): TyreTransaction {
  const type = row.delta >= 0 ? "earned" : "redeemed";

  return {
    id: row.id,
    userId: row.customer_id,
    amount: Math.abs(row.delta),
    type,
    description: row.reason,
    createdAt: row.created_at,
    metadata: (row.metadata as TransactionMetadata | undefined) ?? undefined,
  };
}

function createRewardsModule(backend: BackendClient) {
  return {
    async updateUserPoints(
      userId: string,
      amount: number,
      description: string,
      options?: { metadata?: TransactionMetadata },
    ): Promise<ApiResponse<User>> {
      if (!userId) {
        return { success: false, error: "User ID is required", data: null };
      }

      if (!amount || Number.isNaN(amount)) {
        return { success: false, error: "Amount must be a non-zero number", data: null };
      }

      if (!description?.trim()) {
        return { success: false, error: "Description is required", data: null };
      }

      const response = await backend.request<ApiResponse<User>>("/api/rewards/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, amount, description, metadata: options?.metadata }),
      });

      return response;
    },

    async fetchUser(userId: string): Promise<ApiResponse<User>> {
      return backend.modules.users.getUser(userId);
    },
  };
}

function createTransactionsModule(backend: BackendClient) {
  return {
    async getUserTransactions(userId: string): Promise<ApiResponse<TyreTransaction[]>> {
      if (!userId) {
        return { success: false, error: "User ID is required", data: null };
      }

      const params = new URLSearchParams({ userId });
      return backend.request<ApiResponse<TyreTransaction[]>>(
        `/api/transactions/user?${params.toString()}`,
      );
    },

    async getAllTransactions(
      page: number = 1,
      pageSize: number = 20,
    ): Promise<PaginatedResponse<TyreTransaction & { userName: string }>> {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });

      return backend.request<PaginatedResponse<TyreTransaction & { userName: string }>>(
        `/api/transactions?${params.toString()}`,
      );
    },
  };
}

function createAnalyticsModule(backend: BackendClient) {
  return {
    async getUserStats(): Promise<ApiResponse<UserStats>> {
      return backend.request<ApiResponse<UserStats>>("/api/analytics/user-stats");
    },
  };
}

export type BackendClientConfig = {
  supabaseUrl: string;
  supabasePublishableKey: string;
  /** Base URL for non-Supabase backend endpoints (e.g., REST services). */
  backendBaseUrl?: string;
  /** Optional custom fetch implementation (useful for testing). */
  customFetch?: Fetcher;
};

export type BackendClientModules = {
  auth: ReturnType<typeof createAuthModule>;
  users: ReturnType<typeof createUsersModule>;
  rewards: ReturnType<typeof createRewardsModule>;
  transactions: ReturnType<typeof createTransactionsModule>;
  analytics: ReturnType<typeof createAnalyticsModule>;
};

export type AuthEvent = AuthChangeEvent | "SIGNED_OUT" | "USER_DELETED";

export class BackendClient {
  private readonly supabaseUrl: string;
  private readonly supabaseKey: string;
  private readonly backendBaseUrl?: string;
  private readonly fetchImpl: Fetcher;
  private browserSupabase: SupabaseClient<Database> | null = null;

  readonly modules: BackendClientModules;

  constructor(config: BackendClientConfig) {
    this.supabaseUrl = config.supabaseUrl;
    this.supabaseKey = config.supabasePublishableKey;
    this.backendBaseUrl = config.backendBaseUrl;
    this.fetchImpl = config.customFetch ?? fetch;

    this.modules = {
      auth: createAuthModule(this),
      users: createUsersModule(this),
      rewards: createRewardsModule(this),
      transactions: createTransactionsModule(this),
      analytics: createAnalyticsModule(this),
    };
  }

  getBrowserSupabase(): SupabaseClient<Database> {
    if (typeof window === "undefined") {
      throw new Error("Browser Supabase client requested on the server");
    }

    if (!this.browserSupabase) {
      this.browserSupabase = createBrowserClient(this.supabaseUrl, this.supabaseKey);
    }

    return this.browserSupabase;
  }

  createServerSupabase(cookies: CookieMethodsServer): SupabaseClient<Database> {
    return createServerClient(this.supabaseUrl, this.supabaseKey, {
      cookies,
    });
  }

  async syncAuthEvent(event: AuthEvent, session: Session | null): Promise<void> {
    if (typeof window === "undefined" || event === "INITIAL_SESSION") {
      return;
    }

    const target = this.resolveUrl("/api/auth/callback");

    try {
      await this.fetchImpl(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ event, session }),
      });
    } catch (error) {
      console.error("Failed to sync auth state", error);
    }
  }

  private resolveUrl(path: string): string {
    if (/^https?:\/\//.test(path)) {
      return path;
    }

    if (typeof window !== "undefined") {
      return path;
    }

    if (!this.backendBaseUrl) {
      return path;
    }

    return new URL(path, this.backendBaseUrl).toString();
  }

  /**
   * Generic HTTP helper for REST-like backend endpoints.
   * Supabase should be used directly via `this.supabase` when possible.
   */
  async request<TResponse>(path: string, init?: RequestInit): Promise<TResponse> {
    const url = this.resolveUrl(path);
    const response = await this.fetchImpl(url, init);

    if (!response.ok) {
      // TODO: replace with domain-specific error handling.
      throw new Error(`Backend request failed: ${response.status} ${response.statusText}`);
    }

    // TODO: apply schema validation if needed.
    return (await response.json()) as TResponse;
  }
}

/**
 * Lazily instantiate a singleton backend client using environment variables.
 * Use `override` to provide alternative configuration in tests or edge cases.
 */
export const getBackendClient = (() => {
  let instance: BackendClient | null = null;

  return (override?: Partial<BackendClientConfig>): BackendClient => {
    if (instance && !override) {
      return instance;
    }

    const config: BackendClientConfig = {
      supabaseUrl: override?.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      supabasePublishableKey:
        override?.supabasePublishableKey ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
      backendBaseUrl: override?.backendBaseUrl ?? process.env.NEXT_PUBLIC_BACKEND_BASE_URL,
      customFetch: override?.customFetch,
    };

    if (!config.supabaseUrl || !config.supabasePublishableKey) {
      throw new Error("Supabase configuration is missing. Check environment variables.");
    }

    instance = new BackendClient(config);
    return instance;
  };
})();

function createAuthModule(backend: BackendClient) {
  return {
    async signInWithCredentials(email: string, password: string) {
      const supabase = backend.getBrowserSupabase();
      return supabase.auth.signInWithPassword({ email, password });
    },
    async signOut() {
      const supabase = backend.getBrowserSupabase();
      await supabase.auth.signOut();
    },
    startAuthListener(
      onChange?: (event: AuthEvent, session: Session | null) => void,
    ): (() => void) {
      const supabase = backend.getBrowserSupabase();

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        const authEvent = event as AuthEvent;
        onChange?.(authEvent, session);
        void backend.syncAuthEvent(authEvent, session);
      });

      return () => {
        subscription.unsubscribe();
      };
    },
    async syncAuthState(event: AuthEvent, session: Session | null) {
      await backend.syncAuthEvent(event, session);
    },
    createServerClient(cookies: CookieMethodsServer) {
      return backend.createServerSupabase(cookies);
    },
    async applyServerAuthEvent(
      event: AuthEvent,
      session: Session | null,
      cookies: CookieMethodsServer,
    ) {
      const supabase = backend.createServerSupabase(cookies);

      if (event === "SIGNED_OUT" || event === "USER_DELETED") {
        await supabase.auth.signOut();
        return;
      }

      if (session?.access_token && session?.refresh_token) {
        await supabase.auth.setSession({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
        });
      }
    },
    getBrowserClient() {
      return backend.getBrowserSupabase();
    },
  };
}

function createUsersModule(backend: BackendClient) {
  const getSupabaseClient = () => {
    if (typeof window === "undefined") {
      throw new Error("Users module requires a browser context");
    }

    return backend.getBrowserSupabase();
  };

  return {
    async getUsers(
      page: number = 1,
      pageSize: number = 10,
      search?: string,
    ): Promise<PaginatedResponse<User>> {
      const supabase = getSupabaseClient();
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      let query = supabase
        .from("customers")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);

      const trimmedSearch = search?.trim();
      if (trimmedSearch) {
        const term = `%${trimmedSearch}%`;
        query = query.or(
          [
            `firstname.ilike.${term}`,
            `lastname.ilike.${term}`,
            `email.ilike.${term}`,
            `car_registration.ilike.${term}`,
          ].join(","),
        );
      }

      const { data, error, count } = await query;

      if (error) {
        throw new Error(`Failed to load customers: ${error.message}`);
      }

      const users = (data ?? []).map(mapCustomerRowToUser);
      const total = count ?? users.length;

      return {
        data: users,
        total,
        page,
        pageSize,
        totalPages: total > 0 ? Math.ceil(total / pageSize) : 0,
      };
    },

    async getUser(userId: string): Promise<ApiResponse<User>> {
      if (!userId) {
        return { success: false, error: "User ID is required", data: null };
      }

      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        return { success: false, error: error.message, data: null };
      }

      if (!data) {
        return { success: false, error: "User not found", data: null };
      }

      return { success: true, data: mapCustomerRowToUser(data) };
    },
  };
}
export type AuthModule = ReturnType<typeof createAuthModule>;
export type UsersModule = ReturnType<typeof createUsersModule>;
