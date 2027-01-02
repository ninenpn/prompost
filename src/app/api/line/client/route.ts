import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/aiApi";
import { caller, callerDb } from "@/lib/draftsServer";
import { lineEnabledFor, lineTokenSet } from "@/lib/lineDigest";
import { chatLink, createLinkCode } from "@/lib/lineNotifyServer";

export const dynamic = "force-dynamic";

// A client's LINE switches, for the team (own-only editors have no business here; branch staff
// reach only their own clients).
async function gate(request: NextRequest, clientId: unknown) {
  const c = await caller(request);
  if (c instanceof NextResponse) return c;
  if (c.ownOnly) return NextResponse.json({ error: "no access" }, { status: 403 });
  if (!isUuid(clientId)) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const db = callerDb(c);
  const { data: client } = await db.from("clients").select("id, line_notify, needs_4k").eq("id", clientId as string).maybeSingle();
  if (!client) return NextResponse.json({ error: "not found" }, { status: 404 });
  return { c, db, client };
}

export async function GET(request: NextRequest) {
  const g = await gate(request, request.nextUrl.searchParams.get("clientId"));
  if (g instanceof NextResponse) return g;
  const { data: link } = await g.db.from("line_links").select("linked_at, chat_type").eq("client_id", g.client.id).eq("active", true).maybeSingle();
  return NextResponse.json({
    available: lineTokenSet() && (await lineEnabledFor(g.c.workspaceId)),
    notify: g.client.line_notify,
    needs4k: g.client.needs_4k,
    linked: link ? { at: link.linked_at, group: link.chat_type === "group" } : null,
  });
}

export async function POST(request: NextRequest) {
  const { clientId } = await request.json().catch(() => ({}));
  const g = await gate(request, clientId);
  if (g instanceof NextResponse) return g;
  if (!lineTokenSet() || !(await lineEnabledFor(g.c.workspaceId))) return NextResponse.json({ error: "ยังไม่ได้เปิดใช้ LINE" }, { status: 409 });
  const code = await createLinkCode(g.c.workspaceId, { clientId: g.client.id });
  return NextResponse.json({ code, url: await chatLink(code) });
}

export async function PATCH(request: NextRequest) {
  const { clientId, notify, needs4k } = await request.json().catch(() => ({}));
  const g = await gate(request, clientId);
  if (g instanceof NextResponse) return g;
  const patch = { ...(typeof notify === "boolean" ? { line_notify: notify } : {}), ...(typeof needs4k === "boolean" ? { needs_4k: needs4k } : {}) };
  if (!Object.keys(patch).length) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const { error } = await g.db.from("clients").update(patch).eq("id", g.client.id);
  return error ? NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 }) : NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const g = await gate(request, request.nextUrl.searchParams.get("clientId"));
  if (g instanceof NextResponse) return g;
  await g.db.from("line_links").update({ active: false }).eq("client_id", g.client.id).eq("active", true);
  return NextResponse.json({ ok: true });
}
