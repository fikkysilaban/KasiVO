"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Loader2Icon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextField } from "@/components/shared/form-fields";
import { authClient } from "@/lib/auth-client";
import { recordTwoFactorAction } from "@/modules/users/actions";

type Setup = { qr: string; secret: string; backupCodes: string[] };

export function TwoFactorForm({ enabled, recommended }: { enabled: boolean; recommended: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  function begin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("tfPassword") ?? "");
    start(async () => {
      const { data, error } = await authClient.twoFactor.enable({ password });
      if (error || !data || data.method !== "totp") { toast.error(error?.status === 400 || error?.status === 401 ? "Kata sandi salah" : "Gagal memulai. Coba lagi."); return; }
      const secret = new URL(data.totpURI).searchParams.get("secret") ?? "";
      setSetup({ qr: await QRCode.toDataURL(data.totpURI, { margin: 1, width: 200 }), secret, backupCodes: data.backupCodes });
    });
  }

  function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
    start(async () => {
      const { error } = await authClient.twoFactor.verifyTotp({ code });
      if (error) { toast.error("Kode salah. Pastikan jam HP sudah benar lalu coba kode terbaru."); return; }
      await recordTwoFactorAction();
      setCodes(setup?.backupCodes ?? []);
      setSetup(null);
      toast.success("Verifikasi 2 langkah aktif");
      router.refresh();
    });
  }

  function disable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("tfPassword") ?? "");
    start(async () => {
      const { error } = await authClient.twoFactor.disable({ password });
      if (error) { toast.error(error.status === 400 || error.status === 401 ? "Kata sandi salah" : "Gagal menonaktifkan. Coba lagi."); return; }
      await recordTwoFactorAction();
      toast.success("Verifikasi 2 langkah dinonaktifkan");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheckIcon className="size-4" /> Verifikasi 2 langkah
          {enabled ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Belum aktif</Badge>}
        </CardTitle>
        <CardDescription>
          Saat masuk, selain kata sandi Anda juga memasukkan kode dari aplikasi autentikator di HP (Google Authenticator, Microsoft Authenticator, dll.).
          {recommended && !enabled && " Sangat disarankan untuk Pemilik dan Admin."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {codes && (
          <div className="grid gap-2 rounded-lg border border-warning/40 bg-warning/5 p-4" role="status">
            <p className="text-sm font-medium">Simpan kode cadangan ini sekarang. Kode hanya ditampilkan sekali.</p>
            <p className="text-xs text-muted-foreground">Setiap kode bisa dipakai satu kali untuk masuk jika HP Anda hilang.</p>
            <ul className="grid grid-cols-2 gap-1 font-mono text-sm" aria-label="Kode cadangan">
              {codes.map((c) => <li key={c}>{c}</li>)}
            </ul>
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setCodes(null)}>Sudah saya simpan</Button>
          </div>
        )}
        {!enabled && !setup && (
          <form onSubmit={begin} className="grid gap-3" noValidate>
            <TextField label="Kata sandi untuk mengaktifkan" name="tfPassword" type="password" autoComplete="current-password" required />
            <Button type="submit" disabled={pending} className="w-fit">{pending && <Loader2Icon className="animate-spin" />} Aktifkan verifikasi 2 langkah</Button>
          </form>
        )}
        {setup && (
          <form onSubmit={confirm} className="grid gap-3" noValidate>
            <p className="text-sm">1. Pindai kode QR ini dengan aplikasi autentikator.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="Kode QR verifikasi 2 langkah" width={200} height={200} className="rounded border" />
            <p className="text-xs text-muted-foreground">Tidak bisa memindai? Masukkan kunci ini secara manual: <span className="break-all font-mono">{setup.secret}</span></p>
            <p className="text-sm">2. Masukkan 6 digit kode yang muncul di aplikasi.</p>
            <TextField label="Kode 6 digit" name="code" inputMode="numeric" maxLength={6} autoComplete="one-time-code" required />
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Konfirmasi</Button>
              <Button type="button" variant="ghost" onClick={() => setSetup(null)}>Batal</Button>
            </div>
          </form>
        )}
        {enabled && !codes && (
          <form onSubmit={disable} className="grid gap-3" noValidate>
            <TextField label="Kata sandi untuk menonaktifkan" name="tfPassword" type="password" autoComplete="current-password" required />
            <Button type="submit" variant="outline" disabled={pending} className="w-fit">Nonaktifkan</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
