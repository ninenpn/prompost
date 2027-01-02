"use client";

import Link from "@/components/ui/Link";
import { useRouter } from "next/navigation";
import { Bell, CalendarOff, ChevronRight, FileCheck2, LogOut, MessageCircle, Palette, ServerCog, Sparkles, Trash2, UserCog, Users, type LucideIcon } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { LEGACY_ITEMS, allowed } from "@/components/layout/navItems";
import { ChangePasswordCard } from "@/components/my/ChangePasswordCard";
import { GoalCard } from "@/components/my/GoalCard";
import { ReviewBadgeCard } from "@/components/my/ReviewBadgeCard";
import { LineConnect } from "@/components/line/LineConnect";
import { MyInfoCard } from "@/components/staff/MyInfoCard";
import { GoogleLink } from "@/components/auth/GoogleLink";
import { useAuth } from "@/lib/auth/AuthContext";
import { useFreshApplications } from "@/components/layout/useJobsBadge";

type Row = { href: string; label: string; hint?: string; icon: LucideIcon };

const BUSINESS: Row[] = [
  { href: "/settings/staff", label: "พนักงานและสิทธิ์", hint: "รายชื่อ เงินเดือน วันลา สาขา ทีม ตำแหน่ง", icon: Users },
  { href: "/settings/staff-docs", label: "เอกสารพนักงาน", hint: "ตรวจข้อมูลและเอกสารยืนยันตัวตน", icon: FileCheck2 },
  { href: "/settings/line", label: "แจ้งเตือน LINE", hint: "สถานะการเชื่อมต่อ กลุ่มทีม สรุปประจำวัน", icon: MessageCircle },
  { href: "/settings/options", label: "ประเภทและสีงาน", icon: Palette },
  { href: "/settings/ai", label: "AI", hint: "กฎการเขียนสคริปต์", icon: Sparkles },
  { href: "/settings/trash", label: "ถังขยะ", icon: Trash2 },
  { href: "/settings/system", label: "ระบบ", hint: "ความพร้อมของฐานข้อมูล", icon: ServerCog },
];

function Rows({ rows }: { rows: Row[] }) {
  return (
    <div className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-card">
      {rows.map((r) => (
        <Link key={r.href} href={r.href} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
          <r.icon size={18} className="shrink-0 text-brand-500" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-gray-800">{r.label}</span>
            {r.hint && <span className="block truncate text-xs text-gray-400">{r.hint}</span>}
          </span>
          <ChevronRight size={16} className="shrink-0 text-gray-300" />
        </Link>
      ))}
    </div>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="px-1 pt-2 text-xs font-semibold text-gray-500">{children}</h2>;

// ตั้งค่า: one place for everyone — my account, my notifications, and (owner) the business.
export default function SettingsHomePage() {
  const auth = useAuth();
  const router = useRouter();
  const legacy = LEGACY_ITEMS.filter((i) => allowed(i, auth) && !["/v2/menu", "/hr", "/v2/progress"].includes(i.href));
  const jobCount = useFreshApplications().length;
  return (
    <>
      <Topbar title="ตั้งค่า" back="/v2/me" />
      <div className="mx-auto w-full max-w-xl flex-1 space-y-3 p-4 pb-24 sm:p-6">
        <Heading>บัญชีของฉัน</Heading>
        <Rows
          rows={[
            { href: "/profile", label: "โปรไฟล์และบัญชีธนาคาร", hint: "ชื่อ รูป บัญชีรับเงิน", icon: UserCog },
            { href: "/hr", label: "วันลาและข้อมูลของฉัน", icon: CalendarOff },
          ]}
        />
        <MyInfoCard />
        <GoogleLink />
        <ChangePasswordCard />

        <Heading><span className="inline-flex items-center gap-1"><Bell size={12} /> การแจ้งเตือนและเป้าหมาย</span></Heading>
        <LineConnect />
        <ReviewBadgeCard />
        <GoalCard />
        {auth.role === "owner" && (
          <Link href="/v2/progress" className="flex items-center justify-center gap-1 text-xs font-medium text-brand-600">
            Progress Tracking ของทั้งทีม · ตั้งเป้าให้พนักงาน <ChevronRight size={14} />
          </Link>
        )}

        {auth.role === "owner" && (
          <>
            <Heading>กิจการ (เจ้าของ)</Heading>
            <Rows rows={BUSINESS} />
          </>
        )}

        {/* on a computer these are already in the side menu */}
        <div className="space-y-3 md:hidden">
          <Heading>เมนูอื่น</Heading>
          <div className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-card">
            {legacy.map((item) => (
              <Link key={item.href} href={item.href} className="flex items-center gap-3 px-4 py-3 text-sm text-gray-700">
                <item.icon size={18} className="text-gray-400" />
                <span className="flex-1">{item.label}</span>
                {item.href === "/recruit" && jobCount > 0 && <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">ใหม่ {jobCount}</span>}
                <ChevronRight size={16} className="text-gray-300" />
              </Link>
            ))}
          </div>
        </div>

        <button
          onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" });
            router.push("/login");
            router.refresh();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3 text-sm font-medium text-rose-600 shadow-card"
        >
          <LogOut size={18} /> ออกจากระบบ
        </button>
      </div>
    </>
  );
}
