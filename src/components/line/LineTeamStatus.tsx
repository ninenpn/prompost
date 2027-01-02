"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { lineApi } from "./shared";

// Settings → ระบบ: who still has to connect LINE, and messages that failed.
export function LineTeamStatus() {
  const [s, setS] = useState<{ linked: string[]; missing: string[]; sent7d: number; queued: number; nextAt: string | null; enabled: boolean; token: boolean; scheduleRanAt: string | null; failed: { kind: string; error: string; created_at: string }[] } | null>(null);
  useEffect(() => void lineApi<NonNullable<typeof s>>("/api/line/status").then(setS).catch(() => {}), []);
  if (!s) return null;
  return (
    <Card className="space-y-2">
      <h3 className="text-sm font-semibold text-gray-900">แจ้งเตือน LINE ส่วนตัว</h3>
      {(!s.enabled || !s.token) && (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
          <p className="font-semibold">ยังส่ง LINE ไม่ได้ ปุ่ม “เชื่อม LINE” ของทุกคนจึงยังใช้ไม่ได้</p>
          {!s.enabled && <p>• ยังไม่ได้เปิดใช้ LINE ให้ Workspace นี้ — ผู้ดูแลระบบเปิดได้ที่ <a href="/admin" className="font-semibold underline">หน้าผู้ดูแลระบบ</a></p>}
          {!s.token && <p>• เว็บยังไม่มี LINE_CHANNEL_ACCESS_TOKEN — ใส่ใน Vercel แล้ว redeploy</p>}
        </div>
      )}
      <p className="text-sm text-gray-600">เชื่อมแล้ว {s.linked.length} คน · ส่งสำเร็จ 7 วันล่าสุด {s.sent7d} ข้อความ</p>
      {s.queued > 0 && s.nextAt && (
        <p className="text-sm text-amber-700">รอส่ง {s.queued} ข้อความ · ส่งเร็วสุด {new Date(s.nextAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" })}</p>
      )}
      <p className="text-xs text-gray-500">ตัวตั้งเวลาส่ง: {s.scheduleRanAt ? `ทำงานล่าสุด ${new Date(s.scheduleRanAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" })}` : "ยังไม่เคยทำงาน"}</p>
      {s.missing.length > 0 && <p className="text-xs text-gray-500">ยังไม่เชื่อม: {s.missing.join(", ")} (แต่ละคนกด “เชื่อม LINE” ที่หน้าโปรไฟล์ของตัวเอง)</p>}
      {s.failed.length > 0 && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          <p className="font-medium">ส่งไม่สำเร็จ {s.failed.length} รายการล่าสุด</p>
          {s.failed.slice(0, 3).map((f, i) => <p key={i} className="truncate">{f.error}</p>)}
        </div>
      )}
    </Card>
  );
}
