"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";

const RESULT: Record<string, string> = {
  linked: "ผูก Google แล้ว ครั้งหน้าเข้าสู่ระบบด้วย Google ได้",
  taken: "บัญชี Google นี้ผูกกับผู้ใช้อื่นอยู่แล้ว",
  failed: "ผูก Google ไม่สำเร็จ ลองใหม่อีกครั้ง",
};

// On a person's own page: link / unlink Google as a second way to log in. Hidden until it is set up.
export function GoogleLink() {
  const [state, setState] = useState<{ available: boolean; email: string | null } | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    fetch("/api/auth/google").then((r) => r.json()).then(setState).catch(() => {});
    setNote(RESULT[new URLSearchParams(window.location.search).get("google") ?? ""] ?? "");
  }, []);
  if (!state?.available) return null;

  async function unlink() {
    if (!window.confirm("เลิกผูก Google? (ยังเข้าด้วยรหัสผ่านได้)")) return;
    const r = await fetch("/api/auth/google", { method: "DELETE" });
    if (r.ok) setState({ available: true, email: null });
    else window.alert("ยกเลิกไม่สำเร็จ");
  }

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-3 shadow-card">
      <div className="flex items-center gap-2.5">
        {state.email ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : <KeyRound size={20} className="shrink-0 text-gray-500" />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-900">{state.email ? "ผูก Google แล้ว" : "เข้าสู่ระบบด้วย Google"}</p>
          <p className="truncate text-xs text-gray-500">{state.email || "ผูกครั้งเดียว ครั้งหน้าไม่ต้องพิมพ์รหัส"}</p>
        </div>
        {state.email ? (
          <button onClick={unlink} className="shrink-0 text-xs text-gray-400 hover:text-red-600">เลิกผูก</button>
        ) : (
          // a full page load: the browser has to leave for Google
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/api/auth/google/start?mode=link" className="shrink-0 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-800">ผูก Google</a>
        )}
      </div>
      {note && <p className="pt-2 text-xs text-gray-600">{note}</p>}
    </div>
  );
}
