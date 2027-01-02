// Rules and shapes for ค้นหาไอเดีย (/research). Pure — see tests/research.test.ts.

export type ResearchKind = "search" | "channel" | "plan";
export type ResearchStatus = "queued" | "running" | "done" | "failed" | "cancelled";
export const KIND_LABEL: Record<ResearchKind, string> = { search: "ค้นหา", channel: "ช่อง", plan: "แผน" };
export const STATUS_LABEL: Record<ResearchStatus, string> = { queued: "รอคิว", running: "กำลังทำ", done: "เสร็จ", failed: "ไม่สำเร็จ", cancelled: "ยกเลิก" };

export const BUSINESS = ["ร้านอาหาร", "คาเฟ่", "Personal branding", "คลินิก / ความงาม", "อสังหาฯ", "สตูดิโอถ่ายภาพ", "ฟิตเนส", "แฟชั่น"];
export const STYLES = ["ตลก / สเก็ตช์", "สอน / ทิป", "POV", "สตอรี่เจ้าของ", "รีวิว", "ASMR / ขั้นตอน", "ก่อน-หลัง", "เทรนด์"];
export const FEELS = ["อบอุ่น", "พรีเมียม", "วัยรุ่น", "มินิมอล", "ฮา", "จริงใจ", "หรูหรา", "น่ารัก"];
export const GOALS = ["เพิ่มยอดขาย/ลูกค้า", "เพิ่มผู้ติดตาม", "สร้างแบรนด์และความน่าเชื่อถือ", "เพิ่ม engagement", "โปรโมตสินค้า/บริการใหม่"];
export const MARKETS = { both: "ไทย + ต่างประเทศ", th: "ไทย", global: "ต่างประเทศ" } as const;
export const PLATFORMS = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" } as const;
export type Platform = keyof typeof PLATFORMS;
export const PLAN_DAYS = [7, 14, 30, 60];
export const PER_WEEK = [1, 2, 3, 4, 5, 7];

export type Progress = { step: string; label: string; state: "todo" | "active" | "done"; note?: string; secs?: number | null };
export type Summary = { headline?: string; clips?: number; covers?: number[] };
export type JobRow = {
  id: string;
  kind: ResearchKind;
  title: string;
  status: ResearchStatus;
  summary: Summary;
  starred: boolean;
  clientId: string | null;
  createdAt: string;
  covers: string[];
};
export type Brief = {
  topic?: string; business?: string[]; styles?: string[]; feels?: string[]; market?: keyof typeof MARKETS; platforms?: Platform[];
  clips?: number; days?: number; client?: string; notes?: string; urls?: string[];
  platform?: Platform; handle?: string; goal?: string[];
  source_id?: string; viral_ids?: string[]; per_week?: number; start?: string; events?: PlanEvent[];
};
export type PlanEvent = { date: string; name: string };

export type ClipAnalysis = { format: string; hook: string; structure: string; craft: string; why: string[]; adapt: string; difficulty: string; tags: string[] };
export type Clip = {
  n: number; platform: string; market?: string; url: string; title?: string; creator?: string; views?: number | null; followers?: number | null;
  duration?: number | null; date?: string; reach_multiple?: number | null; engagement_rate?: number | null; vs_median?: number | null; group?: "top" | "low";
  facts?: { cuts?: number | null; avg_shot_sec?: number | null; words_per_sec?: number | null }; analysis?: ClipAnalysis | null; hook_img?: boolean; story_img?: boolean;
};
export type Idea = { title: string; pattern: string; from_clips: number[]; format: string; effort: string; hook: string };
export type Script = { title: string; from_clips: number[]; note: string; rows: { time: string; visual: string; audio: string; onscreen: string }[] };
export type Point = { point: string; clips: number[] };
export type PlanDay = {
  day: number; date: string; weekday: string; title: string; pillar: string; format: string; hook: string; outline: string; cta: string; event: string;
  strength?: string; viral_idea?: string; viral_refs?: { code: string; url: string; platform: string }[];
};
export type ResearchResult = {
  clips?: Clip[]; limits?: string[]; angle?: string; queries?: string[]; hashtags?: string[]; searched?: number;
  synthesis?: { headline: string; summary: string[]; patterns: { id: string; name: string; why: string; clips: number[] }[]; ideas: Idea[]; scripts: Script[]; compare?: { th: string[]; intl: string[]; gap: string[] } };
  profile?: { name?: string; handle?: string; bio?: string; platform?: Platform; url?: string };
  stats?: { clips?: number; followers?: number | null; median_views?: number | null; avg_er?: number | null; per_week?: number | null; avg_duration?: number | null; days_since_last?: number | null; longest_gap_days?: number | null };
  chart?: { date?: string; views?: number | null; vs_median?: number | null; url?: string; title?: string }[];
  report?: { headline: string; identity: string; works: Point[]; not_working: Point[]; gaps: string[]; quick_wins: string[]; directions: { name: string; why: string; how: string }[]; ideas: Idea[]; scripts: Script[] };
  plan?: { headline: string; strategy: string; strengths?: { point: string; evidence: string }[]; pillars: { name: string; note: string }[]; days: PlanDay[]; tips: string[] };
  start?: string; days?: number; events?: PlanEvent[]; source_id?: string; viral_sources?: { id: string; title: string }[];
};

