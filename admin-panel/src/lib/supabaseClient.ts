import type { SupabaseClient } from '@supabase/supabase-js';
import { getBackendClient } from './api';

export function createBrowserSupabase(): SupabaseClient {
  return getBackendClient().modules.auth.getBrowserClient();
}
