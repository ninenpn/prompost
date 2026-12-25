// Event evaluation forms: questions, validation and summaries (shared by the form, the routes and the tests).
// To add another event, add an entry to EVENTS; its form is at /feedback/<key>.

export const SKIP = "skip"; // "ไม่ได้เข้าร่วม": saved, but left out of the averages
export type Rating = number | typeof SKIP;
type Options = readonly (readonly [string, string])[];

export type FeedbackQuestion =
  | { key: string; kind: "score"; label: string; hint?: string; required: true }
  | { key: string; kind: "ratings"; label: string; hint?: string; required: true; items: Options }
  | { key: string; kind: "single"; label: string; hint?: string; required: boolean; options: Options }
  | { key: string; kind: "text"; label: string; hint?: string; required: boolean; placeholder?: string };

export type FeedbackEvent = { key: string; title: string; subtitle: string; intro: string; video?: { driveId: string; title: string }; questions: FeedbackQuestion[] };

const BK_ACTIVITIES = [
  ["opening", "พิธีเปิด"],
  ["ice", "Ice Breaking"],
  ["team", "Team Building"],
  ["travel", "ท่องเที่ยวตามอัธยาศัย"],
  ["show", "การแสดงของแต่ละทีม"],
  ["star", "สอยดาว"],
  ["party", "ปาร์ตี้และแลกของขวัญ"],
  ["closing", "พิธีปิด"],
  ["vtr", "VTR การทำงานที่ผ่านมา"],
] as const;

export const EVENTS: Record<string, FeedbackEvent> = {
  "bk-outing": {
    key: "bk-outing",
    title: "ประเมินกิจกรรม Outing บริษัท BK",
    subtitle: "หุบป่าตาด · At The Mountain · 2 วัน 1 คืน",
    intro: "ขอบคุณที่มาสนุกด้วยกัน ช่วยบอกเราหน่อยว่าอะไรดี อะไรควรปรับ เพื่อให้ครั้งหน้าดีกว่าเดิม ใช้เวลาประมาณ 3 นาที ไม่ต้องใส่ชื่อก็ได้",
    video: { driveId: "19ZMO5wbrPFgV5A6HCIfWivZN_JWDNvo_", title: "VTR Outing 2026 หุบป่าตาด" },
    questions: [
      { key: "overall", kind: "score", label: "ภาพรวมของงานครั้งนี้", required: true },
      { key: "activities", kind: "ratings", label: "ให้คะแนนแต่ละกิจกรรม", hint: "1 = ควรปรับปรุง · 5 = ดีมาก", required: true, items: BK_ACTIVITIES },
      {
        key: "service", kind: "ratings", label: "การจัดงานและสถานที่", hint: "1 = ควรปรับปรุง · 5 = ดีมาก", required: true,
        items: [["transport", "การเดินทาง"], ["room", "ที่พัก"], ["food", "อาหารและเครื่องดื่ม"], ["staff", "ทีมงานและพิธีกร"], ["info", "การแจ้งข้อมูลและนัดหมาย"], ["safety", "ความปลอดภัย"]],
      },
      { key: "favorite", kind: "single", label: "ชอบช่วงไหนที่สุด", required: true, options: BK_ACTIVITIES },
      { key: "pace", kind: "single", label: "ตารางกิจกรรมเป็นอย่างไร", required: true, options: [["tight", "แน่นเกินไป"], ["ok", "กำลังดี"], ["loose", "ว่างเกินไป"]] },
      { key: "bond", kind: "single", label: "งานนี้ช่วยให้รู้จักและสนิทกับเพื่อนร่วมงานมากขึ้นไหม", required: true, options: [["lot", "มากขึ้นเยอะ"], ["some", "มากขึ้นบ้าง"], ["same", "เท่าเดิม"]] },
      { key: "again", kind: "single", label: "ถ้าจัดอีก อยากมาร่วมไหม", required: true, options: [["yes", "อยากมา"], ["maybe", "ไม่แน่ใจ"], ["no", "ไม่อยากมา"]] },
      { key: "liked", kind: "text", label: "สิ่งที่ประทับใจ", required: false, placeholder: "เล่าสั้นๆ ได้เลย" },
      { key: "improve", kind: "text", label: "สิ่งที่อยากให้ปรับปรุง", required: false, placeholder: "บอกตรงๆ ได้เลย" },
      { key: "next", kind: "text", label: "ครั้งหน้าอยากให้มีกิจกรรมอะไร", required: false },
    ],
  },
};

