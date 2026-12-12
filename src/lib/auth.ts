import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { prisma } from "./db";

/**
 * Better Auth server instance (decided 2026-12-10, SRS section 7).
 * - Email + password login, 8-hour sessions stored in the database (SEC-02).
 * - Built-in rate limiting, stricter on sign-in (AUTH-08, SEC-08).
 * Tenant, role and outlet resolution happens in `session.ts`, not here.
 */
// On Vercel previews the URL changes per deployment, so trust Vercel's own hostnames.
const vercelOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  .filter((h): h is string => Boolean(h))
  .map((h) => `https://${h}`);

export const auth = betterAuth({
  appName: "KasiVO",
  // Explicit in production (BETTER_AUTH_URL); otherwise derived from the request.
  baseURL: process.env.BETTER_AUTH_URL || undefined,
  trustedOrigins: vercelOrigins,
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
  plugins: [
    // Optional two-step verification with an authenticator app + one-time backup codes (Phase 4).
    twoFactor({ issuer: "KasiVO", backupCodeOptions: { amount: 8 } }),
    nextCookies(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
