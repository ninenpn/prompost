// Job application forms (/jobs/editor, /jobs/creator): questions, validation and labels,
// shared by the public form, the server route, the staff page and the tests.
// Keep this file free of "@/..." imports so node tests can load it directly.

export const JOB_ROLES = ["editor", "creator"] as const;
export type JobRole = (typeof JOB_ROLES)[number];
export const isJobRole = (v: unknown): v is JobRole => typeof v === "string" && (JOB_ROLES as readonly string[]).includes(v);

export const ROLE_TITLE: Record<JobRole, string> = {
  editor: "Short-form Video Editor",
  creator: "Content Creator (Short-form)",
};
export const ROLE_SHORT: Record<JobRole, string> = { editor: "Editor", creator: "Content Creator" };

type Opt = readonly (readonly [string, string])[];

// ---- step 1: the same for both roles ----
export const VEHICLES: Opt = [["car", "รถยนต์"], ["moto", "มอเตอร์ไซค์"], ["none", "ไม่มีรถส่วนตัว"]];
export const EDIT_DEVICES: Opt = [["mac", "Mac / MacBook"], ["pc", "PC / Notebook (Windows)"], ["tablet", "iPad / แท็บเล็ต"], ["phone", "มือถืออย่างเดียว"]];
export const START_WHEN: Opt = [["now", "เริ่มได้ทันที"], ["15", "ภายใน 15 วัน"], ["30", "ภายใน 30 วัน"]];

export type Step1 = {
  fullName: string;
  nickname: string;
  age: string;
  phone: string;
  lineId: string;
  province: string;
  vehicle: string;
  phoneModel: string;
  editDevice: string[];
  startWhen: string;
  expectedSalary: string;
};
export const EMPTY_STEP1: Step1 = { fullName: "", nickname: "", age: "", phone: "", lineId: "", province: "", vehicle: "", phoneModel: "", editDevice: [], startWhen: "", expectedSalary: "" };

// ---- step 2: per role ----
export type Question =
  | { key: string; kind: "text" | "textarea" | "url"; label: string; hint?: string; required?: boolean; placeholder?: string }
  | { key: string; kind: "urls"; label: string; hint?: string; required?: boolean; min: number; max: number }
  | { key: string; kind: "scale"; label: string; hint?: string; required?: boolean; low: string; high: string }
  | { key: string; kind: "single" | "multi"; label: string; hint?: string; required?: boolean; options: Opt; other?: boolean }
  | { key: string; kind: "idea"; label: string; hint?: string; required?: boolean; intro?: string };

export const IDEA_PARTS = [
  ["hook", "1) Hook: ประโยค/ภาพแรกใน 3 วินาที", "เช่น \"คาเฟ่นี้ไม่มีป้ายหน้าร้าน แต่คิวยาวทุกวัน\""],
  ["body", "2) Body: เนื้อหากลางคลิป", "เขียนเป็นสคริปต์สั้นๆ: พูดอะไร โชว์อะไร ถ่ายช็อตไหน เรียงตามลำดับ"],
  ["cta", "3) CTA: ประโยคปิดท้ายให้คนทำต่อ", "เช่น \"พิกัดอยู่ในโปรไฟล์ แวะมาลองได้เลย\""],
] as const;

