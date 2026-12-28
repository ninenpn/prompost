"use client";

import { useEffect, useRef } from "react";
import { ExternalLink, X } from "lucide-react";
import { PLATFORMS, clipUrl, duration, embedUrl, num, pct, type Clip, type Platform } from "@/lib/research";
import { Pill } from "./parts";

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><dt className="text-xs font-semibold text-gray-500">{label}</dt><dd className="mt-0.5 text-sm leading-relaxed text-gray-800">{children}</dd></div>
);

// One clip: the original post playing next to why it worked.
export function ClipModal({ clip: c, images, onClose }: { clip: Clip; images: Record<string, string>; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab") return;
      const items = boxRef.current?.querySelectorAll<HTMLElement>("button, a[href], iframe, summary");
      if (!items?.length) return;
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus();
    };
  }, [onClose]);

  const a = c.analysis;
  const player = embedUrl(c.url);
  const link = clipUrl(c.url);
  const low = c.group === "low";
  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-center justify-center bg-black/40 p-3 sm:p-6" onMouseDown={onClose}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label={c.title || `คลิป ${c.n}`} onMouseDown={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-start gap-3 border-b border-gray-100 bg-white px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 text-base font-semibold text-gray-900">{c.title || "(ไม่มีชื่อ)"}</h3>
            <p className="truncate text-xs text-gray-500">{[`#${c.n}`, PLATFORMS[c.platform as Platform] ?? c.platform, c.creator, c.date, c.duration && duration(c.duration)].filter(Boolean).join(" · ")}</p>
          </div>
          <button ref={closeRef} onClick={onClose} aria-label="ปิด" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
        </div>
        <div className="grid gap-5 p-5 md:grid-cols-[280px_1fr]">
          <div className="space-y-3">
            {player && (
              <div className="mx-auto aspect-[9/16] w-full max-w-[280px] overflow-hidden rounded-xl bg-gray-900">
                <iframe src={player} title={`เล่นคลิป ${c.n}`} allowFullScreen allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" className="h-full w-full" />
              </div>
            )}
            {link && <a href={link} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">เปิดคลิปต้นฉบับ <ExternalLink size={14} /></a>}
          </div>
          <div className="min-w-0 space-y-4">
            <dl className="grid grid-cols-4 gap-2 rounded-xl bg-gray-50 p-3 text-center">
              {[["วิว", num(c.views)], ["ผู้ติดตาม", num(c.followers)], c.vs_median != null ? ["เทียบค่ากลาง", `${c.vs_median}x`] : ["วิวต่อผู้ติดตาม", c.reach_multiple != null ? `${num(c.reach_multiple)}x` : "-"], ["มีส่วนร่วม", pct(c.engagement_rate)]].map(([l, v]) => (
                <div key={l} className="flex flex-col-reverse justify-end"><dt className="text-[11px] text-gray-500">{l}</dt><dd className="text-sm font-semibold tabular-nums text-gray-900">{v}</dd></div>
              ))}
            </dl>
            {a && (
              <>
                <dl className="space-y-3">
                  <Row label="Hook">{a.hook}</Row>
                  <Row label={low ? "ทำไมถึงไม่ได้ผล" : "ทำไมถึงดัง"}><ul className="list-disc space-y-1 pl-4">{a.why.map((w) => <li key={w}>{w}</li>)}</ul></Row>
                  <Row label={low ? "ควรแก้อะไร" : c.group ? "ควรทำซ้ำอะไร" : "เอาไปใช้กับลูกค้า"}><span className="block rounded-xl bg-brand-50 px-3 py-2.5 text-brand-900">{a.adapt}</span></Row>
                </dl>
                <details className="rounded-xl border border-gray-100">
                  <summary className="cursor-pointer px-3 py-2.5 text-sm font-medium text-gray-700">วิธีถ่ายทำ และภาพทั้งคลิป</summary>
                  <div className="space-y-3 px-3 pb-3">
                    <dl className="space-y-3">
                      <Row label="โครงเรื่อง">{a.structure}</Row>
                      <Row label="กล้อง ตัดต่อ เสียง">{a.craft}</Row>
                      <Row label="ความยาก">{a.difficulty}</Row>
                      {c.facts?.cuts != null && <Row label="จังหวะที่วัดได้">ตัด {c.facts.cuts} ครั้ง · ช็อตละ {c.facts.avg_shot_sec ?? "-"} วิ · พูด {c.facts.words_per_sec ?? "-"} คำ/วิ</Row>}
                    </dl>
                    {(["hook", "story"] as const).map((k) => images[`${c.n}-${k}`] && (
                      <figure key={k}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={images[`${c.n}-${k}`]} alt="" loading="lazy" className="w-full rounded-lg" />
                        <figcaption className="mt-1 text-xs text-gray-500">{k === "hook" ? "3 วินาทีแรก" : "ภาพตลอดคลิป"}</figcaption>
                      </figure>
                    ))}
                  </div>
                </details>
                <div className="flex flex-wrap gap-1.5">{a.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
