import "server-only";
import { tenantDb } from "@/lib/tenant-db";

export const PAGE_SIZE = 50;

export async function listAuditLogs(tenantId: string, page = 1) {
  const db = tenantDb(tenantId);
  const skip = (Math.max(1, page) - 1) * PAGE_SIZE;
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      skip,
      take: PAGE_SIZE,
      select: { id: true, action: true, entityType: true, createdAt: true, ipAddress: true, actor: { select: { user: { select: { name: true } } } } },
    }),
    db.auditLog.count(),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export const ACTION_LABELS: Record<string, string> = {
  "tenant.register": "Mendaftarkan usaha",
  "user.create": "Menambah pengguna",
  "user.role.update": "Mengubah hak akses",
  "user.activate": "Mengaktifkan pengguna",
  "user.deactivate": "Menonaktifkan pengguna",
  "user.password.reset": "Mengatur ulang kata sandi",
  "settings.store.update": "Mengubah pengaturan toko",
  "category.create": "Menambah kategori",
  "category.update": "Mengubah kategori",
  "category.delete": "Menghapus kategori",
  "product.create": "Menambah produk",
  "product.update": "Mengubah produk",
  "product.price.update": "Mengubah harga produk",
  "product.status.update": "Mengubah status produk",
  "product.import": "Mengimpor produk",
  "product.export": "Mengekspor produk",
  "outlet.create": "Menambah outlet",
  "outlet.update": "Mengubah outlet",
  "outlet.activate": "Mengaktifkan outlet",
  "outlet.deactivate": "Menonaktifkan outlet",
  "stock.transfer.send": "Mengirim transfer stok",
  "stock.transfer.receive": "Menerima transfer stok",
  "stock.transfer.cancel": "Membatalkan transfer stok",
  "role.create": "Membuat peran",
  "role.update": "Mengubah peran",
  "role.delete": "Menghapus peran",
  "user.2fa.enable": "Mengaktifkan verifikasi 2 langkah",
  "user.2fa.disable": "Menonaktifkan verifikasi 2 langkah",
  "loyalty.adjust": "Menyesuaikan poin pelanggan",
  "loyalty.settings.update": "Mengubah pengaturan poin",
  "stock.in": "Mencatat stok masuk",
  "stock.out": "Mencatat stok keluar",
  "stock.adjustment.post": "Memposting stok opname",
  "sale.create": "Mencatat penjualan",
  "sale.void": "Membatalkan transaksi",
  "sale.refund": "Memproses refund",
  "sale.payment": "Mencatat pelunasan piutang",
  "supplier.create": "Menambah pemasok",
  "supplier.update": "Mengubah pemasok",
  "supplier.delete": "Menghapus pemasok",
  "purchase.create": "Membuat PO",
  "purchase.update": "Mengubah PO",
  "purchase.order": "Menandai PO dipesan",
  "purchase.cancel": "Membatalkan PO",
  "purchase.close": "Menyelesaikan PO",
  "purchase.receive": "Menerima barang PO",
  "user.profile.update": "Mengubah profil karyawan",
  "user.pin.set": "Mengatur PIN supervisor",
  "user.pin.clear": "Menghapus PIN supervisor",
  "pos.pin.failed": "PIN supervisor salah",
  "expense.create": "Mencatat biaya",
  "report.export": "Mengekspor laporan",
  "expense.update": "Mengubah biaya",
  "expense.delete": "Menghapus biaya",
  "expense.category.create": "Menambah kategori biaya",
  "expense.category.delete": "Menghapus kategori biaya",
  "shift.open": "Membuka shift kasir",
  "shift.close": "Menutup shift kasir",
  "customer.create": "Menambah pelanggan",
  "customer.update": "Mengubah pelanggan",
  "customer.delete": "Menghapus pelanggan",
};
