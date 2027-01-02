import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, fetchLiveAccess, verifySession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { workspaceDb } from "@/lib/supabase/workspaceDb";

// Server-only helpers for draft videos (private "drafts" bucket).

export type Caller = { staffId: string; role: string; ownOnly: boolean; workspaceId: string; branchId: string | null };

export async function caller(request: NextRequest): Promise<Caller | NextResponse> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  if (!claims) return NextResponse.json({ error: "not logged in" }, { status: 401 });
  const live = await fetchLiveAccess(claims.staffId);
  if (!live || !live.active) return NextResponse.json({ error: "account disabled" }, { status: 401 });
  return { staffId: claims.staffId, role: live.role, ownOnly: live.ownOnly, workspaceId: live.workspaceId, branchId: live.branchId };
}

// The database as this person may see it. Own-only editors are limited by assignment instead: a clip
// given to them is theirs to work on whatever branch its client is in.
export const callerDb = (c: Caller) => workspaceDb(c.workspaceId, c.ownOnly ? null : c.branchId);

// team members may touch any clip (of their branch); an own-only editor only clips where they are the editor
export async function taskForCaller(c: Caller, taskId: string) {
  const { data } = await callerDb(c)
    .from("tasks")
    .select("id, title, type, status, client_id, editor_id, assignee_id, footage_url, final_url, revision_count")
    .eq("id", taskId)
    .maybeSingle();
  if (!data) return null;
  if (c.ownOnly && !(data.editor_id === c.staffId || (!data.editor_id && data.assignee_id === c.staffId))) return null;
  return data;
}

// Sign many draft paths in ONE storage call (the feed used to make two calls per clip).
export async function signedDraftUrls(paths: string[], seconds = 60 * 60 * 3): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data } = await createAdminClient().storage.from("drafts").createSignedUrls(paths, seconds);
  for (const r of data ?? []) if (r.path && r.signedUrl) out.set(r.path, r.signedUrl);
  return out;
}

export async function signedDraftUrl(path: string, download?: string): Promise<string | undefined> {
  const { data } = await createAdminClient().storage.from("drafts").createSignedUrl(path, 60 * 60 * 3, download ? { download } : undefined);
  return data?.signedUrl;
}
