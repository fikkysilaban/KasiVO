import { z } from "zod";
import { ForbiddenError, UserError } from "./errors";

export { UserError };

export type ActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
} | null;

/** Maps thrown errors to safe Bahasa Indonesia messages; never leaks internals. */
export function toActionError(err: unknown): ActionState {
  if (err instanceof z.ZodError) {
    return { ok: false, message: "Periksa kembali isian Anda", fieldErrors: z.flattenError(err).fieldErrors as Record<string, string[]> };
  }
  if (err instanceof ForbiddenError || err instanceof UserError) return { ok: false, message: err.message };
  // Short reference shown to the user and logged with the full stack, so a report can be traced.
  const ref = Math.random().toString(36).slice(2, 8).toUpperCase();
  console.error(`[action-error ${ref}]`, err instanceof Error ? err.stack ?? err.message : err);
  return { ok: false, message: `Terjadi kesalahan. Silakan coba lagi. (Kode: ${ref})` };
}
