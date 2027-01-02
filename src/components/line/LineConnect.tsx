"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, MessageCircle } from "lucide-react";
import { LinkCodeBox, lineApi } from "./shared";

// "Connect my LINE" on a person's own page. Hidden while LINE isn't switched on.
export function LineConnect() {
  const [state, setState] = useState<{ available: boolean; linkedAt: string | null; enabled?: boolean; token?: boolean } | null>(null);
  const [code, setCode] = useState<{ code: string; url: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState(false);

  const load = useCallback(() => lineApi<{ available: boolean; linkedAt: string | null }>("/api/line/me").then(setState).catch(() => {}), []);
  useEffect(() => void load(), [load]);
  // after sending the code in LINE the person comes back here
  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => lineApi<{ available: boolean; linkedAt: string | null }>("/api/line/me").then((s) => { if (s.linkedAt) { setState(s); setCode(null); } }).catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [code]);

  if (!state) return null;
  if (!state.available)
    return (
      <div className="flex items-center gap-2.5 rounded-2xl border border-gray-100 bg-gray-50 p-3">
        <MessageCircle size={20} className="shrink-0 text-gray-300" />
        <div>
          <p className="text-sm font-semibold text-gray-500">แจ้งเตือนทาง LINE ยังไม่เปิดใช้</p>
          <p className="text-xs text-gray-400">{state.enabled === false ? "ผู้ดูแลระบบยังไม่ได้เปิด LINE ให้ Workspace นี้" : "ระบบยังตั้งค่า LINE ไม่ครบ"}</p>
        </div>
      </div>
    );

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-card">
      <div className="flex items-center gap-2.5">
        {state.linkedAt ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : <MessageCircle size={20} className="shrink-0 text-[#06c755]" />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-900">{state.linkedAt ? "เชื่อม LINE แล้ว" : "รับแจ้งเตือนงานทาง LINE"}</p>
          <p className="text-xs text-gray-500">{state.linkedAt ? "งานที่เกี่ยวกับคุณจะแจ้งเข้าแชต" : "เชื่อมครั้งเดียว งานเข้า/สั่งแก้/รอตรวจ จะแจ้งในแชต"}</p>
        </div>
        {state.linkedAt ? (
          <button disabled={busy} onClick={() => window.confirm("เลิกรับแจ้งเตือนทาง LINE?") && run(async () => { await lineApi("/api/line/me", { method: "DELETE" }); await load(); })} className="shrink-0 text-xs text-gray-400 hover:text-red-600">เลิกเชื่อม</button>
        ) : (
          <button disabled={busy} onClick={() => run(async () => setCode(await lineApi("/api/line/me", { method: "POST" })))} className="shrink-0 rounded-lg bg-[#06c755] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">เชื่อม LINE</button>
        )}
      </div>
      {state.linkedAt && (
        <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
          <p className="text-[11px] leading-relaxed text-gray-400">แจ้งเตือนงานส่งช่วง 08:00–22:00 (นอกเวลาจะรอส่งตอนเช้า) และไม่แจ้งเรื่องที่คุณทำเอง</p>
          <button disabled={busy} onClick={() => run(async () => { await lineApi("/api/line/me", { method: "POST", body: JSON.stringify({ test: true }) }); setTested(true); })} className="shrink-0 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 disabled:opacity-50">
            {tested ? "ส่งแล้ว ✓" : "ส่งทดสอบ"}
          </button>
        </div>
      )}
      {code && !state.linkedAt && <LinkCodeBox code={code.code} url={code.url} />}
    </div>
  );
}
