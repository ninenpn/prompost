import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, fetchLiveAccess, verifySession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { PROMPOST_WORKSPACE_ID } from "@/lib/supabase/workspaceDb";

// SERVER-ONLY. The worker runs on PromPost's own machine and accounts (Claude, Apify), so the feature
// is limited to PromPost's workspace, like the other /api/ai tools.
export const RESEARCH_BUCKET = "research";

// Reading needs the studio permission. Starting a run is owner-only: it spends the worker's Claude / Apify quota.
export async function researchCaller(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  const live = claims ? await fetchLiveAccess(claims.staffId) : null;
  if (!claims || !live || !live.active || live.ownOnly || (live.role !== "owner" && !live.permissions.studio)) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์ใช้ค้นหาไอเดีย" }, { status: 403 });
  }
  if (live.workspaceId !== PROMPOST_WORKSPACE_ID) return NextResponse.json({ error: "ค้นหาไอเดียยังไม่ได้เปิดให้ workspace นี้" }, { status: 403 });
  return { staffId: claims.staffId, workspaceId: live.workspaceId, isOwner: live.role === "owner" };
}

export const ownerOnly = () => NextResponse.json({ error: "เฉพาะเจ้าของ workspace เท่านั้น" }, { status: 403 });

// path → link that works for an hour (paths whose file is missing are left out)
export async function signImages(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await createAdminClient().storage.from(RESEARCH_BUCKET).createSignedUrls(paths, 3600);
  return Object.fromEntries((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}
