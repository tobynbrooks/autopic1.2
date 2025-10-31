import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type {
  ApiResponse,
  PaginatedResponse,
  TyreTransaction,
  User,
  UserStats,
} from "@/types";

type Fetcher = typeof fetch;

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

export class BackendClient {
  private readonly supabase: SupabaseClient;
  private readonly backendBaseUrl?: string;
  private readonly fetchImpl: Fetcher;

  readonly modules: BackendClientModules;

  constructor(config: BackendClientConfig) {
    this.supabase = createClient(config.supabaseUrl, config.supabasePublishableKey);
    this.backendBaseUrl = config.backendBaseUrl;
    this.fetchImpl = config.customFetch ?? fetch;

    const mockStore = createMockStore();

    this.modules = {
      auth: createAuthModule(this.supabase),
      users: createUsersModule(mockStore),
      rewards: createRewardsModule(mockStore),
      transactions: createTransactionsModule(mockStore),
      analytics: createAnalyticsModule(mockStore),
    };
  }

  get supabaseClient(): SupabaseClient {
    return this.supabase;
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

function createAuthModule(supabase: SupabaseClient) {
    return {
      async signInWithCredentials(email: string, password: string) {
        return supabase.auth.signInWithPassword({ email, password });
      },
      /**
       * TODO: implement sign-out logic including cookie/session cleanup.
       */
      async signOut() {
        await supabase.auth.signOut();
      },
    };
}

function createUsersModule(store: MockStore) {
  return {
    async getUsers(
      page: number = 1,
      pageSize: number = 10,
      search?: string,
    ): Promise<PaginatedResponse<User>> {
      await store.delay();

      let filtered = [...store.users];
      if (search) {
        const term = search.toLowerCase();
        filtered = filtered.filter(
          (user) =>
            user.name.toLowerCase().includes(term) ||
            user.email.toLowerCase().includes(term) ||
            user.carRegistration.toLowerCase().includes(term),
        );
      }

      const startIndex = (page - 1) * pageSize;
      const paginated = filtered.slice(startIndex, startIndex + pageSize);

      return {
        data: paginated,
        total: filtered.length,
        page,
        pageSize,
        totalPages: Math.ceil(filtered.length / pageSize),
      };
    },

    async getUser(userId: string): Promise<ApiResponse<User>> {
      await store.delay();

      const user = store.users.find((u) => u.id === userId);
      if (!user) {
        return { success: false, error: "User not found", data: null as unknown as User };
      }

      return { success: true, data: user };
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