// ── input from the forms ───────────────────────────────────────────────────
type Parsed = { ok: true; title: string; brief: Brief } | { ok: false; error: string };
type Raw = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const pick = <T extends string>(v: unknown, from: readonly T[]) => (Array.isArray(v) ? from.filter((x) => v.includes(x)).slice(0, 6) : []);
const clamp = (v: unknown, lo: number, hi: number, fallback: number) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Math.max(lo, Math.min(hi, Math.floor(Number(v)))) : fallback);
const PLATFORM_KEYS = Object.keys(PLATFORMS) as Platform[];

const CLIP_HOSTS = /^(www\.|m\.)?(youtube\.com|tiktok\.com|instagram\.com|facebook\.com)$|^(youtu\.be|v[mt]\.tiktok\.com|fb\.watch)$/;
export function clipUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && CLIP_HOSTS.test(u.hostname) && !u.username && !u.port ? u.href : null;
  } catch {
    return null;
  }
}

export function parseSearch(b: Raw): Parsed {
  const topic = text(b.topic, 200);
  if (topic.length < 2) return { ok: false, error: "พิมพ์หัวข้อที่อยากหาก่อน" };
  const links = text(b.urls, 4000).split(/\s+/).filter(Boolean);
  const urls = links.map(clipUrl);
  if (urls.includes(null)) return { ok: false, error: "มีลิงก์ที่ไม่ใช่ YouTube, TikTok, Instagram หรือ Facebook" };
  if (urls.length > 10) return { ok: false, error: "ใส่ลิงก์ได้ไม่เกิน 10 ลิงก์" };
  const platforms = pick(b.platforms, PLATFORM_KEYS);
  return {
    ok: true,
    title: topic,
    brief: {
      topic,
      business: pick(b.business, BUSINESS),
      styles: pick(b.styles, STYLES),
      feels: pick(b.feels, FEELS),
      market: b.market === "th" || b.market === "global" ? b.market : "both",
      platforms: platforms.length ? platforms : PLATFORM_KEYS,
      clips: clamp(b.clips, 3, 15, 10),
      days: clamp(b.days, 7, 730, 180),
      notes: text(b.notes, 1000),
      urls: urls as string[],
    },
  };
}

// Channel link or @handle → platform + handle; null when it isn't a recognisable account.
export function parseAccount(input: string, hint: unknown): { platform: Platform; handle: string } | null {
  const t = input.trim();
  let platform = hint as Platform;
  let handle = t.replace(/^@/, "");
  if (t.includes("/") || /^(www\.|m\.)?(tiktok|instagram|youtube)\.com/i.test(t)) {
    let u: URL;
    try {
      u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
      handle = decodeURIComponent(u.pathname.split("/").filter(Boolean)[0] ?? "");
    } catch {
      return null;
    }
    const host = u.hostname.replace(/^(www|m)\./, "");
    if (host === "instagram.com" && !["p", "reel", "reels", "explore", "stories", "tv"].includes(handle)) platform = "instagram";
    else if ((host === "tiktok.com" || host === "youtube.com") && handle.startsWith("@")) platform = host === "tiktok.com" ? "tiktok" : "youtube";
    else if (host === "youtube.com" && handle === "channel") {
      platform = "youtube";
      handle = u.pathname.split("/").filter(Boolean)[1] ?? "";
      if (!/^UC[\w-]{22}$/.test(handle)) return null;
    } else return null;
    handle = handle.replace(/^@/, "");
  }
  return PLATFORM_KEYS.includes(platform) && /^[\w.-]{1,60}$/.test(handle) ? { platform, handle } : null;
}

export function parseChannel(b: Raw): Parsed {
  const acc = parseAccount(text(b.account, 300), b.platform);
  if (!acc) return { ok: false, error: "อ่านชื่อบัญชีไม่ออก วางลิงก์ช่อง หรือพิมพ์ @ชื่อ แล้วเลือกแพลตฟอร์ม" };
  return {
    ok: true,
    title: `ช่อง @${acc.handle} (${PLATFORMS[acc.platform]})`,
    brief: { ...acc, business: pick(b.business, BUSINESS), goal: pick(b.goal, GOALS), notes: text(b.notes, 1000) },
  };
}

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

