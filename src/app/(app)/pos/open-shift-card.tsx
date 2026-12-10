"use client";
import { useActionState } from "react";
import { ClockIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton, TextField } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { openShiftAction } from "@/modules/shifts/actions";

export function OpenShiftCard({ outletName, cashierName }: { outletName: string; cashierName: string }) {
  const [state, action] = useActionState(openShiftAction, null);
  useActionToast(state);
  return (
    <div className="mx-auto grid max-w-md gap-6 py-10">
      <Card>
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-accent"><ClockIcon className="size-5 text-primary" /></div>
          <CardTitle>Buka shift kasir</CardTitle>
          <CardDescription>{cashierName} di outlet {outletName}. Hitung uang di laci kas sebelum mulai berjualan.</CardDescription>
        </CardHeader>
        <form action={action} noValidate>
          <CardContent>
            <TextField label="Modal kas awal (Rp)" name="openingCash" inputMode="numeric" defaultValue="0" autoFocus errors={state?.fieldErrors?.openingCash} hint="Uang tunai di laci saat shift dimulai" />
          </CardContent>
          <CardFooter className="mt-6">
            <SubmitButton className="w-full">Buka shift</SubmitButton>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
