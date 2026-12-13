import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import {
  getOwnerWallet,
  readProjectBalanceFromWallet,
} from "../../../lib/ownerWallet";

export const dynamic = "force-dynamic";

/**
 * GET /api/wallet — Returns the authenticated Owner's live Main Vantaged Account balance,
 * per-project escrow balances, and recent wallet ledger from Postgres.
 * Optional query: ?projectId=<id> also returns `projectBalanceNaira`.
 */
export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient("owner");
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user || data.user.app_metadata?.portal !== "owner") {
      return NextResponse.json(
        { success: false, error: "Owner authentication required." },
        { status: 401 }
      );
    }

    const wallet = await getOwnerWallet(data.user.id, data.user.email || undefined);
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId");
    const projectBalanceNaira = projectId
      ? readProjectBalanceFromWallet(wallet, projectId).balance
      : undefined;

    return NextResponse.json({
      success: true,
      data: {
        ...wallet,
        ...(projectId ? { projectBalanceNaira } : {}),
      },
    });
  } catch (err: any) {
    console.error("[api/wallet] GET error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load wallet." },
      { status: 500 }
    );
  }
}
