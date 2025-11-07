import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabaseServer';
import DashboardClient from './DashboardClient';

export default async function AdminDashboard() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const role = (user.app_metadata?.role as string | undefined)?.toLowerCase();
  if (role !== 'employee') {
    await supabase.auth.signOut();
    redirect('/login?unauthorized=1');
  }

  return <DashboardClient userEmail={user.email || ''} />;
}