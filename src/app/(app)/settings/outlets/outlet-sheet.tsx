"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PencilIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FieldError, TextField } from "@/components/shared/form-fields";
import { selectClass } from "@/components/shared/form-classes";
import { saveOutletAction, setOutletActiveAction } from "@/modules/outlets/actions";

type OutletValue = {
  id?: string; name: string; code: string; address: string; phone: string; timezone: string;
  taxMode: string; taxName: string; taxRate: string; serviceChargeRate: string;
};
const EMPTY: OutletValue = { name: "", code: "", address: "", phone: "", timezone: "Asia/Jakarta", taxMode: "NONE", taxName: "PPN", taxRate: "0", serviceChargeRate: "0" };

export function OutletSheet({ mode, initial = EMPTY }: { mode: "new" | "edit"; initial?: OutletValue }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [taxMode, setTaxMode] = useState(initial.taxMode);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      try {
        const r = await saveOutletAction(fd);
        setErrors(r?.fieldErrors ?? {});
        if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
        toast.success(r.message);
        setOpen(false);
        router.refresh();
      } catch {
        toast.error("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  return (
    <>
      {mode === "new" ? (
        <Button onClick={() => setOpen(true)}><PlusIcon /> Tambah outlet</Button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`Ubah ${initial.name}`}><PencilIcon /> Ubah</Button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{mode === "new" ? "Tambah outlet" : `Ubah ${initial.name}`}</SheetTitle>
            <SheetDescription>
              {mode === "new" ? "Outlet baru mulai dengan stok kosong. Isi stoknya lewat transfer stok, PO, atau stok masuk." : "Kode outlet tidak bisa diubah karena dipakai di nomor transaksi."}
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="grid gap-4 px-4 pb-6">
            {initial.id && <input type="hidden" name="id" value={initial.id} />}
            <TextField label="Nama outlet" name="name" defaultValue={initial.name} errors={errors.name} required />
            <TextField
              label="Kode outlet" name="code" defaultValue={initial.code} errors={errors.code} readOnly={mode === "edit"}
              placeholder="Otomatis, misalnya OUT2" hint={mode === "new" ? "Dipakai di nomor struk. Kosongkan untuk dibuat otomatis." : undefined}
            />
            <TextField label="Alamat" name="address" defaultValue={initial.address} errors={errors.address} />
            <TextField label="Telepon outlet" name="phone" defaultValue={initial.phone} errors={errors.phone} inputMode="tel" />
            <div className="grid gap-1.5">
              <Label htmlFor="o-timezone">Zona waktu</Label>
              <select id="o-timezone" name="timezone" defaultValue={initial.timezone} className={selectClass}>
                <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="o-taxMode">Perhitungan pajak</Label>
              <select id="o-taxMode" name="taxMode" value={taxMode} onChange={(e) => setTaxMode(e.target.value)} className={selectClass}>
                <option value="NONE">Tanpa pajak</option>
                <option value="EXCLUSIVE">Belum termasuk harga (ditambahkan saat bayar)</option>
                <option value="INCLUSIVE">Sudah termasuk harga</option>
              </select>
            </div>
            {taxMode !== "NONE" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="o-taxName">Jenis pajak</Label>
                  <select id="o-taxName" name="taxName" defaultValue={initial.taxName} className={selectClass}>
                    <option value="PPN">PPN</option>
                    <option value="PB1">PB1</option>
                  </select>
                </div>
                <TextField label="Tarif pajak (%)" name="taxRate" defaultValue={initial.taxRate} errors={errors.taxRate} inputMode="decimal" />
              </div>
            )}
            {taxMode === "NONE" && <input type="hidden" name="taxRate" value="0" />}
            <TextField label="Biaya layanan (%)" name="serviceChargeRate" defaultValue={initial.serviceChargeRate} errors={errors.serviceChargeRate} inputMode="decimal" />
            <FieldError errors={errors.id} />
            <Button type="submit" disabled={pending}>{pending ? "Menyimpan..." : mode === "new" ? "Simpan outlet" : "Simpan perubahan"}</Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function OutletActiveButton({ id, name, active }: { id: string; name: string; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost" size="sm" disabled={pending} aria-label={`${active ? "Nonaktifkan" : "Aktifkan"} ${name}`}
      onClick={() => {
        const fd = new FormData();
        fd.set("id", id);
        fd.set("active", String(!active));
        start(async () => {
          const r = await setOutletActiveAction(fd);
          if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
          toast.success(r.message);
          router.refresh();
        });
      }}
    >
      {active ? "Nonaktifkan" : "Aktifkan"}
    </Button>
  );
}
