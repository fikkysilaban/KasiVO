import { z } from "zod";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import { optionalText } from "@/lib/zod-helpers";

/** Permission groups for the role editor, in menu order. */
export const PERMISSION_GROUPS: { title: string; prefixes: string[] }[] = [
  { title: "Dasbor & laporan", prefixes: ["dashboard", "report"] },
  { title: "Kasir & transaksi", prefixes: ["pos", "sale", "shift", "receivable"] },
  { title: "Produk & stok", prefixes: ["product", "inventory", "supplier", "purchase"] },
  { title: "Pelanggan & biaya", prefixes: ["customer", "expense"] },
  { title: "Pengaturan", prefixes: ["employee", "settings", "audit", "billing"] },
];

export function groupPermissions() {
  const keys = Object.keys(PERMISSIONS) as PermissionKey[];
  return PERMISSION_GROUPS.map((g) => ({
    title: g.title,
    items: keys.filter((k) => g.prefixes.includes(k.split(".")[0])).map((k) => ({ key: k, label: PERMISSIONS[k] })),
  })).filter((g) => g.items.length);
}

const keys = Object.keys(PERMISSIONS) as [PermissionKey, ...PermissionKey[]];

export const roleSchema = z.object({
  id: optionalText(40),
  name: z.string().trim().min(2, "Nama peran minimal 2 karakter").max(80),
  permissions: z.array(z.enum(keys)).min(1, "Pilih minimal satu izin"),
});
export type RoleInput = z.infer<typeof roleSchema>;
