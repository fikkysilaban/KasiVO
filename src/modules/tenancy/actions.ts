"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { toActionError, type ActionState } from "@/lib/action";
import { rateLimit } from "@/lib/rate-limit";
import { registerBusinessSchema } from "./schemas";
import { registerBusiness } from "./service";

export async function registerBusinessAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await rateLimit("register", { max: 5, windowSec: 600 });
    const input = registerBusinessSchema.parse(Object.fromEntries(formData));
    await registerBusiness(input);
    // Sign in through Better Auth so the session cookie is set (nextCookies plugin).
    await auth.api.signInEmail({ body: { email: input.email, password: input.password }, headers: await headers() });
  } catch (err) {
    return toActionError(err);
  }
  redirect("/dashboard");
}
