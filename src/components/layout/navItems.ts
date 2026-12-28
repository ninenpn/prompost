import {
  BarChart3,
  Briefcase,
  CalendarDays,
  ClipboardList,
  FileText,
  Gift,
  LayoutDashboard,
  LayoutList,
  ListPlus,
  Mic2,
  Package,
  Settings,
  Target,
  Sparkles,
  Telescope,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Permissions } from "@/lib/permissions";

export type NavItem = { href: string; label: string; icon: LucideIcon; permission?: keyof Permissions; ownerOnly?: boolean; notOwner?: boolean };

// The original menu. On phones it now lives under โปรไฟล์ → "เมนูเดิม" while the new pages are tried out.
export const LEGACY_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "แดชบอร์ด", icon: LayoutDashboard },
  { href: "/clients", label: "ลูกค้า (ตาราง)", icon: Users },
  { href: "/mc", label: "MC", icon: Mic2, permission: "mc" },
  { href: "/studio", label: "AI สคริปต์", icon: Sparkles, permission: "studio" },
  { href: "/research", label: "ค้นหาไอเดีย", icon: Telescope, permission: "studio" },
  { href: "/menu", label: "Menu", icon: LayoutList },
  { href: "/sale", label: "Sale", icon: Gift, permission: "accounting" },
  { href: "/leads", label: "Waitlist", icon: ListPlus, ownerOnly: true },
  { href: "/recruit", label: "รับสมัครงาน", icon: Briefcase, permission: "recruit" },
  { href: "/packages", label: "แพ็คเกจ", icon: Package },
  { href: "/hr", label: "ข้อมูลของฉัน / วันลา", icon: UserCog, notOwner: true }, // the owner manages staff under ตั้งค่า → พนักงาน (one place)
  { href: "/documents", label: "เอกสาร", icon: FileText, permission: "documents" },
  { href: "/accounting", label: "บัญชี", icon: Wallet, permission: "accounting" },
  { href: "/reports", label: "รายงาน", icon: BarChart3, permission: "financialTotals" },
  { href: "/v2/progress", label: "Progress Tracking", icon: Target, ownerOnly: true },
  { href: "/settings/staff", label: "ตั้งค่า / พนักงาน", icon: Settings, ownerOnly: true },
];

export const allowed = (item: NavItem, auth: { role: string; permissions: Permissions }) =>
  (!item.permission || auth.permissions[item.permission]) && (!item.ownerOnly || auth.role === "owner") && (!item.notOwner || auth.role !== "owner");