export const QUESTIONS: Record<JobRole, Question[]> = {
  creator: [
    { key: "portfolio", kind: "urls", label: "ลิงก์ผลงานคลิปสั้นที่คุณทำ", hint: "3–5 ลิงก์ (TikTok / Reels / Shorts / Google Drive) ถ้าเป็นงานในนามลูกค้าก็ส่งได้", required: true, min: 3, max: 5 },
    { key: "behind", kind: "textarea", label: "เล่าเบื้องหลังผลงานที่ชอบที่สุด 1 ชิ้น", hint: "คิดไอเดียยังไง ถ่ายยังไง ตัดต่อยังไง และผลลัพธ์เป็นยังไง (ยอดวิว / ยอดขาย / ฟีดแบ็ก)", required: true },
    { key: "massUrl", kind: "url", label: "ลิงก์คลิปไวรัลที่คุณชอบ (ของใครก็ได้)", required: true },
    { key: "massWhy", kind: "textarea", label: "ทำไมคลิปนี้ถึงปัง", hint: "วิเคราะห์ Hook เนื้อหา มุมกล้อง การตัดต่อ หรือจังหวะที่ทำให้คนดูจนจบ", required: true },
    { key: "idea1", kind: "idea", label: "โจทย์ที่ 1: ร้านคาเฟ่เล็กๆ อยากให้คนแวะมาที่ร้านมากขึ้น", intro: "ลองสมมติว่าลูกค้าส่งโจทย์นี้มาให้คุณ: คิดคลิปสั้น 1 คลิป (ประมาณ 30–60 วินาที) แล้วเขียนเป็นสคริปต์ตามช่องด้านล่าง ไม่ต้องสมบูรณ์แบบ ไม่ต้องถ่ายจริง เราอยากดูวิธีคิดของคุณ", required: true },
    { key: "idea2", kind: "idea", label: "โจทย์ที่ 2: คลินิกความงาม อยากได้คนทักมาจองคิว", hint: "ทำแบบเดียวกับโจทย์ที่ 1: คิดคลิปสั้น 1 คลิป แล้วเขียนสคริปต์ตามช่องด้านล่าง", required: true },
    { key: "camera", kind: "scale", label: "ความมั่นใจในการพูด / ออกหน้ากล้อง", required: true, low: "ไม่ถนัดเลย", high: "มั่นใจมาก" },
    { key: "business", kind: "multi", label: "ประเภทธุรกิจที่ถนัดหรืออยากทำคอนเทนต์ให้", hint: "เลือกได้หลายข้อ", required: true, options: [["food", "ร้านอาหาร / คาเฟ่"], ["hotel", "โรงแรม / พูลวิลล่า"], ["beauty", "คลินิก / ความงาม"], ["product", "สินค้าทั่วไป / ไลฟ์สไตล์"]] },
    { key: "gsuite", kind: "single", label: "การใช้ Google Drive / Google Sheets", required: true, options: [["pro", "คล่องมาก"], ["ok", "พอใช้ได้"], ["never", "ยังไม่เคยใช้"]] },
    { key: "extra", kind: "textarea", label: "อยากบอกอะไรเราเพิ่มเติม (ไม่บังคับ)" },
  ],
  editor: [
    { key: "portfolio", kind: "urls", label: "ลิงก์ผลงานตัดต่อของคุณ", hint: "ใส่ลิงก์พอร์ตรวมลิงก์เดียวก็ได้ (Drive / Behance / เพจ / ช่อง) หรือกด \"เพิ่มลิงก์\" ถ้ามีหลายลิงก์ ควรมีทั้งงานคนพูดหน้ากล้อง งานรีวิว/ไลฟ์สไตล์ และงานขายของ", required: true, min: 1, max: 8 },
    { key: "software", kind: "multi", label: "โปรแกรมตัดต่อที่ใช้", hint: "เลือกได้หลายข้อ", required: true, options: [["capcut", "CapCut"], ["premiere", "Premiere Pro"], ["davinci", "DaVinci Resolve"], ["other", "อื่นๆ"]], other: true },
    { key: "speed", kind: "text", label: "คลิปยาว 60 วินาที (มีซับ มีเอฟเฟกต์พื้นฐาน) ใช้เวลาตัดเสร็จประมาณกี่ชั่วโมง", placeholder: "เช่น 2–3 ชั่วโมง", required: true },
    { key: "skills", kind: "multi", label: "ทักษะเสริม", hint: "เลือกได้หลายข้อ (ไม่บังคับ)", options: [["color", "Color Grading (ปรับสี)"], ["audio", "Audio Mixing (ปรับเสียง)"], ["cover", "ทำปกคลิป (Canva / Photoshop)"]] },
    { key: "wfh", kind: "single", label: "ความพร้อมทำงานแบบ Work from Home", required: true, options: [["ready", "พร้อมมาก (มีคอม เน็ตแรง จัดเวลาเองได้)"], ["ok", "พอใช้ได้"]] },
    { key: "extra", kind: "textarea", label: "อยากบอกอะไรเราเพิ่มเติม (ไม่บังคับ)" },
  ],
};

