"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import type { ActionState } from "@/lib/action";

// Next keeps visited pages mounted inside a hidden <Activity>, and effects run again when a page
// becomes visible. Remember which results were already shown so a toast never repeats.
const shown = new WeakSet<object>();

/** Shows a toast once per action result (success / error states). */
export function useActionToast(state: ActionState) {
  useEffect(() => {
    if (!state?.message || shown.has(state)) return;
    shown.add(state);
    if (state.ok) toast.success(state.message);
    else toast.error(state.message);
  }, [state]);
}
