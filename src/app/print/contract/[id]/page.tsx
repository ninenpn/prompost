import { notFound } from "next/navigation";
import { ContractDocument } from "@/components/contracts/ContractDocument";
import { ContractToolbar } from "@/components/contracts/ContractToolbar";
import { CONTRACT_COLUMNS, fromContractRow } from "@/lib/supabase/queries";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { viewerScope } from "@/lib/auth/viewer";
import { signerInfo, viewerIsOwner, withViewableSignatures } from "@/lib/contractServer";
import { verifiedSigner } from "@/lib/staffInfoServer";

export const dynamic = "force-dynamic";

// Staff preview / PDF of any contract (login-checked by the middleware).
export default async function PrintContractPage({ params }: { params: { id: string } }) {
  const viewer = await viewerScope();
  if (!viewer) notFound();
  const { data } = await workspaceDb(viewer.workspaceId, viewer.branchId).from("contracts").select(CONTRACT_COLUMNS).eq("id", params.id).maybeSingle();
  if (!data) notFound();
  const owner = await viewerIsOwner();
  // staff contracts are owner-only
  if (data.kind && data.kind !== "client" && !owner) notFound();
  let contract = await withViewableSignatures(fromContractRow(data));
  let signer = owner && contract.kind !== "client" ? await signerInfo(contract.id) : undefined;
  // not signed yet: fill in the team member's details the owner has checked
  if (owner && contract.kind !== "client" && contract.status !== "signed" && contract.staffId) {
    const verified = await verifiedSigner(viewer.workspaceId, contract.staffId);
    if (verified) {
      signer = signer ?? verified;
      contract = { ...contract, parties: { ...contract.parties, client: { ...contract.parties.client, name: verified.name } } };
    }
  }
  return (
    <div className="min-h-screen bg-gray-100">
      <ContractToolbar
        backHref="/documents"
        fileName={`สัญญา ${contract.parties.client.name} ${contract.contractNo}`.replace(/[\\/:*?"<>|]/g, " ")}
      />
      <div className="py-6">
        <ContractDocument contract={contract} signer={signer} />
      </div>
    </div>
  );
}
