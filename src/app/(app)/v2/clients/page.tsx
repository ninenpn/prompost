"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ListChecks, Plus, Search } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { Topbar } from "@/components/layout/Topbar";
import { LoadingView } from "@/components/ui/LoadingView";
import { AppGrid, ClientTile } from "@/components/v2/AppGrid";
import { BranchSelect, ClientStatusFilter, inBranch, type StatusChoice } from "@/components/clients/ClientStatusFilter";
import { ClientModal, type ClientFormValues } from "@/components/clients/ClientModal";
import { ClientGroupSheet } from "@/components/clients/ClientGroupSheet";
import { assignPackageToClient, createClientRow, listBranches, listClientLogos, listClientPackages, listClients, listPackages, listTaskStageRows } from "@/lib/supabase/queries";
import { statusByClient, type ClientStatus } from "@/lib/clientStatus";
import { fetchBadge } from "@/components/layout/useReviewBadge";
import { clientReasons, reasonText, type BadgeData, type ClientReasons } from "@/lib/reviewBadge";
import type { Branch, Client, ClientPackage, Package } from "@/lib/types";

const total = (r?: ClientReasons) => (r ? r.review + r.deliver + r.revise : 0);

// New UI: clients as a grid of app icons — just logo + name; everything else is inside.
export default function V2ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [badge, setBadge] = useState<BadgeData | null>(null);
  const [query, setQuery] = useState("");
  const auth = useAuth();
  // All = every client, Me = the clients I am responsible for (remembered on this device)
  const [scope, setScope] = useState<"all" | "me">("all");
  useEffect(() => {
    try {
      if (localStorage.getItem("prompost:clients-scope") === "me") setScope("me");
    } catch {}
  }, []);
  const pickScope = (v: "all" | "me") => {
    setScope(v);
    try {
      localStorage.setItem("prompost:clients-scope", v);
    } catch {}
  };
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branch, setBranch] = useState("");
  // running clients first; "all" is one tap away
  const [status, setStatus] = useState<StatusChoice>("active");
  const [work, setWork] = useState<{ stages: { clientId: string; type: string }[]; rounds: ClientPackage[]; packages: Package[] } | null>(null);
  const [sorting, setSorting] = useState(false);
  const [creating, setCreating] = useState(false);
  const saving = useRef(false); // a second tap on บันทึก must not add the client twice
  const router = useRouter();

  async function addClient(values: ClientFormValues, packageId?: string) {
    if (saving.current) return;
    saving.current = true;
    try {
      const created = await createClientRow(values);
      // the client exists from here on: a package that fails is added on its page, not by saving again
      if (packageId) await assignPackageToClient(created.id, packageId).catch((err) => {
        console.error(err);
        window.alert("เพิ่มลูกค้าแล้ว แต่ผูกแพ็คเกจไม่สำเร็จ เพิ่มแพ็คเกจได้ในหน้าลูกค้า");
      });
      router.push(`/v2/clients/${created.id}`);
    } catch (err) {
      console.error(err);
      window.alert("เพิ่มลูกค้าไม่สำเร็จ ลองใหม่อีกครั้ง");
      saving.current = false;
    }
  }

  useEffect(() => {
    Promise.all([
      listClients(),
      listClientLogos().catch(() => ({}) as Record<string, string>),
      // without these the page still works: every client shows, just not sorted by status
      Promise.all([listTaskStageRows(), listClientPackages(), listPackages()]).catch((err) => {
        console.error(err);
        return null;
      }),
      listBranches().catch(() => [] as Branch[]),
    ])
      .then(([c, l, w, b]) => {
        setWork(w && { stages: w[0], rounds: w[1], packages: w[2] });
        setBranches(b);
        setClients(c);
        setLogos(l);
      })
      .finally(() => setLoading(false));
    // the red dots fill in after the grid shows
    fetchBadge().then(setBadge).catch(() => {});
  }, []);

  // red number = clips waiting for us in this client (waiting for QC, being re-edited after a
  // revision request, or approved and still to be put on Drive); the text under the name says which.
  const needs = useMemo(() => (badge ? clientReasons(badge) : new Map<string, ClientReasons>()), [badge]);

  // groups: customers, and each of our own channels (พร้อมโพส, Tradetalk, …)
  const [group, setGroup] = useState<string>("all");
  const categories = useMemo(() => [...new Set(clients.map((c) => c.category).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "th")), [clients]);
  const statuses = useMemo(() => (work ? statusByClient(clients, work.stages, work.rounds, work.packages, (id) => total(needs.get(id)) > 0) : null), [clients, work, needs]);
  const running = useMemo(() => (statuses ? clients.filter((c) => !c.category && statuses[c.id].status === "active").length : null), [clients, statuses]);

  // everything except the status filter, so each status can show how many it holds
  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients
      .filter((c) => inBranch(c, branch))
      .filter((c) => scope === "all" || c.managerId === auth.staffId)
      .filter((c) => group === "all" || (group === "customer" ? !c.category : c.category === group))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.nameEn ?? "").toLowerCase().includes(q))
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.name.localeCompare(b.name, "th"));
  }, [clients, query, group, scope, branch, auth.staffId]);
  // the numbers mean customers: our own channels are left out unless that group is picked
  const counted = useMemo(() => (group === "all" ? matching.filter((c) => !c.category) : matching), [matching, group]);
  const counts = useMemo(() => {
    const n: Record<ClientStatus, number> = { active: 0, done: 0, finished: 0, ended: 0 };
    if (statuses) for (const c of counted) n[statuses[c.id].status] += 1;
    return n;
  }, [counted, statuses]);
  // a search looks through every status: an old client must still be findable
  const shown = query.trim() || status === "all" || !statuses ? matching : matching.filter((c) => statuses[c.id].status === status);

  return (
    <>
      <Topbar title="ลูกค้า" subtitle={loading ? "" : running === null ? `${clients.length} ราย` : `กำลังทำ ${running} · รวม ${clients.filter((c) => !c.category).length} ราย`} />
      <div className="flex-1 space-y-4 p-4 sm:p-6">
        <div className="flex items-center gap-2">
        <label className="relative block min-w-0 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาลูกค้า"
            className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
          />
        </label>
        <button onClick={() => setCreating(true)} disabled={loading} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-500 px-3.5 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-40">
          <Plus size={16} />
          เพิ่มลูกค้า
        </button>
        </div>
        <div className="grid max-w-xs grid-cols-2 gap-1 rounded-lg bg-gray-100 p-0.5 text-xs font-medium">
          {([["all", `All (${clients.length})`], ["me", `Me (${clients.filter((c) => c.managerId === auth.staffId).length})`]] as const).map(([k, label]) => (
            <button key={k} onClick={() => pickScope(k)} className={`rounded-md py-1.5 ${scope === k ? "bg-white text-brand-700 shadow-sm" : "text-gray-500"}`}>
              {label}
            </button>
          ))}
        </div>
        {statuses && !loading && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 max-w-full">
              <ClientStatusFilter value={status} counts={counts} total={counted.length} onChange={setStatus} />
            </div>
            {!auth.branchId && branches.length > 0 && <BranchSelect value={branch} branches={branches} onChange={setBranch} />}
            <button onClick={() => setSorting(true)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">
              <ListChecks size={14} />
              จัดกลุ่มลูกค้า
            </button>
          </div>
        )}
        {categories.length > 0 && (
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
            {([["all", "ทั้งหมด"], ["customer", "ลูกค้า"], ...categories.map((c) => [c, c])] as [string, string][]).map(([k, label]) => (
              <button key={k} onClick={() => setGroup(k)} className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${group === k ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-600"}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        {loading ? (
          <LoadingView />
        ) : (
          <AppGrid>
            {shown.map((c) => (
              <ClientTile key={c.id} href={`/v2/clients/${c.id}`} name={c.parentId ? `${clients.find((x) => x.id === c.parentId)?.name ?? ""} · ${c.name}` : c.name} logo={logos[c.id] || c.brandImages?.[0]} color={c.colorTag} alert={total(needs.get(c.id))} reason={needs.get(c.id) ? reasonText(needs.get(c.id)!) : undefined} />
            ))}
          </AppGrid>
        )}
        {!loading && shown.length === 0 && <p className="py-10 text-center text-sm text-gray-400">{scope === "me" && !query ? "ยังไม่มีลูกค้าที่คุณดูแล (ตั้งผู้ดูแลได้ที่หน้าลูกค้า)" : query || status === "all" ? "ไม่พบลูกค้า" : "ไม่มีลูกค้าในสถานะนี้"}</p>}
      </div>
      {creating && <ClientModal packages={work?.packages ?? []} branches={auth.branchId ? [] : branches} onClose={() => setCreating(false)} onSave={addClient} />}
      {sorting && statuses && (
        <ClientGroupSheet
          clients={clients.filter((c) => !c.category)}
          statuses={statuses}
          branches={branches}
          canMoveBranch={!auth.branchId}
          onChanged={(id, patch) => setClients((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))}
          onClose={() => setSorting(false)}
        />
      )}
    </>
  );
}
