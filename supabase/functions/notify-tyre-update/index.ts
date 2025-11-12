import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/v135/@supabase/supabase-js@2.48.0?target=deno";
import type { Database } from "../../../shared/types.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const safeGetEnv = (key: string): string | undefined => {
  try {
    return Deno.env.get(key) ?? undefined;
  } catch {
    return undefined;
  }
};

const sentryDsn = safeGetEnv("SENTRY_DSN");
const sentryEnvironment = safeGetEnv("SENTRY_ENVIRONMENT");
const sentryRelease = safeGetEnv("SENTRY_RELEASE");
const SENTRY_FLUSH_TIMEOUT = 2000;

type SentryModule = typeof import("https://deno.land/x/sentry@7.114.0/mod.ts");
let Sentry: SentryModule | null = null;

try {
  if (sentryDsn) {
    Sentry = await import("https://deno.land/x/sentry@7.114.0/mod.ts");
  }
} catch (error) {
  console.warn(
    "Sentry SDK unavailable for notify-tyre-update; continuing without Sentry instrumentation.",
    error,
  );
}

const sentryEnabled = Boolean(sentryDsn && Sentry);

if (sentryEnabled && Sentry) {
  Sentry.init({
    dsn: sentryDsn!,
    tracesSampleRate: 0,
    environment: sentryEnvironment,
    release: sentryRelease,
  });
}

const withSentryScope = (callback: (scope: SentryModule["Scope"]) => void) => {
  if (!sentryEnabled || !Sentry) {
    return;
  }
  Sentry.withScope((scope: SentryModule["Scope"]) => {
    scope.setTag("edge_function", "notify-tyre-update");
    callback(scope);
  });
};

const captureException = async (message: string, error: unknown, extras?: Record<string, unknown>) => {
  console.error(message, error);
  if (!sentryEnabled || !Sentry) {
    return;
  }
  withSentryScope((scope) => {
    scope.setExtra("context_message", message);
    if (extras) {
      for (const [key, value] of Object.entries(extras)) {
        scope.setExtra(key, value);
      }
    }
    scope.setExtra("error_detail", error instanceof Error ? error.message : String(error));
    Sentry!.captureException(error instanceof Error ? error : new Error(String(error)));
  });
  await Sentry.flush(SENTRY_FLUSH_TIMEOUT);
};

const captureConfigurationError = async (message: string, extras?: Record<string, unknown>) => {
  console.error(message);
  if (!sentryEnabled || !Sentry) {
    return;
  }
  withSentryScope((scope) => {
    scope.setExtra("context_message", message);
    if (extras) {
      for (const [key, value] of Object.entries(extras)) {
        scope.setExtra(key, value);
      }
    }
    Sentry!.captureMessage(message, "error");
  });
  await Sentry.flush(SENTRY_FLUSH_TIMEOUT);
};

const requiredEnvVars = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "EXPO_PUSH_ENDPOINT",
  "EXPO_ACCESS_TOKEN",
  "PUSH_EDGE_AUTH_TOKEN",
] as const;

