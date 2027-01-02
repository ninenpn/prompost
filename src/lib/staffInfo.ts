// Team members' personal details: fields, checks and labels. Pure (unit-tested).
export type StaffInfo = {
  legalName: string; idNumber: string; birthDate: string; idAddress: string; currentAddress: string;
  emergencyName: string; emergencyRelation: string; emergencyPhone: string;
  bankName: string; bankAccountNo: string; bankAccountName: string;
};
export type InfoStatus = "draft" | "submitted" | "verified" | "returned";
export type DocKind = "id_card" | "bank_book" | "house_reg" | "other";
export type StaffDoc = { id: string; kind: DocKind; name: string; uploadedAt: string };

export const EMPTY_INFO: StaffInfo = {
  legalName: "", idNumber: "", birthDate: "", idAddress: "", currentAddress: "",
  emergencyName: "", emergencyRelation: "", emergencyPhone: "", bankName: "", bankAccountNo: "", bankAccountName: "",
};
export const DOC_LABEL: Record<DocKind, string> = { id_card: "สำเนาบัตรประชาชน", bank_book: "หน้าสมุดบัญชี", house_reg: "ทะเบียนบ้าน (ไม่บังคับ)", other: "เอกสารอื่น" };
export const STATUS_LABEL: Record<InfoStatus, string> = { draft: "ยังไม่ได้ส่งตรวจ", submitted: "รอเจ้าของตรวจ", verified: "ยืนยันแล้ว", returned: "ส่งกลับให้แก้" };
export const MAX_DOC_BYTES = 4 * 1024 * 1024; // the hosting limits one request to 4.5 MB

export function validThaiId(id: string): boolean {
  if (!/^\d{13}$/.test(id)) return false;
  const sum = [...id.slice(0, 12)].reduce((s, d, i) => s + Number(d) * (13 - i), 0);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

// Trimmed, length-limited copy of whatever the browser sent.
export function cleanInfo(raw: unknown): StaffInfo {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out = { ...EMPTY_INFO };
  for (const k of Object.keys(out) as (keyof StaffInfo)[]) out[k] = typeof r[k] === "string" ? (r[k] as string).trim().slice(0, k.endsWith("Address") ? 500 : 120) : "";
  out.idNumber = out.idNumber.replace(/[\s-]/g, "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.birthDate) || Number.isNaN(Date.parse(out.birthDate))) out.birthDate = "";
  return out;
}

// What still stops this from being sent to the owner (empty = ready).
export function missingForSubmit(i: StaffInfo, docs: DocKind[]): string[] {
  const need: [boolean, string][] = [
    [!i.legalName, "ชื่อ-นามสกุลตามบัตร"],
    [!i.idNumber, "เลขบัตรประชาชน / พาสปอร์ต"],
    [/^\d{13}$/.test(i.idNumber) ? !validThaiId(i.idNumber) : i.idNumber !== "" && i.idNumber.length < 6, "เลขบัตรไม่ถูกต้อง"],
    [!i.birthDate, "วันเกิด"],
    [!i.idAddress, "ที่อยู่ตามบัตร"],
    [!i.currentAddress, "ที่อยู่ปัจจุบัน"],
    [!i.emergencyName || !i.emergencyPhone, "ผู้ติดต่อฉุกเฉิน"],
    [!i.bankName || !i.bankAccountNo || !i.bankAccountName, "บัญชีธนาคาร"],
    [!docs.includes("id_card"), "รูปบัตรประชาชน"],
    [!docs.includes("bank_book"), "รูปหน้าสมุดบัญชี"],
  ];
  return need.filter(([bad]) => bad).map(([, label]) => label);
}

// Accept only what the file really is, not what the browser calls it.
export function sniffDoc(b: Uint8Array): { mime: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return { mime: "application/pdf", ext: "pdf" };
  return null;
}
