import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.48.0?dts";
import type { Database } from "../../../shared/types.ts";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const sentryDsn = Deno.env.get("SENTRY_DSN");
const sentryEnvironment = Deno.env.get("SENTRY_ENVIRONMENT");
const sentryRelease = Deno.env.get("SENTRY_RELEASE");
const SENTRY_FLUSH_TIMEOUT = 2000;

type SentryModule = typeof import("https://deno.land/x/sentry@7.114.0/mod.ts");
let Sentry: SentryModule | null = null;

try {
  Sentry = await import("https://deno.land/x/sentry@7.114.0/mod.ts");
} catch (error) {
  console.warn("Sentry SDK unavailable; continuing without Sentry instrumentation.", error);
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

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && value.constructor === Object;

const toSafeExtras = (value: unknown): Record<string, unknown> => {
  if (isPlainObject(value)) {
    const extras: Record<string, unknown> = {};
    const entries = Object.entries(value).slice(0, 25);
    for (const [key, val] of entries) {
      if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
        extras[key] = val;
      }
    }
    return extras;
  }
  return { value: String(value) };
};

const normalizeError = (error: unknown, fallbackMessage: string): Error => {
  if (error instanceof Error) {
    return error;
  }
  if (typeof error === "string") {
    return new Error(error);
  }
  try {
    return new Error(JSON.stringify(error));
  } catch {
    return new Error(fallbackMessage);
  }
};

const captureError = async (message: string, error: unknown, extras?: Record<string, unknown>) => {
  console.error(message, error);
  if (!sentryEnabled || !Sentry) {
    return;
  }

  Sentry.withScope((scope) => {
    scope.setTag("edge_function", "signup-customer");
    scope.setExtra("context_message", message);
    if (extras) {
      for (const [key, value] of Object.entries(extras)) {
        scope.setExtra(key, value);
      }
    }

    const safeExtras = toSafeExtras(error);
    for (const [key, value] of Object.entries(safeExtras)) {
      scope.setExtra(`error_${key}`, value);
    }

    Sentry.captureException(normalizeError(error, message));
  });

  await Sentry.flush(SENTRY_FLUSH_TIMEOUT);
};

if (!supabaseUrl || !serviceRoleKey) {
  const message = "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables";
  console.error(message);
  if (sentryEnabled && Sentry) {
    Sentry.captureMessage(message, "error");
    await Sentry.flush(SENTRY_FLUSH_TIMEOUT);
  }
  throw new Error("Edge function configuration error");
}

const supabaseAdmin = createClient<Database>(supabaseUrl, serviceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

interface SignupPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  carRegistration: string;
  notificationsEnabled?: boolean;
}

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders,
    });
  }

  let payload: SignupPayload;

  try {
    payload = await req.json();
  } catch (error) {
    await captureError("Invalid JSON payload", error);
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const {
    email,
    password,
    firstName,
    lastName,
    carRegistration,
    notificationsEnabled = true,
  } = payload;

  if (!email || !emailRegex.test(email)) {
    return new Response(JSON.stringify({ error: "Valid email is required" }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  if (!password || password.length < 8) {
    return new Response(JSON.stringify({ error: "Password must be at least 8 characters" }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  if (!firstName || !lastName || !carRegistration) {
    return new Response(
      JSON.stringify({ error: "firstName, lastName and carRegistration are required" }),
      { status: 400, headers: corsHeaders },
    );
  }

  try {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      app_metadata: { role: "customer" },
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        car_registration: carRegistration,
        notifications_enabled: notificationsEnabled,
      },
    });

    if (error) {
      await captureError("Supabase admin.createUser failed", error, { email });
      return new Response(JSON.stringify({ error: error.message ?? "Failed to create user" }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const createdUser = data.user;

    if (!createdUser?.id) {
      await captureError("User created without id", createdUser ?? {});
      return new Response(JSON.stringify({ error: "User created without id" }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    const { error: customerError } = await supabaseAdmin
      .from("customers")
      .upsert({
        id: createdUser.id,
        email,
        firstname: firstName,
        lastname: lastName,
        car_registration: carRegistration,
        notifications_enabled: notificationsEnabled,
      });

    if (customerError) {
      await captureError("Failed to upsert customer row", customerError, {
        userId: createdUser.id,
        email,
      });
      return new Response(JSON.stringify({ error: customerError.message ?? "Failed to create customer record" }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    return new Response(
      JSON.stringify({
        message: "Customer account created",
        user: {
          id: data.user?.id,
          email: data.user?.email,
        },
      }),
      { status: 201, headers: corsHeaders },
    );
  } catch (error) {
    await captureError("Unexpected failure creating customer", error, { email });
    return new Response(JSON.stringify({ error: "Unexpected error creating customer" }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
