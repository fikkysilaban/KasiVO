import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-xs text-muted-foreground">© KasiVO · Kasir Virtual Online</p>
      </div>
      <div className="hidden flex-col justify-between bg-brand p-10 text-white lg:flex">
        <div className="text-sm text-sidebar-muted">Smart Cashier, Smarter Business.</div>
        <div>
          <h2 className="max-w-md text-3xl font-semibold tracking-tight">
            Kelola penjualan, stok, dan keuntungan usaha Anda dalam satu tempat.
          </h2>
          <ul className="mt-6 grid gap-2 text-sm text-sidebar-foreground">
            <li>• Kasir cepat dengan pemindai barcode</li>
            <li>• Stok otomatis berkurang di setiap penjualan</li>
            <li>• Laporan laba harian yang akurat</li>
          </ul>
        </div>
        <div className="h-1 w-16 rounded bg-brand-accent" />
      </div>
    </div>
  );
}
