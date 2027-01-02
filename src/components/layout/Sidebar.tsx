"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "@/components/ui/Link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarDays,
  ClipboardList,
  Mic2,
  Sparkles,
  Users,
  UserCog,
  Wallet,
  BarChart3,
  Package,
  LayoutList,
  Gift,
  ListPlus, Tag,
  Settings,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
  CalendarRange,
  StickyNote,
  Target,
  ClipboardCheck,
  Briefcase,
  UserCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_LOGO_SRC, APP_NAME } from "@/config/branding";
import { useAuth } from "@/lib/auth/AuthContext";
import { WorkspaceMenuButton } from "@/components/workspace/WorkspaceMenuButton";
import { NavBadge } from "@/components/layout/NavBadge";
import { useReviewBadge } from "@/components/layout/useReviewBadge";
import { useFreshApplications } from "@/components/layout/useJobsBadge";

const NAV_ITEMS = [
  { href: "/dashboard", label: "แดชบอร์ด", icon: LayoutDashboard },
  { href: "/clients", label: "ลูกค้า", icon: Users },
  { href: "/mc", label: "MC", icon: Mic2, permission: "mc" as const },
  { href: "/studio", label: "AI สคริปต์", icon: Sparkles, permission: "studio" as const },
  { href: "/menu", label: "Menu", icon: LayoutList },
  { href: "/sale", label: "Sale", icon: Gift, permission: "accounting" as const },
  { href: "/leads", label: "Waitlist", icon: ListPlus, ownerOnly: true },
  { href: "/sale-page", label: "หน้าขายแพ็กเกจ", icon: Tag, ownerOnly: true },
  { href: "/recruit", label: "รับสมัครงาน", icon: Briefcase, permission: "recruit" as const },
  { href: "/packages", label: "แพ็คเกจ", icon: Package },
  { href: "/hr", label: "ข้อมูลของฉัน / วันลา", icon: UserCog, notOwner: true as const },
  { href: "/documents", label: "เอกสาร", icon: FileText, permission: "documents" as const },
  { href: "/accounting", label: "บัญชี", icon: Wallet, permission: "accounting" as const },
  { href: "/reports", label: "รายงาน", icon: BarChart3, permission: "financialTotals" as const },
  { href: "/settings/staff", label: "ตั้งค่า / พนักงาน", icon: Settings, ownerOnly: true },
];

// new UI pages, being tried out next to the old menu
const V2_ITEMS: { href: string; label: string; icon: typeof Target; ownerOnly?: boolean }[] = [
  { href: "/v2/clients", label: "ลูกค้า (ใหม่)", icon: LayoutGrid },
  { href: "/v2/calendar", label: "ปฏิทิน", icon: CalendarRange },
  { href: "/v2/notes", label: "โน้ต", icon: StickyNote },
  { href: "/v2/review", label: "ตรวจดราฟ", icon: ClipboardCheck },
  { href: "/v2/me", label: "โปรไฟล์", icon: UserCircle2 },
  { href: "/v2/progress", label: "Progress Tracking", icon: Target, ownerOnly: true },
];

const COLLAPSE_KEY = "prompost:sidebar-collapsed";

export function Sidebar() {
  const pathname = usePathname();
  const auth = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const reviewCount = useReviewBadge();
  const jobCount = useFreshApplications().length;

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {}
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  }

  const v2Items = V2_ITEMS.filter((i) => !i.ownerOnly || auth.role === "owner");
  const items = NAV_ITEMS.filter(
    (item) =>
      (!item.permission || auth.permissions[item.permission]) && (!item.ownerOnly || auth.role === "owner") && (!("notOwner" in item && item.notOwner) || auth.role !== "owner"),
  );

  const expanded = !collapsed;

  return (
    <aside
      className={cn(
        "hidden shrink-0 flex-col border-r border-gray-100 bg-white md:flex",
        collapsed ? "w-16" : "w-16 lg:w-44",
      )}
    >
      <div className={cn("flex h-16 items-center gap-2 px-2", expanded ? "lg:justify-start lg:px-3.5 justify-center" : "justify-center")}>
        <WorkspaceMenuButton size={32} />
        <span className={cn("text-lg font-semibold tracking-tight", expanded ? "hidden lg:inline" : "hidden")}>{APP_NAME}</span>
      </div>

      <nav className={cn("flex-1 space-y-0.5 px-2 py-3", expanded && "lg:px-2")}>
        <p className={cn("hidden px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400", expanded && "lg:block")}>หน้าใหม่ (ทดลอง)</p>
        {[...v2Items, ...items].map((item, i) => {
          const active = pathname === item.href || pathname?.startsWith(`${item.href}/`); // "/sale" must not light up on "/sale-page"
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              style={i === v2Items.length ? { marginTop: 10 } : undefined}
              href={item.href}
              title={item.label}
              className={cn(
                "flex items-center justify-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                expanded && "lg:justify-start",
                active ? "bg-brand-50 text-brand-700" : "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
              )}
            >
              <span className="relative"><Icon className={cn("h-4.5 w-4.5", active && "text-brand-600")} size={18} />{item.href === "/v2/review" && <NavBadge n={reviewCount} />}{item.href === "/recruit" && <NavBadge n={jobCount} />}</span>
              <span className={cn("hidden", expanded && "lg:inline")}>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <button
        onClick={toggleCollapsed}
        title={collapsed ? "ขยายเมนู" : "พับเมนู"}
        className="hidden items-center justify-center gap-2 border-t border-gray-100 py-3 text-xs font-medium text-gray-400 hover:bg-gray-50 hover:text-gray-600 lg:flex"
      >
        {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        {expanded && <span>พับเมนู</span>}
      </button>
    </aside>
  );
}
