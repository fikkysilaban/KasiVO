"use client";
import { useActionState } from "react";
import { ArchiveIcon, PowerIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActionToast } from "@/components/shared/action-toast";
import { setProductStatusAction } from "@/modules/catalog/actions";

export function ProductStatusButtons({ id, status }: { id: string; status: "ACTIVE" | "INACTIVE" | "ARCHIVED" }) {
  const [state, action, pending] = useActionState(setProductStatusAction, null);
  useActionToast(state);
  return (
    <form action={action} className="flex gap-2">
      <input type="hidden" name="id" value={id} />
      {status !== "ACTIVE" ? (
        <Button type="submit" name="status" value="ACTIVE" variant="outline" size="sm" disabled={pending}><PowerIcon /> Aktifkan</Button>
      ) : (
        <Button type="submit" name="status" value="INACTIVE" variant="outline" size="sm" disabled={pending}><PowerIcon /> Nonaktifkan</Button>
      )}
      {status !== "ARCHIVED" && (
        <Button type="submit" name="status" value="ARCHIVED" variant="outline" size="sm" disabled={pending}><ArchiveIcon /> Arsipkan</Button>
      )}
    </form>
  );
}
