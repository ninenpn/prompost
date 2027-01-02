"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy } from "lucide-react";

export async function lineApi<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "ทำรายการไม่สำเร็จ");
  return d as T;
}

// The one-time code, with a button / QR that opens our OA with it already typed.
export function LinkCodeBox({ code, url, group }: { code: string; url: string | null; group?: boolean }) {
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { width: 180, margin: 1 }).then(setQr).catch(() => {});
  }, [url]);
  return (
    <div className="space-y-2 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-center">
      <p className="text-xs text-gray-500">
        {group ? "เชิญบัญชี LINE OA ของเราเข้ากลุ่มลูกค้า แล้วพิมพ์รหัสนี้ในกลุ่ม" : "เปิดแชต LINE OA ของเรา แล้วส่งรหัสนี้"} (ใช้ได้ 15 นาที ครั้งเดียว)
      </p>
      <p className="select-all text-lg font-bold tracking-wider text-gray-900">{code}</p>
      <div className="flex justify-center gap-2">
        <button onClick={() => navigator.clipboard?.writeText(code).then(() => setCopied(true))} className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
          <Copy size={14} /> {copied ? "คัดลอกแล้ว" : "คัดลอกรหัส"}
        </button>
        {url && !group && (
          <a href={url} target="_blank" rel="noreferrer" className="rounded-lg bg-[#06c755] px-4 py-2 text-sm font-semibold text-white">เปิด LINE</a>
        )}
      </div>
      {qr && !group && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="QR เปิดแชต LINE" className="mx-auto hidden h-36 w-36 sm:block" />
      )}
    </div>
  );
}
