import { NextResponse } from "next/server";

import { getServiceSupabase } from "@/lib/supabaseServer";
import type { ApiResponse, UserStats } from "@/types";

export async function GET() {
  const supabase = getServiceSupabase();

  const [customersResult, earnedResult, redeemedResult] = await Promise.all([
    supabase.from("customers").select("tyres_balance, updated_at"),
    supabase.from("tyre_transactions").select("delta").gte("delta", 0),
    supabase.from("tyre_transactions").select("delta").lt("delta", 0),
  ]);

  if (customersResult.error) {
    return NextResponse.json<ApiResponse<UserStats>>(
      { success: false, error: customersResult.error.message, data: null },
      { status: 500 },
    );
  }

  if (earnedResult.error) {
    return NextResponse.json<ApiResponse<UserStats>>(
      { success: false, error: earnedResult.error.message, data: null },
      { status: 500 },
    );
  }

  if (redeemedResult.error) {
    return NextResponse.json<ApiResponse<UserStats>>(
      { success: false, error: redeemedResult.error.message, data: null },
      { status: 500 },
    );
  }

  const customers = customersResult.data ?? [];
  const positive = earnedResult.data ?? [];
  const negative = redeemedResult.data ?? [];

  const totalUsers = customers.length;
  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  const totalTyres = customers.reduce((sum, row) => sum + (row.tyres_balance ?? 0), 0);
  const activeUsers = customers.filter((row) => {
    if (!row.updated_at) {
      return false;
    }

    return new Date(row.updated_at).getTime() >= now - thirtyDaysMs;
  }).length;

  const totalTyresEarned = positive.reduce((sum, row) => sum + (row.delta ?? 0), 0);
  const totalTyresRedeemed = Math.abs(negative.reduce((sum, row) => sum + (row.delta ?? 0), 0));

  const stats: UserStats = {
    totalUsers,
    activeUsers,
    totalTyresEarned,
    totalTyresRedeemed,
    averageTyresPerUser: totalUsers > 0 ? Math.round((totalTyres / totalUsers) * 100) / 100 : 0,
  };

  return NextResponse.json<ApiResponse<UserStats>>({ success: true, data: stats });
}
