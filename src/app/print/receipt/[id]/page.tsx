import { notFound } from "next/navigation";
import { viewerScope } from "@/lib/auth/viewer";
import { BillingDocument } from "@/components/billing/BillingDocument";
import { PrintToolbar } from "@/components/billing/PrintToolbar";
import { createAdminClient as createClient } from "@/lib/supabase/admin";
import { docFileName } from "@/lib/docFileName";

export default async function PrintReceiptPage({ params }: { params: { id: string } }) {
  const supabase = createClient();

  const { data: receipt } = await supabase
    .from("receipts")
    .select("workspace_id, branch_id, receipt_no, amount, created_at, notes, client_id, description")
    .eq("id", params.id)
    .maybeSingle();
  if (!receipt) notFound();
  // staff print view: only documents of the viewer's own workspace (and branch)
  const viewer = await viewerScope();
  if (!viewer || receipt.workspace_id !== viewer.workspaceId || (viewer.branchId && receipt.branch_id !== viewer.branchId)) notFound();

  const [{ data: client }, { data: agency }] = await Promise.all([
    supabase.from("clients").select("name, billing_name, phone, address, tax_id, entity_type").eq("id", receipt.client_id).maybeSingle(),
    supabase.from("agency_settings").select("name, address, phone, tax_id, bank_info, signature_url").eq("workspace_id", receipt.workspace_id).maybeSingle(),
  ]);

  return (
    <div className="min-h-screen bg-gray-100">
      <PrintToolbar backHref="/documents" fileName={docFileName("Receipt", client?.billing_name || client?.name || "", receipt.receipt_no)} />
      <div className="py-8">
        <BillingDocument
          docType="receipt"
          docNo={receipt.receipt_no}
          date={receipt.created_at}
          seller={{
            name: agency?.name ?? "",
            address: agency?.address ?? "",
            phone: agency?.phone ?? "",
            taxId: agency?.tax_id ?? "",
            bankInfo: agency?.bank_info ?? "",
          signatureUrl: agency?.signature_url ?? undefined,
          }}
          buyer={{
            name: client?.billing_name || client?.name || "—",
            phone: client?.phone ?? undefined,
            address: client?.address ?? undefined,
            taxId: client?.tax_id ?? undefined,
              entityType: client?.entity_type ?? undefined,
          }}
          items={[{ description: receipt.description || "ชำระค่าบริการ", qty: 1, unitPrice: receipt.amount }]}
          vatPercent={0}
          whtPercent={0}
          notes={receipt.notes ?? undefined}
        />
      </div>
    </div>
  );
}
