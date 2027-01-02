"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { BUSINESS_TYPES, CALL_TIMES, PACKAGES, baht, infoLines, type SaleArea } from "@/lib/salePage";
import { cn } from "@/lib/utils";

const INCLUDED = ["คิดไอเดียและเขียนสคริปต์", "ถ่ายที่ร้านของคุณ", "ตัดต่อพร้อมซับ", "ลิงก์ตรวจงานและดูสถานะทุกคลิป"];
const STEPS = [
  ["1. คุย", "รู้จักร้านคุณ", "เป้าหมาย จุดขาย ลูกค้าที่อยากได้"],
  ["2. วางแผน", "ส่งไอเดียให้เลือก", "คุณเลือกใช้ แก้ หรือไม่ใช้ได้ทีละคลิป"],
  ["3. ถ่าย", "ทีมไปถ่ายที่ร้าน", "รวมหลายคลิปในคิวเดียว"],
  ["4. ตัดและตรวจ", "คุณดูก่อนทุกคลิป", "เปิดลิงก์จากมือถือ กดผ่านหรือขอแก้"],
  ["5. ลงคลิป", "พร้อมโพส", "เห็นสถานะทุกคลิปในลิงก์เดียว"],
];
const COMPARE = [
  ["คนคิด ถ่าย ตัด", "คุณทำทุกอย่าง", "คนเดียวทำทุกหน้าที่", "แยกคนตามหน้าที่"],
  ["อุปกรณ์และโปรแกรม", "ซื้อเอง", "บริษัทต้องจัดให้", "ทีมเตรียมมา"],
  ["วันที่คนลาหรือลาออก", "คลิปหยุด", "ต้องหาคนใหม่", "มีทีมรับช่วงต่อ"],
  ["จำนวนคลิปต่อเดือน", "แล้วแต่เวลาว่าง", "แล้วแต่คน", "ตกลงไว้ชัด 20 หรือ 30"],
];

const field = "min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-base text-gray-900";
const label = "mb-1.5 block text-sm font-semibold";
const h2 = "text-balance text-[26px] font-bold leading-snug sm:text-4xl";
const wrap = "mx-auto max-w-5xl px-5";

const priceOf = (a: SaleArea | undefined, pk: number) => (pk === 20 ? a?.price20 : pk === 30 ? a?.price30 : null) ?? null;

