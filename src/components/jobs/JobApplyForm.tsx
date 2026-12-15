"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Briefcase, Camera, Check, Loader2, Lock, Plus, X } from "lucide-react";
import {
  DONE_KEY,
  DRAFT_KEY,
  EDIT_DEVICES,
  EMPTY_STEP1,
  IDEA_PARTS,
  NEXT_STEP_NOTE,
  PHOTO_MAX_SIDE,
  PHOTO_PREFIX,
  QUESTIONS,
  ROLE_TITLE,
  START_WHEN,
  VEHICLES,
  checkAnswers,
  checkStep1,
  type JobRole,
  type Question,
  type Step1,
} from "@/lib/jobs";
import { cn } from "@/lib/utils";

const input = "w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-[15px] focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200";
const labelCls = "mb-1.5 block text-sm font-semibold text-gray-800";
type Opt = readonly (readonly [string, string])[];
type AnswerMap = Record<string, unknown>;

// "# heading" / "- bullet" / paragraph
function Intro({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flush = (k: number) => {
    if (bullets.length) blocks.push(<ul key={`u${k}`} className="mt-2 space-y-1.5">{bullets.map((b, i) => <li key={i} className="flex gap-2 text-[15px] leading-relaxed text-gray-700"><Check size={16} className="mt-1 shrink-0 text-brand-500" />{b}</li>)}</ul>);
    bullets = [];
  };
  text.split("\n").forEach((raw, i) => {
    const l = raw.trim();
    if (!l) return;
    if (l.startsWith("- ")) return void bullets.push(l.slice(2));
    flush(i);
    if (l.startsWith("# ")) blocks.push(<h3 key={i} className="mt-5 text-base font-bold text-gray-900">{l.slice(2)}</h3>);
    else blocks.push(<p key={i} className="mt-2 text-[15px] leading-relaxed text-gray-600">{l}</p>);
  });
  flush(-1);
  return <div>{blocks}</div>;
}

function Chips({ options, value, onChange, multi }: { options: Opt; value: string | string[]; onChange: (v: string | string[]) => void; multi?: boolean }) {
  const on = (k: string) => (multi ? (value as string[]).includes(k) : value === k);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([k, t]) => (
        <button
          type="button"
          key={k}
          onClick={() => (multi ? onChange(on(k) ? (value as string[]).filter((x) => x !== k) : [...(value as string[]), k]) : onChange(value === k ? "" : k))}
          className={cn("flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm", on(k) ? "border-brand-500 bg-brand-500 font-medium text-white" : "border-gray-200 bg-white text-gray-700")}
        >
          {multi && on(k) && <Check size={14} />}
          {t}
        </button>
      ))}
    </div>
  );
}

function Field({ id, label, hint, required, children, bad }: { id: string; label: string; hint?: string; required?: boolean; children: React.ReactNode; bad?: string }) {
  return (
    <div id={`f-${id}`} className={cn("scroll-mt-24 rounded-2xl", bad && "ring-2 ring-rose-300 ring-offset-4")}>
      <label className={labelCls}>{label}{required && <span className="text-rose-500"> *</span>}</label>
      {hint && <p className="-mt-1 mb-2 text-xs leading-relaxed text-gray-500">{hint}</p>}
      {children}
      {bad && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{bad}</p>}
    </div>
  );
}

