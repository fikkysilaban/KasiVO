import type { LucideIcon } from "lucide-react";
import {
  BarChart3, Boxes, HandCoins, PackagePlus, Building2, ClipboardList, LayoutDashboard, Package, Receipt, ScrollText,
  ShoppingCart, Truck, ArrowLeftRight, MapPin, ShieldCheck, Users, UserRound, Wallet, Store, QrCode,
} from "lucide-react";
import type { PermissionKey } from "@/lib/permissions";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  permission?: PermissionKey;
  /** Phase in which the page is (or will be) built. */
  phase: number;
  /** False until the page exists; such items show as "Segera". */
  ready?: boolean;
};
export type NavGroup = { title?: string; items: NavItem[] };


export const NAVIGATION: NavGroup[] = [
  {
    items: [
      { title: "Dasbor", href: "/dashboard", ready: true, icon: LayoutDashboard, permission: "dashboard.view", phase: 1 },
      { title: "Kasir", href: "/pos", ready: true, icon: ShoppingCart, permission: "pos.sale.create", phase: 2 },
    ],
  },
  {
    title: "Penjualan",
    items: [
      { title: "Transaksi", href: "/transactions", ready: true, icon: Receipt, permission: "sale.view.own", phase: 2 },
      { title: "Piutang", href: "/receivables", ready: true, icon: HandCoins, permission: "receivable.manage", phase: 3 },
      { title: "Shift Kasir", href: "/shifts", ready: true, icon: ClipboardList, permission: "pos.sale.create", phase: 2 },
    ],
  },
  {
    title: "Produk & Stok",
    items: [
      { title: "Produk", href: "/products", ready: true, icon: Package, permission: "product.view", phase: 2 },
      { title: "Inventori", href: "/inventory", ready: true, icon: Boxes, permission: "inventory.view", phase: 2 },
      { title: "Pembelian (PO)", href: "/purchase-orders", ready: true, icon: PackagePlus, permission: "purchase.manage", phase: 3 },
      { title: "Transfer Stok", href: "/transfers", ready: true, icon: ArrowLeftRight, permission: "inventory.view", phase: 4 },
    ],
  },
  {
    title: "Bisnis",
    items: [
      { title: "Pemasok", href: "/suppliers", ready: true, icon: Truck, permission: "supplier.manage", phase: 3 },
      { title: "Pelanggan", href: "/customers", ready: true, icon: UserRound, permission: "customer.view", phase: 3 },
      { title: "Biaya Operasional", href: "/expenses", ready: true, icon: Wallet, permission: "expense.manage", phase: 3 },
      { title: "Laporan", href: "/reports", ready: true, icon: BarChart3, permission: "report.view", phase: 3 },
    ],
  },
  {
    title: "Pengaturan",
    items: [
      { title: "Pengaturan Toko", href: "/settings/store", ready: true, icon: Store, permission: "settings.view", phase: 1 },
      { title: "Pembayaran QRIS", href: "/settings/payments", ready: true, icon: QrCode, permission: "settings.view", phase: 4 },
      { title: "Outlet", href: "/settings/outlets", ready: true, icon: MapPin, permission: "settings.view", phase: 4 },
      { title: "Karyawan & Akses", href: "/settings/users", ready: true, icon: Users, permission: "employee.manage", phase: 1 },
      { title: "Peran & Izin", href: "/settings/roles", ready: true, icon: ShieldCheck, permission: "employee.manage", phase: 4 },
      { title: "Log Aktivitas", href: "/settings/audit-log", ready: true, icon: ScrollText, permission: "audit.view", phase: 1 },
      { title: "Langganan", href: "/settings/billing", ready: true, icon: Building2, permission: "billing.manage", phase: 4 },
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
