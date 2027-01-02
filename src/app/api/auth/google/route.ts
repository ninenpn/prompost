import { NextResponse, type NextRequest } from "next/server";
import { googleReady } from "@/lib/auth/google";
import { currentAccountId } from "@/lib/auth/accountServer";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Is Google sign-in on, and which Google address is linked to me.
export async function GET(request: NextRequest) {
  if (!googleReady()) return NextResponse.json({ available: false, email: null });
  const accountId = await currentAccountId(request);
  const { data } = accountId ? await createAdminClient().from("account_google").select("email").eq("account_id", accountId).maybeSingle() : { data: null };
  return NextResponse.json({ available: true, email: data?.email ?? null });
}

export async function DELETE(request: NextRequest) {
  const accountId = await currentAccountId(request);
  if (!accountId) return NextResponse.json({ error: "not logged in" }, { status: 401 });
  const { error } = await createAdminClient().from("account_google").delete().eq("account_id", accountId);
  return error ? NextResponse.json({ error: "ยกเลิกไม่สำเร็จ" }, { status: 500 }) : NextResponse.json({ ok: true });
}
