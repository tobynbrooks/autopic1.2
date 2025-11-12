import { NextResponse } from "next/server";

import { mapCustomerRowToUser } from "@/lib/api";
import { createServerSupabase, getServiceSupabase } from "@/lib/supabaseServer";
import type { ApiResponse, TransactionMetadata } from "@/types";

interface AdjustPayload {
  userId?: string;
  amount?: number | string;
  description?: string;
  metadata?: TransactionMetadata;
}

function buildErrorResponse(message: string, status: number): NextResponse<ApiResponse<never>> {
  return NextResponse.json({ success: false, error: message, data: null }, { status });
}

export async function POST(request: Request) {
  let body: AdjustPayload;

  try {
    body = (await request.json()) as AdjustPayload;
  } catch {
    return buildErrorResponse("Invalid JSON body", 400);
  }

  const { userId, amount, description, metadata } = body;

  if (!userId || typeof userId !== "string") {
    return buildErrorResponse("userId must be provided", 400);
  }

  const parsedAmount = typeof amount === "string" ? Number.parseInt(amount, 10) : amount;

  if (typeof parsedAmount !== "number" || !Number.isFinite(parsedAmount) || parsedAmount === 0) {
    return buildErrorResponse("amount must be a non-zero number", 400);
  }

  if (!description || typeof description !== "string" || description.trim().length === 0) {
    return buildErrorResponse("description must be provided", 400);
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    return buildErrorResponse(`Failed to verify session: ${authError.message}`, 401);
  }

  if (!user) {
    return buildErrorResponse("Unauthorized", 401);
  }

  const role = (user.app_metadata?.role as string | undefined)?.toLowerCase();
  if (role !== "employee") {
    return buildErrorResponse("Forbidden", 403);
  }

  const serviceSupabase = getServiceSupabase();
  const finalMetadata: TransactionMetadata = {
    addedByAdmin: true,
    ...(metadata && typeof metadata === "object" ? metadata : {}),
  };

  const { error: adjustError } = await serviceSupabase.rpc("adjust_customer_tyres", {
    p_customer_id: userId,
    p_delta: parsedAmount,
    p_reason: description,
    p_admin_id: user.id,
    p_metadata: finalMetadata,
  });

  if (adjustError) {
    return buildErrorResponse(`Failed to adjust tyres: ${adjustError.message}`, 500);
  }

  const { data: customer, error: customerError } = await serviceSupabase
    .from("customers")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (customerError) {
    return buildErrorResponse(`Failed to load customer: ${customerError.message}`, 500);
  }

  if (!customer) {
    return buildErrorResponse("User not found", 404);
  }

  const response: ApiResponse<ReturnType<typeof mapCustomerRowToUser>> = {
    success: true,
    error: undefined,
    data: mapCustomerRowToUser(customer),
  };

  return NextResponse.json(response);
}