export const getEvent = (key: unknown): FeedbackEvent | null => (typeof key === "string" && Object.hasOwn(EVENTS, key) ? EVENTS[key] : null);
export const isUuidV = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const isScore = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;
export const TEXT_MAX = 2000;

export type Answers = Record<string, unknown>;

// Keeps only known questions and valid values; reports the first problem.
export function checkFeedback(ev: FeedbackEvent, raw: unknown): { ok: true; value: Answers } | { ok: false; key: string; error: string } {
  const a = (raw && typeof raw === "object" ? raw : {}) as Answers;
  const out: Answers = {};
  for (const q of ev.questions) {
    const v = a[q.key];
    if (q.kind === "score") {
      if (!isScore(v)) return { ok: false, key: q.key, error: "เลือกคะแนน 1–5" };
      out[q.key] = v;
    } else if (q.kind === "ratings") {
      const m = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      const row: Record<string, Rating> = {};
      for (const [k, label] of q.items) {
        const r = m[k];
        if (r !== SKIP && !isScore(r)) return { ok: false, key: q.key, error: `ยังไม่ได้ให้คะแนน "${label}" (ถ้าไม่ได้ร่วม กด "ไม่ได้ร่วม")` };
        row[k] = r;
      }
      out[q.key] = row;
    } else if (q.kind === "single") {
      if (q.options.some(([k]) => k === v)) out[q.key] = v;
      else if (q.required) return { ok: false, key: q.key, error: "เลือก 1 ข้อ" };
    } else {
      const t = typeof v === "string" ? v.trim().slice(0, TEXT_MAX) : "";
      if (t) out[q.key] = t;
      else if (q.required) return { ok: false, key: q.key, error: "กรอกข้อนี้ก่อน" };
    }
  }
  return { ok: true, value: out };
}

export type Average = { avg: number | null; n: number };
export function average(values: unknown[]): Average {
  const s = values.filter(isScore);
  return { avg: s.length ? s.reduce((x, y) => x + y, 0) / s.length : null, n: s.length };
}
export const ratingOf = (a: Answers, q: string, item: string): unknown => (a[q] as Record<string, unknown> | undefined)?.[item];

export type Response = { id: string; name: string; team: string; answers: Answers; createdAt: string };

// One row per person. Cells starting with = + - @ are quoted so a spreadsheet never runs them as a formula.
export function toCsv(ev: FeedbackEvent, rows: Response[]): string {
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ["เวลาที่ส่ง", "ชื่อ", "ทีม"];
  for (const q of ev.questions) {
    if (q.kind === "ratings") head.push(...q.items.map(([, t]) => t));
    else head.push(q.label);
  }
  const lines = rows.map((r) => {
    const c: unknown[] = [new Date(r.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }), r.name, r.team];
    for (const q of ev.questions) {
      const v = r.answers[q.key];
      if (q.kind === "ratings") for (const [k] of q.items) { const x = ratingOf(r.answers, q.key, k); c.push(x === SKIP ? "ไม่ได้ร่วม" : x); }
      else if (q.kind === "single") c.push(q.options.find(([k]) => k === v)?.[1] ?? "");
      else c.push(v);
    }
    return c.map(cell).join(",");
  });
  return "\uFEFF" + [head.map(cell).join(","), ...lines].join("\r\n");
}
