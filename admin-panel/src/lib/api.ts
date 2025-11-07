import { createBrowserClient, createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import type { SupabaseClient, AuthChangeEvent, Session } from "@supabase/supabase-js";
import type { Database } from "../../../shared/types";
type CustomerRow = Database["public"]["Tables"]["customers"]["Row"];

import type {
  ApiResponse,
  PaginatedResponse,
  TyreTransaction,
  User,
  UserStats,
} from "@/types";

type Fetcher = typeof fetch;

function toUser(row: CustomerRow): User {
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

    const mockStore = createMockStore();

    this.modules = {
      auth: createAuthModule(this),
      users: createUsersModule(this),
      rewards: createRewardsModule(mockStore),
      transactions: createTransactionsModule(mockStore),
      analytics: createAnalyticsModule(mockStore),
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
    if (!this.backendBaseUrl) {
      throw new Error("Backend base URL is not configured");
    }

    const url = new URL(path, this.backendBaseUrl);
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

type MockStore = {
  users: User[];
  transactions: TyreTransaction[];
  delay: (ms?: number) => Promise<void>;
};

function createMockStore(): MockStore {
  const users: User[] = [
    {
      id: "mock-user-1",
      email: "user@example.com",
      name: "John Doe",
      firstName: "John",
      lastName: "Doe",
      carRegistration: "ABC123",
      tyres: 8,
      createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
      notificationsEnabled: true,
    },
    {
      id: "mock-user-2",
      email: "jane@example.com",
      name: "Jane Smith",
      firstName: "Jane",
      lastName: "Smith",
      carRegistration: "XYZ789",
      tyres: 15,
      createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      notificationsEnabled: false,
    },
    {
      id: "mock-user-3",
      email: "mike@example.com",
      name: "Mike Johnson",
      firstName: "Mike",
      lastName: "Johnson",
      carRegistration: "DEF456",
      tyres: 3,
      createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      notificationsEnabled: true,
    },
  ];

  const transactions: TyreTransaction[] = [
    {
      id: "1",
      userId: "mock-user-1",
      amount: 5,
      type: "earned",
      description: "Car service visit",
      createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "2",
      userId: "mock-user-1",
      amount: 3,
      type: "earned",
      description: "MOT check",
      createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "3",
      userId: "mock-user-2",
      amount: 10,
      type: "earned",
      description: "Tyre replacement",
      createdAt: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "4",
      userId: "mock-user-2",
      amount: 5,
      type: "redeemed",
      description: "Discount applied",
      createdAt: new Date(Date.now() - 96 * 60 * 60 * 1000).toISOString(),
    },
  ];

  const delay = (ms: number = 500) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  return { users, transactions, delay };
}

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

      const users = (data ?? []).map(toUser);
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

      return { success: true, data: toUser(data) };
    },
  };
}

function createRewardsModule(store: MockStore) {
  return {
    async updateUserPoints(
      userId: string,
      amount: number,
      description: string,
    ): Promise<ApiResponse<User>> {
      await store.delay();

      const userIndex = store.users.findIndex((user) => user.id === userId);
      if (userIndex === -1) {
        return { success: false, error: "User not found", data: null as unknown as User };
      }

      const user = store.users[userIndex];
      const newBalance = Math.max(0, user.tyres + amount);

      const updatedUser: User = {
        ...user,
        tyres: newBalance,
        updatedAt: new Date().toISOString(),
      };

      store.users[userIndex] = updatedUser;

      const transaction: TyreTransaction = {
        id: `transaction-${Date.now()}`,
        userId,
        amount: Math.abs(amount),
        type: amount > 0 ? "earned" : "redeemed",
        description,
        createdAt: new Date().toISOString(),
        metadata: { addedByAdmin: true },
      };

      store.transactions.unshift(transaction);

      return { success: true, data: updatedUser };
    },
  };
}

function createTransactionsModule(store: MockStore) {
  return {
    async getUserTransactions(userId: string): Promise<ApiResponse<TyreTransaction[]>> {
      await store.delay();

      const transactions = store.transactions
        .filter((transaction) => transaction.userId === userId)
        .sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );

      return { success: true, data: transactions };
    },

    async getAllTransactions(
      page: number = 1,
      pageSize: number = 20,
    ): Promise<PaginatedResponse<TyreTransaction & { userName: string }>> {
      await store.delay();

      const transactionsWithUsers = store.transactions
        .map((transaction) => {
          const user = store.users.find((u) => u.id === transaction.userId);
          return {
            ...transaction,
            userName: user?.name ?? "Unknown User",
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const startIndex = (page - 1) * pageSize;
      const paginated = transactionsWithUsers.slice(startIndex, startIndex + pageSize);

      return {
        data: paginated,
        total: transactionsWithUsers.length,
        page,
        pageSize,
        totalPages: Math.ceil(transactionsWithUsers.length / pageSize),
      };
    },
  };
}

function createAnalyticsModule(store: MockStore) {
  return {
    async getUserStats(): Promise<ApiResponse<UserStats>> {
      await store.delay();

      const totalUsers = store.users.length;
      const activeUsers = store.users.filter(
        (user) => new Date(user.updatedAt).getTime() > Date.now() - 30 * 24 * 60 * 60 * 1000,
      ).length;

      const totalTyresEarned = store.transactions
        .filter((transaction) => transaction.type === "earned")
        .reduce((sum, transaction) => sum + transaction.amount, 0);

      const totalTyresRedeemed = store.transactions
        .filter((transaction) => transaction.type === "redeemed")
        .reduce((sum, transaction) => sum + transaction.amount, 0);

      const averageTyresPerUser =
        totalUsers > 0
          ? store.users.reduce((sum, user) => sum + user.tyres, 0) / totalUsers
          : 0;

      const stats: UserStats = {
        totalUsers,
        activeUsers,
        totalTyresEarned,
        totalTyresRedeemed,
        averageTyresPerUser: Math.round(averageTyresPerUser * 100) / 100,
      };

      return { success: true, data: stats };
    },
  };
}

export type AuthModule = ReturnType<typeof createAuthModule>;
export type UsersModule = ReturnType<typeof createUsersModule>;
export type RewardsModule = ReturnType<typeof createRewardsModule>;
export type TransactionsModule = ReturnType<typeof createTransactionsModule>;
export type AnalyticsModule = ReturnType<typeof createAnalyticsModule>;
