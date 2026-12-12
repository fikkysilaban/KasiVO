"use client";
import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton, TextField } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { connectGatewayAction, disconnectGatewayAction } from "@/modules/qris/actions";

export function GatewayForm({ connected }: { connected: boolean }) {
  const [state, action] = useActionState(connectGatewayAction, null);
  useActionToast(state);
  const fe = state?.fieldErrors;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{connected ? "Ganti kunci Xendit" : "Sambungkan Xendit"}</CardTitle>
        <CardDescription>Kunci disimpan terenkripsi dan tidak pernah ditampilkan lagi.</CardDescription>
      </CardHeader>
      <form action={action} noValidate autoComplete="off">
        <input type="hidden" name="provider" value="xendit" />
        <CardContent className="grid gap-4">
          <TextField label="Secret key Xendit" name="secretKey" type="password" placeholder="xnd_development_..." errors={fe?.secretKey} />
          <TextField label="Token verifikasi webhook" name="callbackToken" type="password" errors={fe?.callbackToken} />
        </CardContent>
        <CardFooter className="mt-4 justify-end">
          <SubmitButton>Simpan & sambungkan</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}

export function DisconnectButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" className="justify-self-start" disabled={pending}
      onClick={() => start(async () => {
        const r = await disconnectGatewayAction();
        if (r?.ok) toast.success(r.message); else toast.error(r?.message ?? "Terjadi kesalahan");
        router.refresh();
      })}>Putuskan gateway</Button>
  );
}

export function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <Label htmlFor="webhook-url">{label}</Label>
      <div className="flex gap-2">
        <Input id="webhook-url" readOnly value={value} className="font-mono text-xs" />
        <Button type="button" variant="outline" size="icon" aria-label="Salin URL webhook"
          onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("URL disalin"), () => toast.error("Gagal menyalin"))}>
          <CopyIcon />
        </Button>
      </div>
    </div>
  );
}
