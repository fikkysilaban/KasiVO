import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "./db";

/**
 * Better Auth server instance (decided 2026-12-10, SRS section 7).
 * - Email + password login, 8-hour sessions stored in the database (SEC-02).
 * - Built-in rate limiting, stricter on sign-in (AUTH-08, SEC-08).
 * Tenant, role and outlet resolution happens in `session.ts`, not here.
 */
export const auth = betterAuth({
  appName: "KasiVO",
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
    revokeSessionsOnPasswordReset: true,
  },
  session: {
    expiresIn: 60 * 60 * 8,
    updateAge: 60 * 60,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
    },
  },
  user: {
    additionalFields: {
      status: { type: "string", defaultValue: "ACTIVE", input: false, required: false },
      isPlatformAdmin: { type: "boolean", defaultValue: false, input: false },
    },
  },
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
