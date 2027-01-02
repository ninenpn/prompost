// The public price page (/pricing) and its back office (/sale-page).
export type SaleArea = { id: string; name: string; visible: boolean; price20: number | null; price30: number | null; info: string };

export const PACKAGES = [20, 30] as const;
export const BUSINESS_TYPES = ["ร้านอาหาร / คาเฟ่", "โรงแรม / ที่พัก", "คลินิก / ความงาม", "สินค้า / ร้านค้า", "อื่นๆ"];
export const CALL_TIMES = ["ช่วงไหนก็ได้", "เช้า", "บ่าย", "เย็น"];
export const LEAD_STATUS: Record<string, string> = { new: "ใหม่", contacted: "ติดต่อแล้ว", won: "ซื้อแล้ว", lost: "ไม่สนใจ" };

export const baht = (n: number) => `฿${n.toLocaleString("th-TH")}`;

// "" = no price yet (the page says "ask for a quote"); anything else must be a sensible whole number
export function parsePrice(v: unknown): number | null | undefined {
  const s = String(v ?? "").replace(/[,\s฿]/g, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isInteger(n) && n > 0 && n <= 10_000_000 ? n : undefined;
}

// one line of the details box = one bullet on the page
export const infoLines = (info: string) => info.split("\n").map((l) => l.trim()).filter(Boolean);

export const rowToArea = (r: { id: string; name: string; sale_visible: boolean | null; sale_price_20: number | null; sale_price_30: number | null; sale_info: string | null }): SaleArea => ({
  id: r.id, name: r.name, visible: Boolean(r.sale_visible), price20: r.sale_price_20, price30: r.sale_price_30, info: r.sale_info ?? "",
});
export const AREA_COLUMNS = "id, name, sale_visible, sale_price_20, sale_price_30, sale_info";
