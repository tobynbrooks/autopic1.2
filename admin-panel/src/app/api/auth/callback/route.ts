import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import type { Session } from '@supabase/supabase-js';
import { getBackendClient, type AuthEvent } from '@/lib/api';

export async function POST(request: Request) {
  const { event, session }: { event: AuthEvent; session: Session | null } = await request.json();
  const cookieStore = await cookies();
  const response = NextResponse.json({ status: 'ok' });
  const backend = getBackendClient();

  await backend.modules.auth.applyServerAuthEvent(
    event,
    session,
    {
      getAll() {
        return cookieStore.getAll().map(({ name, value }) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set({ name, value, ...options });
        });
      },
    }
  );

  return response;
}
