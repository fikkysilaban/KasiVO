"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { textareaClass } from "@/components/shared/form-classes";
import { cancelTransferAction, receiveTransferAction } from "@/modules/transfers/actions";
import { qty } from "../../inventory/_components/format";

type Item = { id: string; name: string; sku: string; unit: string; sent: string };

export function ReceiveTransferForm({ transferId, items }: { transferId: string; items: Item[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [got, setGot] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, String(Number(i.sent))])));
  const [note, setNote] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("transferId", transferId);
    fd.set("note", note);
    fd.set("lines", JSON.stringify(items.map((i) => ({ itemId: i.id, quantity: got[i.id] ?? "0" }))));
    start(async () => {
      try {
        const r = await receiveTransferAction(fd);
        if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
        toast.success(r.message);
        router.refresh();
      } catch {
        toast.error("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 pb-5">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-3 pl-5 font-medium">Produk</th>
              <th className="px-2 py-3 text-right font-medium">Dikirim</th>
              <th className="py-3 pr-5 font-medium">Diterima</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b">
                <td className="py-2 pl-5"><div className="font-medium">{i.name}</div><div className="text-xs text-muted-foreground">{i.sku}</div></td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{qty(i.sent)} {i.unit}</td>
                <td className="py-2 pr-5">
                  <Input aria-label={`Diterima ${i.name}`} inputMode="decimal" className="h-8 w-24" value={got[i.id] ?? ""} onChange={(e) => setGot((g) => ({ ...g, [i.id]: e.target.value }))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-1.5 px-5">
        <Label htmlFor="r-note">Catatan penerimaan (opsional)</Label>
        <textarea id="r-note" value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass} maxLength={500} placeholder="Contoh: 1 dus penyok" />
        <p className="text-xs text-muted-foreground">Jika barang yang datang kurang, isi jumlah sebenarnya. Selisihnya tercatat di transfer ini.</p>
      </div>
      <div className="px-5">
        <Button type="submit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Terima barang</Button>
      </div>
    </form>
  );
}

export function CancelTransferButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <Button variant="outline" onClick={() => setConfirm(true)}>Batalkan transfer</Button>;
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground">Stok dikembalikan ke outlet asal?</span>
      <Button variant="destructive" disabled={pending} onClick={() => {
        const fd = new FormData();
        fd.set("id", id);
        start(async () => {
          const r = await cancelTransferAction(fd);
          if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
          toast.success(r.message);
          setConfirm(false);
          router.refresh();
        });
      }}>Ya, batalkan</Button>
      <Button variant="ghost" onClick={() => setConfirm(false)}>Tidak</Button>
    </div>
  );
}
