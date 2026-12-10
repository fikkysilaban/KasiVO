"use client";
import { useActionState } from "react";
import { Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActionToast } from "@/components/shared/action-toast";
import { deleteCustomerAction } from "@/modules/customers/actions";

export function DeleteCustomer({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteCustomerAction, null);
  useActionToast(state);
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(`Hapus pelanggan ${name}? Riwayat transaksinya tetap tersimpan.`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <Button variant="outline" size="sm" disabled={pending}><Trash2Icon /> Hapus</Button>
    </form>
  );
}
