import { notFound } from "next/navigation";
import { viewerScope } from "@/lib/auth/viewer";
import { BillingDocument } from "@/components/billing/BillingDocument";
import { PrintToolbar } from "@/components/billing/PrintToolbar";
import { createAdminClient as createClient } from "@/lib/supabase/admin";
import { docFileName } from "@/lib/docFileName";
import type { QuotationItem } from "@/lib/types";

export default async function PrintQuotationPage({ params }: { params: { id: string } }) {
  const supabase = createClient();

  const { data: quotation } = await supabase
    .from("quotations")
    .select("workspace_id, branch_id, quote_no, items, vat_percent, wht_percent, created_at, valid_until, payment_note, notes, client_id")
    .eq("id", params.id)
    .maybeSingle();
  if (!quotation) notFound();
  // staff print view: only documents of the viewer's own workspace (and branch)
  const viewer = await viewerScope();
  if (!viewer || quotation.workspace_id !== viewer.workspaceId || (viewer.branchId && quotation.branch_id !== viewer.branchId)) notFound();

  const [{ data: client }, { data: agency }] = await Promise.all([
    supabase.from("clients").select("name, billing_name, phone, address, tax_id, entity_type").eq("id", quotation.client_id).maybeSingle(),
    supabase.from("agency_settings").select("name, address, phone, tax_id, bank_info, signature_url").eq("workspace_id", quotation.workspace_id).maybeSingle(),
  ]);

  return (
    <div className="min-h-screen bg-gray-100">
      <PrintToolbar backHref="/documents" fileName={docFileName("Quotation", client?.billing_name || client?.name || "", quotation.quote_no)} />
      <div className="py-8">
        <BillingDocument
          docType="quotation"
          docNo={quotation.quote_no}
          date={quotation.created_at}
          validUntil={quotation.valid_until ?? undefined}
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
          items={quotation.items as QuotationItem[]}
          vatPercent={quotation.vat_percent}
          whtPercent={quotation.wht_percent}
          paymentNote={quotation.payment_note ?? undefined}
          notes={quotation.notes ?? undefined}
        />
      </div>
    </div>
  );
}