function QuestionInput({ q, value, other, onChange, onOther }: { q: Question; value: unknown; other?: string; onChange: (v: unknown) => void; onOther: (v: string) => void }) {
  if (q.kind === "text" || q.kind === "url") {
    return <input className={input} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} inputMode={q.kind === "url" ? "url" : undefined} placeholder={q.kind === "url" ? "https://" : q.placeholder} maxLength={300} />;
  }
  if (q.kind === "textarea") return <textarea className={input} rows={4} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} maxLength={2000} />;
  if (q.kind === "urls") {
    const list = Array.isArray(value) && value.length ? (value as string[]) : Array.from({ length: q.min }, () => "");
    return (
      <div className="space-y-2">
        {list.map((u, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-center text-xs font-semibold text-gray-400">{i + 1}</span>
            <input className={input} inputMode="url" placeholder="https://" value={u} maxLength={300} onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))} />
            {list.length > q.min && <button type="button" onClick={() => onChange(list.filter((_, j) => j !== i))} className="shrink-0 rounded-full p-2 text-gray-400 hover:bg-gray-100" aria-label="ลบลิงก์"><X size={16} /></button>}
          </div>
        ))}
        {list.length < q.max && <button type="button" onClick={() => onChange([...list, ""])} className="ml-7 flex items-center gap-1 text-sm font-medium text-brand-600"><Plus size={15} /> เพิ่มลิงก์</button>}
      </div>
    );
  }
  if (q.kind === "scale") {
    return (
      <div>
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} onClick={() => onChange(n)} className={cn("rounded-xl border py-3 text-base font-semibold", value === n ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-700")}>{n}</button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-gray-400"><span>{q.low}</span><span>{q.high}</span></div>
      </div>
    );
  }
  if (q.kind === "single" || q.kind === "multi") {
    const v = q.kind === "multi" ? (Array.isArray(value) ? (value as string[]) : []) : ((value as string) ?? "");
    return (
      <div className="space-y-2">
        <Chips options={q.options} value={v} onChange={onChange} multi={q.kind === "multi"} />
        {q.kind === "multi" && q.other && (v as string[]).includes("other") && <input className={input} placeholder="ระบุโปรแกรมอื่นๆ" value={other ?? ""} maxLength={120} onChange={(e) => onOther(e.target.value)} />}
      </div>
    );
  }
  // idea: Hook / Body / CTA
  const idea = (value && typeof value === "object" ? value : {}) as Record<string, string>;
  return (
    <div className="space-y-2.5 rounded-2xl bg-gray-50 p-3">
      {q.kind === "idea" && q.intro && <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-800">{q.intro}</p>}
      {IDEA_PARTS.map(([k, t, ph]) => (
        <div key={k}>
          <p className="mb-1 text-xs font-semibold text-gray-600">{t}</p>
          <textarea className={input} rows={k === "body" ? 3 : 2} placeholder={ph} value={idea[k] ?? ""} maxLength={1000} onChange={(e) => onChange({ ...idea, [k]: e.target.value })} />
        </div>
      ))}
    </div>
  );
}

// shrink a picked photo to a small JPEG data URL (phones give 5–10 MB photos)
function resizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext("2d");
      if (!g) return reject(new Error("no canvas"));
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL("image/jpeg", 0.82);
      out.startsWith(PHOTO_PREFIX) ? resolve(out) : reject(new Error("bad"));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("load")); };
    img.src = url;
  });
}

function PhotoPicker({ value, onChange, bad }: { value: string; onChange: (v: string) => void; bad?: string }) {
  const [msg, setMsg] = useState("");
  return (
    <div id="f-photo" className="flex items-center gap-4">
      <label className="relative flex h-24 w-24 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-gray-300 bg-gray-50 text-gray-400">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="รูปโปรไฟล์" className="h-full w-full object-cover" />
        ) : (
          <Camera size={28} />
        )}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setMsg("");
            try {
              onChange(await resizePhoto(f));
            } catch {
              setMsg("เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น (JPG / PNG)");
            }
          }}
        />
      </label>
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-gray-800">รูปโปรไฟล์ <span className="text-rose-500">*</span></p>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-500">รูปหน้าตรงชัดๆ เห็นหน้าเต็ม ใช้ประกอบการพิจารณาเท่านั้น</p>
        {value && <button type="button" onClick={() => onChange("")} className="mt-1 text-xs font-medium text-rose-600">ลบรูป</button>}
        {(msg || bad) && <p className="mt-1 text-xs text-rose-600">{msg || bad}</p>}
      </div>
    </div>
  );
}

