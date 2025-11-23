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

  // Extract full name from user_metadata
  const fullName = user.user_metadata?.full_name || 
    [user.user_metadata?.first_name, user.user_metadata?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() || 
    user.email?.split('@')[0] || 
    '';

  return <DashboardClient userEmail={user.email || ''} userName={fullName} />;
}