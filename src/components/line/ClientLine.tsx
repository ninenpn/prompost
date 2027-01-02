"use client";

import { useCallback, useEffect, useState } from "react";
import { LinkCodeBox, lineApi } from "./shared";

type State = { available: boolean; notify: boolean; needs4k: boolean; linked: { at: string; group: boolean } | null };

// A client's page (team side): 4K switch, LINE alerts on/off, and linking their chat or group.
export function ClientLine({ clientId }: { clientId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [code, setCode] = useState<{ code: string; url: string | null; group: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => lineApi<State>(`/api/line/client?clientId=${clientId}`).then((s) => { setState(s); if (s.linked) setCode(null); }).catch(() => {}), [clientId]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (!code) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [code, load]);

  if (!state) return null;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  const patch = (body: Record<string, boolean>) => run(() => lineApi("/api/line/client", { method: "PATCH", body: JSON.stringify({ clientId, ...body }) }));
  const newCode = (group: boolean) => run(async () => setCode({ ...(await lineApi<{ code: string; url: string | null }>("/api/line/client", { method: "POST", body: JSON.stringify({ clientId }) })), group }));
  const row = "flex items-center justify-between gap-3 text-sm text-gray-800";

  return (
    <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-card">
      <label className={row}>
        <span>ลูกค้าต้องการไฟล์ 4K<span className="block text-xs text-gray-400">จะเตือน Editor ทุกครั้งที่มีงานตัด/แก้</span></span>
        <input type="checkbox" className="h-5 w-5 accent-brand-500" disabled={busy} checked={state.needs4k} onChange={(e) => patch({ needs4k: e.target.checked })} />
      </label>
      {state.available && (
        <>
          <label className={row}>
            <span>ส่งแจ้งเตือน LINE ให้ลูกค้า<span className="block text-xs text-gray-400">คลิปรอตรวจ เตือนซ้ำเมื่อค้าง 2 วัน และลิงก์ไฟล์ Final</span></span>
            <input type="checkbox" className="h-5 w-5 accent-brand-500" disabled={busy} checked={state.notify} onChange={(e) => patch({ notify: e.target.checked })} />
          </label>
          {state.linked ? (
            <p className={row}>
              <span className="text-emerald-700">✓ เชื่อม{state.linked.group ? "กลุ่ม" : "แชต"} LINE ของลูกค้าแล้ว</span>
              <button disabled={busy} onClick={() => window.confirm("เลิกเชื่อม LINE ของลูกค้ารายนี้?") && run(() => lineApi(`/api/line/client?clientId=${clientId}`, { method: "DELETE" }))} className="text-xs text-gray-400 hover:text-red-600">เลิกเชื่อม</button>
            </p>
          ) : (
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => newCode(true)} className="flex-1 rounded-lg border border-gray-200 py-2 text-sm font-medium">เชื่อมกลุ่มลูกค้า</button>
              <button disabled={busy} onClick={() => newCode(false)} className="flex-1 rounded-lg border border-gray-200 py-2 text-sm font-medium">เชื่อมแชตส่วนตัว</button>
            </div>
          )}
          {code && !state.linked && <LinkCodeBox code={code.code} url={code.url} group={code.group} />}
          {code && !code.group && !state.linked && <p className="text-xs text-gray-400">ส่งรหัสหรือ QR ให้ลูกค้ากดจากมือถือของลูกค้าเอง</p>}
          {state.notify && !state.linked && <p className="text-xs text-amber-600">เปิดแจ้งเตือนไว้ แต่ยังไม่ได้เชื่อม LINE จึงยังไม่มีข้อความส่ง</p>}
        </>
      )}
    </div>
  );
}