export function PricingPage({ areas }: { areas: SaleArea[] }) {
  const [areaId, setAreaId] = useState("");
  const [pk, setPk] = useState(20);
  const [form, setForm] = useState({ name: "", businessName: "", phone: "", lineId: "", businessType: BUSINESS_TYPES[0], callTime: CALL_TIMES[0], consent: false, website: "" });
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const sending = useRef(false); // a double tap must send once
  const area = areas.find((a) => a.id === areaId);
  const price = priceOf(area, pk);
  const priceText = !area ? "เลือกจังหวัดเพื่อดูราคา" : pk === 0 ? "ให้ทีมช่วยแนะนำ" : price ? `${baht(price)}/เดือน` : "สอบถามราคา";
  const perClip = price && pk ? `เฉลี่ย ${baht(Math.round(price / pk))} ต่อคลิป` : "";
  const pkName = pk ? `${pk} คลิป/เดือน` : "ยังไม่เลือกแพ็กเกจ";
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setError("");
  };
  const toForm = (n?: number) => {
    if (n !== undefined) setPk(n);
    document.getElementById("form")?.scrollIntoView({ behavior: "smooth" });
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setState("sending");
    setError("");
    try {
      const r = await fetch("/api/public/pricing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, areaId, package: pk }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งไม่สำเร็จ");
      setState("idle");
      sending.current = false;
    }
  }

  const areaSelect = (id: string, className = "") => (
    <select id={id} value={areaId} onChange={(e) => { setAreaId(e.target.value); setError(""); }} className={cn(field, className)}>
      <option value="">เลือกจังหวัด</option>
      {areas.map((a) => (
        <option key={a.id} value={a.id}>{a.name}</option>
      ))}
    </select>
  );

  return (
    <div className="pb-24 md:pb-0">
      <header className="bg-brand-500 pb-10 pt-5 md:pb-16">
        <div className={wrap}>
          <div className="mb-8 flex items-center justify-between md:mb-12">
            <div className="flex items-center gap-2.5 text-lg font-bold">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
              พร้อมโพส
            </div>
            <button onClick={() => toForm()} className="font-medium underline-offset-4 hover:underline">ให้ทีมติดต่อกลับ</button>
          </div>
          <div className="grid items-center gap-8 md:grid-cols-2 md:gap-14">
            <div>
              <h1 className="text-balance text-[33px] font-bold leading-tight sm:text-5xl">มีคลิปลงทั้งเดือน โดยคุณไม่ต้องถ่ายและตัดเอง</h1>
              <p className="mt-4 max-w-md text-lg">ทีมพร้อมโพสคิดคอนเทนต์ ถ่าย และตัดต่อคลิปสั้นให้ร้านของคุณทุกเดือน</p>
              <ul className="mt-6 space-y-2 font-medium">
                {["ตกลงจำนวนคลิปต่อเดือนไว้ชัดเจน", "คุณตรวจทุกคลิปก่อนลง", `มีทีมดูแลใน ${areas.map((a) => a.name).join(" · ")}`].map((t) => (
                  <li key={t} className="flex gap-2.5">
                    <Play size={14} className="mt-1.5 shrink-0 fill-current" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-3xl bg-white p-5 sm:p-6">
              <label className={label} htmlFor="area1">ร้านของคุณอยู่จังหวัดไหน</label>
              {areaSelect("area1")}
              <div className="my-4 grid grid-cols-2 gap-1 rounded-2xl bg-gray-100 p-1" role="group" aria-label="เลือกแพ็กเกจ">
                {PACKAGES.map((n) => (
                  <button key={n} type="button" aria-pressed={pk === n} onClick={() => setPk(n)} className={cn("min-h-11 rounded-xl font-semibold", pk === n ? "bg-gray-900 text-white" : "text-gray-500")}>{n} คลิป</button>
                ))}
              </div>
              <div className="grid grid-cols-10 gap-1" aria-hidden="true">
                {Array.from({ length: 30 }, (_, i) => (
                  <span key={i} className={cn("flex aspect-square items-center justify-center rounded-md", i < (pk || 20) ? "bg-brand-100 text-brand-500" : "bg-gray-100 text-transparent")}>
                    <Play size={11} className="fill-current" />
                  </span>
                ))}
              </div>
              <div className="my-4" aria-live="polite">
                <p className="text-sm text-gray-500">{area ? `ราคาสำหรับ${area.name}` : "ราคาแต่ละจังหวัดไม่เท่ากัน"}</p>
                <p className={cn("font-bold tabular-nums", area ? "text-3xl" : "text-xl")}>{priceText}</p>
                <p className="text-sm text-gray-500">{perClip}</p>
              </div>
              <button onClick={() => toForm()} className="min-h-12 w-full rounded-full bg-brand-500 font-semibold hover:bg-brand-400">ให้ทีมติดต่อกลับ</button>
            </div>
          </div>
        </div>
      </header>

      <section className="bg-gray-100 py-14 md:py-20">
        <div className={wrap}>
          <h2 className={h2}>เลือกตามความถี่ที่อยากลง</h2>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <label htmlFor="area2" className="font-semibold">ราคาสำหรับ</label>
            {areaSelect("area2", "w-auto min-w-52")}
          </div>
          <div className="mt-7 grid gap-4 md:grid-cols-2">
            {PACKAGES.map((n) => {
              const p = priceOf(area, n);
              return (
                <article key={n} className={cn("flex flex-col rounded-3xl border-2 bg-white p-6", pk === n ? "border-brand-500" : "border-transparent")}>
                  <p className="text-3xl font-bold">{n} คลิป</p>
                  <p className="mt-1 text-gray-500">{n === 20 ? "ลงวันจันทร์ถึงศุกร์ เหมาะกับร้านที่เพิ่งเริ่มทำคลิปจริงจัง" : "ลงได้ทุกวัน เหมาะกับร้านที่มีโปรหรือสินค้าใหม่บ่อย"}</p>
                  <p className="mt-4 text-3xl font-bold tabular-nums">{!area ? "เลือกจังหวัด" : p ? baht(p) : "สอบถามราคา"}</p>
                  <p className="text-sm text-gray-500">{p ? `ต่อเดือน เฉลี่ย ${baht(Math.round(p / n))} ต่อคลิป` : area ? `ทีม${area.name}จะแจ้งราคาให้` : "ราคาแต่ละจังหวัดไม่เท่ากัน"}</p>
                  <ul className="my-5 space-y-2">
                    {[...INCLUDED, ...infoLines(area?.info ?? "")].map((t) => (
                      <li key={t} className="flex gap-2.5">
                        <Play size={13} className="mt-1.5 shrink-0 fill-brand-500 text-brand-500" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                  <button onClick={() => toForm(n)} className="mt-auto min-h-12 rounded-full bg-gray-900 font-semibold text-white">สนใจ {n} คลิป</button>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-14 md:py-20">
        <div className={wrap}>
          <h2 className={h2}>เดือนแรกเป็นแบบนี้</h2>
          <ol className="mt-8 grid gap-5 border-l-4 border-brand-500 md:grid-cols-5 md:gap-4 md:border-l-0 md:border-t-4">
            {STEPS.map(([n, t, d]) => (
              <li key={n} className="pl-4 md:pl-0 md:pt-4">
                <p className="text-sm font-bold text-brand-700">{n}</p>
                <h3 className="text-lg font-semibold">{t}</h3>
                <p className="text-sm text-gray-500">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="pb-14 md:pb-20">
        <div className={wrap}>
          <h2 className={h2}>เทียบกับทางอื่นที่คุณคิดอยู่</h2>
          <div className="mt-6 overflow-x-auto" tabIndex={0} aria-label="ตารางเปรียบเทียบ">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr>
                  {["", "ทำเอง", "จ้างพนักงาน 1 คน", "พร้อมโพส"].map((t, i) => (
                    <th key={i} className={cn("border-b border-gray-200 px-4 py-3 font-semibold", i === 3 && "bg-brand-50")}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARE.map((row) => (
                  <tr key={row[0]}>
                    {row.map((t, i) => (
                      <td key={i} className={cn("border-b border-gray-200 px-4 py-3 align-top", i === 3 && "bg-brand-50 font-medium")}>{t}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="pb-14 md:pb-20">
        <div className={wrap}>
          <h2 className={h2}>เรื่องที่ลูกค้าถามก่อนเริ่ม</h2>
          {[
            ["ทำไมแต่ละจังหวัดราคาไม่เท่ากัน", "แต่ละพื้นที่มีทีมดูแลของตัวเอง ค่าเดินทางและค่าทีมจึงต่างกัน ราคาที่เห็นหลังเลือกจังหวัดคือราคาของพื้นที่คุณ"],
            ["ไม่ชอบคลิป ขอแก้ได้ไหม", "ได้ คุณตรวจก่อนลงทุกคลิป"],
          ].map(([q, a]) => (
            <details key={q} className="border-b border-gray-200 py-4">
              <summary className="cursor-pointer text-lg font-semibold">{q}</summary>
              <p className="mt-2 max-w-2xl text-gray-500">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="form" className="bg-gray-900 py-14 text-white md:py-20">
        <div className={cn(wrap, "grid gap-8 md:grid-cols-5 md:gap-12")}>
          <div className="md:col-span-2">
            <h2 className={h2}>ทิ้งเบอร์ไว้ ทีมของจังหวัดคุณโทรกลับ</h2>
            <p className="mt-3 text-gray-300">คุยรายละเอียดและเช็กคิวถ่ายให้ก่อน ยังไม่ต้องจ่ายอะไร</p>
            <div className="mt-6 border-t border-gray-700 pt-5">
              <p>{pkName} · {area?.name ?? "ยังไม่เลือกจังหวัด"}</p>
              <p className="text-2xl font-bold tabular-nums">{priceText}</p>
              <p className="text-gray-300">{perClip}</p>
            </div>
          </div>
          <div className="rounded-3xl bg-white p-5 text-gray-900 sm:p-7 md:col-span-3">
            {state === "done" ? (
              <div role="status">
                <h3 className="text-2xl font-semibold">ได้รับข้อมูลแล้ว</h3>
                <p className="mt-2">ทีมที่ดูแล{area?.name}จะโทรกลับที่ {form.phone}</p>
              </div>
            ) : (
              <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className={label} htmlFor="n">ชื่อผู้ติดต่อ</label>
                  <input id="n" required maxLength={120} autoComplete="name" className={field} value={form.name} onChange={(e) => set("name", e.target.value)} />
                </div>
                <div>
                  <label className={label} htmlFor="b">ชื่อร้าน / ธุรกิจ</label>
                  <input id="b" required maxLength={120} autoComplete="organization" className={field} value={form.businessName} onChange={(e) => set("businessName", e.target.value)} />
                </div>
                <div>
                  <label className={label} htmlFor="t">เบอร์โทร</label>
                  <input id="t" required type="tel" inputMode="tel" autoComplete="tel" placeholder="0812345678" className={field} value={form.phone} onChange={(e) => set("phone", e.target.value)} />
                </div>
                <div>
                  <label className={label} htmlFor="l">Line ID (ไม่บังคับ)</label>
                  <input id="l" maxLength={80} autoCapitalize="none" className={field} value={form.lineId} onChange={(e) => set("lineId", e.target.value)} />
                </div>
                <div>
                  <label className={label} htmlFor="area3">จังหวัด</label>
                  {areaSelect("area3")}
                </div>
                <div>
                  <label className={label} htmlFor="pk">แพ็กเกจที่สนใจ</label>
                  <select id="pk" className={field} value={pk} onChange={(e) => setPk(Number(e.target.value))}>
                    <option value={20}>20 คลิป/เดือน</option>
                    <option value={30}>30 คลิป/เดือน</option>
                    <option value={0}>ยังไม่แน่ใจ ขอคำแนะนำ</option>
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor="k">ประเภทธุรกิจ</label>
                  <select id="k" className={field} value={form.businessType} onChange={(e) => set("businessType", e.target.value)}>
                    {BUSINESS_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor="w">สะดวกให้โทรช่วงไหน</label>
                  <select id="w" className={field} value={form.callTime} onChange={(e) => set("callTime", e.target.value)}>
                    {CALL_TIMES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={form.website} onChange={(e) => set("website", e.target.value)} />
                <label className="flex items-start gap-2.5 text-sm sm:col-span-2">
                  <input type="checkbox" required className="mt-0.5 h-5 w-5 shrink-0" checked={form.consent} onChange={(e) => set("consent", e.target.checked)} />
                  ยินยอมให้พร้อมโพสใช้ข้อมูลนี้เพื่อติดต่อกลับเรื่องแพ็กเกจ
                </label>
                {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
                <button disabled={state === "sending"} className="min-h-12 rounded-full bg-brand-500 font-semibold disabled:opacity-60 sm:col-span-2">{state === "sending" ? "กำลังส่ง…" : "ให้ทีมติดต่อกลับ"}</button>
              </form>
            )}
          </div>
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 border-t border-gray-200 bg-white px-4 py-3 md:hidden">
        <div className="min-w-0">
          <p className="truncate text-xs text-gray-500">{pkName} · {area?.name ?? "ยังไม่เลือกจังหวัด"}</p>
          <p className="truncate font-bold">{priceText}</p>
        </div>
        <button onClick={() => toForm()} className="min-h-11 shrink-0 rounded-full bg-brand-500 px-5 font-semibold">ให้ติดต่อกลับ</button>
      </div>
    </div>
  );
}
