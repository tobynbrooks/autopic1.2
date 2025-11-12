import { cookies } from 'next/headers';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '../../../shared/types';
import { getBackendClient } from './api';

export async function createServerSupabase() {
  const cookieStore = await cookies();
  const backend = getBackendClient();

  return backend.modules.auth.createServerClient({
    getAll() {
      return cookieStore.getAll().map(({ name, value }) => ({ name, value }));
    },
    setAll(cookiesToSet) {
      try {
        cookiesToSet.forEach(({ name, value, options }) => {
          // next/headers cookies() may return a read-only store in some contexts.
          // Swallow errors if mutations are not permitted.
          cookieStore.set?.(name, value, options);
        });
      } catch {
        // Ignore when called from a Server Component without mutable cookies support.
      }
    },
  });
}

let serviceClient: SupabaseClient<Database> | null = null;

export function getServiceSupabase(): SupabaseClient<Database> {
  if (serviceClient) {
    return serviceClient;
  }

  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error('Supabase service configuration is missing. Ensure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.');
  }

  serviceClient = createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return serviceClient;
}
