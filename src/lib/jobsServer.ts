// SERVER-ONLY helpers for job applications. The owner's own workspace runs the recruiting.
import { workspaceDb, PROMPOST_WORKSPACE_ID } from "@/lib/supabase/workspaceDb";
import { DEFAULT_INTRO, isJobRole, lineKey, type JobRole } from "@/lib/jobs";

export const JOBS_WORKSPACE_ID = PROMPOST_WORKSPACE_ID;

export type Opening = { role: JobRole; isOpen: boolean; intro: string; customIntro: boolean };

export async function loadOpenings(workspaceId = JOBS_WORKSPACE_ID): Promise<Record<JobRole, Opening>> {
  const { data } = await workspaceDb(workspaceId).from("job_openings").select("role, is_open, intro");
  const out = {} as Record<JobRole, Opening>;
  for (const role of ["editor", "creator"] as const) {
    const r = (data ?? []).find((x: { role: string }) => x.role === role) as { is_open: boolean; intro: string } | undefined;
    const custom = (r?.intro ?? "").trim();
    out[role] = { role, isOpen: r ? r.is_open : true, intro: custom || DEFAULT_INTRO[role], customIntro: Boolean(custom) };
  }
  return out;
}

// Has this phone / LINE ID applied already (either role)? Returns that role.
export async function findExisting(phone: string, lineId: string, workspaceId = JOBS_WORKSPACE_ID): Promise<JobRole | null> {
  const db = workspaceDb(workspaceId);
  const key = lineKey(lineId);
  const byPhone = phone ? await db.from("job_applications").select("role").eq("phone", phone).limit(1).maybeSingle() : { data: null };
  if (byPhone.data && isJobRole(byPhone.data.role)) return byPhone.data.role;
  if (!key) return null;
  const byLine = await db.from("job_applications").select("role").eq("line_key", key).limit(1).maybeSingle();
  return byLine.data && isJobRole(byLine.data.role) ? byLine.data.role : null;
}
