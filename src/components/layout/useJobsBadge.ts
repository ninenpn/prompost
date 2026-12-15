"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";

export type FreshApplication = { id: string; role: string; nickname: string; createdAt: string };

// New job applications (status "ใหม่") for the owner / staff with the รับสมัครงาน permission.
// One shared request for the sidebar, the menu and the bell.
let shared: { at: number; p: Promise<FreshApplication[]> } | null = null;
let forbidden = false; // another workspace: the recruiting lives in one workspace only
function fetchFresh(force = false): Promise<FreshApplication[]> {
  if (forbidden) return Promise.resolve([]);
  if (!force && shared && Date.now() - shared.at < 30_000) return shared.p;
  const p = fetch("/api/jobs?summary=1", { cache: "no-store" }).then(async (r) => {
    if (r.status === 403) forbidden = true;
    if (!r.ok) return [];
    return ((await r.json()).fresh ?? []) as FreshApplication[];
  });
  shared = { at: Date.now(), p };
  p.catch(() => {
    if (shared?.p === p) shared = null;
  });
  return p;
}

export function useFreshApplications(): FreshApplication[] {
  const auth = useAuth();
  const can = auth.role === "owner" || Boolean(auth.permissions.recruit);
  const [list, setList] = useState<FreshApplication[]>([]);
  const load = useCallback((force = false) => {
    if (!can) return;
    fetchFresh(force).then(setList).catch(() => {});
  }, [can]);
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 120_000);
    const again = () => load(true);
    window.addEventListener("pp:refresh", again);
    window.addEventListener("pp:jobs", again);
    return () => {
      clearInterval(t);
      window.removeEventListener("pp:refresh", again);
      window.removeEventListener("pp:jobs", again);
    };
  }, [load]);
  return can ? list : [];
}
