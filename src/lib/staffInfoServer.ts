// SERVER-ONLY. Reading and writing team members' private details.
import { workspaceDb, type WorkspaceDb } from "@/lib/supabase/workspaceDb";
import { createAdminClient } from "@/lib/supabase/admin";
import { EMPTY_INFO, type InfoStatus, type StaffDoc, type StaffInfo } from "@/lib/staffInfo";

export type StaffRecord = { info: StaffInfo; status: InfoStatus; returnReason: string; consentAt: string | null; docs: StaffDoc[]; name: string };

export async function readStaffRecord(db: WorkspaceDb, staffId: string): Promise<StaffRecord | null> {
  const [{ data: s }, { data: p }, { data: d }] = await Promise.all([
    db.from("staff").select("name, bank_name, bank_account_no, bank_account_name").eq("id", staffId).maybeSingle(),
    db.from("staff_private").select("*").eq("staff_id", staffId).maybeSingle(),
    db.from("staff_documents").select("id, kind, name, uploaded_at").eq("staff_id", staffId).order("uploaded_at"),
  ]);
  if (!s) return null;
  const info: StaffInfo = {
    ...EMPTY_INFO,
    legalName: p?.legal_name ?? "", idNumber: p?.id_number ?? "", birthDate: p?.birth_date ?? "", idAddress: p?.id_address ?? "", currentAddress: p?.current_address ?? "",
    emergencyName: p?.emergency_name ?? "", emergencyRelation: p?.emergency_relation ?? "", emergencyPhone: p?.emergency_phone ?? "",
    bankName: s.bank_name ?? "", bankAccountNo: s.bank_account_no ?? "", bankAccountName: s.bank_account_name ?? "",
  };
  return {
    info,
    name: s.name,
    status: (p?.status as InfoStatus) ?? "draft",
    returnReason: p?.return_reason ?? "",
    consentAt: p?.consent_at ?? null,
    docs: (d ?? []).map((x) => ({ id: x.id, kind: x.kind, name: x.name, uploadedAt: x.uploaded_at })),
  };
}

// Anything changed after the owner looked at it has to be looked at again.
export async function backToDraft(db: WorkspaceDb, staffId: string) {
  await db.from("staff_private").update({ status: "draft", updated_at: new Date().toISOString() }).eq("staff_id", staffId).in("status", ["submitted", "verified"]);
}

export async function logDocView(db: WorkspaceDb, staffId: string, viewerId: string, action: string, docId?: string) {
  await db.from("staff_doc_views").insert({ staff_id: staffId, viewer_id: viewerId, action, doc_id: docId ?? null });
}

export async function removeDocs(db: WorkspaceDb, docs: { id: string; path: string }[]) {
  if (!docs.length) return;
  const { error } = await createAdminClient().storage.from("staff-docs").remove(docs.map((d) => d.path));
  if (error) throw error;
  await db.from("staff_documents").delete().in("id", docs.map((d) => d.id));
}

// The owner-checked legal name / ID / address of a team member, for their contracts.
export async function verifiedSigner(workspaceId: string, staffId: string): Promise<{ name: string; idNo: string; address: string } | undefined> {
  const { data } = await workspaceDb(workspaceId).from("staff_private").select("legal_name, id_number, id_address").eq("staff_id", staffId).eq("status", "verified").maybeSingle();
  return data ? { name: data.legal_name, idNo: data.id_number, address: data.id_address } : undefined;
}

// Files left behind when a team member is deleted (their rows go with them).
export async function removeOrphanStaffDocs(): Promise<number> {
  const admin = createAdminClient();
  const bucket = admin.storage.from("staff-docs");
  let removed = 0;
  const { data: workspaces } = await bucket.list("", { limit: 1000 });
  for (const w of workspaces ?? []) {
    const { data: people } = await bucket.list(w.name, { limit: 1000 });
    const ids = (people ?? []).map((p) => p.name).filter((n) => /^[0-9a-f-]{36}$/i.test(n));
    if (!ids.length) continue;
    const { data: alive, error } = await admin.from("staff").select("id").in("id", ids);
    if (error) continue; // never delete on a failed lookup
    const keep = new Set((alive ?? []).map((s) => s.id as string));
    for (const id of ids.filter((i) => !keep.has(i))) {
      const { data: files } = await bucket.list(`${w.name}/${id}`, { limit: 100 });
      const paths = (files ?? []).map((f) => `${w.name}/${id}/${f.name}`);
      if (paths.length) {
        await bucket.remove(paths);
        removed += paths.length;
      }
    }
  }
  return removed;
}