export function JobApplyForm({ role, open, intro }: { role: JobRole; open: boolean; intro: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0); // 0 intro, 1 personal, 2 questions, 3 confirm
  const [s1, setS1] = useState<Step1>(EMPTY_STEP1);
  const [ans, setAns] = useState<AnswerMap>({});
  const [linksPublic, setLinksPublic] = useState(false);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [photo, setPhoto] = useState(""); // data URL; kept in memory only (too big for the saved draft)
  const [err, setErr] = useState("");
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState("");
  const loaded = useRef(false);
  const top = useRef<HTMLDivElement>(null);

  // keep answers in this browser in case the page is closed by mistake
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY(role)) ?? "null");
      if (d) {
        if (d.s1) setS1({ ...EMPTY_STEP1, ...d.s1 });
        if (d.ans) setAns(d.ans);
      }
    } catch {}
    loaded.current = true;
  }, [role]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(DRAFT_KEY(role), JSON.stringify({ s1, ans }));
    } catch {}
  }, [role, s1, ans]);

  const go = (n: number) => {
    setErr("");
    setBad("");
    setStep(n);
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  };
  const fail = (msg: string, field: string) => {
    setErr(msg);
    setBad(field);
    requestAnimationFrame(() => document.getElementById(`f-${field}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const set1 = <K extends keyof Step1>(k: K, v: Step1[K]) => {
    setS1((p) => ({ ...p, [k]: v }));
    if (bad === k) setBad("");
  };

  async function next1() {
    if (!photo) return fail("อัปโหลดรูปโปรไฟล์ก่อน (รูปหน้าตรงชัดๆ)", "photo");
    const c = checkStep1(s1);
    if (!c.ok) return fail(c.error, c.field);
    setBusy(true);
    try {
      const r = await fetch("/api/public/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "check", phone: c.value.phone, lineId: c.value.lineId }) });
      const d = await r.json().catch(() => ({}));
      if (d.taken) return setBlocked(d.error);
      if (!r.ok) return setErr(d.error ?? "ตรวจสอบไม่สำเร็จ ลองใหม่อีกครั้ง");
      go(2);
    } catch {
      setErr("เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่");
    } finally {
      setBusy(false);
    }
  }
  function next2() {
    const c = checkAnswers(role, ans);
    if (!c.ok) return fail(c.error, c.key);
    go(3);
  }
  async function submit() {
    setErr("");
    setBusy(true);
    try {
      const r = await fetch("/api/public/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", role, step1: s1, answers: ans, photo, linksPublic, consent, website, utm: new URLSearchParams(location.search).get("src") ?? "" }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409) return setBlocked(d.error);
      if (!r.ok) {
        if (d.step && d.step !== 3) go(d.step);
        setErr(d.error ?? "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
        return;
      }
      try {
        sessionStorage.setItem(DONE_KEY, JSON.stringify({ refNo: d.refNo ?? 0, role, fullName: s1.fullName.trim(), nickname: s1.nickname.trim(), phoneTail: s1.phone.replace(/\D/g, "").slice(-4), at: new Date().toISOString() }));
        localStorage.removeItem(DRAFT_KEY(role));
      } catch {}
      router.push("/jobs/done");
    } catch {
      setErr("เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่");
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="bg-gradient-to-br from-brand-500 to-brand-600 px-5 pb-6 pt-8 text-white">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-white/80"><Briefcase size={14} /> รับสมัครงาน · Agency Content Marketing</p>
      <h1 className="mt-2 text-2xl font-bold leading-tight">{ROLE_TITLE[role]}</h1>
    </header>
  );

  if (!open) {
    return (
      <div className="mx-auto max-w-xl">
        {header}
        <div className="m-5 rounded-2xl bg-white p-6 text-center shadow-sm">
          <Lock className="mx-auto text-gray-400" size={28} />
          <p className="mt-3 text-lg font-semibold">ปิดรับสมัครตำแหน่งนี้แล้ว</p>
          <p className="mt-1 text-sm text-gray-500">ขอบคุณที่สนใจ ติดตามประกาศรอบถัดไปได้ทาง LINE ที่คุณทักมา</p>
        </div>
      </div>
    );
  }

  if (blocked) {
    return (
      <div className="mx-auto max-w-xl">
        {header}
        <div className="m-5 rounded-2xl bg-white p-6 text-center shadow-sm">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600"><Check size={24} /></span>
          <p className="mt-3 text-lg font-semibold">คุณส่งใบสมัครไว้แล้ว</p>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">{blocked}</p>
          <button onClick={() => { setBlocked(""); go(1); }} className="mt-5 text-sm font-medium text-brand-600 underline">กลับไปแก้เบอร์โทร / Line ID</button>
        </div>
      </div>
    );
  }

  const questions = QUESTIONS[role];
  return (
    <div className="mx-auto max-w-xl pb-16">
      <div ref={top} />
      {header}
      {step > 0 && (
        <div className="sticky top-0 z-10 border-b border-gray-100 bg-white/95 px-5 py-3 backdrop-blur">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500">
            <span>ขั้นที่ {step} จาก 3 · {["", "ข้อมูลส่วนตัวและอุปกรณ์", "คำถามสำหรับตำแหน่งนี้", "ตรวจและยืนยัน"][step]}</span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {[1, 2, 3].map((n) => <span key={n} className={cn("h-1.5 rounded-full", n <= step ? "bg-brand-500" : "bg-gray-200")} />)}
          </div>
        </div>
      )}

      <div className="space-y-5 p-5">
        {step === 0 && (
          <>
            <section className="rounded-2xl bg-white p-5 shadow-sm"><Intro text={intro} /></section>
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold">ขั้นตอนการสมัคร</h3>
              <ol className="mt-3 space-y-2.5 text-sm text-gray-700">
                {["กรอกข้อมูลส่วนตัวและอุปกรณ์", "ตอบคำถามสำหรับตำแหน่งนี้ พร้อมแนบลิงก์ผลงาน", "ตรวจและกดส่งใบสมัคร แล้วแคปหน้าจอส่งกลับใน LINE", "ทีมงานติดต่อกลับภายใน 3 วัน เพื่อนัดสัมภาษณ์ออนไลน์"].map((t, i) => (
                  <li key={t} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{i + 1}</span>{t}</li>
                ))}
              </ol>
              <p className="mt-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800">ใช้เวลาประมาณ 10–15 นาที เตรียมลิงก์ผลงานไว้ให้พร้อม · สมัครได้คนละ 1 ตำแหน่งเท่านั้น</p>
            </section>
            <button onClick={() => go(1)} className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-500 py-4 text-base font-semibold text-white shadow-md active:scale-[0.98]">เริ่มกรอกใบสมัคร <ArrowRight size={18} /></button>
          </>
        )}

        {step === 1 && (
          <section className="space-y-5 rounded-2xl bg-white p-5 shadow-sm">
            <PhotoPicker value={photo} onChange={(v) => { setPhoto(v); if (bad === "photo") setBad(""); }} bad={bad === "photo" ? err : ""} />
            <Field id="fullName" label="ชื่อ-นามสกุล" required bad={bad === "fullName" ? err : ""}><input className={input} value={s1.fullName} onChange={(e) => set1("fullName", e.target.value)} maxLength={120} autoComplete="name" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="nickname" label="ชื่อเล่น" required bad={bad === "nickname" ? err : ""}><input className={input} value={s1.nickname} onChange={(e) => set1("nickname", e.target.value)} maxLength={40} /></Field>
              <Field id="age" label="อายุ" required bad={bad === "age" ? err : ""}><input className={input} inputMode="numeric" value={s1.age} onChange={(e) => set1("age", e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="ปี" /></Field>
            </div>
            <Field id="phone" label="เบอร์โทร" required bad={bad === "phone" ? err : ""}><input className={input} inputMode="tel" value={s1.phone} onChange={(e) => set1("phone", e.target.value)} maxLength={20} autoComplete="tel" placeholder="0812345678" /></Field>
            <Field id="lineId" label="Line ID" hint="ใช้ติดต่อกลับเพื่อนัดสัมภาษณ์" required bad={bad === "lineId" ? err : ""}><input className={input} value={s1.lineId} onChange={(e) => set1("lineId", e.target.value)} maxLength={60} autoCapitalize="none" /></Field>
            <Field id="province" label="จังหวัด / โซนที่พักอาศัย" required bad={bad === "province" ? err : ""}><input className={input} value={s1.province} onChange={(e) => set1("province", e.target.value)} maxLength={120} placeholder="เช่น กรุงเทพฯ – บางนา" /></Field>
            <Field id="vehicle" label="พาหนะส่วนตัว" required bad={bad === "vehicle" ? err : ""}><Chips options={VEHICLES} value={s1.vehicle} onChange={(v) => set1("vehicle", v as string)} /></Field>
            <Field id="phoneModel" label="รุ่นมือถือที่ใช้" required bad={bad === "phoneModel" ? err : ""}><input className={input} value={s1.phoneModel} onChange={(e) => set1("phoneModel", e.target.value)} maxLength={80} placeholder="เช่น iPhone 16 Pro" /></Field>
            <Field id="editDevice" label="อุปกรณ์ที่ใช้ตัดต่อ" hint="เลือกได้หลายข้อ" required bad={bad === "editDevice" ? err : ""}><Chips multi options={EDIT_DEVICES} value={s1.editDevice} onChange={(v) => set1("editDevice", v as string[])} /></Field>
            <Field id="startWhen" label="พร้อมเริ่มงานเมื่อไหร่" required bad={bad === "startWhen" ? err : ""}><Chips options={START_WHEN} value={s1.startWhen} onChange={(v) => set1("startWhen", v as string)} /></Field>
            <Field id="expectedSalary" label="เงินเดือนที่คาดหวัง (บาท)" required bad={bad === "expectedSalary" ? err : ""}><input className={input} inputMode="numeric" value={s1.expectedSalary} onChange={(e) => set1("expectedSalary", e.target.value)} maxLength={40} placeholder="เช่น 18,000" /></Field>
          </section>
        )}

        {step === 2 && (
          <section className="space-y-6 rounded-2xl bg-white p-5 shadow-sm">
            {questions.map((q) => (
              <Field key={q.key} id={q.key} label={q.label} hint={q.hint} required={q.required} bad={bad === q.key ? err : ""}>
                <QuestionInput q={q} value={ans[q.key]} other={ans[`${q.key}Other`] as string | undefined} onChange={(v) => { setAns((p) => ({ ...p, [q.key]: v })); if (bad === q.key) setBad(""); }} onOther={(v) => setAns((p) => ({ ...p, [`${q.key}Other`]: v }))} />
              </Field>
            ))}
          </section>
        )}

        {step === 3 && (
          <>
            <section className="rounded-2xl bg-white p-5 text-sm shadow-sm">
              <h3 className="font-bold">ตรวจข้อมูลก่อนส่ง</h3>
              <dl className="mt-3 space-y-1.5">
                {[["ตำแหน่ง", ROLE_TITLE[role]], ["ชื่อ", `${s1.fullName} (${s1.nickname})`], ["เบอร์โทร", s1.phone], ["Line ID", s1.lineId], ["โซน", s1.province]].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3"><dt className="text-gray-500">{k}</dt><dd className="min-w-0 truncate text-right font-medium">{v}</dd></div>
                ))}
              </dl>
              <button onClick={() => go(1)} className="mt-3 text-xs font-medium text-brand-600 underline">แก้ข้อมูล</button>
            </section>
            <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
              <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-700">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-orange-500" checked={linksPublic} onChange={(e) => setLinksPublic(e.target.checked)} />
                <span>ยืนยันว่าลิงก์ผลงานทั้งหมด <b>เปิดสิทธิ์ให้ทุกคนดูได้แล้ว</b> (ถ้าเป็น Google Drive ตั้งค่า &quot;ทุกคนที่มีลิงก์&quot;) *</span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-700">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-orange-500" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>ยินยอมให้เก็บและใช้ข้อมูลส่วนตัวในใบสมัครนี้ เพื่อพิจารณาคัดเลือกเข้าทำงานเท่านั้น *</span>
              </label>
              <input tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </section>
            <p className="rounded-2xl bg-brand-50 p-4 text-sm leading-relaxed text-brand-900">{NEXT_STEP_NOTE}</p>
          </>
        )}

        {err && !bad && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</p>}

        {step > 0 && (
          <div className="flex gap-3">
            <button type="button" onClick={() => go(step - 1)} className="flex items-center justify-center gap-1 rounded-full border border-gray-200 bg-white px-5 py-3.5 text-sm font-semibold text-gray-700"><ArrowLeft size={16} /> ย้อนกลับ</button>
            {step < 3 ? (
              <button type="button" disabled={busy} onClick={step === 1 ? next1 : next2} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 py-3.5 text-base font-semibold text-white shadow-md disabled:opacity-50">
                {busy ? <Loader2 size={18} className="animate-spin" /> : <>ถัดไป <ArrowRight size={18} /></>}
              </button>
            ) : (
              <button type="button" disabled={busy || !consent || !linksPublic} onClick={submit} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 py-3.5 text-base font-semibold text-white shadow-md disabled:opacity-50">
                {busy ? <><Loader2 size={18} className="animate-spin" /> กำลังส่ง…</> : "ส่งใบสมัคร"}
              </button>
            )}
          </div>
        )}
        {step > 0 && <p className="text-center text-xs text-gray-400">คำตอบถูกจำไว้ในเครื่องนี้ ถ้าปิดหน้าไปแล้วเปิดลิงก์เดิม ข้อมูลยังอยู่</p>}
      </div>
    </div>
  );
}