// ---- statuses (staff side) ----
export const JOB_STATUSES = [
  ["new", "ใหม่"],
  ["interview", "นัดสัมภาษณ์"],
  ["interviewed", "สัมภาษณ์แล้ว"],
  ["test", "ส่งโจทย์ทดสอบ"],
  ["hired", "รับเข้าทำงาน"],
  ["rejected", "ไม่ผ่าน"],
  ["withdrawn", "ผู้สมัครถอนตัว"],
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number][0];
export const isJobStatus = (v: unknown): v is JobStatus => typeof v === "string" && JOB_STATUSES.some((s) => s[0] === v);
export const STATUS_TONE: Record<JobStatus, string> = {
  new: "bg-sky-100 text-sky-700",
  interview: "bg-amber-100 text-amber-700",
  interviewed: "bg-violet-100 text-violet-700",
  test: "bg-orange-100 text-orange-700",
  hired: "bg-emerald-100 text-emerald-700",
  rejected: "bg-gray-200 text-gray-600",
  withdrawn: "bg-gray-100 text-gray-500",
};

export const labelOf = (list: Opt, v: string) => list.find((x) => x[0] === v)?.[1] ?? v;

// ---- normalizing / checks ----
export const normalizePhone = (s: string) => s.replace(/[^\d+]/g, "").replace(/^\+?66/, "0");
export const validPhone = (s: string) => /^0\d{8,9}$/.test(s);
// LINE IDs are case-insensitive; people type them with or without "@" and spaces
export const lineKey = (s: string) => s.trim().toLowerCase().replace(/^@/, "").replace(/\s+/g, "");
export function isUrl(s: string): boolean {
  if (!/^https?:\/\//i.test(s.trim())) return false;
  try {
    const u = new URL(s.trim());
    return Boolean(u.hostname.includes("."));
  } catch {
    return false;
  }
}

// people paste "tiktok.com/@me/video/1" without the scheme: add it for them
export function fixUrl(s: string): string {
  const t = s.trim();
  if (!t || /^https?:\/\//i.test(t)) return t;
  return /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(t) ? `https://${t}` : t;
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const inOpt = (v: unknown, list: Opt) => (typeof v === "string" && list.some((x) => x[0] === v) ? v : "");

// Step 1 → cleaned values, or the first problem (Thai) to show.
export function checkStep1(raw: Partial<Record<keyof Step1, unknown>>): { ok: true; value: Step1 } | { ok: false; error: string; field: keyof Step1 } {
  const v: Step1 = {
    fullName: str(raw.fullName, 120),
    nickname: str(raw.nickname, 40),
    age: str(raw.age, 3).replace(/\D/g, ""),
    phone: normalizePhone(str(raw.phone, 30)),
    lineId: str(raw.lineId, 60),
    province: str(raw.province, 120),
    vehicle: inOpt(raw.vehicle, VEHICLES),
    phoneModel: str(raw.phoneModel, 80),
    editDevice: Array.isArray(raw.editDevice) ? [...new Set(raw.editDevice.filter((x): x is string => typeof x === "string" && EDIT_DEVICES.some((d) => d[0] === x)))] : [],
    startWhen: inOpt(raw.startWhen, START_WHEN),
    expectedSalary: str(raw.expectedSalary, 40),
  };
  const age = Number(v.age);
  if (!v.fullName) return { ok: false, error: "กรอกชื่อ-นามสกุล", field: "fullName" };
  if (!v.nickname) return { ok: false, error: "กรอกชื่อเล่น", field: "nickname" };
  if (!v.age || !(age >= 15 && age <= 70)) return { ok: false, error: "กรอกอายุเป็นตัวเลข", field: "age" };
  if (!validPhone(v.phone)) return { ok: false, error: "เบอร์โทรไม่ถูกต้อง (ตัวเลข 9–10 หลัก)", field: "phone" };
  if (!lineKey(v.lineId)) return { ok: false, error: "กรอก Line ID", field: "lineId" };
  if (!v.province) return { ok: false, error: "กรอกจังหวัด / โซนที่พัก", field: "province" };
  if (!v.vehicle) return { ok: false, error: "เลือกพาหนะส่วนตัว", field: "vehicle" };
  if (!v.phoneModel) return { ok: false, error: "กรอกรุ่นมือถือที่ใช้", field: "phoneModel" };
  if (v.editDevice.length === 0) return { ok: false, error: "เลือกอุปกรณ์ที่ใช้ตัดต่ออย่างน้อย 1 อย่าง", field: "editDevice" };
  if (!v.startWhen) return { ok: false, error: "เลือกวันที่พร้อมเริ่มงาน", field: "startWhen" };
  if (!v.expectedSalary) return { ok: false, error: "กรอกเงินเดือนที่คาดหวัง", field: "expectedSalary" };
  return { ok: true, value: v };
}

export type Answers = Record<string, string | string[] | number | Record<string, string>>;

// Step 2 → only the known keys, cleaned, or the first problem.
export function checkAnswers(role: JobRole, raw: unknown): { ok: true; value: Answers } | { ok: false; error: string; key: string } {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Answers = {};
  for (const q of QUESTIONS[role]) {
    const v = src[q.key];
    if (q.kind === "text" || q.kind === "url" || q.kind === "textarea") {
      const s = q.kind === "url" ? fixUrl(str(v, 300)) : str(v, q.kind === "textarea" ? 2000 : 300);
      if (q.required && !s) return { ok: false, error: `ตอบข้อ "${q.label}"`, key: q.key };
      if (q.kind === "url" && s && !isUrl(s)) return { ok: false, error: `ลิงก์ในข้อ "${q.label}" ต้องขึ้นต้นด้วย https://`, key: q.key };
      if (s) out[q.key] = s;
    } else if (q.kind === "urls") {
      const list = (Array.isArray(v) ? v : []).map((x) => fixUrl(str(x, 300))).filter(Boolean).slice(0, q.max);
      const bad = list.find((x) => !isUrl(x));
      if (bad) return { ok: false, error: `ลิงก์ผลงานต้องขึ้นต้นด้วย https:// (${bad.slice(0, 40)})`, key: q.key };
      if (q.required && list.length < q.min) return { ok: false, error: `ใส่ลิงก์ผลงานอย่างน้อย ${q.min} ลิงก์`, key: q.key };
      if (list.length) out[q.key] = list;
    } else if (q.kind === "scale") {
      const n = Number(v);
      if (!(n >= 1 && n <= 5)) {
        if (q.required) return { ok: false, error: `ให้คะแนนข้อ "${q.label}"`, key: q.key };
      } else out[q.key] = Math.round(n);
    } else if (q.kind === "single") {
      const s = inOpt(v, q.options);
      if (q.required && !s) return { ok: false, error: `เลือกคำตอบข้อ "${q.label}"`, key: q.key };
      if (s) out[q.key] = s;
    } else if (q.kind === "multi") {
      const list = [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && q.options.some((o) => o[0] === x)))];
      if (q.required && list.length === 0) return { ok: false, error: `เลือกอย่างน้อย 1 ข้อใน "${q.label}"`, key: q.key };
      if (list.length) out[q.key] = list;
      if (q.other && list.includes("other")) {
        const o = str(src[`${q.key}Other`], 120);
        if (o) out[`${q.key}Other`] = o;
      }
    } else if (q.kind === "idea") {
      const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
      const idea: Record<string, string> = {};
      for (const [part] of IDEA_PARTS) {
        const s = str(o[part], 1000);
        if (q.required && !s) return { ok: false, error: `${q.label.split(":")[0]}: กรอกช่อง ${part.toUpperCase()}`, key: q.key };
        if (s) idea[part] = s;
      }
      if (Object.keys(idea).length) out[q.key] = idea;
    }
  }
  return { ok: true, value: out };
}

// ---- the first page of each form (editable by staff; this is the built-in text) ----
// Format: "# heading", "- bullet", anything else is a paragraph.
export const DEFAULT_INTRO: Record<JobRole, string> = {
  creator: [
    "เราเป็น Agency Content Marketing รับทำการตลาดออนไลน์ให้ธุรกิจขนาดเล็ก ช่วยให้พ่อค้าแม่ค้ามีการตลาดที่สู้เจ้าใหญ่ได้ โดยไม่ต้องจ่ายเยอะ",
    "# หน้าที่ความรับผิดชอบ",
    "- คิดไอเดียคอนเทนต์ (เน้นคลิปสั้น Short-form)",
    "- ถ่ายทำและตัดต่อคลิป (ใช้โปรแกรมอะไรก็ได้ เช่น CapCut, Premiere Pro, DaVinci)",
    "- ลงคลิปตามแพลตฟอร์ม และติดตามวัดผล",
    "# คุณสมบัติ & อุปกรณ์",
    "- คิดคอนเทนต์ได้ ถ่ายเป็น ตัดต่อเริ่ด",
    "- เข้าใจธรรมชาติ Short-form ทำงานเป็นระบบ",
    "- ใช้ Google Drive, Google Sheets เป็น",
    "- มีโทรศัพท์ iPhone 16 Pro ขึ้นไป (สำหรับถ่ายทำ)",
    "- มีอุปกรณ์เตรียมให้: ไฟ, ไมค์, ขาตั้งกล้อง",
    "- มีรถส่วนตัว สะดวกเดินทาง (มีรถยนต์พิจารณาเป็นพิเศษ)",
    "- หากใช้ PC หรือ Mac ได้ จะพิจารณาเป็นพิเศษ",
    "# รูปแบบงาน & สวัสดิการ",
    "- Work from Everywhere (ออกถ่ายหน้างานตามคิว)",
    "- เงินเดือน 15,000 – 18,000 บาท (ตามประสบการณ์)",
    "- ค่าเดินทางเบิกได้ · วันหยุดสัปดาห์ละ 1 วัน",
  ].join("\n"),
  editor: [
    "เราเป็น Agency Content Marketing รับทำการตลาดออนไลน์ให้ธุรกิจขนาดเล็ก ช่วยให้พ่อค้าแม่ค้ามีการตลาดที่สู้เจ้าใหญ่ได้ โดยไม่ต้องจ่ายเยอะ",
    "# หน้าที่ความรับผิดชอบ",
    "- ตัดต่อคลิปสั้น (TikTok / Reels / Shorts) ให้ลูกค้าหลายประเภทธุรกิจ",
    "- ใส่ซับ เอฟเฟกต์ เพลง และปรับจังหวะให้คนดูจนจบ",
    "- ส่งดราฟให้ตรวจ แก้ตามคอมเมนต์ และส่งไฟล์ Final ขึ้น Google Drive ตามกำหนด",
    "# คุณสมบัติ",
    "- ตัดต่อคลิปสั้นได้หลายสไตล์ (Talking Head, Vlog, Hard Sell)",
    "- ใช้โปรแกรมตัดต่อได้คล่อง เช่น CapCut, Premiere Pro, DaVinci Resolve",
    "- ทำงานตรงเวลา รับฟีดแบ็กและแก้งานได้ไว",
    "- มีคอมพิวเตอร์และอินเทอร์เน็ตที่พร้อมทำงาน",
    "# รูปแบบงาน",
    "- Work from Home",
    "- ค่าตอบแทนตามประสบการณ์และผลงาน",
  ].join("\n"),
};

export const NEXT_STEP_NOTE = "หากข้อมูลและไอเดียผ่านการพิจารณา ทีมงานจะติดต่อกลับทาง LINE เพื่อนัดสัมภาษณ์ออนไลน์ และส่งฟุตเทจทดสอบการตัดต่อสั้นๆ หลังการสัมภาษณ์";
export const DRAFT_KEY = (role: JobRole) => `jobs:draft:${role}`;
export const DONE_KEY = "jobs:done";

// ---- profile photo: the browser sends a small JPEG as a data URL ----
export const PHOTO_PREFIX = "data:image/jpeg;base64,";
export const PHOTO_MAX_CHARS = 700_000; // ~500 KB of JPEG
export const PHOTO_MAX_SIDE = 640;
// → the JPEG bytes, or null when it isn't a real (small) JPEG
export function photoBytes(v: unknown): Buffer | null {
  if (typeof v !== "string" || !v.startsWith(PHOTO_PREFIX) || v.length > PHOTO_MAX_CHARS) return null;
  const buf = Buffer.from(v.slice(PHOTO_PREFIX.length), "base64");
  return buf.length > 100 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? buf : null;
}
