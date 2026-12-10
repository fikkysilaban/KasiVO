import type { LucideIcon } from "lucide-react";
import {
  BarChart3, Boxes, Building2, ClipboardList, LayoutDashboard, Package, Receipt, ScrollText,
  ShoppingCart, Truck, Users, UserRound, Wallet, Store,
} from "lucide-react";
import type { PermissionKey } from "@/lib/permissions";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  permission?: PermissionKey;
  /** Phase in which the page is built. Items from later phases show as "Segera". */
  phase: number;
};
export type NavGroup = { title?: string; items: NavItem[] };

export const CURRENT_PHASE = 1;

export const NAVIGATION: NavGroup[] = [
  {
    items: [
      { title: "Dasbor", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard.view", phase: 1 },
      { title: "Kasir", href: "/pos", icon: ShoppingCart, permission: "pos.sale.create", phase: 2 },
    ],
  },
  {
    title: "Penjualan",
    items: [
      { title: "Transaksi", href: "/transactions", icon: Receipt, permission: "sale.view.own", phase: 2 },
      { title: "Shift Kasir", href: "/shifts", icon: ClipboardList, permission: "pos.sale.create", phase: 2 },
    ],
  },
  {
    title: "Produk & Stok",
    items: [
      { title: "Produk", href: "/products", icon: Package, permission: "product.view", phase: 2 },
      { title: "Inventori", href: "/inventory", icon: Boxes, permission: "inventory.view", phase: 2 },
    ],
  },
  {
    title: "Bisnis",
    items: [
      { title: "Pemasok", href: "/suppliers", icon: Truck, permission: "supplier.manage", phase: 3 },
      { title: "Pelanggan", href: "/customers", icon: UserRound, permission: "customer.view", phase: 3 },
      { title: "Biaya Operasional", href: "/expenses", icon: Wallet, permission: "expense.manage", phase: 3 },
      { title: "Laporan", href: "/reports", icon: BarChart3, permission: "report.view", phase: 3 },
    ],
  },
  {
    title: "Pengaturan",
    items: [
      { title: "Toko & Outlet", href: "/settings/store", icon: Store, permission: "settings.view", phase: 1 },
      { title: "Pengguna & Akses", href: "/settings/users", icon: Users, permission: "employee.manage", phase: 1 },
      { title: "Log Aktivitas", href: "/settings/audit-log", icon: ScrollText, permission: "audit.view", phase: 1 },
      { title: "Langganan", href: "/settings/billing", icon: Building2, permission: "billing.manage", phase: 4 },
    ],
  },
];

/** Groups filtered by the user's permissions (UI only; the server still checks). */
export function navigationFor(permissions: ReadonlySet<string>): NavGroup[] {
  return NAVIGATION.map((g) => ({
    ...g,
    items: g.items.filter(
      (i) =>
        !i.permission ||
        permissions.has(i.permission) ||
        // Managers see all transactions without holding the "own" permission.
        (i.permission === "sale.view.own" && permissions.has("sale.view.all")),
    ),
  })).filter((g) => g.items.length > 0);
}
