/**
 * Permission keys and default role map (SRS section 3).
 * Keys are seeded into the Permission table; checks run on the server via
 * requirePermission() for every Server Action and Route Handler (SEC-04).
 */
export const PERMISSIONS = {
  "dashboard.view": "Melihat dasbor",
  "report.view": "Melihat laporan",
  "report.export": "Ekspor laporan",
  "pos.sale.create": "Membuat transaksi penjualan",
  "pos.discount.apply": "Memberi diskon manual",
  "pos.discount.unlimited": "Diskon tanpa batas",
  "pos.sale.paylater": "Menjual dengan bayar nanti (kasbon)",
  "receivable.manage": "Melihat piutang dan mencatat pelunasan",
  "sale.view.all": "Melihat semua transaksi",
  "sale.view.own": "Melihat transaksi sendiri",
  "sale.void": "Membatalkan transaksi",
  "sale.refund": "Memproses pengembalian dana",
  "shift.manage": "Melihat dan menutup shift semua kasir",
  "product.view": "Melihat produk",
  "product.manage": "Mengelola produk dan kategori",
  "product.cost.view": "Melihat harga beli",
  "inventory.view": "Melihat stok",
  "inventory.manage": "Stok masuk, keluar, dan penyesuaian",
  "supplier.manage": "Mengelola pemasok",
  "purchase.manage": "Mengelola pesanan pembelian",
  "customer.view": "Melihat pelanggan",
  "customer.manage": "Mengelola pelanggan",
  "employee.manage": "Mengelola karyawan dan hak akses",
  "expense.manage": "Mengelola biaya operasional",
  "settings.view": "Melihat pengaturan",
  "settings.manage": "Mengubah pengaturan toko",
  "audit.view": "Melihat log aktivitas",
  "billing.manage": "Mengelola langganan",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
export type SystemRoleKey = "owner" | "admin" | "manager" | "cashier" | "inventory";

const ALL = Object.keys(PERMISSIONS) as PermissionKey[];

export const SYSTEM_ROLES: Record<SystemRoleKey, { name: string; permissions: PermissionKey[] }> = {
  owner: { name: "Pemilik", permissions: ALL },
  admin: { name: "Admin", permissions: ALL.filter((p) => p !== "billing.manage") },
  manager: {
    name: "Manajer Outlet",
    permissions: [
      "dashboard.view", "report.view", "report.export",
      "pos.sale.create", "pos.discount.apply", "pos.discount.unlimited", "pos.sale.paylater", "receivable.manage",
      "sale.view.all", "sale.void", "sale.refund", "shift.manage",
      "product.view", "product.manage", "product.cost.view",
      "inventory.view", "inventory.manage", "supplier.manage", "purchase.manage",
      "customer.view", "customer.manage", "expense.manage", "settings.view",
    ],
  },
  cashier: {
    name: "Kasir",
    permissions: [
      "pos.sale.create", "pos.discount.apply", "pos.sale.paylater", "receivable.manage", "sale.view.own",
      "product.view", "customer.view", "customer.manage",
    ],
  },
  inventory: {
    name: "Staf Gudang",
    permissions: [
      "report.view", "product.view", "product.cost.view",
      "inventory.view", "inventory.manage", "supplier.manage", "purchase.manage",
    ],
  },
};

export function roleHas(permissions: readonly string[], required: PermissionKey): boolean {
  return permissions.includes(required);
}
