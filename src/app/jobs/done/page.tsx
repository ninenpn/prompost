"use client";

import { useEffect, useState } from "react";
import { Camera, Check, Clock } from "lucide-react";
import { DONE_KEY, ROLE_TITLE, isJobRole, type JobRole } from "@/lib/jobs";

type Receipt = { refNo: number; role: JobRole; fullName: string; nickname: string; phoneTail: string; at: string };

// After submitting: a receipt to screenshot and send back in the LINE chat they applied from.
export default function JobDonePage() {
  const [r, setR] = useState<Receipt | null>(null);
  useEffect(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(DONE_KEY) ?? "null");
      if (v && isJobRole(v.role)) setR(v);
    } catch {}
  }, []);

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center px-5 py-10 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md"><Check size={34} /></span>
      <h1 className="mt-4 text-2xl font-bold">ส่งใบสมัครเรียบร้อย</h1>
      <p className="mt-1 text-sm text-gray-500">ขอบคุณที่สนใจร่วมงานกับเรา</p>

      {r && (
        <div className="mt-6 w-full rounded-3xl border-2 border-dashed border-brand-300 bg-white p-5 text-left shadow-sm">
          <p className="text-center text-xs font-semibold tracking-wide text-brand-700">ใบสมัครงาน</p>
          <p className="mt-1 text-center text-lg font-bold text-gray-900">{ROLE_TITLE[r.role]}</p>
          {r.refNo > 0 && <p className="mt-2 text-center text-sm text-gray-500">เลขที่ใบสมัคร <span className="text-2xl font-bold text-brand-700">#{r.refNo}</span></p>}
          <dl className="mt-4 space-y-1.5 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-gray-500">ชื่อ</dt><dd className="min-w-0 truncate text-right font-medium text-gray-900">{r.fullName}{r.nickname ? ` (${r.nickname})` : ""}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500">เบอร์ลงท้าย</dt><dd className="font-medium text-gray-900">{r.phoneTail}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500">ส่งเมื่อ</dt><dd className="font-medium text-gray-900">{new Date(r.at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
          </dl>
        </div>
      )}

      <div className="mt-6 w-full rounded-2xl bg-brand-50 p-5 text-left">
        <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Camera size={16} className="text-brand-600" /> ขั้นตอนสุดท้าย</p>
        <p className="mt-1.5 text-sm leading-relaxed text-gray-700">แคปหน้าจอนี้ แล้วส่งกลับในแชท LINE เดิมที่คุณทักมาสมัคร เพื่อยืนยันว่าส่งใบสมัครแล้ว</p>
      </div>
      <div className="mt-3 w-full rounded-2xl bg-white p-5 text-left shadow-sm">
        <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Clock size={16} className="text-brand-600" /> ทีมงานจะติดต่อกลับภายใน 3 วัน</p>
        <p className="mt-1.5 text-sm leading-relaxed text-gray-600">หากข้อมูลและไอเดียผ่านการพิจารณา เราจะทักไปทาง LINE เพื่อนัดสัมภาษณ์ออนไลน์</p>
      </div>
    </div>
  );
}
