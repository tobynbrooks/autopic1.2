import { NextResponse } from "next/server";

import { getServiceSupabase } from "@/lib/supabaseServer";
import { mapTransactionRowToTyreTransaction, mapCustomerRowToUser } from "@/lib/api";
import type { PaginatedResponse, TyreTransaction } from "@/types";

type CustomerRow = Parameters<typeof mapCustomerRowToUser>[0];

function isCustomerRow(value: unknown): value is CustomerRow {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "email" in value
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const page = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const pageSize = Number.parseInt(searchParams.get("pageSize") ?? "20", 10);

  const validPage = Number.isFinite(page) && page > 0 ? page : 1;
  const validPageSize = Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 20;

  const from = (validPage - 1) * validPageSize;
  const to = from + validPageSize - 1;

  const supabase = getServiceSupabase();
  const { data, error, count } = await supabase
    .from("tyre_transactions")
    .select("*, customers(*)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    return NextResponse.json(
      { success: false, error: `Failed to load transactions: ${error.message}`, data: null },
      { status: 500 },
    );
  }

  const transactions = (data ?? []).map((row) => {
    const tx = mapTransactionRowToTyreTransaction(row);
    const customer = isCustomerRow(row.customers) ? mapCustomerRowToUser(row.customers) : null;

    return {
      ...tx,
      userName: customer?.name ?? customer?.email ?? tx.userId,
    } satisfies TyreTransaction & { userName: string };
  });

  const payload: PaginatedResponse<TyreTransaction & { userName: string }> = {
    data: transactions,
    total: count ?? transactions.length,
    page: validPage,
    pageSize: validPageSize,
    totalPages: count ? Math.ceil(count / validPageSize) : transactions.length > 0 ? 1 : 0,
  };

  return NextResponse.json(payload);
}
