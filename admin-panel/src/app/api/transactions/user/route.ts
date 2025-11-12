import { NextResponse } from "next/server";

import { getServiceSupabase } from "@/lib/supabaseServer";
import { mapTransactionRowToTyreTransaction } from "@/lib/api";
import type { ApiResponse, TyreTransaction } from "@/types";

function badRequest(message: string): NextResponse<ApiResponse<TyreTransaction[]>> {
  return NextResponse.json({ success: false, error: message, data: null }, { status: 400 });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");

  if (!userId) {
    return badRequest("userId is required");
  }

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("tyre_transactions")
    .select("*")
    .eq("customer_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { success: false, error: `Failed to load transactions: ${error.message}`, data: null },
      { status: 500 },
    );
  }

  const transactions = (data ?? []).map(mapTransactionRowToTyreTransaction);

  return NextResponse.json({ success: true, data: transactions });
}
