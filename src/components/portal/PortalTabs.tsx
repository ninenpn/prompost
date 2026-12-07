import Link from "@/components/ui/Link";
import { Info, ListTodo, UserCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type PortalTab = "review" | "plan" | "data" | "profile";

// The client link's tab bar (bottom of the screen): โปรไฟล์ (home) · แผนคอนเทนต์ · ข้อมูล
export type PortalBrand = { id: string; name: string; path: string; current: boolean };

export function PortalTabs({ basePath, active, badges = {}, brands = [] }: { basePath: string; active: PortalTab; badges?: Partial<Record<PortalTab, number>>; brands?: PortalBrand[] }) {
  const tabs: { key: PortalTab; label: string; href: string; icon: typeof Info }[] = [
    // โปรไฟล์ is the home: every clip with its status; clips waiting for the client open the review screen from there
    { key: "profile", label: "โปรไฟล์", href: `${basePath}/files`, icon: UserCircle2 },
    { key: "plan", label: "แผนคอนเทนต์", href: `${basePath}/plan`, icon: ListTodo },
    { key: "data", label: "ข้อมูล", href: `${basePath}/all`, icon: Info },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      {brands.length > 1 && (
        <div className="mx-auto flex max-w-2xl gap-1.5 overflow-x-auto border-b border-gray-100 px-3 py-1.5">
          {brands.map((b) => (
            <Link key={b.id} href={b.path} className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-medium", b.current ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-600")}>
              {b.name}
            </Link>
          ))}
        </div>
      )}
      <div className="mx-auto flex h-16 max-w-2xl items-center justify-around">
        {tabs.map((t) => {
          const Icon = t.icon;
          const n = badges[t.key] ?? 0;
          return (
            <Link key={t.key} href={t.href} className={cn("relative flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium", active === t.key ? "text-brand-600" : "text-gray-500")}>
              <Icon size={22} />
              {t.label}
              {n > 0 && <span className="absolute right-[22%] top-0.5 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[10px] font-bold leading-4 text-white">{n}</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
