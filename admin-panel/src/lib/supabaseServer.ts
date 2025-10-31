import { cookies } from 'next/headers';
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
