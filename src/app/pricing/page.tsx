import type { Metadata, Viewport } from "next";
import { workspaceDb, PROMPOST_WORKSPACE_ID } from "@/lib/supabase/workspaceDb";
import { AREA_COLUMNS, rowToArea } from "@/lib/salePage";
import { PricingPage } from "./PricingPage";

export const dynamic = "force-dynamic"; // prices change in the app

const title = "พร้อมโพส · ทีมทำคลิปสั้นรายเดือน 20 และ 30 คลิป";
const description = "ทีมพร้อมโพสคิดคอนเทนต์ ถ่าย และตัดต่อคลิปสั้นให้ร้านของคุณทุกเดือน เช็กราคาตามจังหวัดแล้วให้ทีมติดต่อกลับ";
export const metadata: Metadata = { title, description, manifest: null, openGraph: { title, description, type: "website" } };
export const viewport: Viewport = { themeColor: "#fb7110", width: "device-width", initialScale: 1 };

export default async function Page() {
  const { data } = await workspaceDb(PROMPOST_WORKSPACE_ID).from("branches").select(AREA_COLUMNS).eq("sale_visible", true).order("sort_order").order("name");
  return (
    <div className="fixed inset-0 overflow-y-auto scroll-smooth bg-white text-gray-900">
      <PricingPage areas={(data ?? []).map(rowToArea)} />
    </div>
  );
}
