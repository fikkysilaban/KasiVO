"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import type { ActionState } from "@/lib/action";

/** Shows a toast once per action result (success / error states). */
export function useActionToast(state: ActionState) {
  useEffect(() => {
    if (!state?.message) return;
    if (state.ok) toast.success(state.message);
    else toast.error(state.message);
  }, [state]);
}