// `source` = the finished channel report the plan is made from; the caller checks that the ids exist.
export function parsePlan(b: Raw, source: { id: string; title: string; brief: Brief }, viralIds: string[]): Parsed {
  if (!isDate(b.start)) return { ok: false, error: "เลือกวันเริ่มก่อน" };
  const start = b.start;
  const days = PLAN_DAYS.includes(Number(b.days)) ? Number(b.days) : 14;
  const last = new Date(Date.parse(start) + (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const events: PlanEvent[] = [];
  for (const e of Array.isArray(b.events) ? (b.events.slice(0, 10) as Raw[]) : []) {
    const name = text(e?.name, 80);
    if (!name && !e?.date) continue;
    if (!name || !isDate(e.date)) return { ok: false, error: "วันสำคัญต้องใส่ทั้งวันที่และชื่อ" };
    if (e.date < start || e.date > last) return { ok: false, error: `วันสำคัญ "${name}" อยู่นอกช่วงของแผน` };
    events.push({ date: e.date, name });
  }
  events.sort((x, y) => x.date.localeCompare(y.date));
  return {
    ok: true,
    title: `แผนคอนเทนต์ ${days} วัน · ${source.title}`.slice(0, 200),
    brief: {
      source_id: source.id, viral_ids: viralIds.slice(0, 3), days, start, events,
      per_week: PER_WEEK.includes(Number(b.per_week)) ? Number(b.per_week) : 3,
      client: source.brief.client, business: source.brief.business ?? [], goal: source.brief.goal ?? [], notes: text(b.notes, 1000),
    },
  };
}

// ── results ────────────────────────────────────────────────────────────────
export const headlineOf = (r: ResearchResult) => r.synthesis?.headline ?? r.report?.headline ?? r.plan?.headline ?? "";

export function summarize(r: ResearchResult): Summary {
  const clips = r.clips ?? [];
  return { headline: headlineOf(r), clips: r.plan ? r.plan.days.length : clips.length, covers: clips.filter((c) => c.hook_img).slice(0, 3).map((c) => c.n) };
}

export const imagePath = (workspaceId: string, jobId: string, n: number, name: "hook" | "story") => `${workspaceId}/${jobId}/${n}-${name}.jpg`;

// Official embed player for a clip link (known platforms only).
export function embedUrl(url: string): string | null {
  let m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&playsinline=1`;
  m = /tiktok\.com\/@[^/]+\/video\/(\d{8,25})/.exec(url);
  if (m) return `https://www.tiktok.com/player/v1/${m[1]}?rel=0&description=1`;
  m = /instagram\.com\/(?:[\w.]+\/)?(?:reel|reels|p|tv)\/([\w-]{5,40})/.exec(url);
  return m ? `https://www.instagram.com/p/${m[1]}/embed/` : null;
}

export const num = (x?: number | null) => (x == null ? "-" : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `${(x / 1e3).toFixed(x < 1e4 ? 1 : 0)}K` : String(Math.round(x)));
export const pct = (x?: number | null) => (x == null ? "-" : `${(x * 100).toFixed(1)}%`);
export const duration = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} นาที ${Math.round(s % 60)} วิ` : `${Math.round(s)} วิ`);
const said = (v?: string) => (v && !/^[-—–]$/.test(v.trim()) ? v : "");

// ── idea / script / plan day → a clip in the system (sent to /api/studio/save) ──
export type NewClip = { title: string; script: string; notes: string; postDate?: string };
const refs = (ns: number[], clips: Clip[]) => ns.map((n) => clips.find((c) => c.n === n)?.url).filter(Boolean).join("\n");
const withRefs = (note: string, urls: string) => [note, urls && `คลิปอ้างอิง:\n${urls}`].filter(Boolean).join("\n");

export const ideaToClip = (i: Idea, clips: Clip[]): NewClip => ({
  title: i.title,
  script: `Hook: ${i.hook}`,
  notes: withRefs(`รูปแบบ: ${i.format} · ความยาก: ${i.effort}`, refs(i.from_clips, clips)),
});
export const scriptText = (s: Script) =>
  s.rows.map((r) => [`[${r.time}] ${r.visual}`, said(r.audio) && `พูด/เสียง: ${r.audio}`, said(r.onscreen) && `ตัวหนังสือ: ${r.onscreen}`].filter(Boolean).join("\n")).join("\n\n");
export const scriptToClip = (s: Script, clips: Clip[]): NewClip => ({ title: s.title, script: scriptText(s), notes: withRefs(s.note, refs(s.from_clips, clips)) });
export const dayToClip = (d: PlanDay): NewClip => ({
  title: d.title,
  script: [`Hook: ${d.hook}`, d.outline, d.cta && `CTA: ${d.cta}`].filter(Boolean).join("\n\n"),
  notes: withRefs([`รูปแบบ: ${d.format} · ${d.pillar}`, d.event && `วันสำคัญ: ${d.event}`, d.viral_idea && `ไอเดียที่ยืมมา: ${d.viral_idea}`].filter(Boolean).join("\n"), (d.viral_refs ?? []).map((v) => v.url).join("\n")),
  postDate: d.date,
});
