import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, fetchLiveAccess, verifySession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { isJobRole, isJobStatus, isUrl } from "@/lib/jobs";
import { JOBS_WORKSPACE_ID, loadOpenings } from "@/lib/jobsServer";

export const dynamic = "force-dynamic";

// The owner, or staff given the "รับสมัครงาน" permission, of the recruiting workspace.
async function recruiter(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  if (!claims) return NextResponse.json({ error: "not logged in" }, { status: 401 });
  const live = await fetchLiveAccess(claims.staffId);
  if (!live || !live.active) return NextResponse.json({ error: "account disabled" }, { status: 401 });
  if (live.workspaceId !== JOBS_WORKSPACE_ID || !(live.role === "owner" || live.permissions.recruit)) return NextResponse.json({ error: "no access" }, { status: 403 });
  return live;
}

const COLS =
  "id, ref_no, role, full_name, nickname, age, phone, line_id, province, vehicle, phone_model, edit_device, start_when, expected_salary, answers, utm, status, interview_at, score, interview_note, test_brief_url, test_result_url, test_result, history, photo_path, created_at, updated_at";

type Row = Record<string, unknown>;
const toApp = (r: Row, photos: Record<string, string> = {}) => ({
  photoUrl: photos[String(r.photo_path ?? "")] ?? "",
  id: r.id,
  refNo: r.ref_no,
  role: r.role,
  fullName: r.full_name,
  nickname: r.nickname,
  age: r.age,
  phone: r.phone,
  lineId: r.line_id,
  province: r.province,
  vehicle: r.vehicle,
  phoneModel: r.phone_model,
  editDevice: String(r.edit_device ?? "").split(",").filter(Boolean),
  startWhen: r.start_when,
  expectedSalary: r.expected_salary,
  answers: r.answers ?? {},
  utm: r.utm,
  status: r.status,
  interviewAt: r.interview_at,
  score: r.score,
  interviewNote: r.interview_note,
  testBriefUrl: r.test_brief_url,
  testResultUrl: r.test_result_url,
  testResult: r.test_result,
  history: Array.isArray(r.history) ? r.history : [],
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// short-lived links to the private photos, by path
async function signPhotos(rows: Row[]): Promise<Record<string, string>> {
  const paths = rows.map((r) => String(r.photo_path ?? "")).filter(Boolean);
  if (!paths.length) return {};
  const { data } = await createAdminClient().storage.from("job-photos").createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

// ?summary=1 → just the new ones (for the bell / menu badge)
export async function GET(request: NextRequest) {
  const me = await recruiter(request);
  if (me instanceof NextResponse) return me;
  const db = workspaceDb(me.workspaceId);
  if (request.nextUrl.searchParams.get("summary")) {
    const { data } = await db.from("job_applications").select("id, role, nickname, created_at").eq("status", "new").order("created_at", { ascending: false }).limit(50);
    return NextResponse.json({ fresh: (data ?? []).map((r) => ({ id: r.id, role: r.role, nickname: r.nickname, createdAt: r.created_at })) });
  }
  const [{ data, error }, openings] = await Promise.all([db.from("job_applications").select(COLS).order("created_at", { ascending: false }).limit(2000), loadOpenings(me.workspaceId)]);
  if (error) return NextResponse.json({ error: "โหลดไม่สำเร็จ" }, { status: 500 });
  const photos = await signPhotos((data ?? []) as Row[]);
  return NextResponse.json({ applications: (data ?? []).map((r) => toApp(r as Row, photos)), openings });
}

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export async function PATCH(request: NextRequest) {
  const me = await recruiter(request);
  if (me instanceof NextResponse) return me;
  const b = await request.json().catch(() => ({}));
  const db = workspaceDb(me.workspaceId);

  // open / close a role, or change its intro text
  if (b.opening) {
    if (!isJobRole(b.opening.role)) return NextResponse.json({ error: "invalid role" }, { status: 400 });
    const row: Record<string, unknown> = { workspace_id: me.workspaceId, role: b.opening.role, updated_at: new Date().toISOString() };
    const cur = (await loadOpenings(me.workspaceId))[b.opening.role as "editor" | "creator"];
    row.is_open = typeof b.opening.isOpen === "boolean" ? b.opening.isOpen : cur.isOpen;
    row.intro = typeof b.opening.intro === "string" ? b.opening.intro.slice(0, 6000) : cur.customIntro ? cur.intro : "";
    const { error } = await db.from("job_openings").upsert(row, { onConflict: "workspace_id,role" });
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
    return NextResponse.json({ ok: true, openings: await loadOpenings(me.workspaceId) });
  }

  if (typeof b.id !== "string") return NextResponse.json({ error: "invalid" }, { status: 400 });
  const { data: cur } = await db.from("job_applications").select("status, history").eq("id", b.id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบใบสมัคร" }, { status: 404 });
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (b.status !== undefined) {
    if (!isJobStatus(b.status)) return NextResponse.json({ error: "invalid status" }, { status: 400 });
    if (b.status !== cur.status) {
      patch.status = b.status;
      patch.history = [...(Array.isArray(cur.history) ? cur.history : []), { at: new Date().toISOString(), by: me.name, from: cur.status, to: b.status }].slice(-50);
    }
  }
  if (b.interviewAt !== undefined) {
    const d = b.interviewAt ? new Date(String(b.interviewAt)) : null;
    if (d && isNaN(d.getTime())) return NextResponse.json({ error: "วันเวลานัดไม่ถูกต้อง" }, { status: 400 });
    patch.interview_at = d ? d.toISOString() : null;
  }
  if (b.score !== undefined) {
    const n = b.score === null || b.score === "" ? null : Number(b.score);
    if (n !== null && !(n >= 1 && n <= 5)) return NextResponse.json({ error: "คะแนน 1–5" }, { status: 400 });
    patch.score = n === null ? null : Math.round(n);
  }
  if (b.interviewNote !== undefined) patch.interview_note = text(b.interviewNote, 4000);
  if (b.testResult !== undefined) patch.test_result = text(b.testResult, 2000);
  for (const [k, col] of [["testBriefUrl", "test_brief_url"], ["testResultUrl", "test_result_url"]] as const) {
    if (b[k] === undefined) continue;
    const u = text(b[k], 500);
    if (u && !isUrl(u)) return NextResponse.json({ error: "ลิงก์ต้องขึ้นต้นด้วย https://" }, { status: 400 });
    patch[col] = u;
  }
  const { data, error } = await db.from("job_applications").update(patch).eq("id", b.id).select(COLS).single();
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ ok: true, application: toApp(data as Row, await signPhotos([data as Row])) });
}

export async function DELETE(request: NextRequest) {
  const me = await recruiter(request);
  if (me instanceof NextResponse) return me;
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const db = workspaceDb(me.workspaceId);
  const { data: cur } = await db.from("job_applications").select("photo_path").eq("id", id).maybeSingle();
  const { error } = await db.from("job_applications").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "ลบไม่สำเร็จ" }, { status: 500 });
  if (cur?.photo_path) await createAdminClient().storage.from("job-photos").remove([String(cur.photo_path)]);
  return NextResponse.json({ ok: true });
}
