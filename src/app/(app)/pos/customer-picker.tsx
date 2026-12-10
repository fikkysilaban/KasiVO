"use client";
import { useEffect, useState, useTransition } from "react";
import { Loader2Icon, UserIcon, UserPlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { quickCreateCustomerAction, searchCustomersAction, type PosCustomer } from "@/modules/customers/actions";

/** Cart customer selector: search by name or phone, or quick-create a new customer. */
export function CustomerPicker({ value, onChange, canCreate }: { value: PosCustomer | null; onChange: (c: PosCustomer | null) => void; canCreate: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PosCustomer[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    const t = setTimeout(() => {
      searchCustomersAction(term).then(setResults).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);

  function close() {
    setOpen(false); setQ(""); setCreating(false); setName(""); setPhone("");
  }

  function create() {
    startTransition(async () => {
      const r = await quickCreateCustomerAction({ name, phone: phone || undefined });
      if (!r.ok) { toast.error(r.message); return; }
      onChange(r.customer);
      toast.success("Pelanggan ditambahkan");
      close();
    });
  }

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2 text-sm">
        <span className="flex min-w-0 items-center gap-2">
          <UserIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate font-medium" data-testid="pos-customer">{value.name}</span>
          {value.phone && <span className="text-muted-foreground">{value.phone}</span>}
        </span>
        <Button variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Hapus pelanggan"><XIcon /></Button>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="border-b px-4 py-2">
        <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => setOpen(true)}><UserIcon /> Pilih pelanggan (opsional)</Button>
      </div>
    );
  }

  return (
    <div className="grid gap-2 border-b px-4 py-3">
      {!creating ? (
        <>
          <div className="flex gap-2">
            <Input autoFocus placeholder="Cari nama atau no. HP" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari pelanggan" />
            <Button variant="ghost" size="sm" onClick={close} aria-label="Batal pilih pelanggan"><XIcon /></Button>
          </div>
          <ul className="max-h-48 divide-y overflow-auto rounded-md border text-sm">
            {results.length === 0 && <li className="p-3 text-muted-foreground">{q.trim().length < 2 ? "Ketik minimal 2 huruf atau angka." : "Tidak ada pelanggan yang cocok."}</li>}
            {results.map((c) => (
              <li key={c.id}>
                <button type="button" className="flex w-full items-center justify-between gap-2 p-2 text-left hover:bg-muted" onClick={() => { onChange(c); close(); }}>
                  <span className="font-medium">{c.name}</span>
                  <span className="text-muted-foreground">{c.phone ?? ""}</span>
                </button>
              </li>
            ))}
          </ul>
          {canCreate && (
            <Button variant="secondary" size="sm" onClick={() => { setCreating(true); setName(/\d/.test(q) ? "" : q); setPhone(/\d/.test(q) ? q : ""); }}>
              <UserPlusIcon /> Pelanggan baru
            </Button>
          )}
        </>
      ) : (
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <div className="grid gap-1">
            <Label htmlFor="pc-name">Nama pelanggan</Label>
            <Input id="pc-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="pc-phone">No. HP (opsional)</Label>
            <Input id="pc-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08xxxxxxxxxx" />
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending || !name.trim()}>{pending && <Loader2Icon className="animate-spin" />} Simpan pelanggan</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)}>Kembali</Button>
          </div>
        </form>
      )}
    </div>
  );
}
