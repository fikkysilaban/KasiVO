"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/inventory", label: "Stok", manage: false },
  { href: "/inventory/stock-in", label: "Stok masuk", manage: true },
  { href: "/inventory/stock-out", label: "Stok keluar", manage: true },
  { href: "/inventory/opname", label: "Stok opname", manage: true },
  { href: "/inventory/movements", label: "Riwayat", manage: false },
];

export function InventoryTabs({ canManage }: { canManage: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Menu inventori" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
      {TABS.filter((t) => canManage || !t.manage).map((t) => {
        const active = t.href === "/inventory" ? path === t.href : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm", active ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