const requiredEnv: Record<(typeof requiredEnvVars)[number], string> = {
  SUPABASE_URL: safeGetEnv("SUPABASE_URL") ?? "",
  SUPABASE_SERVICE_ROLE_KEY: safeGetEnv("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  EXPO_PUSH_ENDPOINT: safeGetEnv("EXPO_PUSH_ENDPOINT") ?? "",
  EXPO_ACCESS_TOKEN: safeGetEnv("EXPO_ACCESS_TOKEN") ?? "",
  PUSH_EDGE_AUTH_TOKEN: safeGetEnv("PUSH_EDGE_AUTH_TOKEN") ?? "",
};

const missingEnv = requiredEnvVars.filter((key) => !requiredEnv[key]);

let initializationError: Error | null = null;
let defaultHandler: ReturnType<typeof createHandler> | null = null;

const initialize = async () => {
  if (defaultHandler || initializationError) {
    return;
  }

  if (missingEnv.length > 0) {
    const message = `Missing required environment variables: ${missingEnv.join(", ")}`;
    await captureConfigurationError(message, { missingEnv });
    initializationError = new Error(message);
    return;
  }

  try {
    const supabaseAdmin = createClient<Database>(
      requiredEnv.SUPABASE_URL,
      requiredEnv.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    defaultHandler = createHandler({
      expectedAuthToken: requiredEnv.PUSH_EDGE_AUTH_TOKEN,
      async adjustCustomerTyres({ customerId, delta, reason, adminId, metadata }) {
        const rpcMetadata = (metadata ?? null) as Database["public"]["Functions"]["adjust_customer_tyres"]["Args"]["p_metadata"];
        const { data, error } = await supabaseAdmin.rpc("adjust_customer_tyres", {
          p_customer_id: customerId,
          p_delta: delta,
          p_reason: reason,
          p_admin_id: adminId ?? null,
          p_metadata: rpcMetadata,
        });

        if (error) {
          await captureException("adjust_customer_tyres RPC failed", error, {
            customerId,
            delta,
            reason,
          });
          throw error;
        }

        if (!data || data.length === 0) {
          const rpcError = new Error("adjust_customer_tyres returned no data");
          await captureException(rpcError.message, rpcError, { customerId });
          throw rpcError;
        }

        return data[0];
      },
      async fetchDeviceTokens(customerId) {
        const { data, error } = await supabaseAdmin
          .from("customer_device_tokens")
          .select("id, expo_push_token")
          .eq("customer_id", customerId);

        if (error) {
          await captureException("Failed to fetch device tokens", error, { customerId });
          throw error;
        }

        return data ?? [];
      },
      async removeDeviceTokens(tokenIds) {
        if (tokenIds.length === 0) {
          return;
        }

        const { error } = await supabaseAdmin
          .from("customer_device_tokens")
          .delete()
          .in("id", tokenIds);

        if (error) {
          await captureException("Failed to prune invalid device tokens", error, {
            tokenIds,
          });
          throw error;
        }
      },
      fetchImpl: fetch,
      expoAccessToken: requiredEnv.EXPO_ACCESS_TOKEN,
      expoPushEndpoint: requiredEnv.EXPO_PUSH_ENDPOINT,
    });
  } catch (error) {
    await captureException("Failed to initialize notify-tyre-update handler", error);
    initializationError = error instanceof Error ? error : new Error(String(error));
  }
};

await initialize();
type AdjustCustomerTyresResult = {
  customer_id: string;
  tyres_balance: number;
  updated_at: string;
};

type DeviceTokenRow = {
  id: string;
  expo_push_token: string;
};

type HandlerDeps = {
  expectedAuthToken: string | null;
  adjustCustomerTyres: (args: {
    customerId: string;
    delta: number;
    reason: string;
    adminId?: string | null;
    metadata?: Record<string, unknown> | null;
  }) => Promise<AdjustCustomerTyresResult>;
  fetchDeviceTokens: (customerId: string) => Promise<DeviceTokenRow[]>;
  removeDeviceTokens: (tokenIds: string[]) => Promise<void>;
  fetchImpl: typeof fetch;
  expoAccessToken?: string;
  expoPushEndpoint: string;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && value.constructor === Object;

const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const createErrorResponse = (status: number, message: string): Response =>
  new Response(JSON.stringify({ error: message }), {
    status,
    headers: CORS_HEADERS,
  });

export const createHandler = (deps: HandlerDeps) => {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (req.method !== "POST") {
      return createErrorResponse(405, "Method not allowed");
    }

    if (deps.expectedAuthToken) {
      const authHeader = req.headers.get("authorization");
      if (authHeader !== `Bearer ${deps.expectedAuthToken}`) {
        return createErrorResponse(401, "Unauthorized");
      }
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch (error) {
      console.error("Failed to parse JSON payload", error);
      return createErrorResponse(400, "Invalid JSON body");
    }

    if (!isPlainObject(payload)) {
      return createErrorResponse(400, "Payload must be an object");
    }

    const customerId = typeof payload.customerId === "string" ? payload.customerId : null;
    const delta = typeof payload.delta === "number" ? payload.delta : null;
    const reason = typeof payload.reason === "string" ? payload.reason : null;
    const adminId =
      typeof payload.adminId === "string"
        ? payload.adminId
        : payload.adminId === null
          ? null
          : undefined;
    const metadata =
      payload.metadata === undefined || payload.metadata === null
        ? null
        : isPlainObject(payload.metadata)
          ? payload.metadata
          : null;

    if (!customerId) {
      return createErrorResponse(400, "customerId is required");
    }
    if (delta === null || delta === 0 || Number.isNaN(delta)) {
      return createErrorResponse(400, "delta must be a non-zero number");
    }
    if (!reason || reason.trim().length === 0) {
      return createErrorResponse(400, "reason is required");
    }

    let adjustment: AdjustCustomerTyresResult;
    try {
      adjustment = await deps.adjustCustomerTyres({
        customerId,
        delta,
        reason,
        adminId: adminId ?? null,
        metadata,
      });
    } catch (error) {
      console.error("Failed to adjust customer tyres", error);
      return createErrorResponse(500, "Failed to adjust customer tyres");
    }

    let deviceTokens: DeviceTokenRow[] = [];
    try {
      deviceTokens = await deps.fetchDeviceTokens(customerId);
    } catch (error) {
      console.error("Failed to fetch device tokens", error);
      return createErrorResponse(500, "Failed to load device tokens");
    }

    const responseSummary = {
      balance: adjustment.tyres_balance,
      updatedAt: adjustment.updated_at,
      notifications: {
        attempted: deviceTokens.length,
        sent: 0,
        failed: 0,
        invalidTokens: 0,
      },
    };

    if (deviceTokens.length === 0) {
      return new Response(JSON.stringify(responseSummary), {
        status: 200,
        headers: CORS_HEADERS,
      });
    }

    const invalidTokenIds: string[] = [];
    let successfulSends = 0;
    let failedSends = 0;

    const tokensChunks = chunk(deviceTokens, 90);

    for (const tokenChunk of tokensChunks) {
      const expoMessages = tokenChunk.map((token) => ({
        to: token.expo_push_token,
        sound: "default",
        title: "Tyre balance updated",
        body: `Your new balance is ${adjustment.tyres_balance} tyres.`,
        data: {
          type: "tyre_balance_update",
          balance: adjustment.tyres_balance,
          delta,
          reason,
          updatedAt: adjustment.updated_at,
        },
      }));

      let pushResponse: Response;
      try {
        pushResponse = await deps.fetchImpl(deps.expoPushEndpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...(deps.expoAccessToken
              ? { Authorization: `Bearer ${deps.expoAccessToken}` }
              : {}),
          },
          body: JSON.stringify(expoMessages),
        });
      } catch (error) {
        console.error("Failed to reach Expo push service", error);
        return createErrorResponse(502, "Failed to reach Expo push service");
      }

      if (!pushResponse.ok) {
        console.error("Expo push service returned HTTP", pushResponse.status);
        return createErrorResponse(502, "Expo push service error");
      }

      let pushBody: unknown;
      try {
        pushBody = await pushResponse.json();
      } catch (error) {
        console.error("Failed to parse Expo push response", error);
        return createErrorResponse(502, "Invalid response from Expo push service");
      }

      const results = isPlainObject(pushBody) && Array.isArray(pushBody.data)
        ? pushBody.data
        : [];

      for (let i = 0; i < tokenChunk.length; i += 1) {
        const tokenRow = tokenChunk[i];
        const result = results[i] ?? {};
        const status = typeof result.status === "string" ? result.status : "unknown";
        if (status === "ok") {
          successfulSends += 1;
        } else {
          failedSends += 1;
          const errorDetail =
            isPlainObject(result.details) && typeof result.details.error === "string"
              ? result.details.error
              : undefined;
          if (errorDetail === "DeviceNotRegistered" || errorDetail === "InvalidCredentials") {
            invalidTokenIds.push(tokenRow.id);
          }
        }
      }
    }

    responseSummary.notifications.sent = successfulSends;
    responseSummary.notifications.failed = failedSends;

    if (invalidTokenIds.length > 0) {
      try {
        await deps.removeDeviceTokens(invalidTokenIds);
      } catch (error) {
        console.error("Failed to prune invalid tokens", error);
      }
      responseSummary.notifications.invalidTokens = invalidTokenIds.length;
    }

    return new Response(JSON.stringify(responseSummary), {
      status: 200,
      headers: CORS_HEADERS,
    });
  };
};

if (import.meta.main) {
  await initialize();
  if (initializationError) {
    throw initializationError;
  }
  if (!defaultHandler) {
    throw new Error("notify-tyre-update handler failed to initialize");
  }
  Deno.serve(defaultHandler);
}

export { captureException, initialize, initializationError, defaultHandler, requiredEnv, requiredEnvVars };
