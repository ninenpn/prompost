"use client";

import { useState } from "react";
import { STATUS_LABEL, type ResearchStatus } from "@/lib/research";
import { cn } from "@/lib/utils";

export const field = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300";
export const primaryBtn = "flex items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50";
export const quietBtn = "flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50";

export async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, cache: "no-store", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error([d.error ?? `ผิดพลาด (${r.status})`, ...(d.duplicates ?? d.details ?? [])].join("\n"));
  return d as T;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "ผิดพลาด ลองใหม่อีกครั้ง");

const STATUS_STYLE: Record<ResearchStatus, string> = {
  queued: "bg-gray-100 text-gray-600",
  running: "bg-amber-100 text-amber-700",
  done: "bg-emerald-100 text-emerald-700",
  failed: "bg-rose-100 text-rose-700",
  cancelled: "bg-gray-100 text-gray-500",
};
export const StatusPill = ({ status }: { status: ResearchStatus }) => (
  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_STYLE[status])}>{STATUS_LABEL[status]}</span>
);
export const Pill = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <span className={cn("rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600", className)}>{children}</span>
);

export function Chips({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-gray-500">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", on ? "border-brand-500 bg-brand-50 text-brand-700" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50")}>
              {o}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Segments<T extends string>({ options, value, onChange, label }: { options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1 [scrollbar-width:none]">
      {options.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={cn("shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium sm:px-3", value === k ? "bg-white text-brand-700 shadow-card" : "text-gray-500 hover:text-gray-800")}>
          {l}
        </button>
      ))}
    </div>
  );
}

// The worker sends 8 frames as one 4×2 sheet: show only the first frame, filling the box (which is 3:4).
const BOX = 3 / 4;
export function FirstFrame({ src }: { src: string }) {
  const [ratio, setRatio] = useState(9 / 16);
  const w = Math.max(1, ratio / BOX) * 1.04; // 4% bleed hides the line between frames
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / 4 / (e.currentTarget.naturalHeight / 2))}
      className="absolute -top-[2%] h-auto max-w-none" style={{ width: `${w * 400}%`, left: `${-((w - 1) / 2) * 100}%` }} />
  );
}
