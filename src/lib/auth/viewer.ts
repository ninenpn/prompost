import { cookies } from "next/headers";
import { SESSION_COOKIE, fetchLiveAccess, verifySession } from "@/lib/auth/session";

// Server components (print pages): the logged-in viewer's workspace and branch, or null.
export async function viewerScope(): Promise<{ workspaceId: string; branchId: string | null } | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  if (!claims) return null;
  const live = await fetchLiveAccess(claims.staffId);
  return live?.active ? { workspaceId: live.workspaceId, branchId: live.branchId } : null;
}
