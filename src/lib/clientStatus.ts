// Is this client still running? Pure (unit-tested).
//
// The owner can set it by hand (clients.lifecycle). Until then it is worked out from the clips:
// still work to do = active; everything bought has been made = done.

export type Lifecycle = "" | "active" | "finished" | "ended";
export type ClientStatus = "active" | "done" | "finished" | "ended";

export const CLIENT_STATUSES: { key: ClientStatus; label: string; style: string }[] = [
  { key: "active", label: "กำลังทำงาน", style: "bg-emerald-100 text-emerald-700" },
  { key: "done", label: "งานครบแล้ว", style: "bg-amber-100 text-amber-700" },
  { key: "finished", label: "จบแพ็กเกจเดียว", style: "bg-sky-100 text-sky-700" },
  { key: "ended", label: "ไม่ต่อสัญญา", style: "bg-gray-200 text-gray-600" },
];
export const statusInfo = (key: ClientStatus) => CLIENT_STATUSES.find((s) => s.key === key)!;

const OPEN = new Set(["plan", "shoot", "edit", "qc", "pending"]);
const FINISHED = new Set(["approved", "posted"]);

export type WorkFacts = { open: number; finished: number; bought: number; rounds: number };

// bought = clips in every package the client has bought. A package whose clips aren't in the system
// yet therefore still counts as work to do (a client who just renewed stays active).
export function workFacts(stages: { type: string }[], rounds: { clipCount: number }[]): WorkFacts {
  return {
    open: stages.filter((t) => OPEN.has(t.type)).length,
    finished: stages.filter((t) => FINISHED.has(t.type)).length,
    bought: rounds.reduce((n, r) => n + (r.clipCount || 0), 0),
    rounds: rounds.length,
  };
}

// needsUs: clips still waiting for us (e.g. approved but not on Drive yet)
export function clientStatus(client: { lifecycle?: Lifecycle; category?: string }, w: WorkFacts, needsUs = false): ClientStatus {
  if (client.lifecycle) return client.lifecycle;
  if (client.category) return "active"; // our own channels never "finish"
  if (needsUs || w.open > 0 || w.finished === 0 || w.finished < w.bought) return "active";
  return "done";
}

export type StatusEntry = { status: ClientStatus; auto: ClientStatus; rounds: number };

// One status per client, from the lists the client pages already load.
export function statusByClient(
  clients: { id: string; lifecycle?: Lifecycle; category?: string }[],
  stages: { clientId: string; type: string }[],
  rounds: { clientId: string; packageId: string }[],
  packages: { id: string; clipCount: number }[],
  needsUs: (clientId: string) => boolean = () => false,
): Record<string, StatusEntry> {
  const clipCount = new Map(packages.map((p) => [p.id, p.clipCount]));
  const stagesOf = new Map<string, { type: string }[]>();
  for (const t of stages) {
    const list = stagesOf.get(t.clientId);
    if (list) list.push(t);
    else stagesOf.set(t.clientId, [t]);
  }
  const roundsOf = new Map<string, { clipCount: number }[]>();
  for (const r of rounds) roundsOf.set(r.clientId, [...(roundsOf.get(r.clientId) ?? []), { clipCount: clipCount.get(r.packageId) ?? 0 }]);
  return Object.fromEntries(
    clients.map((c) => {
      const w = workFacts(stagesOf.get(c.id) ?? [], roundsOf.get(c.id) ?? []);
      const auto = clientStatus({ category: c.category }, w, needsUs(c.id));
      return [c.id, { status: c.lifecycle || auto, auto, rounds: w.rounds }];
    }),
  );
}
