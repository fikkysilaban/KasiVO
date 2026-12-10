"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CURRENT_PHASE, navigationFor } from "@/config/navigation";
import { cn } from "@/lib/utils";

/** Server passes the permission list; icons are resolved from config on the client. */
export function SidebarNav({ permissions, onNavigate }: { permissions: string[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = navigationFor(new Set(permissions));

  return (
    <nav className="flex flex-col gap-5 px-3 py-4" aria-label="Navigasi utama">
      {groups.map((group, gi) => (
        <div key={group.title ?? gi} className="flex flex-col gap-0.5">
          {group.title && (
            <div className="px-3 pb-1 text-[11px] font-medium tracking-wider text-sidebar-muted uppercase">{group.title}</div>
          )}
          {group.items.map((item) => {
            const Icon = item.icon;
            const ready = item.phase <= CURRENT_PHASE;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            if (!ready) {
              return (
                <div
                  key={item.href}
                  className="flex cursor-not-allowed items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-muted/60"
                  title={`Tersedia di Fase ${item.phase}`}
                  aria-disabled="true"
                >
                  <Icon className="size-4" />
                  <span className="flex-1">{item.title}</span>
                  <span className="rounded bg-sidebar-active px-1.5 py-0.5 text-[10px] font-medium text-sidebar-muted">Segera</span>
                </div>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-active hover:text-white",
                  active && "bg-sidebar-active font-medium text-white",
                )}
              >
                <Icon className={cn("size-4", active && "text-brand-accent")} />
                {item.title}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
